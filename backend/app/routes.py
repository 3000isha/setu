import hashlib
import hmac
import json
import os
import random
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy import extract, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import pipeline, weights as weightlib, ai
from .auth import current_user, require_admin
from .db import get_session
from .models import AppSetting, AuditLog, Donor, MatchSuggestion, Transaction, User, WeightSet
from .readers import read_rows
from .synth import _fmt_phone, _name_variant
from .validation import validate_donors, validate_transactions

router = APIRouter()
RAZORPAY_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "demo-secret")


# ---------- imports ----------
async def _import(kind, file: UploadFile, dry_run: bool, s: Session, user: User):
    try:
        rows = read_rows(file.filename or "", await file.read(), kind)
    except Exception as e:
        raise HTTPException(400, f"Could not read the file: {e}")
    if not rows:
        raise HTTPException(400, "The file has no rows.")
    report = validate_donors(rows) if kind == "donors" else validate_transactions(rows)
    if not report["ok"]:
        raise HTTPException(422, {"message": "Fix these problems and upload again.", "report": report})
    if dry_run:
        return {"dry_run": True, "rows": len(rows), "report": report}
    new = (pipeline.import_donors if kind == "donors" else pipeline.import_transactions)(
        s, rows, actor=user.username, source=file.filename)
    return {"dry_run": False, "rows": len(rows), "new": new, "report": report}


@router.post("/imports/donors", tags=["imports"])
async def import_donors(file: UploadFile = File(...), dry_run: bool = False, s: Session = Depends(get_session),
                        user: User = Depends(current_user)):
    return await _import("donors", file, dry_run, s, user)


@router.post("/imports/transactions", tags=["imports"])
async def import_transactions(file: UploadFile = File(...), dry_run: bool = False, s: Session = Depends(get_session),
                              user: User = Depends(current_user)):
    return await _import("transactions", file, dry_run, s, user)


@router.post("/matching/run", tags=["matching"])
def run_matching(s: Session = Depends(get_session), user: User = Depends(current_user)):
    return pipeline.run_matching(s, actor=user.username)


# ---------- review queue ----------
def _suggestion_out(sg, t, d):
    return {"id": sg.id, "band": sg.band, "score": sg.score, "tier": sg.tier, "ambiguous": sg.ambiguous,
            "explanation": sg.explanation, "features": sg.features, "alternatives": sg.alternatives, "status": sg.status,
            "txn": {"id": t.id, "date": t.date, "amount": t.amount, "channel": t.channel, "payer_name": t.payer_name,
                    "payer_email": t.payer_email, "payer_phone": t.payer_phone, "reference": t.reference,
                    "campaign": t.campaign},
            "donor": {"id": d.id, "name": d.name, "email": d.email, "phone": d.phone, "city": d.city}}


@router.get("/suggestions", tags=["review"])
def list_suggestions(status: str = "suggested", band: str | None = None, ambiguous: bool | None = None,
                     limit: int = Query(50, le=200), offset: int = 0, s: Session = Depends(get_session),
                     user: User = Depends(current_user)):
    q = (select(MatchSuggestion, Transaction, Donor).join(Transaction, Transaction.id == MatchSuggestion.txn_id)
         .join(Donor, Donor.id == MatchSuggestion.donor_id).where(MatchSuggestion.status == status))
    if band:
        q = q.where(MatchSuggestion.band == band)
    if ambiguous is not None:
        q = q.where(MatchSuggestion.ambiguous.is_(ambiguous))
    total = s.scalar(select(func.count()).select_from(q.subquery()))
    rows = s.execute(q.order_by(MatchSuggestion.score.desc(), MatchSuggestion.id).limit(limit).offset(offset)).all()
    return {"total": total, "items": [_suggestion_out(*r) for r in rows]}


class Decision(BaseModel):
    donor_id: str | None = None   # approve a different donor than suggested


def _review(fn, s, sid, *a):
    try:
        return fn(s, sid, *a)
    except ValueError as e:
        raise HTTPException(409, str(e))


