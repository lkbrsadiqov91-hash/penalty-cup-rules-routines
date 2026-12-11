import hashlib
import hmac
import re
import secrets


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt, hex_digest = stored_hash.split("$", 2)
        if scheme != "pbkdf2":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
        return hmac.compare_digest(dk.hex(), hex_digest)
    except Exception:
        return False


def create_session_token() -> str:
    return secrets.token_urlsafe(32)


def generate_student_pin(length: int = 4) -> str:
    digits = "23456789"
    return "".join(secrets.choice(digits) for _ in range(length))


def generate_student_username(name: str, existing_usernames: set[str]) -> str:
    slug = re.sub(r"[^a-z0-9]+", "", name.lower().replace("ə", "e").replace("ı", "i").replace("ö", "o").replace("ü", "u").replace("ğ", "g").replace("ş", "s").replace("ç", "c"))
    base = (slug[:8] or "player")
    for _ in range(50):
        num = secrets.randbelow(900) + 100
        cand = f"{base}{num}"
        if cand not in existing_usernames:
            return cand
    return f"{base}{secrets.token_hex(3)}"
