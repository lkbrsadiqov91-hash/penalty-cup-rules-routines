import random
from typing import Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.answer_matcher import check_answer, display_expected_answer
from app.config import BASE_DIR
from app.db import (
    AlreadyShotTodayError,
    AuthError,
    BaseStore,
    DuplicateError,
    NotFoundError,
    compute_accuracy,
    create_store,
    get_today_context,
)


store: BaseStore = create_store()

app = FastAPI(title="Class Quest: Rules & Routines Arena API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _extract_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return authorization.strip()


def get_optional_session(authorization: Optional[str] = Header(default=None)) -> Optional[dict]:
    token = _extract_token(authorization)
    if not token:
        return None
    return store.get_session(token)


def require_teacher_session(authorization: Optional[str] = Header(default=None)) -> dict:
    sess = get_optional_session(authorization)
    if not sess or sess["role"] != "teacher":
        raise HTTPException(status_code=401, detail="Teacher login required")
    return sess


def require_student_session(authorization: Optional[str] = Header(default=None)) -> dict:
    sess = get_optional_session(authorization)
    if not sess or sess["role"] != "student":
        raise HTTPException(status_code=401, detail="Student login required")
    return sess


# --- Pydantic Models ---
class TeacherRegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    display_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=4, max_length=80)


class TeacherLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=1, max_length=80)


class StudentLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=1, max_length=80)


class NoiseThresholdIn(BaseModel):
    noise_threshold: int = Field(ge=0, le=100)


class StudentCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    username: Optional[str] = Field(default=None, max_length=40)
    pin_code: Optional[str] = Field(default=None, max_length=40)


class StudentBulkIn(BaseModel):
    names: List[str] = Field(min_length=1)


class StudentUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    username: Optional[str] = Field(default=None, max_length=40)
    pin_code: Optional[str] = Field(default=None, max_length=40)
    reset_pin: bool = False


class I18nText(BaseModel):
    en: str = ""
    az: str = ""
    tr: str = ""


class I18nOptions(BaseModel):
    en: List[str] = Field(default_factory=list)
    az: List[str] = Field(default_factory=list)
    tr: List[str] = Field(default_factory=list)


class QuestionIn(BaseModel):
    format: Literal["typed", "mcq", "tf"]
    topic_i18n: I18nText
    prompt_i18n: I18nText
    options_i18n: I18nOptions = Field(default_factory=I18nOptions)
    correct_answer_i18n: I18nText
    explanation_i18n: I18nText = Field(default_factory=I18nText)


FOCUS_ZONES = ("kindness", "listening", "prepared", "respect", "teamwork")


class DailyShotAttemptIn(BaseModel):
    question_id: str = Field(min_length=1)
    submitted_answer: str = Field(default="", max_length=240)
    lang: Literal["en", "az", "tr"] = "en"
    focus_zone: str = Field(default="prepared", max_length=24)


class ShotCheckIn(BaseModel):
    question_id: str = Field(min_length=1)
    submitted_answer: str = Field(default="", max_length=240)
    lang: Literal["en", "az", "tr"] = "en"


class ShowcaseShotIn(BaseModel):
    student_id: str = Field(min_length=1)
    question_id: str = Field(min_length=1)
    submitted_answer: str = Field(default="", max_length=240)
    lang: Literal["en", "az", "tr"] = "en"
    count_towards_season: bool = True


def _fill_i18n_fallbacks(d: Dict[str, str], default_val: str = "") -> Dict[str, str]:
    clean = {k: (d.get(k) or "").strip() for k in ("en", "az", "tr")}
    first = clean["en"] or clean["az"] or clean["tr"] or default_val
    return {k: (clean[k] or first) for k in ("en", "az", "tr")}


def _fill_options_fallbacks(fmt: str, opts: Dict[str, List[str]]) -> Dict[str, List[str]]:
    if fmt == "tf":
        return {
            "en": ["True", "False"],
            "az": ["Doğru", "Yanlış"],
            "tr": ["Doğru", "Yanlış"],
        }
    if fmt == "typed":
        return {"en": [], "az": [], "tr": []}
    clean = {
        k: [x.strip() for x in (opts.get(k) or []) if x and x.strip()]
        for k in ("en", "az", "tr")
    }
    first = clean["en"] or clean["az"] or clean["tr"]
    if len(first) < 2:
        raise HTTPException(
            status_code=400, detail="Multiple choice questions need at least 2 options."
        )
    return {k: (clean[k] if len(clean[k]) >= 2 else first) for k in ("en", "az", "tr")}


