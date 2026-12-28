"""Small, dependency-free helpers that turn messy donor/payment fields into comparable forms."""
import re
import unicodedata

TITLES = {"mr", "mrs", "ms", "miss", "dr", "shri", "smt", "sri", "shree", "kumari"}


def clean(v) -> str:
    """Return a stripped string; None/NaN/'nan' become ''."""
    if v is None:
        return ""
    if isinstance(v, float) and v != v:
        return ""
    s = str(v).strip()
    return "" if s.lower() in {"nan", "none", "null"} else s


def _ascii(s: str) -> str:
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def norm_name(s) -> str:
    s = _ascii(clean(s)).lower()
    s = re.sub(r"[^a-z\s]", " ", s)
    return " ".join(t for t in s.split() if t not in TITLES)


def norm_phone(s) -> str:
    digits = re.sub(r"\D", "", clean(s))
    return digits[-10:] if len(digits) >= 10 else ""


def norm_email(s) -> str:
    s = clean(s).lower()
    return s if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", s) else ""


def norm_vpa(s) -> str:
    """UPI ids look like name@bank. Payment ids (pay_XXXX) are not identifiers of a person."""
    s = clean(s).lower()
    return s if "@" in s and " " not in s else ""
