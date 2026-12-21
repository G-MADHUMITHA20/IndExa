import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.ai.vosk_service import VoskModelError, VoskSpeechService, vosk_service
from app.core.config import settings
from app.core.security import create_access_token
from app.database.mongodb import get_database
from app.main import app


@pytest.fixture(autouse=True)
async def setup_test_database():
    """Override conftest MongoDB setup so voice unit/mock tests run without a live MongoDB daemon."""
    yield


class _FakeRecognizer:
    def __init__(self, model, rate):
        self.model = model
        self.rate = rate
        self._chunks = 0

    def AcceptWaveform(self, data: bytes) -> bool:
        self._chunks += 1
        return self._chunks >= 2

    def PartialResult(self) -> str:
        return json.dumps({"partial": "hello"})

    def Result(self) -> str:
        return json.dumps({"text": "hello world"})

    def FinalResult(self) -> str:
        return json.dumps({"text": "final words"})


class _FakeVoskModule:
    def SetLogLevel(self, level: int) -> None:
        pass

    def Model(self, path: str):
        return SimpleNamespace(path=path)

    def KaldiRecognizer(self, model, rate: int):
        return _FakeRecognizer(model, rate)


class _FakeCollection:
    def __init__(self, docs=None):
        self.docs = docs or {}

    async def find_one(self, query):
        if "_id" in query:
            return self.docs.get(str(query["_id"]))
        return None


class _FakeDB:
    def __init__(self, users=None, attempts=None):
        self.users = _FakeCollection(users)
        self.exam_attempts = _FakeCollection(attempts)


def test_vosk_missing_model_path_handled_safely(monkeypatch):
    service = VoskSpeechService()
    monkeypatch.setattr(settings, "VOSK_MODEL_PATH", None)
    with patch("app.ai.vosk_service._import_vosk", return_value=_FakeVoskModule()):
        status_info = service.get_status()
        assert status_info["vosk_installed"] is True
        assert status_info["model_configured"] is False
        assert status_info["vosk_available"] is False
        assert "VOSK_MODEL_PATH" in status_info["status_reason"]

        with pytest.raises(VoskModelError):
            service.create_recognizer()


def test_vosk_invalid_model_path_handled_safely(monkeypatch, tmp_path):
    service = VoskSpeechService()
    missing_dir = tmp_path / "nonexistent-model"
    monkeypatch.setattr(settings, "VOSK_MODEL_PATH", str(missing_dir))
    with patch("app.ai.vosk_service._import_vosk", return_value=_FakeVoskModule()):
        status_info = service.get_status()
        assert status_info["model_configured"] is True
        assert status_info["vosk_available"] is False

        with pytest.raises(VoskModelError):
            service.create_recognizer()


def test_vosk_missing_package_handled_safely(monkeypatch):
    service = VoskSpeechService()
    monkeypatch.setattr(settings, "VOSK_MODEL_PATH", None)
    with patch("app.ai.vosk_service._import_vosk", return_value=None):
        status_info = service.get_status()
        assert status_info["vosk_installed"] is False
        assert status_info["vosk_available"] is False


def test_vosk_mocked_model_processes_partial_and_final_results(monkeypatch, tmp_path):
    model_dir = tmp_path / "vosk-model-small-en-us-0.15"
    (model_dir / "am").mkdir(parents=True)
    monkeypatch.setattr(settings, "VOSK_MODEL_PATH", str(model_dir))

    service = VoskSpeechService()
    with patch("app.ai.vosk_service._import_vosk", return_value=_FakeVoskModule()):
        status_info = service.get_status()
        assert status_info["vosk_available"] is True

        rec = service.create_recognizer(16000)
        partial = service.accept_audio(rec, b"\x00\x01" * 100)
        assert partial == {"type": "partial", "text": "hello"}

        final = service.accept_audio(rec, b"\x00\x01" * 100)
        assert final == {"type": "final", "text": "hello world"}

        flushed = service.finalize(rec)
        assert flushed == {"type": "final", "text": "final words"}


def test_voice_status_endpoint_requires_student_auth(monkeypatch):
    student_id = ObjectId()
    teacher_id = ObjectId()
    fake_db = _FakeDB(
        users={
            str(student_id): {"_id": student_id, "role": "student", "is_active": True},
            str(teacher_id): {"_id": teacher_id, "role": "teacher", "is_active": True},
        }
    )

    async def override_get_db():
        return fake_db

    app.dependency_overrides[get_database] = override_get_db
    try:
        with TestClient(app) as client:
            # Unauthenticated -> 401
            res_unauth = client.get("/student/voice/status")
            assert res_unauth.status_code == 401

            # Teacher -> 403
            teacher_token = create_access_token(str(teacher_id), "teacher")
            res_teacher = client.get(
                "/student/voice/status",
                headers={"Authorization": f"Bearer {teacher_token}"},
            )
            assert res_teacher.status_code == 403

            # Student -> 200
            student_token = create_access_token(str(student_id), "student")
            res_student = client.get(
                "/student/voice/status",
                headers={"Authorization": f"Bearer {student_token}"},
            )
            assert res_student.status_code == 200
            data = res_student.json()
            assert "vosk_available" in data
            assert "language" in data
    finally:
        app.dependency_overrides.clear()


