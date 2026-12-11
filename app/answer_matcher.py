import re
import unicodedata
from typing import Any, Dict, List


_EN_CONTRACTIONS = {
    "mustnt": "must not",
    "mustn't": "must not",
    "dont": "do not",
    "don't": "do not",
    "doesnt": "does not",
    "doesn't": "does not",
    "cant": "cannot",
    "can't": "cannot",
    "can not": "cannot",
    "isnt": "is not",
    "isn't": "is not",
    "arent": "are not",
    "aren't": "are not",
    "shouldnt": "should not",
    "shouldn't": "should not",
    "wont": "will not",
    "won't": "will not",
}


def normalize_text(raw: str, lang: str = "en") -> str:
    if not raw:
        return ""
    text = unicodedata.normalize("NFKC", raw)
    # Normalize Turkish/Azerbaijani dotted capital I cleanly before lowercasing
    text = text.replace("İ", "i").replace("\u0307", "")
    text = text.replace("’", "'").replace("‘", "'").replace("`", "'")
    text = text.strip().lower()

    # Remove punctuation characters anywhere in typed input so trailing periods/commas never fail
    text = re.sub(r"[.,!?;:\"'()\[\]{}\-_/\\]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()

    if lang == "en":
        tokens = text.split(" ")
        expanded: List[str] = []
        for token in tokens:
            expanded.append(_EN_CONTRACTIONS.get(token, token))
        text = " ".join(expanded).replace("can not", "cannot")
        text = re.sub(r"\s+", " ", text).strip()

    return text


def get_lang_value(i18n_map: Dict[str, Any], lang: str, fallback_default: Any = "") -> Any:
    if not isinstance(i18n_map, dict):
        return fallback_default
    for code in (lang, "en", "az", "tr"):
        val = i18n_map.get(code)
        if isinstance(val, list):
            if any(str(item).strip() for item in val):
                return val
        elif val is not None and str(val).strip():
            return val
    return fallback_default


def check_answer(fmt: str, submitted: str, correct_answer_i18n: Dict[str, Any], lang: str = "en") -> bool:
    expected_raw = str(get_lang_value(correct_answer_i18n, lang, ""))
    if fmt == "tf":
        sub = normalize_text(submitted, lang)
        exp = normalize_text(expected_raw, lang)
        true_vals = {"true", "t", "yes", "1", "doğru", "dogru", "düz", "duz", "bəli", "beli", "evet"}
        false_vals = {"false", "f", "no", "0", "yanlış", "yanlis", "səhv", "sehv", "xeyr", "hayır", "hayir"}
        if exp in true_vals:
            return sub in true_vals
        if exp in false_vals:
            return sub in false_vals
        return sub == exp

    if fmt == "mcq":
        return normalize_text(submitted, lang) == normalize_text(expected_raw, lang)

    # Typed / fill-in-the-blank: check against active language variants AND fallback to any provided language variants
    sub_norm = normalize_text(submitted, lang)
    if not sub_norm:
        return False

    variants = [v.strip() for v in expected_raw.split("|") if v.strip()]
    for variant in variants:
        if sub_norm == normalize_text(variant, lang):
            return True
    return False


def display_expected_answer(fmt: str, correct_answer_i18n: Dict[str, Any], lang: str = "en") -> str:
    expected_raw = str(get_lang_value(correct_answer_i18n, lang, ""))
    if fmt == "typed":
        variants = [v.strip() for v in expected_raw.split("|") if v.strip()]
        return variants[0] if variants else expected_raw
    return expected_raw
