"""Learn weight proposals from staff decisions. Proposals never go live without an admin."""
import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from .matching import DEFAULT_WEIGHTS, REVIEW, _score
from .models import MatchSuggestion, WeightSet

KEYS = ["name", "email", "phone", "amount"]
MIN_REVIEWED = 30


def _reviewed(s: Session):
    rows = s.scalars(select(MatchSuggestion).where(MatchSuggestion.status.in_(["approved", "rejected"]))).all()
    # an approval that picked a different donor than suggested counts as a rejection of the suggestion
    return [(r.features, r.status == "approved") for r in rows]


def agreement(samples, weights):
    ok = sum((_score(f, weights) >= REVIEW) == y for f, y in samples)
    return ok / len(samples)


def propose(s: Session, current: dict):
    from sklearn.linear_model import LogisticRegression

    samples = _reviewed(s)
    yes = sum(1 for _, y in samples if y)
    if len(samples) < MIN_REVIEWED or yes == 0 or yes == len(samples):
        return None, (f"Not enough reviewed matches yet. Need at least {MIN_REVIEWED} decisions including both "
                      f"approvals and rejections (have {len(samples)}).")
    X = np.array([[f.get(k, 0.5) for k in KEYS] for f, _ in samples])
    y = np.array([int(v) for _, v in samples])
    clf = LogisticRegression(class_weight="balanced", C=1.0, max_iter=500).fit(X, y)
    raw = np.clip(clf.coef_[0], 0.05, None)
    new = {k: round(float(v / raw.sum()), 3) for k, v in zip(KEYS, raw)}
    new["name"] = round(1 - sum(v for k, v in new.items() if k != "name"), 3)
    before, after = agreement(samples, current), agreement(samples, new)
    note = (f"Learned from {len(samples)} staff decisions. Agreement with staff on those decisions: "
            f"{before:.0%} with current weights, {after:.0%} with proposed weights.")
    ws = WeightSet(weights=new, status="proposed", note=note)
    s.add(ws)
    s.flush()
    return ws, note
