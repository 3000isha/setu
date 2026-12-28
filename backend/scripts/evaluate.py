import json, sys, time
sys.path.insert(0, ".")
from app.synth import generate
from app.evaluate import evaluate

n_donors = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
n_txn = int(sys.argv[2]) if len(sys.argv) > 2 else 6000
seed = int(sys.argv[3]) if len(sys.argv) > 3 else 42
data = generate(n_donors, n_txn, seed)
t = time.time()
print(json.dumps(evaluate(data), indent=2))
print("seconds:", round(time.time() - t, 1))
