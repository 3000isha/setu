"""Report data: choose a period, count approved gifts, compare with the period before, and break them down.

Only approved (linked) payments are counted. Payments still waiting to be matched are reported separately, never hidden.
No donor is named: the numbers are aggregates, safe to share with funders.
"""
import calendar
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Campaign, Transaction

KINDS = ("monthly", "quarterly", "yearly", "custom")
MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
BANDS = [("Under ₹500", 0, 500), ("₹500 to ₹999", 500, 1000), ("₹1,000 to ₹4,999", 1000, 5000), ("₹5,000 and above", 5000, float("inf"))]


class PeriodError(ValueError):
    pass


def _d(s) -> date:
    try:
        return date.fromisoformat(str(s))
    except (TypeError, ValueError):
        raise PeriodError("Dates must look like 2026-12-31.")


def _fmt(d: date) -> str:
    return f"{d.day} {MONTH[d.month - 1][:3]} {d.year}"


def resolve_period(kind, year=None, month=None, quarter=None, basis="financial", start=None, end=None) -> dict:
    """Turn what staff chose into exact dates. basis: 'financial' (April to March, usual in India) or 'calendar'."""
    if kind not in KINDS:
        raise PeriodError("Choose monthly, quarterly, yearly or custom.")
    if basis not in ("financial", "calendar"):
        raise PeriodError("Year type must be financial or calendar.")
    p = {"kind": kind, "basis": basis, "year": year, "month": month, "quarter": quarter}
    if kind == "custom":
        s, e = _d(start), _d(end)
        if e < s:
            raise PeriodError("The end date is before the start date.")
        if (e - s).days > 3660:
            raise PeriodError("Choose a range of at most ten years.")
        label = f"{_fmt(s)} to {_fmt(e)}"
        return {**p, "start": s.isoformat(), "end": e.isoformat(), "label": label, "short": label, "days": (e - s).days + 1}
    if not isinstance(year, int) or not 2000 <= year <= 2100:
        raise PeriodError("Choose a year between 2000 and 2100.")
    if kind == "monthly":
        if not isinstance(month, int) or not 1 <= month <= 12:
            raise PeriodError("Choose a month.")
        s, e = date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])
        label = short = f"{MONTH[month - 1]} {year}"
    elif kind == "quarterly":
        if not isinstance(quarter, int) or not 1 <= quarter <= 4:
            raise PeriodError("Choose a quarter from 1 to 4.")
        first = 3 * (quarter - 1) + (4 if basis == "financial" else 1)        # month number the quarter starts in
        y0 = year + (1 if first > 12 else 0)
        first = first - 12 if first > 12 else first
        s = date(y0, first, 1)
        last = first + 2
        ey = y0 + (1 if last > 12 else 0)
        last = last - 12 if last > 12 else last
        e = date(ey, last, calendar.monthrange(ey, last)[1])
        span = f"{MONTH[s.month - 1][:3]} to {MONTH[e.month - 1][:3]} {e.year}" if s.year == e.year else f"{MONTH[s.month - 1][:3]} {s.year} to {MONTH[e.month - 1][:3]} {e.year}"
        short = f"Q{quarter} FY {year}–{str(year + 1)[2:]}" if basis == "financial" else f"Q{quarter} {year}"
        label = f"{short} ({span})"
    else:
        if basis == "financial":
            s, e = date(year, 4, 1), date(year + 1, 3, 31)
            short = f"FY {year}–{str(year + 1)[2:]}"
            label = f"{short} ({_fmt(s)} to {_fmt(e)})"
        else:
            s, e = date(year, 1, 1), date(year, 12, 31)
            label = short = f"Calendar year {year}"
    return {**p, "start": s.isoformat(), "end": e.isoformat(), "label": label, "short": short, "days": (e - s).days + 1}


def previous_period(p: dict) -> dict:
    """The matching period before this one: last month, last quarter, last year, or an equal stretch before a custom range."""
    k = p["kind"]
    if k == "monthly":
        y, m = (p["year"] - 1, 12) if p["month"] == 1 else (p["year"], p["month"] - 1)
        return resolve_period("monthly", year=y, month=m)
    if k == "quarterly":
        y, q = (p["year"] - 1, 4) if p["quarter"] == 1 else (p["year"], p["quarter"] - 1)
        return resolve_period("quarterly", year=y, quarter=q, basis=p["basis"])
    if k == "yearly":
        return resolve_period("yearly", year=p["year"] - 1, basis=p["basis"])
    s = _d(p["start"])
    e2 = s - timedelta(days=1)
    return resolve_period("custom", start=(e2 - timedelta(days=p["days"] - 1)).isoformat(), end=e2.isoformat())


