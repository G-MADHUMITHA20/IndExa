from datetime import datetime, timedelta, timezone
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.database.mongodb import get_database
from app.main import app


@pytest.fixture(autouse=True)
async def setup_test_database():
    """Override conftest MongoDB setup so confirmation tests run without a live MongoDB daemon."""
    yield


class _InMemoryCollection:
    def __init__(self, docs=None):
        self.docs = docs or {}

    async def find_one(self, query):
        if "_id" in query:
            doc = self.docs.get(str(query["_id"]))
            if not doc:
                return None
            for k, v in query.items():
                if k == "_id":
                    continue
                if doc.get(k) != v:
                    return None
            return doc
        return None

    async def update_one(self, filter_q, update_q):
        oid = str(filter_q["_id"])
        doc = self.docs.get(oid)
        if not doc:
            return
        if "$set" in update_q:
            for key, val in update_q["$set"].items():
                if key.startswith("answers."):
                    _, qid = key.split(".", 1)
                    doc.setdefault("answers", {})[qid] = val
                else:
                    doc[key] = val

    async def count_documents(self, query):
        return sum(1 for d in self.docs.values() if d.get("exam_id") == query.get("exam_id"))


class _InMemoryDB:
    def __init__(self, users=None, exams=None, questions=None, attempts=None):
        self.users = _InMemoryCollection(users)
        self.exams = _InMemoryCollection(exams)
        self.questions = _InMemoryCollection(questions)
        self.exam_attempts = _InMemoryCollection(attempts)


def _build_fixture_db():
    student_a_id = ObjectId()
    student_b_id = ObjectId()
    exam_id = ObjectId()
    q1_id = ObjectId()
    q_mcq_id = ObjectId()
    attempt_active_id = ObjectId()
    attempt_submitted_id = ObjectId()
    attempt_expired_id = ObjectId()

    now = datetime.now(timezone.utc)
    db = _InMemoryDB(
        users={
            str(student_a_id): {"_id": student_a_id, "role": "student", "is_active": True},
            str(student_b_id): {"_id": student_b_id, "role": "student", "is_active": True},
        },
        exams={
            str(exam_id): {
                "_id": exam_id,
                "title": "Accessibility Exam",
                "subject": "Computer Science",
            }
        },
        questions={
            str(q1_id): {
                "_id": q1_id,
                "exam_id": str(exam_id),
                "question_text": "Explain WCAG 2.1.",
                "question_type": "short_answer",
            },
            str(q_mcq_id): {
                "_id": q_mcq_id,
                "exam_id": str(exam_id),
                "question_text": "Select the accessible option.",
                "question_type": "mcq",
                "options": ["Option One", "Option Two"],
            },
        },
        attempts={
            str(attempt_active_id): {
                "_id": attempt_active_id,
                "exam_id": str(exam_id),
                "student_id": str(student_a_id),
                "start_time": now - timedelta(minutes=5),
                "duration_minutes": 60,
                "deadline": now + timedelta(minutes=55),
                "status": "in_progress",
                "answers": {},
            },
            str(attempt_submitted_id): {
                "_id": attempt_submitted_id,
                "exam_id": str(exam_id),
                "student_id": str(student_a_id),
                "start_time": now - timedelta(minutes=20),
                "duration_minutes": 60,
                "deadline": now + timedelta(minutes=40),
                "status": "submitted",
                "submitted_at": now - timedelta(minutes=1),
                "answers": {},
            },
            str(attempt_expired_id): {
                "_id": attempt_expired_id,
                "exam_id": str(exam_id),
                "student_id": str(student_a_id),
                "start_time": now - timedelta(minutes=70),
                "duration_minutes": 60,
                "deadline": now - timedelta(minutes=10),
                "status": "in_progress",
                "answers": {},
            },
        },
    )
    return {
        "db": db,
        "student_a_id": student_a_id,
        "student_b_id": student_b_id,
        "q1_id": q1_id,
        "q_mcq_id": q_mcq_id,
        "attempt_active_id": attempt_active_id,
        "attempt_submitted_id": attempt_submitted_id,
        "attempt_expired_id": attempt_expired_id,
    }


def test_autosave_and_voice_do_not_confirm_and_explicit_confirm_snapshots_exact_draft():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]
    token_a = create_access_token(str(ctx["student_a_id"]), "student")
    headers = {"Authorization": f"Bearer {token_a}"}

    try:
        with TestClient(app) as client:
            # 1. Autosave voice draft (even if client tries to spoof is_confirmed=True, backend ignores it)
            res_save = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={
                    "draft_response": "WCAG stands for Web Content Accessibility Guidelines.",
                    "raw_response": "WCAG stands for Web Content Accessibility Guidelines.",
                    "input_method": "voice",
                    "is_confirmed": True,
                },
                headers=headers,
            )
            assert res_save.status_code == 200
            saved = res_save.json()
            assert saved["is_confirmed"] is False
            assert saved["confirmed_response"] is None
            assert saved["input_method"] == "voice"
            assert saved["revision"] == 1

            # 2. Explicit confirmation for revision 1
            res_confirm = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_confirm.status_code == 200
            confirmed = res_confirm.json()
            assert confirmed["is_confirmed"] is True
            assert confirmed["confirmed_response"] == "WCAG stands for Web Content Accessibility Guidelines."
            assert confirmed["confirmed_at"] is not None
            assert confirmed["revision"] == 1

            # 3. Duplicate confirmation for same revision is safe/idempotent
            res_dup = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_dup.status_code == 200
            assert res_dup.json()["is_confirmed"] is True

            # 4. Persistence check via GET answer and GET attempt
            res_get = client.get(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                headers=headers,
            )
            assert res_get.status_code == 200
            assert res_get.json()["is_confirmed"] is True
            assert res_get.json()["confirmed_response"] == "WCAG stands for Web Content Accessibility Guidelines."

            res_attempt = client.get(
                f"/student/attempts/{ctx['attempt_active_id']}",
                headers=headers,
            )
            assert res_attempt.status_code == 200
            assert res_attempt.json()["answers"][str(ctx["q1_id"])]["is_confirmed"] is True
    finally:
        app.dependency_overrides.clear()


