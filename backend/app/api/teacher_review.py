from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import require_role
from app.database.mongodb import get_database
from app.schemas.attempt import (
    AnswerEvaluationRequest,
    ReviewStatusUpdateRequest,
    TeacherSubmissionDetailResponse,
    TeacherSubmissionQuestionItem,
    TeacherSubmissionSummaryResponse,
)
from app.services.teacher_review_service import (
    evaluate_submission_answer,
    get_teacher_submission_detail,
    list_teacher_submissions,
    update_submission_review_status,
)

router = APIRouter()


@router.get(
    "",
    response_model=List[TeacherSubmissionSummaryResponse],
    status_code=status.HTTP_200_OK,
    summary="List submitted attempts for teacher's exams",
)
async def api_list_teacher_submissions(
    exam_id: Optional[str] = Query(None, description="Filter by exam ID"),
    review_status: Optional[str] = Query(None, description="Filter by review status"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    current_teacher: Dict[str, Any] = Depends(require_role("teacher")),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    teacher_id = str(current_teacher["_id"])
    return await list_teacher_submissions(
        db,
        teacher_id,
        exam_id=exam_id,
        review_status=review_status,
        page=page,
        limit=limit,
    )


@router.get(
    "/{attempt_id}",
    response_model=TeacherSubmissionDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve an individual student submission for manual review",
)
async def api_get_teacher_submission(
    attempt_id: str,
    current_teacher: Dict[str, Any] = Depends(require_role("teacher")),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    teacher_id = str(current_teacher["_id"])
    return await get_teacher_submission_detail(db, attempt_id, teacher_id)


@router.put(
    "/{attempt_id}/answers/{question_id}/evaluation",
    response_model=TeacherSubmissionQuestionItem,
    status_code=status.HTTP_200_OK,
    summary="Save manual marks and feedback for an individual answer",
)
async def api_evaluate_submission_answer(
    attempt_id: str,
    question_id: str,
    eval_in: AnswerEvaluationRequest,
    current_teacher: Dict[str, Any] = Depends(require_role("teacher")),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    teacher_id = str(current_teacher["_id"])
    return await evaluate_submission_answer(
        db,
        attempt_id,
        question_id,
        teacher_id,
        eval_in.awarded_marks,
        eval_in.teacher_feedback or "",
    )


@router.put(
    "/{attempt_id}/review-status",
    response_model=TeacherSubmissionSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Update overall review status for a submission",
)
async def api_update_review_status(
    attempt_id: str,
    status_in: ReviewStatusUpdateRequest,
    current_teacher: Dict[str, Any] = Depends(require_role("teacher")),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    teacher_id = str(current_teacher["_id"])
    return await update_submission_review_status(
        db,
        attempt_id,
        teacher_id,
        status_in.review_status,
    )