@router.post("/suggestions/{sid}/approve", tags=["review"])
def approve(sid: int, body: Decision | None = None, s: Session = Depends(get_session), user: User = Depends(current_user)):
    donor_id = body.donor_id if body else None
    if donor_id and not s.get(Donor, donor_id):
        raise HTTPException(404, "That donor does not exist.")
    _review(pipeline.approve, s, sid, user.username, donor_id)
    return {"ok": True}


@router.post("/suggestions/{sid}/reject", tags=["review"])
def reject(sid: int, s: Session = Depends(get_session), user: User = Depends(current_user)):
    _review(pipeline.reject, s, sid, user.username)
    return {"ok": True}


@router.post("/suggestions/{sid}/unresolved", tags=["review"])
def unresolved(sid: int, s: Session = Depends(get_session), user: User = Depends(current_user)):
    _review(pipeline.leave_unresolved, s, sid, user.username)
    return {"ok": True}


class Bulk(BaseModel):
    ids: list[int]


@router.post("/suggestions/bulk-approve", tags=["review"])
def bulk_approve(body: Bulk, s: Session = Depends(get_session), user: User = Depends(current_user)):
    """Quick-approve for the high-confidence queue only. Ambiguous or review-band items are refused."""
    if len(body.ids) > 200:
        raise HTTPException(400, "Approve at most 200 at a time.")
    done, skipped = 0, []
    for sid in body.ids:
        sg = s.get(MatchSuggestion, sid)
        if not sg or sg.status != "suggested" or sg.band != "high" or sg.ambiguous:
            skipped.append(sid)
            continue
        pipeline.approve(s, sid, user.username)
        done += 1
    return {"approved": done, "skipped": skipped}

# ---------- new donor queue ----------

class NewDonorRequest(BaseModel):
    name: str
    email: str = ""
    phone: str = ""
    city: str = ""


class LinkDonorRequest(BaseModel):
    donor_id: str


