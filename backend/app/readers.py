"""Turn an uploaded CSV/Excel file into clean row dicts, whatever the column spelling."""
import io

import pandas as pd

TXN_ALIASES = {"id": "txn_id", "payment_id": "txn_id", "transaction_id": "txn_id", "contact": "payer_phone",
               "phone": "payer_phone", "email": "payer_email", "name": "payer_name", "customer_name": "payer_name",
               "created_at": "date", "payment_date": "date", "vpa": "reference", "upi_id": "reference",
               "utr": "reference", "amount_inr": "amount"}
DONOR_ALIASES = {"id": "donor_id", "full_name": "name", "donor_name": "name", "mobile": "phone", "contact": "phone",
                 "vpa": "upi_vpa", "upi_id": "upi_vpa"}


def read_rows(filename: str, content: bytes, kind: str):
    name = filename.lower()
    buf = io.BytesIO(content)
    if name.endswith((".xlsx", ".xls")):
        df = pd.read_excel(buf, dtype=str, keep_default_na=False)
    elif name.endswith(".csv"):
        df = pd.read_csv(buf, dtype=str, keep_default_na=False, encoding_errors="replace")
    else:
        raise ValueError("Upload a .csv or .xlsx file")
    aliases = TXN_ALIASES if kind == "transactions" else DONOR_ALIASES
    keys = {c: str(c).strip().lower().replace(" ", "_") for c in df.columns}
    existing = set(keys.values())
    cols = {}
    for c, k in keys.items():
        target = aliases.get(k, k)
        cols[c] = k if (target != k and target in existing) else target
    df = df.rename(columns=cols)
    df = df.loc[:, ~df.columns.duplicated()]
    return df.to_dict("records")
