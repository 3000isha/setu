"""Privacy-conscious report summaries using DaanSetu's existing AI module."""
import re

from . import ai

REPORT_SUMMARY_SYSTEM = """You write the opening summary of a fundraising report for an Indian NGO.
Write 3 or 4 plain sentences in English. Use only the supplied facts.
Copy every amount and number exactly as written. Do not calculate new numbers.
Do not name any donor. Output only the sentences."""


def inr(value) -> str:
    """Format an amount using Indian digit grouping."""
    amount = int(round(float(value or 0)))
    sign = "-" if amount < 0 else ""
    digits = str(abs(amount))

    if len(digits) > 3:
        last = digits[-3:]
        remaining = digits[:-3]
        groups = []
        while remaining:
            groups.insert(0, remaining[-2:])
            remaining = remaining[:-2]
        digits = ",".join(groups + [last])

    return f"{sign}{digits}"


def _scope(r) -> str:
    return r["campaign_filter"] or "all campaigns"


def facts(r: dict) -> dict:
    c, p = r["kpis"]["current"], r["kpis"]["previous"]
    top = r["campaigns"][0] if r["campaigns"] else None

    f = {
        "period": r["period"]["short"],
        "scope": _scope(r),
        "previous_period": r["previous_period"]["short"],
        "gifts": c["gifts"],
        "donors": c["donors"],
        "total_raised_display": inr(c["total"]),
        "average_gift_display": inr(c["average"]),
        "largest_gift_display": inr(c["largest"]),
        "previous_total_display": inr(p["total"]),
        "donors_giving_more_than_once": c["repeat_donors"],
        "repeat_donor_percent": c["repeat_percent"],
        "first_time_donors": r["kpis"]["new_donors"],
    }

    change = r["kpis"]["change"]["total"]
    if change is not None:
        f["change_in_total_percent"] = abs(change)
        f["direction"] = "up" if change >= 0 else "down"

    if top and top["total"]:
        f.update(
            top_campaign=top["name"],
            top_campaign_amount_display=inr(top["total"]),
            top_campaign_share_percent=top["share_percent"],
        )

    return f


def template_summary(r: dict) -> str:
    c, p, k = r["kpis"]["current"], r["kpis"]["previous"], r["kpis"]
    per = r["period"]["short"]

    if not c["gifts"]:
        return f"No approved gifts were recorded for {_scope(r)} in {per}."

    sentences = [
        f"In {per}, {c['donors']} donors gave {c['gifts']} gifts to {_scope(r)}, totalling {inr(c['total'])}. "
        f"The average gift was {inr(c['average'])} and the largest was {inr(c['largest'])}."
    ]

    change = k["change"]["total"]
    if change is None:
        sentences.append(
            f"There was no giving recorded in {r['previous_period']['short']} to compare with."
        )
    else:
        sentences.append(
            f"This is {'up' if change >= 0 else 'down'} {abs(change):g}% "
            f"on {r['previous_period']['short']} ({inr(p['total'])})."
        )

    sentences.append(
        f"{c['repeat_donors']} donors ({c['repeat_percent']}%) gave more than once "
        f"in the period, and {k['new_donors']} gave for the first time."
    )

    top = r["campaigns"][0] if r["campaigns"] else None
    if top and top["total"] and not r["campaign_filter"]:
        line = (
            f"{top['name']} raised the most, {inr(top['total'])} "
            f"({top['share_percent']}% of the total)."
        )
        if top["goal_percent"] is not None:
            line += f" It has reached {top['goal_percent']}% of its goal."
        sentences.append(line)

    return " ".join(sentences)


def summary(r: dict, use_ai: bool = False):
    """Return (summary text, source); use the fixed template as a safe fallback."""
    base = template_summary(r)

    if not use_ai or not r["kpis"]["current"]["gifts"]:
        return base, "template"

    prompt = (
        REPORT_SUMMARY_SYSTEM
        + "\n\nVerified report facts:\n"
        + str(facts(r))
        + "\n\nRewrite the summary using only these facts."
    )

    generated, provider = ai.generate(prompt, base)

    if provider != "ollama" or not generated.strip():
        return base, "template"

    # Reject AI output if it changes, removes, or adds numeric values.
    number_pattern = r"\d+(?:,\d{3})*(?:\.\d+)?"
    expected = sorted(re.findall(number_pattern, base))
    received = sorted(re.findall(number_pattern, generated))

    if expected != received:
        return base, "template"

    return generated.strip(), "ai"
