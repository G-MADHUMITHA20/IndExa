import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import jwt
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.ai.vosk_service import VoskModelError, VoskUnavailableError, vosk_service
from app.api.deps import require_role
from app.core.config import settings
from app.core.security import decode_access_token
from app.database.mongodb import get_database
from app.models.attempt import AttemptStatus
from app.services.auth_service import get_user_by_id
from app.services.student_service import parse_object_id, to_utc

logger = logging.getLogger("indexa.api.voice")
router = APIRouter()


@router.get(
    "/status",
    status_code=status.HTTP_200_OK,
    summary="Check local Vosk speech recognition availability",
    description="Returns whether local Vosk speech recognition is installed and configured with a valid model.",
)
async def api_get_voice_status(
    current_student: Dict[str, Any] = Depends(require_role("student")),
):
    return vosk_service.get_status()


async def _authenticate_ws_student(
    websocket: WebSocket,
    token: Optional[str],
    db: AsyncIOMotorDatabase,
) -> Optional[Dict[str, Any]]:
    """Authenticate student JWT for WebSocket connections without logging sensitive tokens."""
    auth_token = token
    if not auth_token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            auth_token = auth_header[7:].strip()

    if not auth_token:
        return None

    try:
        payload = decode_access_token(auth_token)
    except jwt.PyJWTError:
        return None

    user_id = payload.get("sub")
    if not user_id:
        return None

    user = await get_user_by_id(db, user_id)
    if not user or not user.get("is_active", True) or user.get("role") != "student":
        return None

    return user


@router.websocket("/ws")
async def voice_recognition_websocket(
    websocket: WebSocket,
    attempt_id: str = Query(..., description="Active exam attempt ID"),
    token: Optional[str] = Query(None, description="JWT access token"),
    language: Optional[str] = Query(None, description="Requested recognition language"),
    sample_rate: Optional[int] = Query(None, description="PCM16 audio sample rate"),
):
    """
    Real-time local Vosk speech-to-text WebSocket endpoint.
    - Enforces student authentication, attempt ownership, and active/unexpired attempt status.
    - Streams PCM16 mono audio in-memory; never persists raw audio.
    - Never modifies confirmed_response or sets is_confirmed=True.
    """
    await websocket.accept()
    db = await get_database()

    student = await _authenticate_ws_student(websocket, token, db)
    if not student:
        await websocket.send_json({
            "type": "error",
            "code": "unauthorized",
            "message": "Authentication required for voice recognition.",
        })
        await websocket.close(code=1008)
        return

    # Verify attempt ownership and active status
    try:
        attempt_oid = parse_object_id(attempt_id, "Attempt")
    except Exception:
        await websocket.send_json({
            "type": "error",
            "code": "invalid_attempt",
            "message": "Invalid attempt identifier.",
        })
        await websocket.close(code=1008)
        return

    attempt = await db.exam_attempts.find_one({"_id": attempt_oid})
    if not attempt:
        await websocket.send_json({
            "type": "error",
            "code": "attempt_not_found",
            "message": "Exam attempt not found.",
        })
        await websocket.close(code=1008)
        return

    if str(attempt["student_id"]) != str(student["_id"]):
        await websocket.send_json({
            "type": "error",
            "code": "forbidden",
            "message": "Access denied: Cannot use voice input for another student's attempt.",
        })
        await websocket.close(code=1008)
        return

    current_status = attempt.get("status", AttemptStatus.IN_PROGRESS.value)
    if current_status == AttemptStatus.SUBMITTED.value:
        await websocket.send_json({
            "type": "error",
            "code": "attempt_submitted",
            "message": "Attempt has already been submitted.",
        })
        await websocket.close(code=1008)
        return

    now = datetime.now(timezone.utc)
    deadline = to_utc(attempt["deadline"])
    if current_status == AttemptStatus.EXPIRED.value or now > deadline:
        await websocket.send_json({
            "type": "error",
            "code": "attempt_expired",
            "message": "Attempt deadline has expired.",
        })
        await websocket.close(code=1008)
        return

    # Check requested language (only configured model language is supported without auto-translation)
    if language and language != settings.VOSK_LANGUAGE:
        await websocket.send_json({
            "type": "error",
            "code": "unsupported_language",
            "message": f"Configured Vosk model only supports '{settings.VOSK_LANGUAGE}'.",
        })
        await websocket.close(code=1008)
        return

    # Initialize Vosk recognizer
    recognizer = None
    try:
        recognizer = vosk_service.create_recognizer(sample_rate=sample_rate)
    except VoskUnavailableError as exc:
        await websocket.send_json({
            "type": "error",
            "code": "vosk_unavailable",
            "message": str(exc),
        })
        await websocket.close(code=1011)
        return
    except VoskModelError as exc:
        await websocket.send_json({
            "type": "error",
            "code": "model_missing",
            "message": str(exc),
        })
        await websocket.close(code=1011)
        return

    await websocket.send_json({
        "type": "ready",
        "engine": "vosk",
        "language": settings.VOSK_LANGUAGE,
        "message": "Listening.",
    })

    last_partial = ""
    try:
        while True:
            message = await websocket.receive()
            msg_type = message.get("type")

            if msg_type == "websocket.disconnect":
                break

            # Enforce deadline dynamically during active recording
            if datetime.now(timezone.utc) > deadline:
                await websocket.send_json({
                    "type": "error",
                    "code": "attempt_expired",
                    "message": "Examination deadline has expired. Recording stopped.",
                })
                break

            if message.get("bytes") is not None:
                pcm_bytes = message["bytes"]
                if not pcm_bytes:
                    continue
                result = vosk_service.accept_audio(recognizer, pcm_bytes)
                if result["type"] == "final":
                    last_partial = ""
                    if result["text"]:
                        await websocket.send_json(result)
                else:
                    partial_text = result["text"]
                    if partial_text != last_partial:
                        last_partial = partial_text
                        await websocket.send_json(result)
            elif message.get("text") is not None:
                try:
                    cmd = json.loads(message["text"])
                except json.JSONDecodeError:
                    cmd = {}
                if cmd.get("action") == "stop":
                    final_res = vosk_service.finalize(recognizer)
                    if final_res["text"]:
                        await websocket.send_json(final_res)
                    await websocket.send_json({
                        "type": "stopped",
                        "message": "Recording stopped.",
                    })
                    break
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("Voice WebSocket session error (%s)", type(exc).__name__)
        try:
            await websocket.send_json({
                "type": "error",
                "code": "recognition_error",
                "message": "Speech recognition encountered an error.",
            })
        except Exception:
            pass
    finally:
        recognizer = None
        try:
            await websocket.close()
        except Exception:
            pass