@router.get("/new-donors", tags=["new donors"])
def list_new_donors(
    status: str = "unmatched",
    limit: int = Query(100, le=200),
    offset: int = 0,
    s: Session = Depends(get_session),
    user: User = Depends(current_user)
):
    if status not in ("unmatched", "set_aside"):
        raise HTTPException(400, "Status must be unmatched or set_aside.")

    active_suggestions = (
        select(MatchSuggestion.txn_id)
        .where(MatchSuggestion.status.in_(["suggested", "unresolved"]))
    )

    q = select(Transaction).where(
        Transaction.donor_id.is_(None),
        Transaction.match_status == status,
        Transaction.id.not_in(active_suggestions)
    )

    total = s.scalar(select(func.count()).select_from(q.subquery())) or 0

    rows = s.scalars(
        q.order_by(Transaction.date.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return {
        "total": total,
        "items": [
            {
                "id": t.id,
                "date": t.date,
                "amount": t.amount,
                "channel": t.channel,
                "payer_name": t.payer_name,
                "payer_email": t.payer_email,
                "payer_phone": t.payer_phone,
                "reference": t.reference,
                "campaign": t.campaign,
                "status": t.match_status
            }
            for t in rows
        ]
    }


@router.post("/transactions/{txn_id}/add-donor", tags=["new donors"])
def add_new_donor(
    txn_id: str,
    body: NewDonorRequest,
    s: Session = Depends(get_session),
    user: User = Depends(current_user)
):
    txn = s.get(Transaction, txn_id)

    if not txn:
        raise HTTPException(404, "Transaction not found.")

    if txn.donor_id or txn.match_status == "matched":
        raise HTTPException(409, "This transaction is already linked to a donor.")

    name = body.name.strip()
    email = body.email.strip()
    phone = body.phone.strip()

    if not name:
        raise HTTPException(400, "Donor name is required.")

    # Prevent accidental duplicate donor profiles.
    duplicate_conditions = []

    if email:
        duplicate_conditions.append(Donor.email.ilike(email))

    if phone:
        duplicate_conditions.append(Donor.phone == phone)

    if duplicate_conditions:
        duplicate = s.scalar(
            select(Donor).where(or_(*duplicate_conditions))
        )

        if duplicate:
            raise HTTPException(
                409,
                f"Possible existing donor found: {duplicate.id} - {duplicate.name}. Use Match Existing Donor instead."
            )

    # Continue the D00001-style numeric ID sequence.
    existing_ids = s.scalars(select(Donor.id)).all()
    highest = 0

    for donor_id in existing_ids:
        if donor_id.startswith("D") and donor_id[1:].isdigit():
            highest = max(highest, int(donor_id[1:]))

    new_id = f"D{highest + 1:05d}"

    while s.get(Donor, new_id):
        highest += 1
        new_id = f"D{highest + 1:05d}"

    donor = Donor(
        id=new_id,
        name=name,
        email=email,
        phone=phone,
        city=body.city.strip()
    )

    s.add(donor)
    s.flush()

    txn.donor_id = new_id
    txn.match_status = "matched"
    txn.ack_status = "pending"

    pipeline.audit(
        s,
        user.username,
        "add_new_donor",
        "transaction",
        txn.id,
        donor_id=new_id
    )

    s.commit()

    return {
        "ok": True,
        "donor_id": new_id,
        "donor_name": name,
        "transaction_id": txn.id
    }


@router.post("/transactions/{txn_id}/link-donor", tags=["new donors"])
def link_existing_donor(
    txn_id: str,
    body: LinkDonorRequest,
    s: Session = Depends(get_session),
    user: User = Depends(current_user)
):
    txn = s.get(Transaction, txn_id)

    if not txn:
        raise HTTPException(404, "Transaction not found.")

    if txn.donor_id or txn.match_status == "matched":
        raise HTTPException(409, "This transaction is already linked.")

    donor = s.get(Donor, body.donor_id)

    if not donor:
        raise HTTPException(404, "Donor not found.")

    txn.donor_id = donor.id
    txn.match_status = "matched"
    txn.ack_status = "pending"

    pipeline.audit(
        s,
        user.username,
        "link_existing_donor",
        "transaction",
        txn.id,
        donor_id=donor.id
    )

    s.commit()

    return {
        "ok": True,
        "donor_id": donor.id,
        "donor_name": donor.name,
        "transaction_id": txn.id
    }


@router.post("/transactions/{txn_id}/set-aside", tags=["new donors"])
def set_aside_transaction(
    txn_id: str,
    s: Session = Depends(get_session),
    user: User = Depends(current_user)
):
    txn = s.get(Transaction, txn_id)

    if not txn:
        raise HTTPException(404, "Transaction not found.")

    if txn.donor_id or txn.match_status == "matched":
        raise HTTPException(409, "This transaction is already linked.")

    txn.match_status = "set_aside"

    pipeline.audit(
        s,
        user.username,
        "set_aside_transaction",
        "transaction",
        txn.id
    )

    s.commit()

    return {"ok": True, "transaction_id": txn.id, "status": "set_aside"}

# ---------- donors ----------
@router.get("/donors", tags=["donors"])
def search_donors(q: str = "", limit: int = Query(30, le=100), offset: int = 0, s: Session = Depends(get_session),
                  user: User = Depends(current_user)):
    stmt = select(Donor)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Donor.name.ilike(like), Donor.email.ilike(like), Donor.phone.ilike(like), Donor.id.ilike(like)))
    total = s.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = s.scalars(stmt.order_by(Donor.name).limit(limit).offset(offset)).all()
    return {"total": total, "items": [{"id": d.id, "name": d.name, "email": d.email, "phone": d.phone, "city": d.city,
                                       "donor_type": d.donor_type} for d in rows]}


