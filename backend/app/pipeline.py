"""Import, match and review. The official record changes ONLY in approve()."""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .matching import DEFAULT_WEIGHTS, DonorIndex, match_all
from .models import AuditLog, Donor, MatchSuggestion, Transaction, WeightSet
from .normalize import clean


def audit(s: Session, actor, action, entity="", entity_id="", **detail):
    s.add(AuditLog(actor=actor, action=action, entity=entity, entity_id=str(entity_id), detail=detail))


def active_weights(s: Session):
    ws = s.scalars(select(WeightSet).where(WeightSet.status == "active").order_by(WeightSet.id.desc())).first()
    if ws is None:
        ws = WeightSet(weights=dict(DEFAULT_WEIGHTS), status="active", note="Default weights", approved_by="system")
        s.add(ws)
        s.flush()
    return ws


def import_donors(s: Session, rows, actor="system", source="csv"):
    existing = set(s.scalars(select(Donor.id)))
    new = 0
    for r in rows:
        if r["donor_id"] in existing:
            continue
        ta = clean(r.get("typical_amount"))
        s.add(Donor(id=r["donor_id"], name=clean(r["name"]), email=clean(r.get("email")), phone=clean(r.get("phone")),
                    city=clean(r.get("city")), upi_vpa=clean(r.get("upi_vpa")),
                    typical_amount=float(ta) if ta else None, donor_type=clean(r.get("donor_type")) or "one-time"))
        new += 1
    audit(s, actor, "import_donors", "donors", source, rows=len(rows), new=new)
    s.commit()
    return new


def import_transactions(s: Session, rows, actor="system", source="csv"):
    existing = set(s.scalars(select(Transaction.id)))
    new = 0
    for r in rows:
        if r["txn_id"] in existing:
            continue
        s.add(Transaction(id=r["txn_id"], date=clean(r["date"]), amount=float(r["amount"]), channel=clean(r.get("channel")),
                          payer_name=clean(r.get("payer_name")), payer_email=clean(r.get("payer_email")),
                          payer_phone=clean(r.get("payer_phone")), reference=clean(r.get("reference")),
                          campaign=clean(r.get("campaign")), source=source))
        new += 1
    audit(s, actor, "import_transactions", "transactions", source, rows=len(rows), new=new, skipped_duplicates=len(rows) - new)
    s.commit()
    return new


def _donor_dicts(s):
    return [{"donor_id": d.id, "name": d.name, "email": d.email, "phone": d.phone, "upi_vpa": d.upi_vpa,
             "typical_amount": d.typical_amount, "city": d.city} for d in s.scalars(select(Donor))]


def run_matching(s: Session, actor="system"):
    ws = active_weights(s)
    index = DonorIndex(_donor_dicts(s))
    pending = {x for x in s.scalars(select(MatchSuggestion.txn_id).where(MatchSuggestion.status.in_(["suggested", "unresolved"])))}
    txns = [t for t in s.scalars(select(Transaction).where(Transaction.match_status == "unmatched")) if t.id not in pending]
    dicts = [{"txn_id": t.id, "payer_name": t.payer_name, "payer_email": t.payer_email, "payer_phone": t.payer_phone,
              "reference": t.reference, "amount": t.amount} for t in txns]
    created = {"high": 0, "review": 0, "none": 0}
    for res in match_all(dicts, index, ws.weights):
        if res.donor_id is None or res.band == "low":
            created["none"] += 1
            continue
        s.add(MatchSuggestion(txn_id=res.txn_id, donor_id=res.donor_id, score=res.score, tier=res.tier, band=res.band,
                              ambiguous=res.ambiguous, explanation=res.explanation, features=res.features,
                              alternatives=res.alternatives, weight_set_id=ws.id))
        created[res.band] += 1
    audit(s, actor, "run_matching", "transactions", "", weight_set=ws.id, **created)
    s.commit()
    return created


def _decide(s, suggestion_id, actor, status, donor_id=None):
    sg = s.get(MatchSuggestion, suggestion_id)
    if sg is None or sg.status not in ("suggested", "unresolved"):
        raise ValueError("Suggestion is not open for review")
    sg.status, sg.reviewed_by, sg.reviewed_at = status, actor, datetime.now(timezone.utc)
    return sg


def approve(s: Session, suggestion_id, actor, donor_id=None):
    """Approve the suggested donor, or pick another donor (e.g. from the alternatives)."""
    sg = _decide(s, suggestion_id, actor, "approved")
    chosen = donor_id or sg.donor_id
    t = s.get(Transaction, sg.txn_id)
    t.donor_id, t.match_status, t.ack_status = chosen, "matched", "pending"
    audit(s, actor, "approve_match", "transaction", t.id, donor_id=chosen, suggested=sg.donor_id, score=sg.score,
          overridden=chosen != sg.donor_id)
    s.commit()
    return t


def reject(s: Session, suggestion_id, actor):
    sg = _decide(s, suggestion_id, actor, "rejected")
    audit(s, actor, "reject_match", "transaction", sg.txn_id, suggested=sg.donor_id, score=sg.score)
    s.commit()


def leave_unresolved(s: Session, suggestion_id, actor):
    sg = _decide(s, suggestion_id, actor, "unresolved")
    audit(s, actor, "leave_unresolved", "transaction", sg.txn_id, suggested=sg.donor_id)
    s.commit()
