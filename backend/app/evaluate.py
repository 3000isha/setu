"""Measure matcher quality against synthetic ground truth (simulated data only)."""
from collections import Counter

from .matching import DonorIndex, match_all
from .normalize import norm_name


def evaluate(data, weights=None, sample=None):
    donors, txns = data["donors"], data["transactions"]
    truth = {t["txn_id"]: t["true_donor_id"] for t in data["truth"]}
    canon = data["canonical"]
    if sample:
        txns = txns[:sample]
    idx = DonorIndex(donors)
    results = match_all(txns, idx, weights)

    def correct(r):
        return r.donor_id is not None and truth[r.txn_id] and canon[r.donor_id] == truth[r.txn_id]

    known = [r for r in results if truth[r.txn_id]]
    unknown = [r for r in results if not truth[r.txn_id]]
    by_band = Counter(r.band for r in results)
    out = {"transactions": len(results), "band_share": {k: round(v / len(results), 3) for k, v in by_band.items()}}
    for band in ("high", "review"):
        rs = [r for r in results if r.band == band and truth[r.txn_id]]
        wrong_unknown = [r for r in results if r.band == band and not truth[r.txn_id]]
        n = len(rs) + len(wrong_unknown)
        out[f"{band}_precision"] = round(sum(correct(r) for r in rs) / n, 4) if n else None
    out["recall_top1"] = round(sum(correct(r) for r in known) / len(known), 4)
    out["recall_in_top4"] = round(sum(
        correct(r) or any(canon[a["donor_id"]] == truth[r.txn_id] for a in r.alternatives) for r in known) / len(known), 4)
    out["new_donor_false_match_rate"] = round(sum(r.band != "low" for r in unknown) / max(1, len(unknown)), 4)
    out["new_donor_in_high_band"] = sum(r.band == "high" for r in unknown)

    # baseline staff would get from a spreadsheet: exact normalised-name equality
    by_name = {}
    for d in donors:
        by_name.setdefault(norm_name(d["name"]), set()).add(canon[d["donor_id"]])
    hit = 0.0
    for t in txns:
        c = by_name.get(norm_name(t["payer_name"]), set())
        if truth[t["txn_id"]] and truth[t["txn_id"]] in c:
            hit += 1 / len(c)  # expected hit if staff pick one of the same-named donors
    out["baseline_exact_name_recall"] = round(hit / len(known), 4)
    return out