@router.get("/donors/{did}", tags=["donors"])
def donor_profile(did: str, s: Session = Depends(get_session), user: User = Depends(current_user)):
    d = s.get(Donor, did)
    if not d:
        raise HTTPException(404, "Donor not found.")
    txns = s.scalars(select(Transaction).where(Transaction.donor_id == did).order_by(Transaction.date.desc())).all()
    pending = s.execute(select(MatchSuggestion, Transaction).join(Transaction, Transaction.id == MatchSuggestion.txn_id)
                        .where(MatchSuggestion.donor_id == did, MatchSuggestion.status == "suggested")).all()
    total = sum(t.amount for t in txns)
    return {"donor": {"id": d.id, "name": d.name, "email": d.email, "phone": d.phone, "city": d.city,
                      "upi_vpa": d.upi_vpa, "donor_type": d.donor_type, "typical_amount": d.typical_amount},
            "summary": {"gifts": len(txns), "total": total, "first_gift": txns[-1].date if txns else None,
                        "last_gift": txns[0].date if txns else None,
                        "acknowledgements_pending": sum(t.ack_status == "pending" for t in txns)},
            "transactions": [{"id": t.id, "date": t.date, "amount": t.amount, "channel": t.channel,
                              "campaign": t.campaign, "ack_status": t.ack_status} for t in txns],
            "pending_matches": [{"suggestion_id": sg.id, "txn_id": t.id, "amount": t.amount, "date": t.date,
                                 "payer_name": t.payer_name, "score": sg.score} for sg, t in pending]}




# ---------- dashboard ----------
@router.get("/stats", tags=["dashboard"])
def stats(s: Session = Depends(get_session), user: User = Depends(current_user)):
    cnt = lambda stmt: s.scalar(stmt) or 0

    # Existing matching statistics
    by_band = dict(
        s.execute(
            select(MatchSuggestion.band, func.count())
            .where(MatchSuggestion.status == "suggested")
            .group_by(MatchSuggestion.band)
        ).all()
    )

    decided = dict(
        s.execute(
            select(MatchSuggestion.status, func.count())
            .where(MatchSuggestion.status != "suggested")
            .group_by(MatchSuggestion.status)
        ).all()
    )

    # Existing campaign totals
    campaigns = s.execute(
        select(
            Transaction.campaign,
            func.count(),
            func.sum(Transaction.amount)
        )
        .where(Transaction.match_status == "matched")
        .group_by(Transaction.campaign)
        .order_by(func.sum(Transaction.amount).desc())
    ).all()

    # Donation trends grouped by date
    donation_trends = s.execute(
        select(
            Transaction.date,
            func.count(),
            func.sum(Transaction.amount)
        )
        .group_by(Transaction.date)
        .order_by(Transaction.date)
    ).all()

    # Payment channel breakdown
    payment_channels = s.execute(
        select(
            Transaction.channel,
            func.count(),
            func.sum(Transaction.amount)
        )
        .group_by(Transaction.channel)
        .order_by(func.sum(Transaction.amount).desc())
    ).all()

    # Donor registrations grouped by month
    # Compatible with SQLite and PostgreSQL
    growth_rows = s.execute(
        select(
            extract("year", Donor.created_at).label("year"),
            extract("month", Donor.created_at).label("month"),
            func.count().label("donors")
        )
        .where(Donor.created_at.is_not(None))
        .group_by(
            extract("year", Donor.created_at),
            extract("month", Donor.created_at)
        )
        .order_by(
            extract("year", Donor.created_at),
            extract("month", Donor.created_at)
        )
    ).all()

    donor_growth = [
        (f"{int(year):04d}-{int(month):02d}", count)
        for year, month, count in growth_rows
    ]

    # Latest recorded audit activity
    recent_activity = s.execute(
        select(AuditLog)
        .order_by(AuditLog.ts.desc())
        .limit(10)
    ).scalars().all()

    # Core totals
    donors = cnt(
        select(func.count()).select_from(Donor)
    )

    transactions = cnt(
        select(func.count()).select_from(Transaction)
    )

    matched = cnt(
        select(func.count())
        .select_from(Transaction)
        .where(Transaction.match_status == "matched")
    )

    matched_amount = cnt(
        select(func.sum(Transaction.amount))
        .where(Transaction.match_status == "matched")
    )

    total_amount = cnt(
        select(func.sum(Transaction.amount))
        .select_from(Transaction)
    )

    return {
        # Existing fields — preserved
        "donors": donors,
        "transactions": transactions,
        "matched": matched,
        "awaiting_review": by_band,
        "decisions": decided,

        "acknowledgements_pending": cnt(
            select(func.count())
            .select_from(Transaction)
            .where(Transaction.ack_status == "pending")
        ),

        "matched_amount": matched_amount,

        "campaigns": [
            {
                "campaign": c or "Unassigned",
                "gifts": n,
                "amount": a or 0
            }
            for c, n, a in campaigns
        ],

        # New overview analytics
        "total_amount": total_amount,

        "average_amount": (
            total_amount / transactions if transactions else 0
        ),

        "unmatched": transactions - matched,

        "donation_trends": [
            {
                "date": d,
                "gifts": n,
                "amount": a or 0
            }
            for d, n, a in donation_trends
        ],

        "payment_channels": [
            {
                "channel": c or "Other",
                "gifts": n,
                "amount": a or 0
            }
            for c, n, a in payment_channels
        ],

        "donor_growth": [
            {
                "month": month or "Unknown",
                "donors": count
            }
            for month, count in donor_growth
        ],

        "recent_activity": [
            {
                "id": item.id,
                "timestamp": item.ts.isoformat() if item.ts else None,
                "actor": item.actor,
                "action": item.action,
                "entity": item.entity,
                "entity_id": item.entity_id
            }
            for item in recent_activity
        ]
    }



