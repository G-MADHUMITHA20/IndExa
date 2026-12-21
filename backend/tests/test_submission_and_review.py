from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.database.mongodb import get_database
from app.main import app


@pytest.fixture(autouse=True)
async def setup_test_database():
    """Override conftest MongoDB setup so submission/review tests run without a live MongoDB daemon."""
    yield


class _InMemoryCursor:
    def __init__(self, items):
        self._items = list(items)

    def sort(self, field, direction=-1):
        self._items.sort(key=lambda d: d.get(field) or 0, reverse=(direction == -1))
        return self

    def skip(self, n):
        self._items = self._items[n:]
        return self

    def limit(self, n):
        self._items = self._items[:n]
        return self

    async def to_list(self, length=1000):
        return self._items[:length]


class _InMemoryCollection:
    def __init__(self, docs=None):
        self.docs = docs or {}

    def _matches(self, doc, query):
        for k, v in query.items():
            if isinstance(v, dict) and "$in" in v:
                if doc.get(k) not in v["$in"]:
                    return False
            elif doc.get(k) != v:
                return False
        return True

    async def find_one(self, query):
        if "_id" in query and not isinstance(query["_id"], dict):
            doc = self.docs.get(str(query["_id"]))
            if not doc:
                return None
            return doc if self._matches(doc, query) else None
        for doc in self.docs.values():
            if self._matches(doc, query):
                return doc
        return None

    def find(self, query):
        matched = [d for d in self.docs.values() if self._matches(d, query)]
        return _InMemoryCursor(matched)

    async def update_one(self, filter_q, update_q):
        oid = str(filter_q["_id"])
        doc = self.docs.get(oid)
        if not doc or not self._matches(doc, filter_q):
            return SimpleNamespace(modified_count=0)
        if "$set" in update_q:
            for key, val in update_q["$set"].items():
                if key.startswith("answers."):
                    _, qid = key.split(".", 1)
                    doc.setdefault("answers", {})[qid] = val
                else:
                    doc[key] = val
        return SimpleNamespace(modified_count=1)

    async def count_documents(self, query):
        return sum(1 for d in self.docs.values() if self._matches(d, query))


class _InMemoryDB:
    def __init__(self, users=None, exams=None, questions=None, attempts=None):
        self.users = _InMemoryCollection(users)
        self.exams = _InMemoryCollection(exams)
        self.questions = _InMemoryCollection(questions)
        self.exam_attempts = _InMemoryCollection(attempts)


