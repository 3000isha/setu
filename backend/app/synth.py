"""Synthetic donors and payments with deliberate mess, plus hidden ground truth.

Everything here is FICTIONAL and generated. Results measured on it must be described as
simulated, never as real NGO impact.
"""
import random
from datetime import date, timedelta

FIRST = ["Rohit", "Amit", "Priya", "Sneha", "Rahul", "Anjali", "Vikram", "Pooja", "Suresh", "Neha",
         "Manoj", "Kavita", "Sandeep", "Deepa", "Arjun", "Meera", "Nitin", "Swati", "Rajesh", "Sunita",
         "Ashish", "Ritu", "Karan", "Shweta", "Pankaj", "Madhuri", "Gaurav", "Rekha", "Yash", "Isha",
         "Mohammed", "Fatima", "Imran", "Ayesha", "Harpreet", "Gurpreet", "Joseph", "Mary", "Anil", "Lata",
         "Aditya", "Bhavna", "Chetan", "Divya", "Eshan", "Farhan", "Geeta", "Harsh", "Indu", "Jayant",
         "Komal", "Lalit", "Mukesh", "Nandini", "Omkar", "Parth", "Quasim", "Radhika", "Sachin", "Tanvi",
         "Uday", "Vaishali", "Waseem", "Yogesh", "Zoya", "Abhay", "Bharat", "Charu", "Dinesh", "Ekta",
         "Firoz", "Girish", "Hema", "Irfan", "Jyoti", "Kiran", "Leena", "Mahesh", "Namrata", "Om"]
LAST = ["Sharma", "Verma", "Patil", "Deshmukh", "Kulkarni", "Joshi", "Gupta", "Singh", "Khan", "Mehta",
        "Iyer", "Nair", "Reddy", "Rao", "Shah", "Jain", "Pandey", "Mishra", "Yadav", "Chavan",
        "Bhosale", "Pawar", "Jadhav", "Kale", "Shinde", "Tiwari", "Agarwal", "Bansal", "Thakur", "Dsouza",
        "Menon", "Pillai", "Naidu", "Bose", "Das", "Ghosh", "Chopra", "Kapoor", "Malhotra", "Bhatia",
        "Saxena", "Trivedi", "Desai", "Parekh", "Gokhale", "Apte", "Ranade", "Sawant", "More", "Gaikwad",
        "Ansari", "Siddiqui", "Qureshi", "Fernandes", "Pereira", "Dhillon", "Gill", "Sandhu", "Rathore", "Chauhan"]
CITIES = ["Pune", "Nagpur", "Mumbai", "Nashik", "Aurangabad", "Thane"]
DOMAINS = ["gmail.com", "yahoo.com", "outlook.com", "rediffmail.com"]
BANKS = ["okaxis", "oksbi", "okhdfcbank", "ybl", "paytm"]
AMOUNTS = [101, 251, 500, 501, 1000, 1100, 2100, 5000]
CAMPAIGNS = ["Open Classroom", "Winter Kits", "Scholarship Fund", "General"]
CHANNELS = ["razorpay", "razorpay", "razorpay", "bank", "bank", "cash"]
NICK = {"Rohit": "Ro", "Amit": "Amu", "Rajesh": "Raj", "Sandeep": "Sandy", "Vikram": "Vicky", "Mohammed": "Md"}


def _typo(s: str, rng: random.Random) -> str:
    if len(s) < 4:
        return s
    i = rng.randrange(1, len(s) - 1)
    kind = rng.choice(["drop", "dup", "swap"])
    if kind == "drop":
        return s[:i] + s[i + 1:]
    if kind == "dup":
        return s[:i] + s[i] + s[i:]
    return s[:i] + s[i + 1] + s[i] + s[i + 2:]


def _phone(rng):
    return str(rng.choice("6789")) + "".join(rng.choice("0123456789") for _ in range(9))


def _fmt_phone(p, rng):
    return rng.choice([p, f"+91 {p[:5]} {p[5:]}", f"+91{p}", f"0{p[:5]}-{p[5:]}", f"{p[:3]} {p[3:6]} {p[6:]}"])


