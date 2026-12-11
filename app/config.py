import os
from pathlib import Path
from zoneinfo import ZoneInfo


BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv_if_present() -> None:
    env_path = BASE_DIR / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


_load_dotenv_if_present()


class Settings:
    def __init__(self) -> None:
        self.supabase_url: str = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        self.supabase_service_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        db_rel = os.getenv("DB_PATH", "data/penalty_game.db").strip()
        db_path = Path(db_rel)
        if not db_path.is_absolute():
            db_path = BASE_DIR / db_path
        self.db_path: Path = db_path
        self.teacher_passcode: str = os.getenv("TEACHER_PASSCODE", "TEACHER5").strip() or "TEACHER5"
        tz_name = os.getenv("APP_TIMEZONE", "Asia/Baku").strip() or "Asia/Baku"
        try:
            self.timezone = ZoneInfo(tz_name)
            self.timezone_name = tz_name
        except Exception:
            self.timezone = ZoneInfo("UTC")
            self.timezone_name = "UTC"
        self.port: int = int(os.getenv("PORT", "8000"))

    @property
    def using_supabase(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_key)


settings = Settings()
