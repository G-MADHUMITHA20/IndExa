from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field


class AttemptStatus(str, Enum):
    IN_PROGRESS = "in_progress"
    SUBMITTED = "submitted"
    EXPIRED = "expired"


class ReviewStatus(str, Enum):
    PENDING_REVIEW = "pending_review"
    IN_REVIEW = "in_review"
    REVIEWED = "reviewed"


class AnswerRecord(BaseModel):
    """Internal MongoDB answer record representation."""
    attempt_id: str
    question_id: str
    student_id: str
    raw_response: str = ""
    draft_response: str = ""
    confirmed_response: Optional[str] = None
    input_method: str = "keyboard"
    is_confirmed: bool = False
    confirmed_at: Optional[datetime] = None
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    revision: int = 1
    confirmation_history: List[Dict[str, Any]] = Field(default_factory=list)
    awarded_marks: Optional[float] = None
    teacher_feedback: str = ""
    evaluated_at: Optional[datetime] = None
    evaluated_by: Optional[str] = None


class ExamAttemptModel(BaseModel):
    """Internal MongoDB exam attempt representation."""
    id: Optional[str] = None
    exam_id: str
    student_id: str
    student_name: str = ""
    student_email: str = ""
    start_time: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    duration_minutes: int
    deadline: datetime
    submitted_at: Optional[datetime] = None
    status: AttemptStatus = AttemptStatus.IN_PROGRESS
    review_status: ReviewStatus = ReviewStatus.PENDING_REVIEW
    reviewed_at: Optional[datetime] = None
    answers: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @classmethod
    def from_mongo(cls, data: Dict[str, Any]) -> "ExamAttemptModel":
        if not data:
            return None
        doc = dict(data)
        if "_id" in doc:
            doc["id"] = str(doc.pop("_id"))
        if "exam_id" in doc and not isinstance(doc["exam_id"], str):
            doc["exam_id"] = str(doc["exam_id"])
        if "student_id" in doc and not isinstance(doc["student_id"], str):
            doc["student_id"] = str(doc["student_id"])
        return cls(**doc)
