"""Create demo users, load the fictional CSVs and run matching. Demo passwords: CHANGE before any real use."""
import csv, os, sys
sys.path.insert(0, ".")
from app import pipeline
from app.auth import create_user
from app.db import SessionLocal, init_db
from app.models import User
from sqlalchemy import select

init_db()
with SessionLocal() as s:
    for name, role in (("admin", "admin"), ("staff", "staff")):
        if not s.scalar(select(User).where(User.username == name)):
            create_user(s, name, os.getenv(f"{name.upper()}_PASSWORD", f"{name}123"), role, f"Demo {name}")
    d = sys.argv[1] if len(sys.argv) > 1 else "data"
    rd = lambda f: list(csv.DictReader(open(f"{d}/{f}.csv", encoding="utf-8")))
    print("donors", pipeline.import_donors(s, rd("donors"), "seed"))
    print("transactions", pipeline.import_transactions(s, rd("transactions"), "seed"))
    print(pipeline.run_matching(s, "seed"))
