from datetime import datetime
from typing import Optional, List, Dict, Literal
from pydantic import BaseModel, Field, field_validator, ConfigDict
from app.models.attempt import AttemptStatus, ReviewStatus


class AnswerSaveRequest(BaseModel):
    """Schema for saving/autosaving a student answer draft."""
    draft_response: str = Field(..., max_length=20000, description="Student's drafted answer content")
    raw_response: Optional[str] = Field(None, max_length=20000, description="Original keyboard or voice-recognized input")
    input_method: Literal["keyboard", "voice"] = Field("keyboard", description="Input modality used")

    @field_validator("draft_response", "raw_response")
    @classmethod
    def reject_null_bytes(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and "\x00" in v:
            raise ValueError("Answer payload contains invalid null characters.")
        return v


class AnswerConfirmRequest(BaseModel):
    """Schema for explicitly confirming a student's answer draft."""
    expected_revision: int = Field(..., ge=1, description="Latest revision number reviewed by the student")


class AnswerRecordResponse(BaseModel):
    """Public representation of an answer draft and confirmation record."""
    attempt_id: str
    question_id: str
    student_id: str
    raw_response: str = ""
    draft_response: str
    confirmed_response: Optional[str] = None
    input_method: str = "keyboard"
    is_confirmed: bool = False
    confirmed_at: Optional[datetime] = None
    updated_at: datetime
    revision: int = 1

    model_config = ConfigDict(from_attributes=True)


class StudentQuestionResponse(BaseModel):
    """
    Question representation for students during examination.
    Correct answer and private instructor guidance are strictly excluded.
    """
    id: str
    exam_id: str
    question_text: str
    question_type: str
    marks: float
    order: int
    is_required: bool
    options: Optional[List[str]] = None

    model_config = ConfigDict(from_attributes=True)


class StudentExamCardResponse(BaseModel):
    """Exam overview representation for student dashboard views."""
    id: str
    title: str
    subject: str
    description: str = ""
    teacher_name: Optional[str] = None
    duration_minutes: int
    total_marks: float
    start_time: datetime
    end_time: datetime
    status: str
    questions_count: int = 0
    attempt_status: Optional[str] = None  # None, "in_progress", "submitted", "expired"
    attempt_id: Optional[str] = None
    is_available: bool = False
    is_upcoming: bool = False
    is_ongoing: bool = False
    is_completed: bool = False
    can_start: bool = False
    can_resume: bool = False

    model_config = ConfigDict(from_attributes=True)


class StudentAttemptSummaryResponse(BaseModel):
    """Overview of a single examination attempt by a student."""
    id: str
    exam_id: str
    exam_title: str
    exam_subject: str
    start_time: datetime
    deadline: datetime
    submitted_at: Optional[datetime] = None
    status: AttemptStatus
    duration_minutes: int
    total_questions: int = 0
    answered_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class ExamAttemptDetailResponse(BaseModel):
    """Comprehensive details of an active or completed attempt."""
    id: str
    exam_id: str
    student_id: str
    start_time: datetime
    deadline: datetime
    duration_minutes: int
    remaining_seconds: int
    status: AttemptStatus
    submitted_at: Optional[datetime] = None
    answers: Dict[str, AnswerRecordResponse] = {}
    exam_title: Optional[str] = None
    exam_subject: Optional[str] = None
    total_questions: int = 0
    answered_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class SubmitAttemptResponse(BaseModel):
    """Confirmation payload returned upon exam submission."""
    attempt_id: str
    exam_title: Optional[str] = None
    status: AttemptStatus
    submitted_at: datetime
    message: str
    total_questions: int
    answered_questions: int
    unanswered_questions: int = 0
    confirmed_answers: int = 0
    unconfirmed_drafts: int = 0

    model_config = ConfigDict(from_attributes=True)


class AnswerEvaluationRequest(BaseModel):
    """Teacher manual evaluation payload for a single submitted answer."""
    awarded_marks: float = Field(..., ge=0, description="Marks awarded by the teacher")
    teacher_feedback: Optional[str] = Field("", max_length=5000, description="Optional manual feedback")


class ReviewStatusUpdateRequest(BaseModel):
    """Teacher review status transition payload."""
    review_status: ReviewStatus


class TeacherSubmissionQuestionItem(BaseModel):
    """Question and student answer item in teacher submission review."""
    question_id: str
    order: int
    question_text: str
    question_type: str
    marks: float
    options: Optional[List[str]] = None
    draft_response: str = ""
    confirmed_response: Optional[str] = None
    is_confirmed: bool = False
    input_method: str = "keyboard"
    revision: int = 0
    awarded_marks: Optional[float] = None
    teacher_feedback: str = ""
    evaluated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class TeacherSubmissionSummaryResponse(BaseModel):
    """Summary row for teacher submitted exams list."""
    attempt_id: str
    exam_id: str
    exam_title: str
    exam_subject: str
    student_id: str
    student_name: str
    student_email: str
    submitted_at: Optional[datetime] = None
    status: AttemptStatus
    review_status: ReviewStatus = ReviewStatus.PENDING_REVIEW
    total_questions: int = 0
    answered_questions: int = 0
    confirmed_answers: int = 0
    unconfirmed_drafts: int = 0
    total_marks: float = 0.0
    awarded_total_marks: float = 0.0

    model_config = ConfigDict(from_attributes=True)


class TeacherSubmissionDetailResponse(BaseModel):
    """Detailed submission view for manual teacher evaluation."""
    attempt_id: str
    exam_id: str
    exam_title: str
    exam_subject: str
    student_id: str
    student_name: str
    student_email: str
    submitted_at: Optional[datetime] = None
    status: AttemptStatus
    review_status: ReviewStatus = ReviewStatus.PENDING_REVIEW
    total_marks: float = 0.0
    awarded_total_marks: float = 0.0
    questions: List[TeacherSubmissionQuestionItem] = []

    model_config = ConfigDict(from_attributes=True)
