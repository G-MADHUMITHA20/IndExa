from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.database.mongodb import get_database
from app.main import app


@pytest.fixture(autouse=True)
async def setup_test_database():
    """Override conftest MongoDB setup so the E2E integration test runs without a live MongoDB daemon."""
    yield


class _InMemoryCursor:
    def __init__(self, items):
        self._items = list(items)

    def sort(self, field, direction=1):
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
            if k == "$or":
                if not any(self._matches(doc, sub) for sub in v):
                    return False
            elif isinstance(v, dict):
                if "$in" in v:
                    if doc.get(k) not in v["$in"]:
                        return False
                elif "$regex" in v:
                    import re
                    flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                    if not re.search(v["$regex"], str(doc.get(k, "")), flags):
                        return False
                else:
                    if doc.get(k) != v:
                        return False
            else:
                if doc.get(k) != v:
                    return False
        return True

    async def insert_one(self, doc):
        new_doc = dict(doc)
        oid = new_doc.get("_id") or ObjectId()
        new_doc["_id"] = oid
        self.docs[str(oid)] = new_doc
        return SimpleNamespace(inserted_id=oid)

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

    def find(self, query=None):
        q = query or {}
        matched = [d for d in self.docs.values() if self._matches(d, q)]
        return _InMemoryCursor(matched)

    async def update_one(self, filter_q, update_q):
        doc = await self.find_one(filter_q)
        if not doc:
            return SimpleNamespace(modified_count=0)
        if "$set" in update_q:
            for key, val in update_q["$set"].items():
                if key.startswith("answers."):
                    _, qid = key.split(".", 1)
                    doc.setdefault("answers", {})[qid] = val
                else:
                    doc[key] = val
        return SimpleNamespace(modified_count=1)

    async def delete_one(self, filter_q):
        doc = await self.find_one(filter_q)
        if not doc:
            return SimpleNamespace(deleted_count=0)
        self.docs.pop(str(doc["_id"]), None)
        return SimpleNamespace(deleted_count=1)

    async def delete_many(self, filter_q):
        to_del = [str(d["_id"]) for d in self.docs.values() if self._matches(d, filter_q)]
        for k in to_del:
            self.docs.pop(k, None)
        return SimpleNamespace(deleted_count=len(to_del))

    async def count_documents(self, query):
        return sum(1 for d in self.docs.values() if self._matches(d, query))


class _InMemoryDB:
    def __init__(self, users=None):
        self.users = _InMemoryCollection(users)
        self.exams = _InMemoryCollection()
        self.questions = _InMemoryCollection()
        self.exam_attempts = _InMemoryCollection()
        self.student_preferences = _InMemoryCollection()


