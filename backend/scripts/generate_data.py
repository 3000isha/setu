"""Write fictional demo files: donors.csv, transactions.csv and the hidden answer key truth.csv."""
import csv, os, sys
sys.path.insert(0, ".")
from app.synth import generate

n_donors = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
n_txn = int(sys.argv[2]) if len(sys.argv) > 2 else 6000
out = sys.argv[3] if len(sys.argv) > 3 else "data"
os.makedirs(out, exist_ok=True)
d = generate(n_donors, n_txn, seed=42)
for name, rows in (("donors", d["donors"]), ("transactions", d["transactions"]), ("truth", d["truth"])):
    with open(f"{out}/{name}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader(); w.writerows(rows)
print(f"Wrote {len(d['donors'])} donors, {len(d['transactions'])} transactions to {out}/")
