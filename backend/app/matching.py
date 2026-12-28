"""Tiered, explainable matching of payments to donors.

Tier 1 - exact keys: UPI id, email, phone.  Tier 2 - fuzzy name on what is left.
Nothing here writes to the official record: it only produces suggestions for staff review.
"""
from collections import defaultdict
from dataclasses import dataclass, field

from rapidfuzz import fuzz, process

from .normalize import clean, norm_email, norm_name, norm_phone, norm_vpa

DEFAULT_WEIGHTS = {"name": 0.55, "email": 0.15, "phone": 0.15, "amount": 0.15}
HIGH = 0.90          # at or above: pre-sorted into the quick-approve queue
REVIEW = 0.65        # at or above: shown to staff; below: no suggestion
AMBIGUITY_GAP = 0.05  # two candidates this close are flagged for manual choice
NAME_ONLY_CAP = 0.75  # a name alone is never enough evidence for the high band
ONE_CONFLICT_CAP = 0.80   # email or phone contradicts the donor record: must be reviewed
TWO_CONFLICT_CAP = 0.60   # both contradict: treat as a different person (below the review line)


@dataclass
class MatchResult:
    txn_id: str
    donor_id: str | None
    score: float
    tier: str            # exact | fuzzy | none
    band: str            # high | review | low
    ambiguous: bool = False
    features: dict = field(default_factory=dict)
    explanation: str = ""
    alternatives: list = field(default_factory=list)


class DonorIndex:
    def __init__(self, donors):
        self.donors = {d["donor_id"]: d for d in donors}
        self.ids, self.names = [], []
        self.by_email, self.by_phone, self.by_vpa = defaultdict(list), defaultdict(list), defaultdict(list)
        for d in donors:
            did = d["donor_id"]
            self.ids.append(did)
            self.names.append(norm_name(d["name"]))
            for table, val in ((self.by_email, norm_email(d.get("email"))),
                               (self.by_phone, norm_phone(d.get("phone"))),
                               (self.by_vpa, norm_vpa(d.get("upi_vpa")))):
                if val:
                    table[val].append(did)


def _initials_agree(a: str, b: str) -> bool:
    """Every single-letter token on one side must start some token on the other side."""
    ta, tb = a.split(), b.split()
    for x, y in ((ta, tb), (tb, ta)):
        for tok in x:
            if len(tok) == 1 and not any(o.startswith(tok) for o in y if o is not tok):
                return False
    return True


