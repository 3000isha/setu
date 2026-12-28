import csv
import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import create_user
from app.db import get_session
from app.main import app
from app.models import Base
from app.synth import generate


def to_csv(rows):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue().encode()


@pytest.fixture
def env():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng)
    Session = sessionmaker(bind=eng, expire_on_commit=False)
    with Session() as s:
        create_user(s, "admin", "pw-admin", "admin")
        create_user(s, "staff", "pw-staff", "staff")

    def override():
        with Session() as s:
            yield s

    app.dependency_overrides[get_session] = override
    yield TestClient(app), generate(400, 900, seed=3)
    app.dependency_overrides.clear()


def login(c, user):
    r = c.post("/auth/login", data={"username": user, "password": f"pw-{user}"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def load(c, h, data):
    r = c.post("/imports/donors", headers=h, files={"file": ("donors.csv", to_csv(data["donors"]))})
    assert r.status_code == 200, r.text
    r = c.post("/imports/transactions", headers=h, files={"file": ("txns.csv", to_csv(data["transactions"]))})
    assert r.status_code == 200, r.text
    return c.post("/matching/run", headers=h).json()


def test_login_and_roles(env):
    c, _ = env
    assert c.get("/stats").status_code == 401
    assert c.post("/auth/login", data={"username": "staff", "password": "wrong"}).status_code == 401
    staff, admin = login(c, "staff"), login(c, "admin")
    assert c.get("/audit", headers=staff).status_code == 403
    assert c.get("/weights", headers=staff).status_code == 403
    assert c.get("/audit", headers=admin).status_code == 200


def test_bad_upload_is_explained_not_imported(env):
    c, _ = env
    h = login(c, "staff")
    r = c.post("/imports/donors", headers=h, files={"file": ("d.csv", b"foo,bar\n1,2\n")})
    assert r.status_code == 422 and "missing_column" in str(r.json())
    r = c.post("/imports/donors", headers=h, files={"file": ("d.txt", b"x")})
    assert r.status_code == 400


def test_review_flow_and_official_record(env):
    c, data = env
    h = login(c, "staff")
    created = load(c, h, data)
    assert created["high"] > 0
    st = c.get("/stats", headers=h).json()
    assert st["matched"] == 0                      # nothing official yet
    q = c.get("/suggestions?band=high&limit=50", headers=h).json()
    ids = [i["id"] for i in q["items"]]
    assert q["items"][0]["explanation"] and q["items"][0]["donor"]["name"]
    out = c.post("/suggestions/bulk-approve", headers=h, json={"ids": ids}).json()
    assert out["approved"] == len(ids)
    assert c.get("/stats", headers=h).json()["matched"] == len(ids)
    assert c.post(f"/suggestions/{ids[0]}/reject", headers=h).status_code == 409   # already decided
    review = c.get("/suggestions?band=review&limit=5", headers=h).json()["items"]
    assert c.post("/suggestions/bulk-approve", headers=h, json={"ids": [review[0]["id"]]}).json()["skipped"]  # not quick-approvable
    donor_id = q["items"][0]["donor"]["id"]
    prof = c.get(f"/donors/{donor_id}", headers=h).json()
    assert prof["summary"]["gifts"] >= 1 and prof["summary"]["acknowledgements_pending"] >= 1
    assert c.get("/donors?q=a", headers=h).json()["total"] > 0


def test_razorpay_signature_and_replay(env):
    c, data = env
    h, admin = login(c, "staff"), login(c, "admin")
    load(c, h, data)
    body = b'{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","amount":50100,"created_at":1767225600,"email":"","contact":"","notes":{"name":"Someone New"}}}}}'
    assert c.post("/webhooks/razorpay", content=body).status_code == 401
    assert c.post("/webhooks/razorpay", content=body, headers={"X-Razorpay-Signature": "bad"}).status_code == 401
    from app.routes import sign
    ok = c.post("/webhooks/razorpay", content=body, headers={"X-Razorpay-Signature": sign(body)})
    assert ok.status_code == 200 and ok.json()["new"] == 1
    assert c.post("/demo/razorpay-replay?n=5", headers=h).status_code == 403
    r = c.post("/demo/razorpay-replay?n=8", headers=admin).json()
    assert r["delivered"] == 8 and r["simulated"]
    acts = {a["action"] for a in c.get("/audit?limit=500", headers=admin).json()["items"]}
    assert "webhook_rejected" in acts


def test_weight_proposal_needs_admin_approval(env):
    c, data = env
    h, admin = login(c, "staff"), login(c, "admin")
    load(c, h, data)
    assert c.post("/weights/propose", headers=admin).status_code == 409        # too few decisions yet
    truth = {t["txn_id"]: t["true_donor_id"] for t in data["truth"]}
    canon = data["canonical"]
    for band in ("review", "high"):
        for it in c.get(f"/suggestions?band={band}&limit=200", headers=h).json()["items"]:
            good = truth[it["txn"]["id"]] and canon[it["donor"]["id"]] == truth[it["txn"]["id"]]
            c.post(f"/suggestions/{it['id']}/{'approve' if good else 'reject'}", headers=h)
    p = c.post("/weights/propose", headers=admin)
    assert p.status_code == 200, p.text
    w = p.json()
    assert abs(sum(w["weights"].values()) - 1) < 0.01 and "Agreement" in w["note"]
    before = [x for x in c.get("/weights", headers=admin).json() if x["status"] == "active"][0]["weights"]
    assert c.post(f"/weights/{w['id']}/approve", headers=h).status_code == 403   # staff cannot
    assert c.post(f"/weights/{w['id']}/approve", headers=admin).status_code == 200
    after = [x for x in c.get("/weights", headers=admin).json() if x["status"] == "active"][0]["weights"]
    assert after == w["weights"] and after != before
    ev = c.get("/audit?action=approve_weights", headers=admin).json()["items"][0]
    assert ev["detail"]["before"] == before and ev["actor"] == "admin"


def test_ai_endpoints_use_local_generation_and_mask_donor_identity(env, monkeypatch):
    from app import ai
    c, data = env
    h, admin = login(c, "staff"), login(c, "admin")
    load(c, h, data)
    suggestions = c.get("/suggestions?band=high&limit=200", headers=h).json()["items"]
    ids = [x["id"] for x in suggestions]
    c.post("/suggestions/bulk-approve", headers=h, json={"ids": ids})
    txn_id = c.get("/donors?limit=1", headers=h).json()["items"][0]["id"]
    profile = c.get(f"/donors/{txn_id}", headers=h).json()
    if not profile["transactions"]:
        donor = next(x for x in c.get("/donors?limit=100", headers=h).json()["items"]
                     if c.get(f"/donors/{x['id']}", headers=h).json()["transactions"])
        profile = c.get(f"/donors/{donor['id']}", headers=h).json()
    chosen_txn = profile["transactions"][0]["id"]
    seen = {}
    def fake_generate(prompt, fallback):
        seen["prompt"] = prompt
        return "Thank you for supporting our campaign.", "ollama"
    monkeypatch.setattr(ai, "generate", fake_generate)
    r = c.post("/ai/thank-you", headers=h, json={"transaction_id": chosen_txn})
    assert r.status_code == 200 and r.json()["provider"] == "ollama"
    assert "email" not in seen["prompt"].lower() and "phone" not in seen["prompt"].lower()
    report = c.post("/ai/report", headers=h)
    assert report.status_code == 200 and report.json()["totals"]["approved_payments"] > 0
    assert c.get("/ai/status", headers=h).status_code == 403
    assert c.get("/ai/status", headers=admin).status_code == 200
    assert c.post("/ai/settings", headers=admin, json={"enabled": False}).json()["enabled"] is False