# ---------- razorpay (webhook + replay share one code path) ----------
def sign(body: bytes) -> str:
    return hmac.new(RAZORPAY_SECRET.encode(), body, hashlib.sha256).hexdigest()


def process_razorpay(s: Session, body: bytes, signature: str | None, actor: str):
    if not signature or not hmac.compare_digest(sign(body), signature):
        pipeline.audit(s, actor, "webhook_rejected", "razorpay", "", reason="bad signature")
        s.commit()
        raise HTTPException(401, "Invalid webhook signature.")
    evt = json.loads(body)
    if evt.get("event") != "payment.captured":
        return {"status": "ignored", "event": evt.get("event")}
    ent = evt["payload"]["payment"]["entity"]
    notes = ent.get("notes") if isinstance(ent.get("notes"), dict) else {}
    row = {"txn_id": ent["id"], "date": datetime.fromtimestamp(ent["created_at"], tz=timezone.utc).date().isoformat(),
           "amount": ent["amount"] / 100, "channel": "razorpay", "payer_name": notes.get("name", ""),
           "payer_email": ent.get("email", ""), "payer_phone": ent.get("contact", ""),
           "reference": ent.get("vpa") or ent["id"], "campaign": notes.get("campaign", "")}
    new = pipeline.import_transactions(s, [row], actor=actor, source="razorpay")
    created = pipeline.run_matching(s, actor=actor) if new else {}
    return {"status": "received", "new": new, "matching": created}


@router.post("/webhooks/razorpay", tags=["razorpay"])
async def razorpay_webhook(request: Request, x_razorpay_signature: str | None = Header(None),
                           s: Session = Depends(get_session)):
    return process_razorpay(s, await request.body(), x_razorpay_signature, "razorpay-webhook")


