# DaanSetu (team Ctrl+Alt+Care) - Phase 3 prototype

All data is FICTIONAL and generated. Accuracy figures come from simulated data and must be presented as such.

## Run it
Backend (terminal 1)
    cd backend
    pip install -r requirements.txt
    python -m pytest -q                              # 16 tests
    python scripts/generate_data.py 3000 6000 data   # fictional CSVs + hidden answer key
    python scripts/seed.py data                      # users, data, first matching run
    uvicorn app.main:app --port 8000

Frontend (terminal 2)
    cd frontend
    npm install
    npm run dev                                      # http://localhost:3000

Demo logins: admin / admin123 and staff / staff123. Before any real use set ADMIN_PASSWORD and STAFF_PASSWORD
when seeding, and set SECRET_KEY and RAZORPAY_WEBHOOK_SECRET. DATABASE_URL defaults to SQLite; use
postgresql+psycopg://user:pass@host/db for PostgreSQL. NEXT_PUBLIC_API_URL points the frontend at the API.

## What works now
- Import CSV/Excel (checked first, nothing saved until confirmed; Razorpay-style column names recognised)
- Tiered matching: UPI id / email / phone first, then fuzzy name; every suggestion carries a plain-language reason
- Review queue: quick-approve strong matches, decide the rest, pick an alternative donor, set aside for later
- Official records change only on approval; every import, approval, rejection and weight change is audit-logged
- Donor profiles with gift history and pending thank-you notes; overview with campaign totals
- Razorpay webhook (signature-checked) and an admin "simulate payments" replay that uses the same code path
- Learn weights from staff decisions; proposals only go live when an admin approves them
- Roles: Admin and Staff

## Local AI (added in this version)
- Optional AI Studio at `/ai`: thank-you drafts and aggregate campaign reports.
- Uses Ollama on the same computer by default (`http://localhost:11434`) with model `qwen3:1.7b`.
- Install Ollama for Windows from https://ollama.com/download/windows, then run `ollama run qwen3:1.7b`.
- Optional environment overrides: `OLLAMA_URL` and `OLLAMA_MODEL`. No API key or paid cloud model is required.
- If local AI is disabled by an admin or Ollama is unavailable, the app returns a plain template instead.
- Privacy: thank-you prompts contain only donation amount, campaign and date; campaign reports contain aggregate approved-payment totals. Donor names, emails, phone numbers, UPI IDs and donor IDs are not sent to Ollama.
- Admins can enable/disable local AI from the AI Studio page. Generated drafts are not sent automatically; staff must review and copy them.

## Not built yet
- Docker packaging and cloud deployment
- Tested on SQLite only, not yet on PostgreSQL
- No login rate limiting, no password change screen