def _build_fixture_db():
    student_id = ObjectId()
    teacher_a_id = ObjectId()
    teacher_b_id = ObjectId()
    exam_a_id = ObjectId()
    exam_b_id = ObjectId()
    q1_id = ObjectId()
    q2_math_id = ObjectId()
    q3_unanswered_id = ObjectId()
    attempt_active_id = ObjectId()
    attempt_expired_id = ObjectId()
    attempt_other_teacher_id = ObjectId()

    now = datetime.now(timezone.utc)
    db = _InMemoryDB(
        users={
            str(student_id): {"_id": student_id, "role": "student", "is_active": True, "name": "Alice Student", "email": "alice@test.edu"},
            str(teacher_a_id): {"_id": teacher_a_id, "role": "teacher", "is_active": True, "name": "Prof. A"},
            str(teacher_b_id): {"_id": teacher_b_id, "role": "teacher", "is_active": True, "name": "Prof. B"},
        },
        exams={
            str(exam_a_id): {
                "_id": exam_a_id,
                "teacher_id": str(teacher_a_id),
                "title": "Calculus & Accessibility",
                "subject": "Mathematics",
                "total_marks": 20.0,
            },
            str(exam_b_id): {
                "_id": exam_b_id,
                "teacher_id": str(teacher_b_id),
                "title": "Physics Final",
                "subject": "Physics",
                "total_marks": 10.0,
            },
        },
        questions={
            str(q1_id): {
                "_id": q1_id,
                "exam_id": str(exam_a_id),
                "order": 1,
                "question_text": "Define continuity.",
                "question_type": "short_answer",
                "marks": 5.0,
            },
            str(q2_math_id): {
                "_id": q2_math_id,
                "exam_id": str(exam_a_id),
                "order": 2,
                "question_text": "Evaluate $\\int_0^1 x^2\\,dx$.",
                "question_type": "mathematical",
                "marks": 10.0,
            },
            str(q3_unanswered_id): {
                "_id": q3_unanswered_id,
                "exam_id": str(exam_a_id),
                "order": 3,
                "question_text": "Optional bonus question.",
                "question_type": "short_answer",
                "marks": 5.0,
            },
        },
        attempts={
            str(attempt_active_id): {
                "_id": attempt_active_id,
                "exam_id": str(exam_a_id),
                "student_id": str(student_id),
                "student_name": "Alice Student",
                "student_email": "alice@test.edu",
                "start_time": now - timedelta(minutes=15),
                "duration_minutes": 60,
                "deadline": now + timedelta(minutes=45),
                "status": "in_progress",
                "answers": {
                    str(q1_id): {
                        "draft_response": "Limit equals function value.",
                        "confirmed_response": "Limit equals function value.",
                        "is_confirmed": True,
                        "input_method": "keyboard",
                        "revision": 1,
                    },
                    str(q2_math_id): {
                        "draft_response": r"\frac{1}{3}",
                        "confirmed_response": None,
                        "is_confirmed": False,
                        "input_method": "keyboard",
                        "revision": 1,
                    },
                },
            },
            str(attempt_expired_id): {
                "_id": attempt_expired_id,
                "exam_id": str(exam_a_id),
                "student_id": str(student_id),
                "start_time": now - timedelta(minutes=80),
                "duration_minutes": 60,
                "deadline": now - timedelta(minutes=5),
                "status": "in_progress",
                "answers": {},
            },
            str(attempt_other_teacher_id): {
                "_id": attempt_other_teacher_id,
                "exam_id": str(exam_b_id),
                "student_id": str(student_id),
                "student_name": "Alice Student",
                "student_email": "alice@test.edu",
                "start_time": now - timedelta(minutes=30),
                "duration_minutes": 60,
                "deadline": now + timedelta(minutes=30),
                "status": "submitted",
                "submitted_at": now - timedelta(minutes=2),
                "review_status": "pending_review",
                "answers": {},
            },
        },
    )
    return {
        "db": db,
        "student_id": student_id,
        "teacher_a_id": teacher_a_id,
        "teacher_b_id": teacher_b_id,
        "q1_id": q1_id,
        "q2_math_id": q2_math_id,
        "attempt_active_id": attempt_active_id,
        "attempt_expired_id": attempt_expired_id,
        "attempt_other_teacher_id": attempt_other_teacher_id,
    }