@router.post("/demo/razorpay-replay", tags=["razorpay"])
def razorpay_replay(n: int = Query(10, ge=1, le=100), s: Session = Depends(get_session), user: User = Depends(require_admin)):
    """Simulated payments: signed and delivered through exactly the code path the live webhook uses."""
    donors = s.scalars(select(Donor).limit(5000)).all()
    if not donors:
        raise HTTPException(409, "Import donors first.")
    rng, results = random.Random(), []
    for _ in range(n):
        d = rng.choice(donors)
        phone = d.phone or ""
        entity = {"id": f"pay_{rng.randint(10**13, 10**14 - 1)}", "amount": int(rng.choice([10100, 25100, 50100, 100000, 210000])),
                  "currency": "INR", "status": "captured", "method": "upi", "created_at": int(time.time()),
                  "email": d.email if rng.random() < 0.6 else "", "contact": _fmt_phone(phone, rng) if phone and rng.random() < 0.6 else "",
                  "vpa": d.upi_vpa if d.upi_vpa and rng.random() < 0.5 else "",
                  "notes": {"name": _name_variant(d.name, rng), "campaign": rng.choice(["Open Classroom", "Winter Kits"])}}
        body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": entity}}}).encode()
        results.append(process_razorpay(s, body, sign(body), "razorpay-replay"))
    return {"delivered": len(results), "simulated": True}


# ---------- admin: weights, audit ----------
@router.get("/weights", tags=["admin"])
def list_weights(s: Session = Depends(get_session), user: User = Depends(require_admin)):
    ws = s.scalars(select(WeightSet).where(WeightSet.status.in_(["active", "proposed"])).order_by(WeightSet.id.desc())).all()
    pipeline.active_weights(s)
    return [{"id": w.id, "weights": w.weights, "status": w.status, "note": w.note, "approved_by": w.approved_by,
             "created_at": w.created_at} for w in ws]


@router.post("/weights/propose", tags=["admin"])
def propose_weights(s: Session = Depends(get_session), user: User = Depends(require_admin)):
    cur = pipeline.active_weights(s)
    ws, note = weightlib.propose(s, cur.weights)
    if ws is None:
        raise HTTPException(409, note)
    pipeline.audit(s, user.username, "propose_weights", "weight_set", ws.id, weights=ws.weights)
    s.commit()
    return {"id": ws.id, "weights": ws.weights, "note": note}


@router.post("/weights/{wid}/approve", tags=["admin"])
def approve_weights(wid: int, s: Session = Depends(get_session), user: User = Depends(require_admin)):
    ws = s.get(WeightSet, wid)
    if not ws or ws.status != "proposed":
        raise HTTPException(409, "Only a proposed weight set can be approved.")
    cur = pipeline.active_weights(s)
    cur.status = "archived"
    ws.status, ws.approved_by = "active", user.username
    pipeline.audit(s, user.username, "approve_weights", "weight_set", ws.id, before=cur.weights, after=ws.weights)
    s.commit()
    return {"ok": True, "active": ws.weights}


@router.post("/weights/{wid}/reject", tags=["admin"])
def reject_weights(wid: int, s: Session = Depends(get_session), user: User = Depends(require_admin)):
    ws = s.get(WeightSet, wid)
    if not ws or ws.status != "proposed":
        raise HTTPException(409, "Only a proposed weight set can be rejected.")
    ws.status = "archived"
    pipeline.audit(s, user.username, "reject_weights", "weight_set", ws.id)
    s.commit()
    return {"ok": True}