def test_voice_ws_rejects_other_student_and_submitted_and_expired(monkeypatch):
    student_a_id = ObjectId()
    student_b_id = ObjectId()
    attempt_active_id = ObjectId()
    attempt_submitted_id = ObjectId()
    attempt_expired_id = ObjectId()

    now = datetime.now(timezone.utc)
    fake_db = _FakeDB(
        users={
            str(student_a_id): {"_id": student_a_id, "role": "student", "is_active": True},
            str(student_b_id): {"_id": student_b_id, "role": "student", "is_active": True},
        },
        attempts={
            str(attempt_active_id): {
                "_id": attempt_active_id,
                "student_id": str(student_a_id),
                "status": "in_progress",
                "deadline": now + timedelta(minutes=30),
                "answers": {},
            },
            str(attempt_submitted_id): {
                "_id": attempt_submitted_id,
                "student_id": str(student_a_id),
                "status": "submitted",
                "deadline": now + timedelta(minutes=30),
                "answers": {},
            },
            str(attempt_expired_id): {
                "_id": attempt_expired_id,
                "student_id": str(student_a_id),
                "status": "in_progress",
                "deadline": now - timedelta(minutes=5),
                "answers": {},
            },
        },
    )

    token_a = create_access_token(str(student_a_id), "student")
    token_b = create_access_token(str(student_b_id), "student")

    with patch("app.api.voice.get_database", new=AsyncMock(return_value=fake_db)):
        with TestClient(app) as client:
            # Student B cannot use Student A's attempt
            with client.websocket_connect(
                f"/student/voice/ws?attempt_id={attempt_active_id}&token={token_b}"
            ) as ws:
                msg = ws.receive_json()
                assert msg["type"] == "error"
                assert msg["code"] == "forbidden"

            # Submitted attempt rejected
            with client.websocket_connect(
                f"/student/voice/ws?attempt_id={attempt_submitted_id}&token={token_a}"
            ) as ws:
                msg = ws.receive_json()
                assert msg["type"] == "error"
                assert msg["code"] == "attempt_submitted"

            # Expired attempt rejected
            with client.websocket_connect(
                f"/student/voice/ws?attempt_id={attempt_expired_id}&token={token_a}"
            ) as ws:
                msg = ws.receive_json()
                assert msg["type"] == "error"
                assert msg["code"] == "attempt_expired"


def test_voice_ws_streams_mocked_vosk_without_confirming_answers(monkeypatch, tmp_path):
    student_id = ObjectId()
    attempt_id = ObjectId()
    now = datetime.now(timezone.utc)
    attempt_doc = {
        "_id": attempt_id,
        "student_id": str(student_id),
        "status": "in_progress",
        "deadline": now + timedelta(minutes=30),
        "answers": {
            "q1": {
                "draft_response": "Existing draft",
                "confirmed_response": None,
                "is_confirmed": False,
            }
        },
    }
    fake_db = _FakeDB(
        users={str(student_id): {"_id": student_id, "role": "student", "is_active": True}},
        attempts={str(attempt_id): attempt_doc},
    )

    model_dir = tmp_path / "vosk-model-small-en-us-0.15"
    (model_dir / "am").mkdir(parents=True)
    monkeypatch.setattr(settings, "VOSK_MODEL_PATH", str(model_dir))
    vosk_service.reset_cache()

    token = create_access_token(str(student_id), "student")

    with patch("app.api.voice.get_database", new=AsyncMock(return_value=fake_db)):
        with patch("app.ai.vosk_service._import_vosk", return_value=_FakeVoskModule()):
            with TestClient(app) as client:
                with client.websocket_connect(
                    f"/student/voice/ws?attempt_id={attempt_id}&token={token}&language=en-US"
                ) as ws:
                    ready = ws.receive_json()
                    assert ready["type"] == "ready"
                    assert ready["engine"] == "vosk"

                    ws.send_bytes(b"\x00\x01" * 160)
                    partial = ws.receive_json()
                    assert partial == {"type": "partial", "text": "hello"}

                    ws.send_bytes(b"\x00\x01" * 160)
                    final = ws.receive_json()
                    assert final == {"type": "final", "text": "hello world"}

                    ws.send_text(json.dumps({"action": "stop"}))
                    flushed = ws.receive_json()
                    assert flushed == {"type": "final", "text": "final words"}
                    stopped = ws.receive_json()
                    assert stopped["type"] == "stopped"

    # Voice WebSocket must never modify confirmed_response or is_confirmed
    assert attempt_doc["answers"]["q1"]["confirmed_response"] is None
    assert attempt_doc["answers"]["q1"]["is_confirmed"] is False
    vosk_service.reset_cache()