def _stats(rows):
    amts = sorted(r[2] for r in rows)
    per = defaultdict(int)
    for r in rows:
        per[r[0]] += 1
    n, total = len(rows), sum(amts)
    mid = (amts[n // 2] if n % 2 else (amts[n // 2 - 1] + amts[n // 2]) / 2) if n else 0
    return {"total": total, "gifts": n, "donors": len(per), "average": total / n if n else 0, "median": mid,
            "largest": amts[-1] if n else 0, "repeat_donors": sum(1 for v in per.values() if v >= 2),
            "repeat_percent": round(100 * sum(1 for v in per.values() if v >= 2) / len(per)) if per else 0}


def _change(cur, prev):
    return None if not prev else round(100 * (cur - prev) / prev, 1)


def _buckets(start: date, end: date, rows):
    """Daily for up to 5 weeks, weekly up to 4 months, otherwise monthly. Empty stretches show as zero."""
    span = (end - start).days + 1
    if span <= 35:
        keys = [(start + timedelta(days=i)) for i in range(span)]
        label = lambda d: f"{d.day} {MONTH[d.month - 1][:3]}"
        key = lambda d: d
        gran = "day"
    elif span <= 122:
        mon = start - timedelta(days=start.weekday())
        keys = [mon + timedelta(weeks=i) for i in range(((end - mon).days // 7) + 1)]
        label = lambda d: f"{d.day} {MONTH[d.month - 1][:3]}"
        key = lambda d: d - timedelta(days=d.weekday())
        gran = "week"
    else:
        keys, y, m = [], start.year, start.month
        while (y, m) <= (end.year, end.month):
            keys.append(date(y, m, 1))
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
        label = lambda d: f"{MONTH[d.month - 1][:3]} {str(d.year)[2:]}"
        key = lambda d: date(d.year, d.month, 1)
        gran = "month"
    agg = {k: [0, 0.0] for k in keys}
    for _, dt, amt, *_ in rows:
        k = key(date.fromisoformat(dt))
        if k in agg:
            agg[k][0] += 1
            agg[k][1] += amt
    return gran, [{"label": label(k), "gifts": v[0], "amount": v[1]} for k, v in agg.items()]


def _rows(s: Session, start: str, end: str, campaign):
    q = select(Transaction.donor_id, Transaction.date, Transaction.amount, Transaction.channel, Transaction.campaign).where(
        Transaction.match_status == "matched", Transaction.date >= start, Transaction.date <= end)
    if campaign:
        q = q.where(Transaction.campaign == ("" if campaign == "Unassigned" else campaign))
    return s.execute(q).all()


def build_report(s: Session, period: dict, campaign: str | None = None, today: date | None = None) -> dict:
    today = today or date.today()
    start, end = period["start"], period["end"]
    rows = _rows(s, start, end, campaign)
    prev_p = previous_period(period)
    prev_rows = _rows(s, prev_p["start"], prev_p["end"], campaign)
    cur, prev = _stats(rows), _stats(prev_rows)
    first_gift = dict(s.execute(select(Transaction.donor_id, func.min(Transaction.date)).where(Transaction.match_status == "matched")
                                .group_by(Transaction.donor_id)).all())
    donors_now = {r[0] for r in rows}
    new = sum(1 for d in donors_now if first_gift.get(d, "") >= start)
    gran, timeline = _buckets(date.fromisoformat(start), date.fromisoformat(end), rows)

    info = {c.name: c for c in s.scalars(select(Campaign))}
    by = defaultdict(list)
    for r in rows:
        by[r[4] or "Unassigned"].append(r)
    prev_by = defaultdict(float)
    for r in prev_rows:
        prev_by[r[4] or "Unassigned"] += r[2]
    names = set(by) | {n for n, c in info.items() if (not campaign or n == campaign) and (c.start_date or "0000") <= end and (not c.end_date or c.end_date >= start)}
    if campaign:
        names &= {campaign}
    campaigns = []
    for n in names:
        st, c = _stats(by.get(n, [])), info.get(n)
        to_date = s.scalar(select(func.sum(Transaction.amount)).where(Transaction.match_status == "matched", Transaction.campaign == ("" if n == "Unassigned" else n),
                                                                         Transaction.date <= end, Transaction.date >= ((c.start_date if c else "") or "0000"))) or 0
        goal = c.goal_amount if c and c.goal_amount else None
        campaigns.append({"name": n, "description": c.description if c else "", "start_date": c.start_date if c else "", "end_date": c.end_date if c else "",
                          "status": c.status if c else "", "goal": goal, "raised_to_date": to_date,
                          "goal_percent": round(100 * to_date / goal) if goal else None,
                          **{k: st[k] for k in ("total", "gifts", "donors", "average", "largest")},
                          "share_percent": round(100 * st["total"] / cur["total"]) if cur["total"] else 0,
                          "previous_total": prev_by.get(n, 0), "change_percent": _change(st["total"], prev_by.get(n, 0))})
    campaigns.sort(key=lambda c: (-c["total"], c["name"]))

    chan = defaultdict(lambda: [0, 0.0])
    for r in rows:
        chan[r[3] or "unknown"][0] += 1
        chan[r[3] or "unknown"][1] += r[2]
    bands = [{"label": lab, "gifts": sum(1 for r in rows if lo <= r[2] < hi), "amount": sum(r[2] for r in rows if lo <= r[2] < hi)} for lab, lo, hi in BANDS]

    uq = select(func.count(), func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.match_status != "matched", Transaction.date >= start, Transaction.date <= end)
    if campaign:
        uq = uq.where(Transaction.campaign == ("" if campaign == "Unassigned" else campaign))
    un_n, un_amt = s.execute(uq).one()
    notes = []
    if date.fromisoformat(end) > today:
        notes.append("This period is not over yet, so the figures are to date.")
    if un_n:
        notes.append(f"{un_n} payments dated in this period are not yet linked to a donor and are not counted here.")
    if not rows:
        notes.append("No approved gifts fall in this period.")
    return {"period": period, "previous_period": prev_p, "campaign_filter": campaign, "generated_on": today.isoformat(),
            "kpis": {"current": cur, "previous": prev, "new_donors": new, "returning_donors": max(0, cur["donors"] - new),
                     "change": {"total": _change(cur["total"], prev["total"]), "gifts": _change(cur["gifts"], prev["gifts"]),
                                "donors": _change(cur["donors"], prev["donors"]), "average": _change(cur["average"], prev["average"])}},
            "timeline": {"granularity": gran, "points": timeline}, "campaigns": campaigns,
            "channels": sorted(({"channel": k, "gifts": v[0], "amount": v[1]} for k, v in chan.items()), key=lambda x: -x["amount"]),
            "gift_sizes": bands, "unlinked": {"payments": un_n, "amount": un_amt}, "notes": notes}
