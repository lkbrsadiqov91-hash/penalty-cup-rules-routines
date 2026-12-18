import json
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import requests

from app.auth import (
    create_session_token,
    generate_student_pin,
    generate_student_username,
    hash_password,
    verify_password,
)
from app.config import settings
from app.seed_data import DEFAULT_QUESTIONS, DEMO_STUDENT_NAMES


def get_today_context() -> Dict[str, Any]:
    now = datetime.now(settings.timezone)
    today_str = now.strftime("%Y-%m-%d")
    tomorrow_midnight = (now + timedelta(days=1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    seconds_until = max(0, int((tomorrow_midnight - now).total_seconds()))
    return {
        "today_date": today_str,
        "timezone": settings.timezone_name,
        "server_now_iso": now.isoformat(),
        "next_unlock_iso": tomorrow_midnight.isoformat(),
        "seconds_until_unlock": seconds_until,
    }


def compute_accuracy(goals: int, attempts: int) -> int:
    if attempts <= 0:
        return 0
    return round((goals / attempts) * 100)


class AlreadyShotTodayError(Exception):
    pass


class NotFoundError(Exception):
    pass


class DuplicateError(Exception):
    pass


class AuthError(Exception):
    pass


class BaseStore:
    backend_name = "base"

    def ensure_seeded(self) -> None:
        raise NotImplementedError

    def get_noise_threshold(self) -> int:
        raise NotImplementedError

    def set_noise_threshold(self, value: int) -> int:
        raise NotImplementedError

    # Teachers & Sessions
    def register_teacher(self, username: str, display_name: str, password: str) -> Dict[str, Any]:
        raise NotImplementedError

    def authenticate_teacher(self, username: str, password: str) -> Dict[str, Any]:
        raise NotImplementedError

    def authenticate_student(self, username: str, password: str) -> Dict[str, Any]:
        raise NotImplementedError

    def create_session(self, role: str, user_id: str, teacher_id: str) -> str:
        raise NotImplementedError

    def get_session(self, token: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def delete_session(self, token: str) -> None:
        raise NotImplementedError

    def get_teacher_by_id(self, teacher_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def list_teachers(self) -> List[Dict[str, Any]]:
        raise NotImplementedError

    # Students
    def list_students(self, teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def get_student_by_id(self, student_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def create_student(
        self,
        teacher_id: str,
        name: str,
        username: Optional[str] = None,
        pin_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        raise NotImplementedError

    def create_students_bulk(self, teacher_id: str, names: List[str]) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def update_student(
        self,
        student_id: str,
        name: Optional[str] = None,
        username: Optional[str] = None,
        pin_code: Optional[str] = None,
        reset_pin: bool = False,
    ) -> Dict[str, Any]:
        raise NotImplementedError

    def delete_student(self, student_id: str) -> None:
        raise NotImplementedError

    # Daily Shots & Showcase
    def get_daily_shots_for_date(self, shot_date: str) -> Dict[str, Dict[str, Any]]:
        raise NotImplementedError

    def get_student_shot_history(self, student_id: str, limit: int = 14) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def record_daily_shot(
        self,
        student_id: str,
        shot_date: str,
        question_id: str,
        lang: str,
        submitted_answer: str,
        is_correct: bool,
        focus_zone: str = "prepared",
    ) -> Dict[str, Any]:
        raise NotImplementedError

    def record_showcase_shot(
        self, student_id: str, is_correct: bool, count_towards_season: bool = True
    ) -> Dict[str, Any]:
        raise NotImplementedError

    # Questions
    def list_questions(
        self,
        fmt: Optional[str] = None,
        search: Optional[str] = None,
        teacher_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def get_question(self, question_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def create_question(self, teacher_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def update_question(self, question_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def delete_question(self, question_id: str) -> None:
        raise NotImplementedError

    def seed_demo_class(self, teacher_id: str) -> List[Dict[str, Any]]:
        existing = self.list_students(teacher_id=teacher_id)
        existing_names = {s["name"].strip().lower() for s in existing}
        to_add = [n for n in DEMO_STUDENT_NAMES if n.lower() not in existing_names]
        if to_add:
            self.create_students_bulk(teacher_id, to_add)
        return self.list_students(teacher_id=teacher_id)

    def get_leaderboard(self, teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
        ctx = get_today_context()
        students = self.list_students(teacher_id=teacher_id)
        shots_today = self.get_daily_shots_for_date(ctx["today_date"])

        enriched = []
        for s in students:
            shot = shots_today.get(s["id"])
            if shot is None:
                daily_status = "available"
            elif shot["scored_goal"]:
                daily_status = "scored"
            else:
                daily_status = "missed"

            enriched.append(
                {
                    "id": s["id"],
                    "teacher_id": s["teacher_id"],
                    "name": s["name"],
                    "season_goals": int(s["season_goals"]),
                    "season_attempts": int(s["season_attempts"]),
                    "accuracy": compute_accuracy(int(s["season_goals"]), int(s["season_attempts"])),
                    "daily_status": daily_status,
                    "daily_shot": shot,
                    "created_at": s["created_at"],
                }
            )

        enriched.sort(
            key=lambda x: (-x["season_goals"], -x["accuracy"], x["season_attempts"], x["name"].lower())
        )
        for idx, row in enumerate(enriched, start=1):
            row["rank"] = idx
        return enriched


class SQLiteStore(BaseStore):
    backend_name = "sqlite"

    def __init__(self, db_path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_schema()

    @contextmanager
    def _connect(self):
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            # Check if an older v1 schema exists without 'teachers' or 'prompt_i18n'
            tables = {
                r["name"]
                for r in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            if "questions" in tables:
                cols = {
                    r["name"]
                    for r in conn.execute("PRAGMA table_info(questions)").fetchall()
                }
                if "prompt_i18n" not in cols or "teachers" not in tables:
                    conn.executescript(
                        """
                        PRAGMA foreign_keys = OFF;
                        DROP TABLE IF EXISTS daily_shots;
                        DROP TABLE IF EXISTS questions;
                        DROP TABLE IF EXISTS students;
                        DROP TABLE IF EXISTS sessions;
                        DROP TABLE IF EXISTS teachers;
                        PRAGMA foreign_keys = ON;
                        """
                    )

            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS teachers (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS students (
                    id TEXT PRIMARY KEY,
                    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    username TEXT NOT NULL UNIQUE,
                    pin_code TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    season_goals INTEGER NOT NULL DEFAULT 0,
                    season_attempts INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_students_teacher ON students (teacher_id);
                CREATE INDEX IF NOT EXISTS idx_students_username ON students (username);

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
                    user_id TEXT NOT NULL,
                    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS questions (
                    id TEXT PRIMARY KEY,
                    teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE,
                    format TEXT NOT NULL CHECK (format IN ('typed', 'mcq', 'tf')),
                    topic_i18n TEXT NOT NULL DEFAULT '{}',
                    prompt_i18n TEXT NOT NULL DEFAULT '{}',
                    options_i18n TEXT NOT NULL DEFAULT '{}',
                    correct_answer_i18n TEXT NOT NULL DEFAULT '{}',
                    explanation_i18n TEXT NOT NULL DEFAULT '{}',
                    is_default INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS daily_shots (
                    id TEXT PRIMARY KEY,
                    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
                    shot_date TEXT NOT NULL,
                    question_id TEXT,
                    focus_zone TEXT NOT NULL DEFAULT 'prepared',
                    lang TEXT NOT NULL DEFAULT 'en',
                    submitted_answer TEXT NOT NULL DEFAULT '',
                    is_correct INTEGER NOT NULL DEFAULT 0,
                    scored_goal INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    UNIQUE (student_id, shot_date)
                );
                CREATE INDEX IF NOT EXISTS idx_daily_shots_date ON daily_shots (shot_date);

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            ds_cols = {
                r["name"]
                for r in conn.execute("PRAGMA table_info(daily_shots)").fetchall()
            }
            if "focus_zone" not in ds_cols:
                conn.execute(
                    "ALTER TABLE daily_shots ADD COLUMN focus_zone TEXT NOT NULL DEFAULT 'prepared'"
                )
            now = datetime.now(settings.timezone).isoformat()
            conn.execute(
                "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)",
                ("noise_threshold", json.dumps(65), now),
            )
            conn.commit()

    def ensure_seeded(self) -> None:
        with self._lock, self._connect() as conn:
            default_ids = {q["id"] for q in DEFAULT_QUESTIONS}
            existing_defaults = {
                r["id"]
                for r in conn.execute("SELECT id FROM questions WHERE is_default = 1").fetchall()
            }
            if existing_defaults != default_ids:
                now = datetime.now(settings.timezone).isoformat()
                conn.execute("DELETE FROM questions WHERE is_default = 1")
                for q in DEFAULT_QUESTIONS:
                    conn.execute(
                        """
                        INSERT INTO questions (
                            id, teacher_id, format, topic_i18n, prompt_i18n,
                            options_i18n, correct_answer_i18n, explanation_i18n, is_default, created_at
                        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, ?)
                        """,
                        (
                            q["id"],
                            q["format"],
                            json.dumps(q["topic_i18n"], ensure_ascii=False),
                            json.dumps(q["prompt_i18n"], ensure_ascii=False),
                            json.dumps(q["options_i18n"], ensure_ascii=False),
                            json.dumps(q["correct_answer_i18n"], ensure_ascii=False),
                            json.dumps(q["explanation_i18n"], ensure_ascii=False),
                            now,
                        ),
                    )
                conn.commit()

    def get_noise_threshold(self) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT value FROM app_settings WHERE key = 'noise_threshold'"
            ).fetchone()
            if not row:
                return 65
            try:
                return max(0, min(100, int(json.loads(row["value"]))))
            except Exception:
                return 65

    def set_noise_threshold(self, value: int) -> int:
        clamped = max(0, min(100, int(value)))
        now = datetime.now(settings.timezone).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES ('noise_threshold', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (json.dumps(clamped), now),
            )
            conn.commit()
        return clamped

    # --- Teachers & Sessions ---
    def register_teacher(self, username: str, display_name: str, password: str) -> Dict[str, Any]:
        clean_user = username.strip().lower()
        clean_name = display_name.strip() or clean_user
        if len(clean_user) < 3:
            raise ValueError("Username must be at least 3 characters")
        if len(password) < 4:
            raise ValueError("Password must be at least 4 characters")

        now = datetime.now(settings.timezone).isoformat()
        t_id = f"tch-{uuid.uuid4().hex[:12]}"
        pw_hash = hash_password(password)
        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM teachers WHERE LOWER(username) = ?", (clean_user,)
            ).fetchone()
            if existing:
                raise DuplicateError("Teacher username already exists")
            conn.execute(
                """
                INSERT INTO teachers (id, username, display_name, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (t_id, clean_user, clean_name, pw_hash, now),
            )
            conn.commit()
        return {"id": t_id, "username": clean_user, "display_name": clean_name, "created_at": now}

    def authenticate_teacher(self, username: str, password: str) -> Dict[str, Any]:
        clean_user = username.strip().lower()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM teachers WHERE LOWER(username) = ?", (clean_user,)
            ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                raise AuthError("Invalid teacher username or password")
            return {
                "id": row["id"],
                "username": row["username"],
                "display_name": row["display_name"],
                "created_at": row["created_at"],
            }

    def authenticate_student(self, username: str, password: str) -> Dict[str, Any]:
        clean_user = username.strip().lower()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM students WHERE LOWER(username) = ?", (clean_user,)
            ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                raise AuthError("Invalid student username or PIN/password")
            return self._row_to_student(row)

    def create_session(self, role: str, user_id: str, teacher_id: str) -> str:
        token = create_session_token()
        now = datetime.now(settings.timezone)
        expires = (now + timedelta(days=30)).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sessions (token, role, user_id, teacher_id, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (token, role, user_id, teacher_id, expires, now.isoformat()),
            )
            conn.commit()
        return token

    def get_session(self, token: str) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM sessions WHERE token = ?", (token,)
            ).fetchone()
            if not row:
                return None
            try:
                if datetime.fromisoformat(row["expires_at"]) < datetime.now(settings.timezone):
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
                    return None
            except Exception:
                pass
            return {
                "token": row["token"],
                "role": row["role"],
                "user_id": row["user_id"],
                "teacher_id": row["teacher_id"],
            }

    def delete_session(self, token: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            conn.commit()

    def get_teacher_by_id(self, teacher_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT id, username, display_name, created_at FROM teachers WHERE id = ?",
                (teacher_id,),
            ).fetchone()
            return dict(row) if row else None

    def list_teachers(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, username, display_name, created_at FROM teachers ORDER BY created_at ASC"
            ).fetchall()
            return [dict(r) for r in rows]

    # --- Students ---
    def _row_to_student(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "teacher_id": row["teacher_id"],
            "name": row["name"],
            "username": row["username"],
            "pin_code": row["pin_code"],
            "season_goals": row["season_goals"],
            "season_attempts": row["season_attempts"],
            "created_at": row["created_at"],
        }

    def list_students(self, teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if teacher_id:
                rows = conn.execute(
                    "SELECT * FROM students WHERE teacher_id = ? ORDER BY season_goals DESC, name ASC",
                    (teacher_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM students ORDER BY season_goals DESC, name ASC"
                ).fetchall()
            return [self._row_to_student(r) for r in rows]

    def get_student_by_id(self, student_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            return self._row_to_student(row) if row else None

    def create_student(
        self,
        teacher_id: str,
        name: str,
        username: Optional[str] = None,
        pin_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_name = name.strip()
        if not clean_name:
            raise ValueError("Student name cannot be empty")
        now = datetime.now(settings.timezone).isoformat()
        with self._lock, self._connect() as conn:
            existing_usernames = {
                r["username"].lower()
                for r in conn.execute("SELECT username FROM students").fetchall()
            }
            if username and username.strip():
                clean_user = username.strip().lower()
                if clean_user in existing_usernames:
                    raise DuplicateError("Student username already exists")
            else:
                clean_user = generate_student_username(clean_name, existing_usernames)

            clean_pin = (pin_code.strip() if pin_code and pin_code.strip() else generate_student_pin(4))
            pw_hash = hash_password(clean_pin)
            s_id = f"stu-{uuid.uuid4().hex[:12]}"
            conn.execute(
                """
                INSERT INTO students (
                    id, teacher_id, name, username, pin_code, password_hash, season_goals, season_attempts, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
                """,
                (s_id, teacher_id, clean_name, clean_user, clean_pin, pw_hash, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM students WHERE id = ?", (s_id,)).fetchone()
            return self._row_to_student(row)

    def create_students_bulk(self, teacher_id: str, names: List[str]) -> List[Dict[str, Any]]:
        now = datetime.now(settings.timezone).isoformat()
        created: List[Dict[str, Any]] = []
        with self._lock, self._connect() as conn:
            existing_usernames = {
                r["username"].lower()
                for r in conn.execute("SELECT username FROM students").fetchall()
            }
            for raw_name in names:
                clean_name = raw_name.strip()
                if not clean_name:
                    continue
                uname = generate_student_username(clean_name, existing_usernames)
                existing_usernames.add(uname)
                pin = generate_student_pin(4)
                pw_hash = hash_password(pin)
                s_id = f"stu-{uuid.uuid4().hex[:12]}"
                conn.execute(
                    """
                    INSERT INTO students (
                        id, teacher_id, name, username, pin_code, password_hash, season_goals, season_attempts, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
                    """,
                    (s_id, teacher_id, clean_name, uname, pin, pw_hash, now),
                )
                created.append(
                    {
                        "id": s_id,
                        "teacher_id": teacher_id,
                        "name": clean_name,
                        "username": uname,
                        "pin_code": pin,
                        "season_goals": 0,
                        "season_attempts": 0,
                        "created_at": now,
                    }
                )
            conn.commit()
        return created

    def update_student(
        self,
        student_id: str,
        name: Optional[str] = None,
        username: Optional[str] = None,
        pin_code: Optional[str] = None,
        reset_pin: bool = False,
    ) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            if not row:
                raise NotFoundError("Student not found")

            new_name = name.strip() if name is not None and name.strip() else row["name"]
            new_user = row["username"]
            if username is not None and username.strip():
                cand = username.strip().lower()
                if cand != row["username"].lower():
                    conflict = conn.execute(
                        "SELECT id FROM students WHERE LOWER(username) = ? AND id != ?",
                        (cand, student_id),
                    ).fetchone()
                    if conflict:
                        raise DuplicateError("Student username already exists")
                    new_user = cand

            new_pin = row["pin_code"]
            new_hash = row["password_hash"]
            if reset_pin:
                new_pin = generate_student_pin(4)
                new_hash = hash_password(new_pin)
            elif pin_code is not None and pin_code.strip():
                new_pin = pin_code.strip()
                new_hash = hash_password(new_pin)

            conn.execute(
                """
                UPDATE students SET name = ?, username = ?, pin_code = ?, password_hash = ? WHERE id = ?
                """,
                (new_name, new_user, new_pin, new_hash, student_id),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            return self._row_to_student(updated)

    def delete_student(self, student_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE role = 'student' AND user_id = ?", (student_id,))
            cur = conn.execute("DELETE FROM students WHERE id = ?", (student_id,))
            conn.commit()
            if cur.rowcount == 0:
                raise NotFoundError("Student not found")

    # --- Daily Shots ---
    def get_daily_shots_for_date(self, shot_date: str) -> Dict[str, Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM daily_shots WHERE shot_date = ?", (shot_date,)
            ).fetchall()
            out: Dict[str, Dict[str, Any]] = {}
            for r in rows:
                out[r["student_id"]] = {
                    "id": r["id"],
                    "student_id": r["student_id"],
                    "shot_date": r["shot_date"],
                    "question_id": r["question_id"],
                    "lang": r["lang"],
                    "submitted_answer": r["submitted_answer"],
                    "is_correct": bool(r["is_correct"]),
                    "scored_goal": bool(r["scored_goal"]),
                    "created_at": r["created_at"],
                }
            return out

    def get_student_shot_history(self, student_id: str, limit: int = 14) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM daily_shots WHERE student_id = ?
                ORDER BY shot_date DESC, created_at DESC LIMIT ?
                """,
                (student_id, limit),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "shot_date": r["shot_date"],
                    "focus_zone": r["focus_zone"] if "focus_zone" in r.keys() else "prepared",
                    "lang": r["lang"],
                    "submitted_answer": r["submitted_answer"],
                    "is_correct": bool(r["is_correct"]),
                    "scored_goal": bool(r["scored_goal"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def record_daily_shot(
        self,
        student_id: str,
        shot_date: str,
        question_id: str,
        lang: str,
        submitted_answer: str,
        is_correct: bool,
        focus_zone: str = "prepared",
    ) -> Dict[str, Any]:
        now = datetime.now(settings.timezone).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE;")
            student = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            if not student:
                conn.rollback()
                raise NotFoundError("Student not found")

            existing = conn.execute(
                "SELECT id FROM daily_shots WHERE student_id = ? AND shot_date = ?",
                (student_id, shot_date),
            ).fetchone()
            if existing:
                conn.rollback()
                raise AlreadyShotTodayError("Daily shot already used for today")

            shot_id = f"shot-{uuid.uuid4().hex[:12]}"
            goal_delta = 1 if is_correct else 0
            conn.execute(
                """
                INSERT INTO daily_shots (
                    id, student_id, shot_date, question_id, focus_zone, lang, submitted_answer, is_correct, scored_goal, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    shot_id,
                    student_id,
                    shot_date,
                    question_id,
                    focus_zone or "prepared",
                    lang,
                    submitted_answer,
                    1 if is_correct else 0,
                    goal_delta,
                    now,
                ),
            )
            conn.execute(
                """
                UPDATE students
                SET season_goals = season_goals + ?, season_attempts = season_attempts + 1
                WHERE id = ?
                """,
                (goal_delta, student_id),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            return self._row_to_student(updated)

    def record_showcase_shot(
        self, student_id: str, is_correct: bool, count_towards_season: bool = True
    ) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            if not row:
                raise NotFoundError("Student not found")
            if count_towards_season:
                goal_delta = 1 if is_correct else 0
                conn.execute(
                    """
                    UPDATE students
                    SET season_goals = season_goals + ?, season_attempts = season_attempts + 1
                    WHERE id = ?
                    """,
                    (goal_delta, student_id),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
            return self._row_to_student(row)

    # --- Questions ---
    def _row_to_question(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "teacher_id": row["teacher_id"],
            "format": row["format"],
            "topic_i18n": json.loads(row["topic_i18n"] or "{}"),
            "prompt_i18n": json.loads(row["prompt_i18n"] or "{}"),
            "options_i18n": json.loads(row["options_i18n"] or "{}"),
            "correct_answer_i18n": json.loads(row["correct_answer_i18n"] or "{}"),
            "explanation_i18n": json.loads(row["explanation_i18n"] or "{}"),
            "is_default": bool(row["is_default"]),
            "created_at": row["created_at"],
        }

    def list_questions(
        self,
        fmt: Optional[str] = None,
        search: Optional[str] = None,
        teacher_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        query = "SELECT * FROM questions WHERE 1=1"
        params: List[Any] = []
        if teacher_id:
            query += " AND (teacher_id IS NULL OR teacher_id = ?)"
            params.append(teacher_id)
        if fmt and fmt != "all":
            query += " AND format = ?"
            params.append(fmt)
        query += " ORDER BY is_default ASC, created_at DESC, id ASC"
        with self._lock, self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
            items = [self._row_to_question(r) for r in rows]

        if search and search.strip():
            term = search.strip().lower()
            filtered = []
            for q in items:
                blob = json.dumps(
                    [q["topic_i18n"], q["prompt_i18n"], q["explanation_i18n"]],
                    ensure_ascii=False,
                ).lower()
                if term in blob:
                    filtered.append(q)
            return filtered
        return items

    def get_question(self, question_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM questions WHERE id = ?", (question_id,)).fetchone()
            return self._row_to_question(row) if row else None

    def create_question(self, teacher_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        q_id = f"q-{uuid.uuid4().hex[:12]}"
        now = datetime.now(settings.timezone).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO questions (
                    id, teacher_id, format, topic_i18n, prompt_i18n, options_i18n,
                    correct_answer_i18n, explanation_i18n, is_default, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    q_id,
                    teacher_id,
                    data["format"],
                    json.dumps(data["topic_i18n"], ensure_ascii=False),
                    json.dumps(data["prompt_i18n"], ensure_ascii=False),
                    json.dumps(data["options_i18n"], ensure_ascii=False),
                    json.dumps(data["correct_answer_i18n"], ensure_ascii=False),
                    json.dumps(data["explanation_i18n"], ensure_ascii=False),
                    now,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM questions WHERE id = ?", (q_id,)).fetchone()
            return self._row_to_question(row)

    def update_question(self, question_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT * FROM questions WHERE id = ?", (question_id,)).fetchone()
            if not existing:
                raise NotFoundError("Question not found")
            conn.execute(
                """
                UPDATE questions
                SET format = ?, topic_i18n = ?, prompt_i18n = ?, options_i18n = ?,
                    correct_answer_i18n = ?, explanation_i18n = ?
                WHERE id = ?
                """,
                (
                    data.get("format", existing["format"]),
                    json.dumps(data.get("topic_i18n", json.loads(existing["topic_i18n"])), ensure_ascii=False),
                    json.dumps(data.get("prompt_i18n", json.loads(existing["prompt_i18n"])), ensure_ascii=False),
                    json.dumps(data.get("options_i18n", json.loads(existing["options_i18n"])), ensure_ascii=False),
                    json.dumps(data.get("correct_answer_i18n", json.loads(existing["correct_answer_i18n"])), ensure_ascii=False),
                    json.dumps(data.get("explanation_i18n", json.loads(existing["explanation_i18n"])), ensure_ascii=False),
                    question_id,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM questions WHERE id = ?", (question_id,)).fetchone()
            return self._row_to_question(row)

    def delete_question(self, question_id: str) -> None:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM questions WHERE id = ?", (question_id,))
            conn.commit()
            if cur.rowcount == 0:
                raise NotFoundError("Question not found")


class SupabaseStore(BaseStore):
    backend_name = "supabase"

    def __init__(self, url: str, service_key: str) -> None:
        self.base_url = f"{url.rstrip('/')}/rest/v1"
        self.headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }

    def _req(self, method: str, table: str, params=None, json_body=None, extra_headers=None):
        headers = dict(self.headers)
        if extra_headers:
            headers.update(extra_headers)
        return requests.request(
            method, f"{self.base_url}/{table}", headers=headers, params=params, json=json_body, timeout=15
        )

    def ensure_seeded(self) -> None:
        resp = self._req("GET", "questions", params={"is_default": "eq.true", "select": "id"})
        resp.raise_for_status()
        default_ids = {q["id"] for q in DEFAULT_QUESTIONS}
        existing_ids = {r["id"] for r in resp.json()}
        if existing_ids != default_ids:
            self._req("DELETE", "questions", params={"is_default": "eq.true"}).raise_for_status()
            now = datetime.now(settings.timezone).isoformat()
            payload = [
                {
                    "id": q["id"],
                    "teacher_id": None,
                    "format": q["format"],
                    "topic_i18n": q["topic_i18n"],
                    "prompt_i18n": q["prompt_i18n"],
                    "options_i18n": q["options_i18n"],
                    "correct_answer_i18n": q["correct_answer_i18n"],
                    "explanation_i18n": q["explanation_i18n"],
                    "is_default": True,
                    "created_at": now,
                }
                for q in DEFAULT_QUESTIONS
            ]
            self._req("POST", "questions", json_body=payload).raise_for_status()

        s_resp = self._req("GET", "app_settings", params={"key": "eq.noise_threshold", "select": "key"})
        s_resp.raise_for_status()
        if not s_resp.json():
            self._req(
                "POST",
                "app_settings",
                json_body={"key": "noise_threshold", "value": 65},
                extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"},
            )

    def get_noise_threshold(self) -> int:
        resp = self._req("GET", "app_settings", params={"key": "eq.noise_threshold", "select": "value"})
        resp.raise_for_status()
        rows = resp.json()
        if not rows:
            return 65
        try:
            return max(0, min(100, int(rows[0]["value"])))
        except Exception:
            return 65

    def set_noise_threshold(self, value: int) -> int:
        clamped = max(0, min(100, int(value)))
        now = datetime.now(settings.timezone).isoformat()
        self._req(
            "POST",
            "app_settings",
            json_body={"key": "noise_threshold", "value": clamped, "updated_at": now},
            extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"},
        ).raise_for_status()
        return clamped

    def register_teacher(self, username: str, display_name: str, password: str) -> Dict[str, Any]:
        clean_user = username.strip().lower()
        clean_name = display_name.strip() or clean_user
        if len(clean_user) < 3:
            raise ValueError("Username must be at least 3 characters")
        if len(password) < 4:
            raise ValueError("Password must be at least 4 characters")
        payload = {
            "id": f"tch-{uuid.uuid4().hex[:12]}",
            "username": clean_user,
            "display_name": clean_name,
            "password_hash": hash_password(password),
            "created_at": datetime.now(settings.timezone).isoformat(),
        }
        resp = self._req("POST", "teachers", json_body=payload)
        if resp.status_code == 409:
            raise DuplicateError("Teacher username already exists")
        resp.raise_for_status()
        row = resp.json()[0]
        return {k: row[k] for k in ("id", "username", "display_name", "created_at")}

    def authenticate_teacher(self, username: str, password: str) -> Dict[str, Any]:
        resp = self._req("GET", "teachers", params={"username": f"ilike.{username.strip().lower()}", "select": "*"})
        resp.raise_for_status()
        rows = resp.json()
        if not rows or not verify_password(password, rows[0]["password_hash"]):
            raise AuthError("Invalid teacher username or password")
        row = rows[0]
        return {k: row[k] for k in ("id", "username", "display_name", "created_at")}

    def authenticate_student(self, username: str, password: str) -> Dict[str, Any]:
        resp = self._req("GET", "students", params={"username": f"ilike.{username.strip().lower()}", "select": "*"})
        resp.raise_for_status()
        rows = resp.json()
        if not rows or not verify_password(password, rows[0]["password_hash"]):
            raise AuthError("Invalid student username or PIN/password")
        row = dict(rows[0])
        row.pop("password_hash", None)
        return row

    def create_session(self, role: str, user_id: str, teacher_id: str) -> str:
        token = create_session_token()
        now = datetime.now(settings.timezone)
        payload = {
            "token": token,
            "role": role,
            "user_id": user_id,
            "teacher_id": teacher_id,
            "expires_at": (now + timedelta(days=30)).isoformat(),
            "created_at": now.isoformat(),
        }
        self._req("POST", "sessions", json_body=payload).raise_for_status()
        return token

    def get_session(self, token: str) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        resp = self._req("GET", "sessions", params={"token": f"eq.{token}", "select": "*"})
        resp.raise_for_status()
        rows = resp.json()
        return rows[0] if rows else None

    def delete_session(self, token: str) -> None:
        self._req("DELETE", "sessions", params={"token": f"eq.{token}"})

    def get_teacher_by_id(self, teacher_id: str) -> Optional[Dict[str, Any]]:
        resp = self._req("GET", "teachers", params={"id": f"eq.{teacher_id}", "select": "id,username,display_name,created_at"})
        resp.raise_for_status()
        rows = resp.json()
        return rows[0] if rows else None

    def list_teachers(self) -> List[Dict[str, Any]]:
        resp = self._req("GET", "teachers", params={"select": "id,username,display_name,created_at", "order": "created_at.asc"})
        resp.raise_for_status()
        return resp.json()

    def list_students(self, teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
        params = {"select": "id,teacher_id,name,username,pin_code,season_goals,season_attempts,created_at", "order": "season_goals.desc,name.asc"}
        if teacher_id:
            params["teacher_id"] = f"eq.{teacher_id}"
        resp = self._req("GET", "students", params=params)
        resp.raise_for_status()
        return resp.json()

    def get_student_by_id(self, student_id: str) -> Optional[Dict[str, Any]]:
        resp = self._req("GET", "students", params={"id": f"eq.{student_id}", "select": "id,teacher_id,name,username,pin_code,season_goals,season_attempts,created_at"})
        resp.raise_for_status()
        rows = resp.json()
        return rows[0] if rows else None

    def create_student(self, teacher_id: str, name: str, username: Optional[str] = None, pin_code: Optional[str] = None) -> Dict[str, Any]:
        clean_name = name.strip()
        if not clean_name:
            raise ValueError("Student name cannot be empty")
        existing = self.list_students()
        existing_usernames = {s["username"].lower() for s in existing}
        if username and username.strip():
            clean_user = username.strip().lower()
            if clean_user in existing_usernames:
                raise DuplicateError("Student username already exists")
        else:
            clean_user = generate_student_username(clean_name, existing_usernames)
        clean_pin = pin_code.strip() if pin_code and pin_code.strip() else generate_student_pin(4)
        payload = {
            "id": f"stu-{uuid.uuid4().hex[:12]}",
            "teacher_id": teacher_id,
            "name": clean_name,
            "username": clean_user,
            "pin_code": clean_pin,
            "password_hash": hash_password(clean_pin),
            "season_goals": 0,
            "season_attempts": 0,
            "created_at": datetime.now(settings.timezone).isoformat(),
        }
        resp = self._req("POST", "students", json_body=payload)
        if resp.status_code == 409:
            raise DuplicateError("Student username already exists")
        resp.raise_for_status()
        row = dict(resp.json()[0])
        row.pop("password_hash", None)
        return row

    def create_students_bulk(self, teacher_id: str, names: List[str]) -> List[Dict[str, Any]]:
        existing_usernames = {s["username"].lower() for s in self.list_students()}
        now = datetime.now(settings.timezone).isoformat()
        payload = []
        for raw_name in names:
            clean_name = raw_name.strip()
            if not clean_name:
                continue
            uname = generate_student_username(clean_name, existing_usernames)
            existing_usernames.add(uname)
            pin = generate_student_pin(4)
            payload.append(
                {
                    "id": f"stu-{uuid.uuid4().hex[:12]}",
                    "teacher_id": teacher_id,
                    "name": clean_name,
                    "username": uname,
                    "pin_code": pin,
                    "password_hash": hash_password(pin),
                    "season_goals": 0,
                    "season_attempts": 0,
                    "created_at": now,
                }
            )
        if not payload:
            return []
        resp = self._req("POST", "students", json_body=payload)
        resp.raise_for_status()
        rows = resp.json()
        for r in rows:
            r.pop("password_hash", None)
        return rows

    def update_student(self, student_id: str, name: Optional[str] = None, username: Optional[str] = None, pin_code: Optional[str] = None, reset_pin: bool = False) -> Dict[str, Any]:
        current = self.get_student_by_id(student_id)
        if not current:
            raise NotFoundError("Student not found")
        patch: Dict[str, Any] = {}
        if name is not None and name.strip():
            patch["name"] = name.strip()
        if username is not None and username.strip():
            patch["username"] = username.strip().lower()
        if reset_pin:
            new_pin = generate_student_pin(4)
            patch["pin_code"] = new_pin
            patch["password_hash"] = hash_password(new_pin)
        elif pin_code is not None and pin_code.strip():
            patch["pin_code"] = pin_code.strip()
            patch["password_hash"] = hash_password(pin_code.strip())
        if not patch:
            return current
        resp = self._req("PATCH", "students", params={"id": f"eq.{student_id}"}, json_body=patch)
        if resp.status_code == 409:
            raise DuplicateError("Student username already exists")
        resp.raise_for_status()
        row = dict(resp.json()[0])
        row.pop("password_hash", None)
        return row

    def delete_student(self, student_id: str) -> None:
        self._req("DELETE", "sessions", params={"user_id": f"eq.{student_id}"})
        resp = self._req("DELETE", "students", params={"id": f"eq.{student_id}"})
        resp.raise_for_status()
        if not resp.json():
            raise NotFoundError("Student not found")

    def get_daily_shots_for_date(self, shot_date: str) -> Dict[str, Dict[str, Any]]:
        resp = self._req("GET", "daily_shots", params={"shot_date": f"eq.{shot_date}", "select": "*"})
        resp.raise_for_status()
        return {row["student_id"]: row for row in resp.json()}

    def get_student_shot_history(self, student_id: str, limit: int = 14) -> List[Dict[str, Any]]:
        resp = self._req("GET", "daily_shots", params={"student_id": f"eq.{student_id}", "order": "shot_date.desc,created_at.desc", "limit": str(limit)})
        resp.raise_for_status()
        return resp.json()

    def record_daily_shot(self, student_id: str, shot_date: str, question_id: str, lang: str, submitted_answer: str, is_correct: bool, focus_zone: str = "prepared") -> Dict[str, Any]:
        student = self.get_student_by_id(student_id)
        if not student:
            raise NotFoundError("Student not found")
        payload = {
            "id": f"shot-{uuid.uuid4().hex[:12]}",
            "student_id": student_id,
            "shot_date": shot_date,
            "question_id": question_id,
            "focus_zone": focus_zone or "prepared",
            "lang": lang,
            "submitted_answer": submitted_answer,
            "is_correct": bool(is_correct),
            "scored_goal": bool(is_correct),
            "created_at": datetime.now(settings.timezone).isoformat(),
        }
        ins = self._req("POST", "daily_shots", json_body=payload)
        if ins.status_code == 400 and "focus_zone" in ins.text:
            payload.pop("focus_zone", None)
            ins = self._req("POST", "daily_shots", json_body=payload)
        if ins.status_code == 409 or (ins.status_code >= 400 and "23505" in ins.text):
            raise AlreadyShotTodayError("Daily shot already used for today")
        ins.raise_for_status()
        upd = self._req(
            "PATCH",
            "students",
            params={"id": f"eq.{student_id}"},
            json_body={
                "season_goals": int(student["season_goals"]) + (1 if is_correct else 0),
                "season_attempts": int(student["season_attempts"]) + 1,
            },
        )
        upd.raise_for_status()
        row = dict(upd.json()[0])
        row.pop("password_hash", None)
        return row

    def record_showcase_shot(self, student_id: str, is_correct: bool, count_towards_season: bool = True) -> Dict[str, Any]:
        student = self.get_student_by_id(student_id)
        if not student:
            raise NotFoundError("Student not found")
        if not count_towards_season:
            return student
        upd = self._req(
            "PATCH",
            "students",
            params={"id": f"eq.{student_id}"},
            json_body={
                "season_goals": int(student["season_goals"]) + (1 if is_correct else 0),
                "season_attempts": int(student["season_attempts"]) + 1,
            },
        )
        upd.raise_for_status()
        row = dict(upd.json()[0])
        row.pop("password_hash", None)
        return row

    def list_questions(self, fmt: Optional[str] = None, search: Optional[str] = None, teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
        params = {"select": "*", "order": "is_default.asc,created_at.desc,id.asc"}
        if fmt and fmt != "all":
            params["format"] = f"eq.{fmt}"
        resp = self._req("GET", "questions", params=params)
        resp.raise_for_status()
        rows = resp.json()
        if teacher_id:
            rows = [q for q in rows if q.get("teacher_id") in (None, teacher_id)]
        if search and search.strip():
            term = search.strip().lower()
            rows = [
                q for q in rows
                if term in json.dumps([q.get("topic_i18n"), q.get("prompt_i18n"), q.get("explanation_i18n")], ensure_ascii=False).lower()
            ]
        return rows

    def get_question(self, question_id: str) -> Optional[Dict[str, Any]]:
        resp = self._req("GET", "questions", params={"id": f"eq.{question_id}", "select": "*"})
        resp.raise_for_status()
        rows = resp.json()
        return rows[0] if rows else None

    def create_question(self, teacher_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        payload = {
            "id": f"q-{uuid.uuid4().hex[:12]}",
            "teacher_id": teacher_id,
            "format": data["format"],
            "topic_i18n": data["topic_i18n"],
            "prompt_i18n": data["prompt_i18n"],
            "options_i18n": data["options_i18n"],
            "correct_answer_i18n": data["correct_answer_i18n"],
            "explanation_i18n": data["explanation_i18n"],
            "is_default": False,
            "created_at": datetime.now(settings.timezone).isoformat(),
        }
        resp = self._req("POST", "questions", json_body=payload)
        resp.raise_for_status()
        return resp.json()[0]

    def update_question(self, question_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        resp = self._req("PATCH", "questions", params={"id": f"eq.{question_id}"}, json_body=data)
        resp.raise_for_status()
        rows = resp.json()
        if not rows:
            raise NotFoundError("Question not found")
        return rows[0]

    def delete_question(self, question_id: str) -> None:
        resp = self._req("DELETE", "questions", params={"id": f"eq.{question_id}"})
        resp.raise_for_status()
        if not resp.json():
            raise NotFoundError("Question not found")


def create_store() -> BaseStore:
    if settings.using_supabase:
        store: BaseStore = SupabaseStore(settings.supabase_url, settings.supabase_service_key)
    else:
        store = SQLiteStore(settings.db_path)
    store.ensure_seeded()
    return store
