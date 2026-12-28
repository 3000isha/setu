"""Step 2 of the workflow: check uploaded files before anything is matched."""
from collections import defaultdict

from rapidfuzz import fuzz

from .normalize import clean, norm_email, norm_name, norm_phone

DONOR_REQUIRED = ["donor_id", "name"]
TXN_REQUIRED = ["txn_id", "date", "amount"]


def _columns_report(rows, required):
    cols = set(rows[0].keys()) if rows else set()
    return [c for c in required if c not in cols]


def validate_donors(rows):
    issues = []
    missing = _columns_report(rows, DONOR_REQUIRED)
    if missing:
        return {"ok": False, "issues": [{"row": 0, "type": "missing_column", "detail": ", ".join(missing)}], "duplicates": []}
    seen = set()
    for i, r in enumerate(rows, start=2):
        if not clean(r.get("name")):
            issues.append({"row": i, "type": "missing_name", "detail": r.get("donor_id", "")})
        if clean(r.get("email")) and not norm_email(r["email"]):
            issues.append({"row": i, "type": "bad_email", "detail": r["email"]})
        if clean(r.get("phone")) and not norm_phone(r["phone"]):
            issues.append({"row": i, "type": "bad_phone", "detail": r["phone"]})
        if r["donor_id"] in seen:
            issues.append({"row": i, "type": "duplicate_id", "detail": r["donor_id"]})
        seen.add(r["donor_id"])
        if not clean(r.get("email")) and not clean(r.get("phone")):
            issues.append({"row": i, "type": "no_contact", "detail": r["donor_id"]})
    return {"ok": not any(x["type"] in {"missing_column", "duplicate_id"} for x in issues),
            "issues": issues, "duplicates": find_duplicate_donors(rows)}


def validate_transactions(rows):
    issues = []
    missing = _columns_report(rows, TXN_REQUIRED)
    if missing:
        return {"ok": False, "issues": [{"row": 0, "type": "missing_column", "detail": ", ".join(missing)}]}
    seen = set()
    for i, r in enumerate(rows, start=2):
        try:
            if float(r["amount"]) <= 0:
                raise ValueError
        except (TypeError, ValueError):
            issues.append({"row": i, "type": "bad_amount", "detail": str(r.get("amount"))})
        if len(clean(r.get("date"))) < 8:
            issues.append({"row": i, "type": "bad_date", "detail": str(r.get("date"))})
        if r["txn_id"] in seen:
            issues.append({"row": i, "type": "duplicate_txn", "detail": r["txn_id"]})
        seen.add(r["txn_id"])
    return {"ok": not any(x["type"] in {"missing_column", "duplicate_txn"} for x in issues), "issues": issues}


def find_duplicate_donors(rows):
    """Likely same person entered twice: same phone/email, or very similar name in the same block."""
    pairs, seen_pairs = [], set()

    def add(a, b, why):
        key = tuple(sorted((a["donor_id"], b["donor_id"])))
        if key not in seen_pairs:
            seen_pairs.add(key)
            pairs.append({"a": key[0], "b": key[1], "reason": why})

    for field, norm in (("phone", norm_phone), ("email", norm_email)):
        groups = defaultdict(list)
        for r in rows:
            v = norm(r.get(field))
            if v:
                groups[v].append(r)
        for g in groups.values():
            for i in range(len(g)):
                for j in range(i + 1, len(g)):
                    add(g[i], g[j], f"same {field}")
    blocks = defaultdict(list)  # block on surname prefix so we never compare all pairs
    for r in rows:
        toks = norm_name(r.get("name")).split()
        if toks:
            blocks[max(toks, key=len)[:3]].append((norm_name(r["name"]), r))
    for g in blocks.values():
        for i in range(len(g)):
            for j in range(i + 1, len(g)):
                if fuzz.token_sort_ratio(g[i][0], g[j][0]) >= 92 and \
                        clean(g[i][1].get("city")) == clean(g[j][1].get("city")):
                    add(g[i][1], g[j][1], "very similar name, same city")
    return pairs