def make_donors(n, rng, dup_rate=0.03):
    donors, canonical, used = [], {}, set()
    for i in range(n):
        f, l = rng.choice(FIRST), rng.choice(LAST)
        phone = _phone(rng)
        while True:  # two different people never share an email address
            email = f"{f}.{l}{rng.choice(['', str(rng.randint(1, 999))])}@{rng.choice(DOMAINS)}".lower()
            if email not in used:
                used.add(email)
                break
        city = rng.choice(CITIES)
        has_vpa = rng.random() < 0.5
        donors.append({
            "donor_id": f"D{i+1:05d}", "name": f"{f} {l}", "email": email if rng.random() < 0.9 else "",
            "phone": phone if rng.random() < 0.9 else "", "city": city,
            "upi_vpa": f"{phone}@{rng.choice(BANKS)}" if has_vpa else "",
            "typical_amount": rng.choice(AMOUNTS),
            "donor_type": rng.choice(["one-time", "one-time", "recurring", "campaign"]),
        })
        canonical[f"D{i+1:05d}"] = f"D{i+1:05d}"
    # duplicate records for the same person (different spelling, same phone or email)
    for j in range(int(n * dup_rate)):
        src = rng.choice(donors[:n])
        f, l = src["name"].split(" ", 1)
        new_id = f"D{len(donors)+1:05d}"
        dup = dict(src)
        dup["donor_id"] = new_id
        dup["name"] = rng.choice([f"{f[0]}. {l}", f"{f} {_typo(l, rng)}", f"{l} {f}"])
        if rng.random() < 0.5:
            dup["email"] = ""
        donors.append(dup)
        canonical[new_id] = canonical[src["donor_id"]]
    return donors, canonical


def _name_variant(name, rng):
    f, l = name.split(" ", 1)
    r = rng.random()
    if r < 0.40:
        return name
    if r < 0.55:
        return f"{_typo(f, rng)} {l}"
    if r < 0.65:
        return f"{f} {_typo(l, rng)}"
    if r < 0.75:
        return f"{l} {f}"
    if r < 0.83:
        return f"{f[0]}. {l}"
    if r < 0.90:
        return name.upper() if rng.random() < 0.5 else name.lower()
    if r < 0.95:
        return f"{rng.choice(['Mr', 'Mrs', 'Dr', 'Shri'])}. {name}"
    return f"{NICK.get(f, f[:3])} {l}"


def make_transactions(donors, canonical, n_txn, rng, unknown_rate=0.04, today=date(2026, 12, 1)):
    rows, truth = [], []
    pool = [d for d in donors if canonical[d["donor_id"]] == d["donor_id"]]  # real people only
    for i in range(n_txn):
        tid = f"T{i+1:06d}"
        channel = rng.choice(CHANNELS)
        when = (today - timedelta(days=rng.randint(0, 365))).isoformat()
        if rng.random() < unknown_rate:  # a payer who is not in the donor list at all
            f, l = rng.choice(FIRST), rng.choice(LAST)
            phone = _phone(rng)
            row = {"name": f"{f} {l}", "email": f"{f}.{l}{rng.randint(100,999)}@gmail.com".lower(),
                   "phone": phone, "vpa": f"{phone}@{rng.choice(BANKS)}", "amount": rng.choice(AMOUNTS)}
            true_id = ""
        else:
            d = rng.choice(pool)
            row = {"name": d["name"], "email": d["email"], "phone": d["phone"], "vpa": d["upi_vpa"],
                   "amount": d["typical_amount"] if rng.random() < 0.7 else rng.choice(AMOUNTS + [300, 750, 1500, 10000])}
            true_id = canonical[d["donor_id"]]
        name = _name_variant(row["name"], rng)
        email = row["email"] if rng.random() < 0.65 else ""
        if email and rng.random() < 0.15:
            email = email.upper()
        phone = _fmt_phone(row["phone"], rng) if row["phone"] and rng.random() < 0.55 else ""
        vpa = row["vpa"] if row["vpa"] and channel != "cash" and rng.random() < 0.6 else ""
        ref = vpa or (f"pay_{rng.randint(10**13, 10**14-1)}" if channel == "razorpay" else
                      (f"NEFT{rng.randint(10**9, 10**10-1)}" if channel == "bank" else ""))
        rows.append({"txn_id": tid, "date": when, "amount": row["amount"], "channel": channel,
                     "payer_name": name, "payer_email": email, "payer_phone": phone, "reference": ref,
                     "campaign": rng.choice(CAMPAIGNS)})
        truth.append({"txn_id": tid, "true_donor_id": true_id})
    return rows, truth


def generate(n_donors=3000, n_txn=6000, seed=42):
    rng = random.Random(seed)
    donors, canonical = make_donors(n_donors, rng)
    txns, truth = make_transactions(donors, canonical, n_txn, rng)
    return {"donors": donors, "transactions": txns, "truth": truth, "canonical": canonical}