@router.get("/audit", tags=["admin"])
def audit_log(limit: int = Query(100, le=500), offset: int = 0, action: str | None = None,
              s: Session = Depends(get_session), user: User = Depends(require_admin)):
    q = select(AuditLog)
    if action:
        q = q.where(AuditLog.action == action)
    total = s.scalar(select(func.count()).select_from(q.subquery()))
    rows = s.scalars(q.order_by(AuditLog.id.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "items": [{"id": a.id, "ts": a.ts, "actor": a.actor, "action": a.action, "entity": a.entity,
                                       "entity_id": a.entity_id, "detail": a.detail} for a in rows]}


# ---------- local AI studio (Ollama; no donor PII is sent to the model) ----------
class AISetting(BaseModel):
    enabled: bool

class ThankYouRequest(BaseModel):
    transaction_id: str


def _ai_enabled(s: Session) -> bool:
    setting = s.get(AppSetting, "local_ai_enabled")
    if setting is None:
        setting = AppSetting(key="local_ai_enabled", value="true")
        s.add(setting)
        s.commit()
        return True
    return setting.value.lower() == "true"


@router.get("/ai/status", tags=["AI" ])
def ai_status(s: Session = Depends(get_session), user: User = Depends(require_admin)):
    return {"enabled": _ai_enabled(s), "model": ai.OLLAMA_MODEL, "provider": "Ollama (local)"}


@router.post("/ai/settings", tags=["AI"])
def ai_settings(body: AISetting, s: Session = Depends(get_session), user: User = Depends(require_admin)):
    setting = s.get(AppSetting, "local_ai_enabled")
    if setting is None:
        setting = AppSetting(key="local_ai_enabled", value=str(body.enabled).lower())
        s.add(setting)
    else:
        setting.value = str(body.enabled).lower()
    pipeline.audit(s, user.username, "change_ai_setting", "setting", "local_ai_enabled", enabled=body.enabled)
    s.commit()
    return {"enabled": body.enabled}


@router.post("/ai/thank-you", tags=["AI"])
def ai_thank_you(body: ThankYouRequest, s: Session = Depends(get_session), user: User = Depends(current_user)):
    txn = s.get(Transaction, body.transaction_id)
    if not txn:
        raise HTTPException(404, "Payment not found.")
    if not txn.donor_id or txn.match_status != "matched":
        raise HTTPException(409, "Approve the donor match before drafting a thank-you note.")
    # Deliberately do not read or send donor name, email, phone, UPI or donor ID.
    amount = round(float(txn.amount), 2)
    campaign = (txn.campaign or "our cause")[:100]
    date = (txn.date or "")[:20]
    fallback = (f"Thank you for your generous contribution of ₹{amount:,.0f} towards {campaign}. "
                "Your support helps us continue this important work. We truly appreciate your kindness.")
    prompt = ("Write a warm, concise NGO thank-you note in 60-90 words. Do not invent facts, "
              "do not include a person's name or contact details, and do not claim a tax receipt. "
              f"Donation amount: INR {amount:.2f}. Campaign: {campaign}. Donation date: {date}.")
    enabled = _ai_enabled(s)
    text, provider = ai.generate(prompt, fallback) if enabled else (fallback, "template")
    pipeline.audit(s, user.username, "ai_thank_you_draft", "transaction", txn.id, provider=provider)
    s.commit()
    return {"draft": text, "provider": provider, "model": ai.OLLAMA_MODEL if provider == "ollama" else None}


@router.post("/ai/report", tags=["AI"])
def ai_report(s: Session = Depends(get_session), user: User = Depends(current_user)):
    campaigns = s.execute(select(Transaction.campaign, func.count(), func.sum(Transaction.amount))
                          .where(Transaction.match_status == "matched")
                          .group_by(Transaction.campaign).order_by(func.sum(Transaction.amount).desc())).all()
    totals = {"approved_payments": sum(int(n or 0) for _, n, _ in campaigns),
              "approved_amount_inr": round(sum(float(a or 0) for _, _, a in campaigns), 2),
              "campaigns": [{"campaign": (name or "Unassigned")[:100], "payments": int(n or 0),
                             "amount_inr": round(float(amount or 0), 2)} for name, n, amount in campaigns]}
    fallback = (f"DaanSetu has {totals['approved_payments']} approved payments totalling "
                f"₹{totals['approved_amount_inr']:,.0f} across {len(campaigns)} campaigns. "
                "Review campaign totals regularly to understand where donor support is being directed.")
    prompt = ("Write a concise NGO campaign performance report using only the aggregate data below. "
              "Do not infer causes, donor identities, demographics, or trends not supported by these figures. "
              "Mention that these are approved linked payments. Data: " + json.dumps(totals, ensure_ascii=False))
    enabled = _ai_enabled(s)
    text, provider = ai.generate(prompt, fallback) if enabled else (fallback, "template")
    pipeline.audit(s, user.username, "ai_campaign_report", "report", "aggregate", provider=provider)
    s.commit()
    return {"report": text, "totals": totals, "provider": provider, "model": ai.OLLAMA_MODEL if provider == "ollama" else None}