def _name_score(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    s = max(fuzz.token_sort_ratio(a, b), 0.85 * fuzz.token_set_ratio(a, b)) / 100
    return s if _initials_agree(a, b) else s * 0.4


def _features(txn, donor):
    f = {"name": _name_score(norm_name(txn.get("payer_name")), norm_name(donor["name"]))}
    te, de = norm_email(txn.get("payer_email")), norm_email(donor.get("email"))
    if te and de:
        r = fuzz.ratio(te, de) / 100
        f["email"] = 1.0 if te == de else (0.8 if r >= 0.95 else 0.0)  # near-identical = typo; else a different address
    tp, dp = norm_phone(txn.get("payer_phone")), norm_phone(donor.get("phone"))
    if tp and dp:
        f["phone"] = 1.0 if tp == dp else 0.0
    typical = donor.get("typical_amount")
    try:
        typical = float(typical) if clean(typical) else None
        amt = float(txn.get("amount"))
    except (TypeError, ValueError):
        typical, amt = None, None
    if typical and amt:
        ratio = amt / typical
        f["amount"] = 1.0 if ratio == 1 else (0.7 if 0.75 <= ratio <= 1.34 else 0.2)
    return f


def _score(features, weights):
    used = {k: weights[k] for k in features if k in weights}
    total = sum(used.values())
    s = sum(features[k] * w for k, w in used.items()) / total if total else 0.0
    if not any(k in features for k in ("email", "phone")):
        s = min(s, NAME_ONLY_CAP)  # amount is not identity evidence
    conflicts = sum(1 for k in ("email", "phone") if k in features and features[k] < 0.5)
    if conflicts >= 2:
        s = min(s, TWO_CONFLICT_CAP)
    elif conflicts == 1:
        s = min(s, ONE_CONFLICT_CAP)
    return round(s, 4)


def _explain(txn, donor, features, keys, score):
    parts = []
    if "upi" in keys:
        parts.append("UPI id matches exactly")
    if "email" in keys or features.get("email") == 1.0:
        parts.append("email matches exactly")
    elif "email" in features:
        parts.append("email differs from the donor record" if features["email"] < 0.5 else "email is almost the same")
    if "phone" in keys or features.get("phone") == 1.0:
        parts.append("phone matches exactly")
    elif "phone" in features:
        parts.append("phone differs")
    n = features["name"]
    parts.append(f"name '{clean(txn.get('payer_name'))}' vs '{donor['name']}' is {int(n*100)}% similar")
    if "amount" in features:
        parts.append({1.0: "amount equals the donor's usual gift", 0.7: "amount is close to the donor's usual gift"}
                     .get(features["amount"], "amount is unusual for this donor"))
    else:
        parts.append("no gift history to compare amount")
    if not any(k in features for k in ("email", "phone")) and not keys:
        parts.append("no email or phone to confirm identity, so name evidence is weak")
    text = "; ".join(parts)
    return text[0].upper() + text[1:] + "."


def _identifiers(d):
    return {v for v in (norm_email(d.get("email")), norm_phone(d.get("phone")), norm_vpa(d.get("upi_vpa"))) if v}


def _completeness(d):
    return len(_identifiers(d))


def _same_person(a, b):
    """Two donor records that share an email, phone or UPI id are almost certainly one person entered twice."""
    return bool(_identifiers(a) & _identifiers(b))


def _exact_hits(txn, index):
    hits = defaultdict(set)
    for key, val, table in (("upi", norm_vpa(txn.get("reference")), index.by_vpa),
                            ("email", norm_email(txn.get("payer_email")), index.by_email),
                            ("phone", norm_phone(txn.get("payer_phone")), index.by_phone)):
        if val:
            for did in table.get(val, []):
                hits[did].add(key)
    return hits


def match_transaction(txn, index: DonorIndex, weights=None, _candidate_pool=None) -> MatchResult:
    weights = weights or DEFAULT_WEIGHTS
    tid = txn["txn_id"]
    hits = _exact_hits(txn, index)
    tier = "exact" if hits else "fuzzy"
    cand_keys = {}
    if hits:
        cand_keys = dict(hits)
    else:
        q = norm_name(txn.get("payer_name"))
        if q:
            found = process.extract(q, index.names, scorer=fuzz.WRatio, limit=10, score_cutoff=70)
            for _, _, pos in found:
                cand_keys[index.ids[pos]] = set()

    scored = []
    for did, keys in cand_keys.items():
        donor = index.donors[did]
        feats = _features(txn, donor)
        s = _score(feats, weights)
        if keys:  # an exact identifier is strong evidence, but only if the name is not contradictory
            strong = 0.99 if ("upi" in keys or len(keys) >= 2) else 0.95
            s = max(s, strong) if feats["name"] >= 0.5 else min(max(s, REVIEW), 0.80)
            tier_note = "identifier agrees" if feats["name"] >= 0.5 else "identifier matches but the name differs"
        else:
            tier_note = ""
        scored.append((s, did, feats, keys, tier_note))
    scored.sort(key=lambda x: (-x[0], -_completeness(index.donors[x[1]])))

    if not scored or scored[0][0] < REVIEW:
        return MatchResult(tid, None, scored[0][0] if scored else 0.0, "none", "low",
                           explanation="No donor is similar enough; likely a new donor.")
    s, did, feats, keys, note = scored[0]
    top_donor = index.donors[did]
    close = [x for x in scored[1:] if x[0] >= REVIEW and (s - x[0]) < AMBIGUITY_GAP]
    dups = [x for x in close if _same_person(top_donor, index.donors[x[1]])]
    ambiguous = any(x not in dups for x in close)
    band = "high" if (s >= HIGH and not ambiguous) else "review"
    expl = _explain(txn, index.donors[did], feats, keys, s)
    if note and "differs" in note:
        expl += " Check before approving: the identifier matches but the name differs."
    if ambiguous:
        expl += " Another donor scores almost the same, so staff must choose."
    if dups:
        expl += " Donor records " + ", ".join(index.donors[x[1]]["donor_id"] for x in dups) + " look like the same person entered twice; consider merging them."
    alts = [{"donor_id": d, "score": sc, "name": index.donors[d]["name"]} for sc, d, *_ in scored[1:4]]
    return MatchResult(tid, did, s, tier, band, ambiguous, feats, expl, alts)


def match_all(txns, index: DonorIndex, weights=None):
    return [match_transaction(t, index, weights) for t in txns]