def test_editing_confirmed_answer_invalidates_confirmation_and_rejects_stale_revision():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]
    token_a = create_access_token(str(ctx["student_a_id"]), "student")
    headers = {"Authorization": f"Bearer {token_a}"}

    try:
        with TestClient(app) as client:
            # Save rev 1 & confirm rev 1
            client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}",
                json={"draft_response": "Option One", "input_method": "keyboard"},
                headers=headers,
            )
            res_c1 = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_c1.status_code == 200
            assert res_c1.json()["is_confirmed"] is True

            # Change MCQ selection -> invalidates confirmation, clears confirmed_response, increments revision to 2
            res_edit = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}",
                json={"draft_response": "Option Two", "input_method": "keyboard"},
                headers=headers,
            )
            assert res_edit.status_code == 200
            edited = res_edit.json()
            assert edited["is_confirmed"] is False
            assert edited["confirmed_response"] is None
            assert edited["revision"] == 2

            # Stale confirmation with expected_revision=1 must fail with 409 Conflict
            res_stale = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_stale.status_code == 409

            # Confirming with latest revision 2 succeeds
            res_c2 = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}/confirm",
                json={"expected_revision": 2},
                headers=headers,
            )
            assert res_c2.status_code == 200
            assert res_c2.json()["confirmed_response"] == "Option Two"
            assert res_c2.json()["is_confirmed"] is True

            # Explicit unconfirm returns to unconfirmed draft and increments revision to 3
            res_unconfirm = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q_mcq_id']}/unconfirm",
                headers=headers,
            )
            assert res_unconfirm.status_code == 200
            assert res_unconfirm.json()["is_confirmed"] is False
            assert res_unconfirm.json()["confirmed_response"] is None
            assert res_unconfirm.json()["revision"] == 3
    finally:
        app.dependency_overrides.clear()


def test_empty_answer_other_student_submitted_and_expired_rejected():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]
    token_a = create_access_token(str(ctx["student_a_id"]), "student")
    token_b = create_access_token(str(ctx["student_b_id"]), "student")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    try:
        with TestClient(app) as client:
            # Empty answer cannot be confirmed
            client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "   "},
                headers=headers_a,
            )
            res_empty = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers_a,
            )
            assert res_empty.status_code == 400

            # Student B cannot access or confirm Student A's attempt
            res_b_get = client.get(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                headers=headers_b,
            )
            assert res_b_get.status_code == 403

            res_b_confirm = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers_b,
            )
            assert res_b_confirm.status_code == 403

            # Submitted attempt rejects draft save & confirm
            res_sub_save = client.put(
                f"/student/attempts/{ctx['attempt_submitted_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "Late edit"},
                headers=headers_a,
            )
            assert res_sub_save.status_code == 400

            res_sub_confirm = client.post(
                f"/student/attempts/{ctx['attempt_submitted_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers_a,
            )
            assert res_sub_confirm.status_code == 400

            # Expired attempt rejects draft save & confirm
            res_exp_save = client.put(
                f"/student/attempts/{ctx['attempt_expired_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "Expired edit"},
                headers=headers_a,
            )
            assert res_exp_save.status_code == 400

            res_exp_confirm = client.post(
                f"/student/attempts/{ctx['attempt_expired_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers_a,
            )
            assert res_exp_confirm.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_mathematical_expression_preserves_exact_latex_and_rejects_oversized_or_malformed():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]
    token_a = create_access_token(str(ctx["student_a_id"]), "student")
    headers = {"Authorization": f"Bearer {token_a}"}
    latex_expr = r"\int_0^1 \frac{x^2 + 1}{\sqrt{x}}\,dx"

    try:
        with TestClient(app) as client:
            # Save exact LaTeX expression as draft (must remain unconfirmed)
            res_save = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": latex_expr, "input_method": "keyboard"},
                headers=headers,
            )
            assert res_save.status_code == 200
            assert res_save.json()["draft_response"] == latex_expr
            assert res_save.json()["is_confirmed"] is False

            # Explicit confirmation snapshots exact LaTeX
            res_confirm = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_confirm.status_code == 200
            assert res_confirm.json()["confirmed_response"] == latex_expr
            assert res_confirm.json()["is_confirmed"] is True

            # Editing mathematical expression invalidates confirmation
            edited_expr = r"\sum_{i=1}^{n} i^2"
            res_edit = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": edited_expr, "input_method": "keyboard"},
                headers=headers,
            )
            assert res_edit.status_code == 200
            assert res_edit.json()["is_confirmed"] is False
            assert res_edit.json()["confirmed_response"] is None
            assert res_edit.json()["revision"] == 2

            # Oversized payload (> 20000 chars) rejected cleanly with 422
            res_oversized = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "x" * 20005},
                headers=headers,
            )
            assert res_oversized.status_code == 422

            # Malformed null-byte payload rejected cleanly with 422
            res_null = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "x^2\x00 + 1"},
                headers=headers,
            )
            assert res_null.status_code == 422
    finally:
        app.dependency_overrides.clear()
