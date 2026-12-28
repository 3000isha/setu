import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app import pipeline
from app.matching import DonorIndex, match_transaction
from app.models import AuditLog, Base, Transaction
from app.normalize import norm_name, norm_phone
from app.synth import generate
from app.validation import find_duplicate_donors, validate_donors, validate_transactions

DONORS = [
    {"donor_id": "D1", "name": "Rohit Sharma", "email": "rohit.sharma@gmail.com", "phone": "9876543210", "city": "Pune",
     "upi_vpa": "9876543210@ybl", "typical_amount": 501},
    {"donor_id": "D2", "name": "Priya Verma", "email": "priya@gmail.com", "phone": "9123456780", "city": "Pune",
     "upi_vpa": "", "typical_amount": 1000},
    {"donor_id": "D3", "name": "Rohit Sharma", "email": "rs2@gmail.com", "phone": "9000000001", "city": "Nagpur",
     "upi_vpa": "", "typical_amount": 100},
]


def txn(**kw):
    base = {"txn_id": "T1", "amount": 501, "payer_name": "", "payer_email": "", "payer_phone": "", "reference": ""}
    base.update(kw)
    return base


@pytest.fixture
def session():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    with sessionmaker(bind=eng, expire_on_commit=False)() as s:
        yield s


def test_normalisers():
    assert norm_phone("+91 98765 43210") == "9876543210"
    assert norm_phone("12345") == ""
    assert norm_name("Mr. ROHIT  Sharma") == "rohit sharma"


def test_exact_identifier_wins_even_with_messy_name():
    r = match_transaction(txn(payer_name="SHARMA R", reference="9876543210@ybl"), DonorIndex(DONORS))
    assert r.donor_id == "D1" and r.tier == "exact" and r.band == "high"


def test_swapped_order_with_email():
    r = match_transaction(txn(payer_name="Sharma Rohit", payer_email="ROHIT.SHARMA@GMAIL.COM"), DonorIndex(DONORS))
    assert r.donor_id == "D1" and r.band == "high"


def test_name_alone_is_never_high_confidence():
    r = match_transaction(txn(payer_name="Priya Verma"), DonorIndex(DONORS))
    assert r.donor_id == "D2" and r.band == "review"
    assert "weak" in r.explanation


def test_same_name_two_donors_is_flagged_ambiguous():
    r = match_transaction(txn(payer_name="Rohit Sharma", amount=300), DonorIndex(DONORS))
    assert r.ambiguous and r.band == "review"


def test_conflicting_identifiers_are_treated_as_new_donor():
    r = match_transaction(txn(payer_name="Priya Verma", payer_email="other@x.com", payer_phone="9999999999"), DonorIndex(DONORS))
    assert r.band == "low"


def test_mismatched_initials_do_not_match():
    r = match_transaction(txn(payer_name="P. Sharma"), DonorIndex(DONORS))
    assert r.band != "high"


def test_official_record_changes_only_on_approval(session):
    pipeline.import_donors(session, DONORS)
    pipeline.import_transactions(session, [{"txn_id": "T1", "date": "2026-11-01", "amount": 501,
                                             "payer_name": "Sharma Rohit", "payer_email": "rohit.sharma@gmail.com"}])
    pipeline.run_matching(session)
    t = session.get(Transaction, "T1")
    assert t.donor_id is None and t.match_status == "unmatched"      # suggestion only
    sg = pipeline.MatchSuggestion
    sid = session.scalars(select(sg.id)).first()
    pipeline.approve(session, sid, actor="staff1")
    t = session.get(Transaction, "T1")
    assert t.donor_id == "D1" and t.match_status == "matched"
    actions = [a.action for a in session.scalars(select(AuditLog))]
    assert {"import_donors", "import_transactions", "run_matching", "approve_match"} <= set(actions)
    with pytest.raises(ValueError):                                    # cannot decide twice
        pipeline.reject(session, sid, actor="staff1")


def test_validation_and_duplicates():
    bad = [{"donor_id": "A", "name": "", "email": "nope", "phone": "12"}, {"donor_id": "A", "name": "X", "email": "", "phone": ""}]
    kinds = {i["type"] for i in validate_donors(bad)["issues"]}
    assert {"missing_name", "bad_email", "bad_phone", "duplicate_id", "no_contact"} <= kinds
    assert validate_transactions([{"txn_id": "T", "date": "2026-01-01", "amount": "abc"}])["issues"][0]["type"] == "bad_amount"
    dups = find_duplicate_donors([DONORS[0], dict(DONORS[0], donor_id="D9", name="R. Sharma")])
    assert dups and dups[0]["reason"] == "same phone"


def test_accuracy_on_synthetic_data():
    from app.evaluate import evaluate
    m = evaluate(generate(1500, 3000, seed=11))
    assert m["high_precision"] >= 0.99
    assert m["new_donor_in_high_band"] == 0
    assert m["recall_in_top4"] >= 0.97