def _normalize_question_payload(body: QuestionIn) -> dict:
    prompt_i18n = _fill_i18n_fallbacks(body.prompt_i18n.model_dump())
    if not any(prompt_i18n.values()):
        raise HTTPException(status_code=400, detail="Question prompt is required in at least one language.")

    topic_i18n = _fill_i18n_fallbacks(body.topic_i18n.model_dump(), "Classroom Rules")
    options_i18n = _fill_options_fallbacks(body.format, body.options_i18n.model_dump())
    correct_i18n = _fill_i18n_fallbacks(body.correct_answer_i18n.model_dump())
    if not any(correct_i18n.values()):
        raise HTTPException(status_code=400, detail="Correct answer is required.")

    if body.format == "tf":
        for k in ("en", "az", "tr"):
            if correct_i18n[k] not in ("True", "False"):
                correct_i18n[k] = "True" if correct_i18n["en"] == "True" else "False"
    elif body.format == "mcq":
        for k in ("en", "az", "tr"):
            if correct_i18n[k] not in options_i18n[k]:
                # Fallback to first matching language option index or fail clearly
                raise HTTPException(
                    status_code=400,
                    detail=f"Correct answer in '{k}' must match one of the '{k}' options.",
                )

    explanation_i18n = _fill_i18n_fallbacks(body.explanation_i18n.model_dump(), "")
    return {
        "format": body.format,
        "topic_i18n": topic_i18n,
        "prompt_i18n": prompt_i18n,
        "options_i18n": options_i18n,
        "correct_answer_i18n": correct_i18n,
        "explanation_i18n": explanation_i18n,
    }


def _sanitize_question(q: dict) -> dict:
    return {
        "id": q["id"],
        "format": q["format"],
        "topic_i18n": q["topic_i18n"],
        "prompt_i18n": q["prompt_i18n"],
        "options_i18n": q["options_i18n"],
    }


def _build_student_payload(student: dict) -> dict:
    ctx = get_today_context()
    leaderboard = store.get_leaderboard(teacher_id=student["teacher_id"])
    rank_entry = next((r for r in leaderboard if r["id"] == student["id"]), None)
    shots_today = store.get_daily_shots_for_date(ctx["today_date"])
    today_shot = shots_today.get(student["id"])
    history = store.get_student_shot_history(student["id"], limit=30)

    # Compute current 5-crystal cycle lit zones (oldest-to-newest)
    lit_zones: List[str] = []
    for h in reversed(history):
        if h.get("scored_goal"):
            z = h.get("focus_zone") or "prepared"
            if z not in FOCUS_ZONES:
                z = "prepared"
            if z not in lit_zones:
                lit_zones.append(z)
            else:
                # If same zone was picked twice, light next unlit crystal
                nxt = next((fz for fz in FOCUS_ZONES if fz not in lit_zones), None)
                if nxt:
                    lit_zones.append(nxt)
            if len(lit_zones) >= len(FOCUS_ZONES):
                # Keep full 5/5 if today was the 5th star; otherwise start next cycle
                if not today_shot or h.get("shot_date") != ctx["today_date"]:
                    lit_zones = []

    return {
        "student": {
            "id": student["id"],
            "teacher_id": student["teacher_id"],
            "name": student["name"],
            "username": student["username"],
            "season_goals": student["season_goals"],
            "season_attempts": student["season_attempts"],
            "accuracy": compute_accuracy(student["season_goals"], student["season_attempts"]),
            "rank": rank_entry["rank"] if rank_entry else None,
            "total_players": len(leaderboard),
        },
        "daily_available": today_shot is None,
        "today_shot": today_shot,
        "history": history[:10],
        "lit_zones": lit_zones,
        **ctx,
    }


# --- Health & Settings ---
@app.get("/api/health")
def health():
    ctx = get_today_context()
    return {
        "status": "ok",
        "backend": store.backend_name,
        "noise_threshold": store.get_noise_threshold(),
        **ctx,
    }