def test_submission_counts_preserve_confirmed_vs_unconfirmed_and_lock_attempt():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]
    student_token = create_access_token(str(ctx["student_id"]), "student")
    headers = {"Authorization": f"Bearer {student_token}"}

    try:
        with TestClient(app) as client:
            # Expired attempt cannot be submitted
            res_exp = client.post(
                f"/student/attempts/{ctx['attempt_expired_id']}/submit",
                headers=headers,
            )
            assert res_exp.status_code == 400

            # Valid submission calculates accurate backend counts
            res_sub = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/submit",
                headers=headers,
            )
            assert res_sub.status_code == 200
            data = res_sub.json()
            assert data["status"] == "submitted"
            assert data["exam_title"] == "Calculus & Accessibility"
            assert data["total_questions"] == 3
            assert data["answered_questions"] == 2
            assert data["unanswered_questions"] == 1
            assert data["confirmed_answers"] == 1
            assert data["unconfirmed_drafts"] == 1

            # Duplicate submission is rejected
            res_dup = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/submit",
                headers=headers,
            )
            assert res_dup.status_code == 400

            # Editing or confirming after submission is blocked
            res_edit = client.put(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q1_id']}",
                json={"draft_response": "Tampered"},
                headers=headers,
            )
            assert res_edit.status_code == 400

            res_conf = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/answers/{ctx['q2_math_id']}/confirm",
                json={"expected_revision": 1},
                headers=headers,
            )
            assert res_conf.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_teacher_submissions_ownership_manual_evaluation_and_math_preservation():
    ctx = _build_fixture_db()
    app.dependency_overrides[get_database] = lambda: ctx["db"]

    student_token = create_access_token(str(ctx["student_id"]), "student")
    teacher_a_token = create_access_token(str(ctx["teacher_a_id"]), "teacher")
    teacher_b_token = create_access_token(str(ctx["teacher_b_id"]), "teacher")

    try:
        with TestClient(app) as client:
            # Submit attempt_active first
            res_sub = client.post(
                f"/student/attempts/{ctx['attempt_active_id']}/submit",
                headers={"Authorization": f"Bearer {student_token}"},
            )
            assert res_sub.status_code == 200

            # Student cannot access teacher submissions
            res_stu = client.get(
                "/teacher/submissions",
                headers={"Authorization": f"Bearer {student_token}"},
            )
            assert res_stu.status_code == 403

            # Teacher A sees only Teacher A's submitted attempt
            res_list_a = client.get(
                "/teacher/submissions",
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_list_a.status_code == 200
            subs_a = res_list_a.json()
            assert len(subs_a) == 1
            assert subs_a[0]["attempt_id"] == str(ctx["attempt_active_id"])
            assert subs_a[0]["confirmed_answers"] == 1
            assert subs_a[0]["unconfirmed_drafts"] == 1

            # Teacher B cannot access Teacher A's submission
            res_forbidden = client.get(
                f"/teacher/submissions/{ctx['attempt_active_id']}",
                headers={"Authorization": f"Bearer {teacher_b_token}"},
            )
            assert res_forbidden.status_code == 403

            # Teacher A opens detail and sees exact math draft + confirmed distinction
            res_detail = client.get(
                f"/teacher/submissions/{ctx['attempt_active_id']}",
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_detail.status_code == 200
            detail = res_detail.json()
            assert len(detail["questions"]) == 3
            assert detail["questions"][0]["is_confirmed"] is True
            assert detail["questions"][1]["is_confirmed"] is False
            assert detail["questions"][1]["draft_response"] == r"\frac{1}{3}"

            # Marks validation: negative rejected (422), exceeding max_marks rejected (400)
            res_neg = client.put(
                f"/teacher/submissions/{ctx['attempt_active_id']}/answers/{ctx['q2_math_id']}/evaluation",
                json={"awarded_marks": -1, "teacher_feedback": "Invalid"},
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_neg.status_code == 422

            res_over = client.put(
                f"/teacher/submissions/{ctx['attempt_active_id']}/answers/{ctx['q2_math_id']}/evaluation",
                json={"awarded_marks": 15, "teacher_feedback": "Too high"},
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_over.status_code == 400

            # Valid manual evaluation persists marks and feedback
            res_eval = client.put(
                f"/teacher/submissions/{ctx['attempt_active_id']}/answers/{ctx['q2_math_id']}/evaluation",
                json={"awarded_marks": 9.5, "teacher_feedback": "Correct integral."},
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_eval.status_code == 200
            assert res_eval.json()["awarded_marks"] == 9.5
            assert res_eval.json()["teacher_feedback"] == "Correct integral."

            # Update review status to reviewed and verify persistence on refresh
            res_status = client.put(
                f"/teacher/submissions/{ctx['attempt_active_id']}/review-status",
                json={"review_status": "reviewed"},
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_status.status_code == 200
            assert res_status.json()["review_status"] == "reviewed"

            res_refresh = client.get(
                f"/teacher/submissions/{ctx['attempt_active_id']}",
                headers={"Authorization": f"Bearer {teacher_a_token}"},
            )
            assert res_refresh.status_code == 200
            assert res_refresh.json()["review_status"] == "reviewed"
            assert res_refresh.json()["awarded_total_marks"] == 9.5
    finally:
        app.dependency_overrides.clear()
