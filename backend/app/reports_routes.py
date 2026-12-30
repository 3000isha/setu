import os
import re

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import reports as rp
from .auth import current_user
from .db import get_session
from .models import Campaign, Transaction, User
from .pipeline import audit
from .report_pdf import build_pdf
from .report_text import summary

router = APIRouter(tags=["reports"])
ORG = os.getenv("ORG_NAME", "UPAY")


class ReportReq(BaseModel):
    kind: str = "monthly"
    year: int | None = None
    month: int | None = None
    quarter: int | None = None
    basis: str = "financial"
    start: str | None = None
    end: str | None = None
    campaign: str | None = None
    use_ai: bool = False


def _build(s: Session, body: ReportReq):
    try:
        period = rp.resolve_period(body.kind, body.year, body.month, body.quarter, body.basis, body.start, body.end)
    except rp.PeriodError as e:
        raise HTTPException(422, str(e))
    return rp.build_report(s, period, body.campaign or None)


@router.get("/reports/options")
def options(s: Session = Depends(get_session), user: User = Depends(current_user)):
    lo, hi = s.execute(select(func.min(Transaction.date), func.max(Transaction.date)).where(Transaction.match_status == "matched")).one()
    names = {r for r in s.scalars(select(Transaction.campaign).where(Transaction.match_status == "matched").distinct()) if r} | set(s.scalars(select(Campaign.name)))
    return {"org": ORG, "first_gift": lo, "last_gift": hi, "campaigns": sorted(names)}


@router.post("/reports/preview")
def preview(body: ReportReq, s: Session = Depends(get_session), user: User = Depends(current_user)):
    r = _build(s, body)
    text, source = summary(r, body.use_ai)
    audit(s, user.username, "report_generated", "report", r["period"]["label"], campaign=body.campaign or "all", pdf=False)
    s.commit()
    return {**r, "org": ORG, "summary": text, "summary_source": source}


@router.post("/reports/pdf")
def pdf(body: ReportReq, s: Session = Depends(get_session), user: User = Depends(current_user)):
    r = _build(s, body)
    data = build_pdf(r, ORG, body.use_ai)
    audit(s, user.username, "report_generated", "report", r["period"]["label"], campaign=body.campaign or "all", pdf=True)
    s.commit()
    name = re.sub(r"[^A-Za-z0-9]+", "-", f"{ORG}-fundraising-report-{r['period']['label']}").strip("-")[:90] + ".pdf"
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ---------- campaign details staff write ----------
class CampaignIn(BaseModel):
    name: str
    description: str = ""
    start_date: str = ""
    end_date: str = ""
    goal_amount: float | None = None
    status: str = "active"


@router.get("/campaigns")
def campaigns(s: Session = Depends(get_session), user: User = Depends(current_user)):
    info = {c.name: c for c in s.scalars(select(Campaign))}
    totals = {(n or "Unassigned"): (g, a) for n, g, a in s.execute(
        select(Transaction.campaign, func.count(), func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.match_status == "matched").group_by(Transaction.campaign))}
    out = []
    for n in sorted(set(info) | {x for x in totals if x != "Unassigned"}):
        c, (g, a) = info.get(n), totals.get(n, (0, 0))
        out.append({"name": n, "description": c.description if c else "", "start_date": c.start_date if c else "", "end_date": c.end_date if c else "",
                    "goal_amount": c.goal_amount if c else None, "status": c.status if c else "active", "gifts": g, "raised": a})
    return out


@router.post("/campaigns")
def save_campaign(body: CampaignIn, s: Session = Depends(get_session), user: User = Depends(current_user)):
    name = body.name.strip()
    if not name or name.lower() == "unassigned":
        raise HTTPException(422, "Give the campaign a name.")
    for label, v in (("start", body.start_date), ("end", body.end_date)):
        if v:
            try:
                rp._d(v)
            except rp.PeriodError:
                raise HTTPException(422, f"The {label} date must look like 2026-12-31.")
    if body.start_date and body.end_date and body.end_date < body.start_date:
        raise HTTPException(422, "The end date is before the start date.")
    if body.goal_amount is not None and body.goal_amount <= 0:
        raise HTTPException(422, "The goal must be more than zero.")
    if body.status not in ("active", "ended"):
        raise HTTPException(422, "Status must be active or ended.")
    c = s.get(Campaign, name) or Campaign(name=name)
    c.description, c.start_date, c.end_date, c.goal_amount, c.status = body.description.strip(), body.start_date, body.end_date, body.goal_amount, body.status
    s.add(c)
    audit(s, user.username, "campaign_updated", "campaign", name)
    s.commit()
    return {"ok": True}