@app.get("/api/settings")
def get_settings():
    ctx = get_today_context()
    return {
        "backend": store.backend_name,
        "noise_threshold": store.get_noise_threshold(),
        **ctx,
    }


@app.patch("/api/settings/noise-threshold")
def update_noise_threshold(body: NoiseThresholdIn):
    saved = store.set_noise_threshold(body.noise_threshold)
    return {"noise_threshold": saved}


# --- Authentication ---
@app.post("/api/auth/teacher/register")
def register_teacher(body: TeacherRegisterIn):
    try:
        teacher = store.register_teacher(body.username, body.display_name, body.password)
    except DuplicateError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    token = store.create_session("teacher", teacher["id"], teacher["id"])
    return {"token": token, "role": "teacher", "teacher": teacher}


@app.post("/api/auth/teacher/login")
def login_teacher(body: TeacherLoginIn):
    try:
        teacher = store.authenticate_teacher(body.username, body.password)
    except AuthError as e:
        raise HTTPException(status_code=401, detail=str(e))
    token = store.create_session("teacher", teacher["id"], teacher["id"])
    return {"token": token, "role": "teacher", "teacher": teacher}


@app.post("/api/auth/student/login")
def login_student(body: StudentLoginIn):
    try:
        student = store.authenticate_student(body.username, body.password)
    except AuthError as e:
        raise HTTPException(status_code=401, detail=str(e))
    token = store.create_session("student", student["id"], student["teacher_id"])
    return {"token": token, "role": "student", **_build_student_payload(student)}


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    token = _extract_token(authorization)
    if token:
        store.delete_session(token)
    return {"logged_out": True}


@app.get("/api/auth/me")
def get_me(sess: Optional[dict] = Depends(get_optional_session)):
    if not sess:
        return {"authenticated": False, "role": None}
    if sess["role"] == "teacher":
        teacher = store.get_teacher_by_id(sess["user_id"])
        if not teacher:
            return {"authenticated": False, "role": None}
        return {"authenticated": True, "role": "teacher", "teacher": teacher}
    student = store.get_student_by_id(sess["user_id"])
    if not student:
        return {"authenticated": False, "role": None}
    return {"authenticated": True, "role": "student", **_build_student_payload(student)}


# --- Leaderboard & Gameplay ---
@app.get("/api/leaderboard")
def get_leaderboard(
    teacher_id: Optional[str] = Query(default=None),
    sess: Optional[dict] = Depends(get_optional_session),
):
    ctx = get_today_context()
    target_teacher_id = teacher_id
    if not target_teacher_id and sess:
        target_teacher_id = sess["teacher_id"]
    if not target_teacher_id:
        teachers = store.list_teachers()
        if len(teachers) == 1:
            target_teacher_id = teachers[0]["id"]

    rows = store.get_leaderboard(teacher_id=target_teacher_id)
    return {
        "students": rows,
        "teacher_id": target_teacher_id,
        "summary": {
            "total_students": len(rows),
            "total_goals": sum(r["season_goals"] for r in rows),
            "total_attempts": sum(r["season_attempts"] for r in rows),
        },
        **ctx,
    }


@app.get("/api/questions/offline-pack")
def get_offline_question_pack():
    questions = store.list_questions(teacher_id=None)
    return {
        "questions": [
            {
                **_sanitize_question(q),
                "correct_answer_i18n": q.get("correct_answer_i18n", {}),
                "explanation_i18n": q.get("explanation_i18n", {}),
            }
            for q in questions
            if q.get("is_default")
        ],
    }


@app.get("/api/questions/random")
def get_random_question(
    format: Optional[str] = Query(default="all"),
    exclude: Optional[str] = Query(default=""),
    sess: Optional[dict] = Depends(get_optional_session),
):
    tid = sess["teacher_id"] if sess else None
    questions = store.list_questions(fmt=format if format != "all" else None, teacher_id=tid)
    if not questions and format != "all":
        questions = store.list_questions(teacher_id=tid)
    if not questions:
        raise HTTPException(status_code=404, detail="No questions available")

    excluded_ids = {eid.strip() for eid in exclude.split(",") if eid.strip()}
    candidates = [q for q in questions if q["id"] not in excluded_ids]
    if not candidates:
        candidates = questions

    chosen = random.choice(candidates)
    return {"question": _sanitize_question(chosen)}


