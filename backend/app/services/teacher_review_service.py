import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.attempt import AttemptStatus, ReviewStatus
from app.schemas.attempt import (
    TeacherSubmissionDetailResponse,
    TeacherSubmissionQuestionItem,
    TeacherSubmissionSummaryResponse,
)
from app.services.student_service import parse_object_id

logger = logging.getLogger("indexa.teacher_review_service")


async def _verify_teacher_submission_access(
    db: AsyncIOMotorDatabase,
    attempt_id: str,
    teacher_id: str,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Verify attempt exists, is submitted, and belongs to an exam owned by teacher_id.
    """
    attempt_oid = parse_object_id(attempt_id, "Submission")
    attempt = await db.exam_attempts.find_one({"_id": attempt_oid})
    if not attempt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found.",
        )

    exam_oid = parse_object_id(attempt["exam_id"], "Exam")
    exam = await db.exams.find_one({"_id": exam_oid})
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated exam not found.",
        )

    if str(exam.get("teacher_id")) != str(teacher_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You can only review submissions for exams you own.",
        )

    if attempt.get("status") != AttemptStatus.SUBMITTED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This attempt has not been submitted yet and cannot be reviewed.",
        )

    return attempt, exam


def _compute_submission_counts(
    attempt: Dict[str, Any],
    total_questions: int,
) -> Tuple[int, int, int, float]:
    raw_answers = attempt.get("answers", {})
    answered_entries = [
        v for v in raw_answers.values()
        if isinstance(v, dict) and str(v.get("draft_response", "")).strip()
    ]
    answered_count = len(answered_entries)
    confirmed_count = len([v for v in answered_entries if v.get("is_confirmed") is True])
    unconfirmed_count = answered_count - confirmed_count

    awarded_total = 0.0
    for ans in raw_answers.values():
        if isinstance(ans, dict) and ans.get("awarded_marks") is not None:
            awarded_total += float(ans["awarded_marks"])

    return answered_count, confirmed_count, unconfirmed_count, awarded_total


async def list_teacher_submissions(
    db: AsyncIOMotorDatabase,
    teacher_id: str,
    exam_id: Optional[str] = None,
    review_status: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> List[TeacherSubmissionSummaryResponse]:
    """
    List submitted attempts belonging strictly to exams owned by the authenticated teacher.
    Supports filtering by exam_id and review_status with pagination.
    """
    exam_query: Dict[str, Any] = {"teacher_id": str(teacher_id)}
    if exam_id:
        exam_oid = parse_object_id(exam_id, "Exam")
        exam_query["_id"] = exam_oid

    exams = await db.exams.find(exam_query).to_list(length=500)
    if not exams:
        return []

    exams_by_id = {str(e["_id"]): e for e in exams}
    owned_exam_ids = list(exams_by_id.keys())

    attempt_query: Dict[str, Any] = {
        "exam_id": {"$in": owned_exam_ids},
        "status": AttemptStatus.SUBMITTED.value,
    }
    if review_status:
        attempt_query["review_status"] = review_status

    safe_page = max(1, page)
    safe_limit = max(1, min(100, limit))
    skip = (safe_page - 1) * safe_limit

    cursor = (
        db.exam_attempts.find(attempt_query)
        .sort("submitted_at", -1)
        .skip(skip)
        .limit(safe_limit)
    )
    attempts = await cursor.to_list(length=safe_limit)

    summaries: List[TeacherSubmissionSummaryResponse] = []
    q_count_cache: Dict[str, int] = {}

    for att in attempts:
        eid = str(att["exam_id"])
        exam = exams_by_id.get(eid, {})
        if eid not in q_count_cache:
            q_count_cache[eid] = await db.questions.count_documents({"exam_id": eid})

        total_q = q_count_cache[eid]
        answered_c, confirmed_c, unconfirmed_c, awarded_total = _compute_submission_counts(att, total_q)

        summaries.append(
            TeacherSubmissionSummaryResponse(
                attempt_id=str(att["_id"]),
                exam_id=eid,
                exam_title=exam.get("title", "Examination"),
                exam_subject=exam.get("subject", ""),
                student_id=str(att["student_id"]),
                student_name=att.get("student_name", "Student"),
                student_email=att.get("student_email", ""),
                submitted_at=att.get("submitted_at"),
                status=AttemptStatus(att.get("status", AttemptStatus.SUBMITTED.value)),
                review_status=ReviewStatus(att.get("review_status", ReviewStatus.PENDING_REVIEW.value)),
                total_questions=total_q,
                answered_questions=answered_c,
                confirmed_answers=confirmed_c,
                unconfirmed_drafts=unconfirmed_c,
                total_marks=float(exam.get("total_marks", 0.0)),
                awarded_total_marks=awarded_total,
            )
        )

    return summaries


async def get_teacher_submission_detail(
    db: AsyncIOMotorDatabase,
    attempt_id: str,
    teacher_id: str,
) -> TeacherSubmissionDetailResponse:
    """
    Retrieve a single submitted attempt with all questions in original order
    and each answer's draft/confirmed state and manual evaluation fields.
    """
    attempt, exam = await _verify_teacher_submission_access(db, attempt_id, teacher_id)
    eid = str(exam["_id"])

    questions = await db.questions.find({"exam_id": eid}).sort("order", 1).to_list(length=1000)
    raw_answers = attempt.get("answers", {})

    items: List[TeacherSubmissionQuestionItem] = []
    awarded_total = 0.0

    for q in questions:
        qid = str(q["_id"])
        ans = raw_answers.get(qid) or {}
        awarded = ans.get("awarded_marks")
        if awarded is not None:
            awarded_total += float(awarded)

        items.append(
            TeacherSubmissionQuestionItem(
                question_id=qid,
                order=int(q.get("order", 1)),
                question_text=q.get("question_text", ""),
                question_type=q.get("question_type", "short_answer"),
                marks=float(q.get("marks", 0.0)),
                options=q.get("options"),
                draft_response=ans.get("draft_response", ""),
                confirmed_response=ans.get("confirmed_response"),
                is_confirmed=bool(ans.get("is_confirmed", False)),
                input_method=ans.get("input_method", "keyboard"),
                revision=int(ans.get("revision", 0)),
                awarded_marks=float(awarded) if awarded is not None else None,
                teacher_feedback=ans.get("teacher_feedback", ""),
                evaluated_at=ans.get("evaluated_at"),
            )
        )

    return TeacherSubmissionDetailResponse(
        attempt_id=str(attempt["_id"]),
        exam_id=eid,
        exam_title=exam.get("title", "Examination"),
        exam_subject=exam.get("subject", ""),
        student_id=str(attempt["student_id"]),
        student_name=attempt.get("student_name", "Student"),
        student_email=attempt.get("student_email", ""),
        submitted_at=attempt.get("submitted_at"),
        status=AttemptStatus(attempt.get("status", AttemptStatus.SUBMITTED.value)),
        review_status=ReviewStatus(attempt.get("review_status", ReviewStatus.PENDING_REVIEW.value)),
        total_marks=float(exam.get("total_marks", 0.0)),
        awarded_total_marks=awarded_total,
        questions=items,
    )


async def evaluate_submission_answer(
    db: AsyncIOMotorDatabase,
    attempt_id: str,
    question_id: str,
    teacher_id: str,
    awarded_marks: float,
    teacher_feedback: str = "",
) -> TeacherSubmissionQuestionItem:
    """
    Manually save marks and feedback for a submitted question.
    Validates 0 <= awarded_marks <= question.marks. Never auto-grades.
    """
    attempt, exam = await _verify_teacher_submission_access(db, attempt_id, teacher_id)
    eid = str(exam["_id"])

    q_oid = parse_object_id(question_id, "Question")
    question = await db.questions.find_one({"_id": q_oid, "exam_id": eid})
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found in this exam.",
        )

    max_marks = float(question.get("marks", 0.0))
    if awarded_marks < 0 or awarded_marks > max_marks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Awarded marks must be between 0 and {max_marks}.",
        )

    now = datetime.now(timezone.utc)
    existing_ans = dict(attempt.get("answers", {}).get(str(question_id)) or {
        "attempt_id": str(attempt["_id"]),
        "question_id": str(question_id),
        "student_id": str(attempt["student_id"]),
        "raw_response": "",
        "draft_response": "",
        "confirmed_response": None,
        "input_method": "keyboard",
        "is_confirmed": False,
        "revision": 0,
    })

    existing_ans["awarded_marks"] = float(awarded_marks)
    existing_ans["teacher_feedback"] = (teacher_feedback or "").strip()
    existing_ans["evaluated_at"] = now
    existing_ans["evaluated_by"] = str(teacher_id)

    update_fields: Dict[str, Any] = {
        f"answers.{question_id}": existing_ans,
        "updated_at": now,
    }
    if attempt.get("review_status", ReviewStatus.PENDING_REVIEW.value) == ReviewStatus.PENDING_REVIEW.value:
        update_fields["review_status"] = ReviewStatus.IN_REVIEW.value

    await db.exam_attempts.update_one(
        {"_id": attempt["_id"]},
        {"$set": update_fields},
    )

    return TeacherSubmissionQuestionItem(
        question_id=str(question["_id"]),
        order=int(question.get("order", 1)),
        question_text=question.get("question_text", ""),
        question_type=question.get("question_type", "short_answer"),
        marks=max_marks,
        options=question.get("options"),
        draft_response=existing_ans.get("draft_response", ""),
        confirmed_response=existing_ans.get("confirmed_response"),
        is_confirmed=bool(existing_ans.get("is_confirmed", False)),
        input_method=existing_ans.get("input_method", "keyboard"),
        revision=int(existing_ans.get("revision", 0)),
        awarded_marks=existing_ans["awarded_marks"],
        teacher_feedback=existing_ans["teacher_feedback"],
        evaluated_at=now,
    )


async def update_submission_review_status(
    db: AsyncIOMotorDatabase,
    attempt_id: str,
    teacher_id: str,
    review_status: ReviewStatus,
) -> TeacherSubmissionSummaryResponse:
    """Update overall review status (pending_review, in_review, reviewed) for a submitted attempt."""
    attempt, exam = await _verify_teacher_submission_access(db, attempt_id, teacher_id)
    now = datetime.now(timezone.utc)

    update_fields: Dict[str, Any] = {
        "review_status": review_status.value,
        "updated_at": now,
    }
    if review_status == ReviewStatus.REVIEWED:
        update_fields["reviewed_at"] = now

    await db.exam_attempts.update_one(
        {"_id": attempt["_id"]},
        {"$set": update_fields},
    )

    eid = str(exam["_id"])
    total_q = await db.questions.count_documents({"exam_id": eid})
    answered_c, confirmed_c, unconfirmed_c, awarded_total = _compute_submission_counts(attempt, total_q)

    return TeacherSubmissionSummaryResponse(
        attempt_id=str(attempt["_id"]),
        exam_id=eid,
        exam_title=exam.get("title", "Examination"),
        exam_subject=exam.get("subject", ""),
        student_id=str(attempt["student_id"]),
        student_name=attempt.get("student_name", "Student"),
        student_email=attempt.get("student_email", ""),
        submitted_at=attempt.get("submitted_at"),
        status=AttemptStatus(attempt.get("status", AttemptStatus.SUBMITTED.value)),
        review_status=review_status,
        total_questions=total_q,
        answered_questions=answered_c,
        confirmed_answers=confirmed_c,
        unconfirmed_drafts=unconfirmed_c,
        total_marks=float(exam.get("total_marks", 0.0)),
        awarded_total_marks=awarded_total,
    )