def test_full_end_to_end_teacher_and_student_workflow():
    teacher_id = ObjectId()
    fake_db = _InMemoryDB(
        users={
            str(teacher_id): {
                "_id": teacher_id,
                "name": "Prof. Ada",
                "email": "ada@indexa.edu",
                "hashed_password": hash_password("TeacherPass123!"),
                "role": "teacher",
                "is_active": True,
                "created_at": datetime.now(timezone.utc),
            }
        }
    )

    app.dependency_overrides[get_database] = lambda: fake_db
    try:
        with TestClient(app) as client:
            # 1. Student Registration & Login + Invalid Credentials check
            res_reg = client.post(
                "/auth/register",
                json={
                    "name": "Sam Student",
                    "email": "sam@indexa.edu",
                    "password": "StudentPass123!",
                },
            )
            assert res_reg.status_code == 201

            res_bad_login = client.post(
                "/auth/login",
                json={"email": "sam@indexa.edu", "password": "WrongPassword!"},
            )
            assert res_bad_login.status_code == 401

            res_stu_login = client.post(
                "/auth/login",
                json={"email": "sam@indexa.edu", "password": "StudentPass123!"},
            )
            assert res_stu_login.status_code == 200
            stu_headers = {"Authorization": f"Bearer {res_stu_login.json()['access_token']}"}

            # Student cannot access teacher endpoints
            assert client.get("/exams", headers=stu_headers).status_code == 403
            assert client.get("/teacher/submissions", headers=stu_headers).status_code == 403

            # 2. Teacher Login, Create Exam, Add Questions (MCQ + Short + Math), Publish
            res_t_login = client.post(
                "/auth/login",
                json={"email": "ada@indexa.edu", "password": "TeacherPass123!"},
            )
            assert res_t_login.status_code == 200
            t_headers = {"Authorization": f"Bearer {res_t_login.json()['access_token']}"}

            now = datetime.now(timezone.utc)
            res_exam = client.post(
                "/exams",
                json={
                    "title": "Integrated Accessibility Exam",
                    "subject": "Mathematics",
                    "description": "End-to-end verification exam",
                    "duration_minutes": 60,
                    "total_marks": 15,
                    "start_time": (now - timedelta(minutes=10)).isoformat(),
                    "end_time": (now + timedelta(hours=2)).isoformat(),
                },
                headers=t_headers,
            )
            assert res_exam.status_code == 201
            exam_id = res_exam.json()["id"]

            q_mcq = client.post(
                f"/exams/{exam_id}/questions",
                json={
                    "question_text": "Which standard defines web accessibility?",
                    "question_type": "mcq",
                    "marks": 5,
                    "options": ["WCAG 2.1", "HTTP/3"],
                    "correct_answer": "WCAG 2.1",
                },
                headers=t_headers,
            ).json()

            q_voice = client.post(
                f"/exams/{exam_id}/questions",
                json={
                    "question_text": "Explain screen reader support.",
                    "question_type": "short_answer",
                    "marks": 5,
                },
                headers=t_headers,
            ).json()

            q_math = client.post(
                f"/exams/{exam_id}/questions",
                json={
                    "question_text": "Evaluate $\\int_0^1 x^2\\,dx$.",
                    "question_type": "mathematical",
                    "marks": 5,
                },
                headers=t_headers,
            ).json()

            res_pub = client.post(f"/exams/{exam_id}/publish", headers=t_headers)
            assert res_pub.status_code == 200
            assert res_pub.json()["status"] == "published"

            # 3. Student Views Published Exam, Starts Attempt, Answers, Confirms, Edits, Submits
            res_avail = client.get("/student/exams", headers=stu_headers)
            assert res_avail.status_code == 200
            assert any(e["id"] == exam_id for e in res_avail.json())

            res_start = client.post(f"/student/exams/{exam_id}/start", headers=stu_headers)
            assert res_start.status_code == 200
            attempt_id = res_start.json()["id"]

            # Answer MCQ & confirm
            client.put(
                f"/student/attempts/{attempt_id}/answers/{q_mcq['id']}",
                json={"draft_response": "WCAG 2.1", "input_method": "keyboard"},
                headers=stu_headers,
            )
            res_c_mcq = client.post(
                f"/student/attempts/{attempt_id}/answers/{q_mcq['id']}/confirm",
                json={"expected_revision": 1},
                headers=stu_headers,
            )
            assert res_c_mcq.status_code == 200
            assert res_c_mcq.json()["is_confirmed"] is True

            # Answer Voice (kept as unconfirmed draft)
            res_v = client.put(
                f"/student/attempts/{attempt_id}/answers/{q_voice['id']}",
                json={
                    "draft_response": "ARIA live regions announce updates.",
                    "input_method": "voice",
                },
                headers=stu_headers,
            )
            assert res_v.status_code == 200
            assert res_v.json()["is_confirmed"] is False

            # Answer Math, confirm, then edit (must invalidate confirmation)
            client.put(
                f"/student/attempts/{attempt_id}/answers/{q_math['id']}",
                json={"draft_response": r"\frac{1}{2}", "input_method": "keyboard"},
                headers=stu_headers,
            )
            client.post(
                f"/student/attempts/{attempt_id}/answers/{q_math['id']}/confirm",
                json={"expected_revision": 1},
                headers=stu_headers,
            )
            res_m_edit = client.put(
                f"/student/attempts/{attempt_id}/answers/{q_math['id']}",
                json={"draft_response": r"\frac{1}{3}", "input_method": "keyboard"},
                headers=stu_headers,
            )
            assert res_m_edit.json()["is_confirmed"] is False
            assert res_m_edit.json()["revision"] == 2

            res_c_math = client.post(
                f"/student/attempts/{attempt_id}/answers/{q_math['id']}/confirm",
                json={"expected_revision": 2},
                headers=stu_headers,
            )
            assert res_c_math.status_code == 200
            assert res_c_math.json()["confirmed_response"] == r"\frac{1}{3}"

            # Submit Exam
            res_sub = client.post(f"/student/attempts/{attempt_id}/submit", headers=stu_headers)
            assert res_sub.status_code == 200
            sub_data = res_sub.json()
            assert sub_data["confirmed_answers"] == 2
            assert sub_data["unconfirmed_drafts"] == 1
            assert sub_data["unanswered_questions"] == 0

            # Post-submission edit is blocked
            assert (
                client.put(
                    f"/student/attempts/{attempt_id}/answers/{q_voice['id']}",
                    json={"draft_response": "Blocked"},
                    headers=stu_headers,
                ).status_code
                == 400
            )

            # 4. Teacher Views Submission, Evaluates Manually, Updates Review Status
            res_subs = client.get("/teacher/submissions", headers=t_headers)
            assert res_subs.status_code == 200
            assert len(res_subs.json()) == 1

            res_eval = client.put(
                f"/teacher/submissions/{attempt_id}/answers/{q_math['id']}/evaluation",
                json={"awarded_marks": 5.0, "teacher_feedback": "Exact integral."},
                headers=t_headers,
            )
            assert res_eval.status_code == 200
            assert res_eval.json()["awarded_marks"] == 5.0

            res_rev = client.put(
                f"/teacher/submissions/{attempt_id}/review-status",
                json={"review_status": "reviewed"},
                headers=t_headers,
            )
            assert res_rev.status_code == 200
            assert res_rev.json()["review_status"] == "reviewed"
    finally:
        app.dependency_overrides.clear()