@app.post("/api/shot/check")
def check_shot_answer(body: ShotCheckIn):
    question = store.get_question(body.question_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    is_correct = check_answer(
        question["format"], body.submitted_answer, question["correct_answer_i18n"], lang=body.lang
    )
    expected_i18n = {
        k: display_expected_answer(question["format"], question["correct_answer_i18n"], k)
        for k in ("en", "az", "tr")
    }
    return {
        "is_correct": is_correct,
        "scored_goal": is_correct,
        "expected_answer_i18n": expected_i18n,
        "explanation_i18n": question.get("explanation_i18n", {}),
    }


@app.post("/api/daily-shot/attempt")
def attempt_daily_shot(
    body: DailyShotAttemptIn,
    sess: dict = Depends(require_student_session),
):
    question = store.get_question(body.question_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")

    ctx = get_today_context()
    is_correct = check_answer(
        question["format"], body.submitted_answer, question["correct_answer_i18n"], lang=body.lang
    )

    zone = body.focus_zone if body.focus_zone in FOCUS_ZONES else "prepared"
    try:
        updated_student = store.record_daily_shot(
            student_id=sess["user_id"],
            shot_date=ctx["today_date"],
            question_id=question["id"],
            lang=body.lang,
            submitted_answer=body.submitted_answer,
            is_correct=is_correct,
            focus_zone=zone,
        )
    except AlreadyShotTodayError:
        raise HTTPException(
            status_code=409,
            detail="You have already used your 1 daily penalty shot today.",
        )

    expected_i18n = {
        k: display_expected_answer(question["format"], question["correct_answer_i18n"], k)
        for k in ("en", "az", "tr")
    }
    return {
        "is_correct": is_correct,
        "scored_goal": is_correct,
        "expected_answer_i18n": expected_i18n,
        "explanation_i18n": question.get("explanation_i18n", {}),
        **_build_student_payload(updated_student),
    }


@app.post("/api/showcase-shot")
def showcase_shot(
    body: ShowcaseShotIn,
    sess: Optional[dict] = Depends(get_optional_session),
):
    question = store.get_question(body.question_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")

    student = store.get_student_by_id(body.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    is_correct = check_answer(
        question["format"], body.submitted_answer, question["correct_answer_i18n"], lang=body.lang
    )
    persisted = False
    updated_student = student
    if body.count_towards_season:
        if not sess or sess["role"] != "teacher" or sess["teacher_id"] != student["teacher_id"]:
            raise HTTPException(
                status_code=401,
                detail="Teacher login required to save showcase goals to season ranking",
            )
        updated_student = store.record_showcase_shot(
            student_id=student["id"],
            is_correct=is_correct,
            count_towards_season=True,
        )
        persisted = True

    expected_i18n = {
        k: display_expected_answer(question["format"], question["correct_answer_i18n"], k)
        for k in ("en", "az", "tr")
    }
    return {
        "is_correct": is_correct,
        "scored_goal": is_correct,
        "persisted_to_season": persisted,
        "expected_answer_i18n": expected_i18n,
        "explanation_i18n": question.get("explanation_i18n", {}),
        "student": {
            "id": updated_student["id"],
            "name": updated_student["name"],
            "season_goals": updated_student["season_goals"],
            "season_attempts": updated_student["season_attempts"],
            "accuracy": compute_accuracy(
                updated_student["season_goals"], updated_student["season_attempts"]
            ),
        },
    }


# --- Teacher Dashboard ---
@app.get("/api/teacher/students")
def teacher_list_students(sess: dict = Depends(require_teacher_session)):
    ctx = get_today_context()
    tid = sess["teacher_id"]
    students = store.list_students(teacher_id=tid)
    shots_today = store.get_daily_shots_for_date(ctx["today_date"])
    leaderboard = store.get_leaderboard(teacher_id=tid)
    rank_map = {r["id"]: r["rank"] for r in leaderboard}

    rows = []
    for s in students:
        shot = shots_today.get(s["id"])
        history = store.get_student_shot_history(s["id"], limit=5)
        rows.append(
            {
                **s,
                "rank": rank_map.get(s["id"], 0),
                "accuracy": compute_accuracy(s["season_goals"], s["season_attempts"]),
                "daily_status": (
                    "available"
                    if shot is None
                    else ("scored" if shot["scored_goal"] else "missed")
                ),
                "recent_history": history,
            }
        )
    rows.sort(key=lambda r: (r["rank"], r["name"].lower()))
    return {"students": rows, **ctx}


@app.post("/api/teacher/students")
def teacher_create_student(
    body: StudentCreateIn,
    sess: dict = Depends(require_teacher_session),
):
    try:
        student = store.create_student(
            sess["teacher_id"], body.name, username=body.username, pin_code=body.pin_code
        )
    except DuplicateError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"student": student}


@app.post("/api/teacher/students/bulk")
def teacher_create_students_bulk(
    body: StudentBulkIn,
    sess: dict = Depends(require_teacher_session),
):
    created = store.create_students_bulk(sess["teacher_id"], body.names)
    return {"students": created, "count": len(created)}


@app.post("/api/teacher/students/demo")
def teacher_seed_demo_class(sess: dict = Depends(require_teacher_session)):
    students = store.seed_demo_class(sess["teacher_id"])
    return {"students": students}


@app.patch("/api/teacher/students/{student_id}")
def teacher_update_student(
    student_id: str,
    body: StudentUpdateIn,
    sess: dict = Depends(require_teacher_session),
):
    existing = store.get_student_by_id(student_id)
    if not existing or existing["teacher_id"] != sess["teacher_id"]:
        raise HTTPException(status_code=404, detail="Student not found")
    try:
        student = store.update_student(
            student_id,
            name=body.name,
            username=body.username,
            pin_code=body.pin_code,
            reset_pin=body.reset_pin,
        )
    except DuplicateError as e:
        raise HTTPException(status_code=409, detail=str(e))
    return {"student": student}


@app.delete("/api/teacher/students/{student_id}")
def teacher_delete_student(
    student_id: str,
    sess: dict = Depends(require_teacher_session),
):
    existing = store.get_student_by_id(student_id)
    if not existing or existing["teacher_id"] != sess["teacher_id"]:
        raise HTTPException(status_code=404, detail="Student not found")
    store.delete_student(student_id)
    return {"deleted": True}


@app.get("/api/teacher/questions")
def teacher_list_questions(
    format: Optional[str] = Query(default="all"),
    search: Optional[str] = Query(default=""),
    sess: dict = Depends(require_teacher_session),
):
    questions = store.list_questions(fmt=format, search=search, teacher_id=sess["teacher_id"])
    return {"questions": questions}


@app.post("/api/teacher/questions")
def teacher_create_question(
    body: QuestionIn,
    sess: dict = Depends(require_teacher_session),
):
    normalized = _normalize_question_payload(body)
    q = store.create_question(sess["teacher_id"], normalized)
    return {"question": q}


@app.patch("/api/teacher/questions/{question_id}")
def teacher_update_question(
    question_id: str,
    body: QuestionIn,
    sess: dict = Depends(require_teacher_session),
):
    existing = store.get_question(question_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Question not found")
    if existing["teacher_id"] and existing["teacher_id"] != sess["teacher_id"]:
        raise HTTPException(status_code=403, detail="Cannot edit another teacher's question")
    normalized = _normalize_question_payload(body)
    q = store.update_question(question_id, normalized)
    return {"question": q}


@app.delete("/api/teacher/questions/{question_id}")
def teacher_delete_question(
    question_id: str,
    sess: dict = Depends(require_teacher_session),
):
    existing = store.get_question(question_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Question not found")
    if existing["teacher_id"] and existing["teacher_id"] != sess["teacher_id"]:
        raise HTTPException(status_code=403, detail="Cannot delete another teacher's question")
    store.delete_question(question_id)
    return {"deleted": True}


# --- Static Frontend ---
STATIC_DIR = BASE_DIR / "static"
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index():
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/offline.html")
def serve_offline():
    return FileResponse(str(STATIC_DIR / "offline.html"))


@app.get("/manifest.json")
def serve_manifest():
    return FileResponse(str(STATIC_DIR / "manifest.json"), media_type="application/manifest+json")


@app.get("/sw.js")
def serve_sw():
    return FileResponse(str(STATIC_DIR / "sw.js"), media_type="application/javascript")
