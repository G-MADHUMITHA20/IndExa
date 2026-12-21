import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional

from app.core.config import settings

logger = logging.getLogger("indexa.ai.vosk")


class VoskUnavailableError(RuntimeError):
    """Raised when the Vosk package is not installed or unavailable."""


class VoskModelError(RuntimeError):
    """Raised when the configured Vosk model path is missing or invalid."""


def _import_vosk() -> Optional[Any]:
    """Safely import vosk without crashing if the package is not installed."""
    try:
        import vosk  # type: ignore
        # Suppress verbose Kaldi C++ logs in production/dev consoles
        if hasattr(vosk, "SetLogLevel"):
            vosk.SetLogLevel(-1)
        return vosk
    except ImportError:
        return None


class VoskSpeechService:
    """
    Manages local Vosk speech-to-text model loading and streaming recognition.
    Audio is processed strictly in-memory; no raw audio is persisted.
    Models are never downloaded automatically on startup.
    """

    def __init__(self) -> None:
        self._model: Optional[Any] = None
        self._loaded_model_path: Optional[str] = None

    def _validate_model_dir(self, model_path_str: Optional[str]) -> Optional[Path]:
        if not model_path_str or not str(model_path_str).strip():
            return None
        path = Path(str(model_path_str).strip())
        if not path.exists() or not path.is_dir():
            return None
        # Basic sanity check: Vosk models contain subdirectories like am/, conf/, or graph/
        has_expected_entries = any(
            (path / sub).exists() for sub in ("am", "conf", "graph", "ivector", "model.conf")
        )
        if not has_expected_entries and not any(path.iterdir()):
            return None
        return path

    def get_status(self) -> Dict[str, Any]:
        """Inspect Vosk package and local model availability without crashing."""
        vosk_mod = _import_vosk()
        vosk_installed = vosk_mod is not None
        raw_path = settings.VOSK_MODEL_PATH
        model_configured = bool(raw_path and str(raw_path).strip())
        valid_dir = self._validate_model_dir(raw_path)

        if not vosk_installed:
            return {
                "vosk_installed": False,
                "model_configured": model_configured,
                "vosk_available": False,
                "language": settings.VOSK_LANGUAGE,
                "supported_languages": [],
                "sample_rate": settings.VOSK_SAMPLE_RATE,
                "processing_mode": "local_server",
                "status_reason": "Vosk Python package is not installed in the backend environment.",
            }

        if not model_configured:
            return {
                "vosk_installed": True,
                "model_configured": False,
                "vosk_available": False,
                "language": settings.VOSK_LANGUAGE,
                "supported_languages": [],
                "sample_rate": settings.VOSK_SAMPLE_RATE,
                "processing_mode": "local_server",
                "status_reason": "VOSK_MODEL_PATH is not configured. Set it in .env to enable local Vosk recognition.",
            }

        if valid_dir is None:
            return {
                "vosk_installed": True,
                "model_configured": True,
                "vosk_available": False,
                "language": settings.VOSK_LANGUAGE,
                "supported_languages": [],
                "sample_rate": settings.VOSK_SAMPLE_RATE,
                "processing_mode": "local_server",
                "status_reason": "Configured VOSK_MODEL_PATH does not point to a valid Vosk model directory.",
            }

        return {
            "vosk_installed": True,
            "model_configured": True,
            "vosk_available": True,
            "language": settings.VOSK_LANGUAGE,
            "supported_languages": [settings.VOSK_LANGUAGE],
            "sample_rate": settings.VOSK_SAMPLE_RATE,
            "processing_mode": "local_server",
            "status_reason": "Local Vosk speech recognition is ready.",
        }

    def get_model(self) -> Any:
        """Lazily load and cache the configured Vosk model."""
        vosk_mod = _import_vosk()
        if vosk_mod is None:
            raise VoskUnavailableError("Vosk Python package is not installed.")

        raw_path = settings.VOSK_MODEL_PATH
        if not raw_path or not str(raw_path).strip():
            raise VoskModelError("VOSK_MODEL_PATH is not configured.")

        valid_dir = self._validate_model_dir(raw_path)
        if valid_dir is None:
            raise VoskModelError("Configured VOSK_MODEL_PATH is missing or invalid.")

        resolved_str = str(valid_dir.resolve())
        if self._model is not None and self._loaded_model_path == resolved_str:
            return self._model

        try:
            logger.info("Loading Vosk model from configured local path...")
            self._model = vosk_mod.Model(resolved_str)
            self._loaded_model_path = resolved_str
            return self._model
        except Exception as exc:
            self._model = None
            self._loaded_model_path = None
            raise VoskModelError(f"Failed to load Vosk model: {type(exc).__name__}") from exc

    def create_recognizer(self, sample_rate: Optional[int] = None) -> Any:
        """Create a per-session KaldiRecognizer for streaming PCM16 mono audio."""
        vosk_mod = _import_vosk()
        if vosk_mod is None:
            raise VoskUnavailableError("Vosk Python package is not installed.")

        model = self.get_model()
        rate = int(sample_rate or settings.VOSK_SAMPLE_RATE or 16000)
        return vosk_mod.KaldiRecognizer(model, rate)

    def accept_audio(self, recognizer: Any, pcm_bytes: bytes) -> Dict[str, str]:
        """Feed 16-bit PCM mono audio bytes into the recognizer and return partial/final text."""
        if recognizer.AcceptWaveform(pcm_bytes):
            payload = json.loads(recognizer.Result() or "{}")
            return {
                "type": "final",
                "text": (payload.get("text") or "").strip(),
            }
        payload = json.loads(recognizer.PartialResult() or "{}")
        return {
            "type": "partial",
            "text": (payload.get("partial") or "").strip(),
        }

    def finalize(self, recognizer: Any) -> Dict[str, str]:
        """Flush any remaining buffered speech when the student stops speaking."""
        payload = json.loads(recognizer.FinalResult() or "{}")
        return {
            "type": "final",
            "text": (payload.get("text") or "").strip(),
        }

    def reset_cache(self) -> None:
        """Clear cached model reference (useful for testing)."""
        self._model = None
        self._loaded_model_path = None


vosk_service = VoskSpeechService()
