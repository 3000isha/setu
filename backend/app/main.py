
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv

# Load backend/.env before importing application modules.
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

# Cloud environment variables take priority over local .env values.
load_dotenv(dotenv_path=ENV_FILE, override=False)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import router as auth_router
from .db import init_db
from .routes import router as main_router
from .email_routes import router as email_router
from .reports_routes import router as reports_router


@asynccontextmanager
async def lifespan(_):
    init_db()
    yield


app = FastAPI(
    title="DaanSetu API",
    version="0.3",
    lifespan=lifespan,
)

allowed_origins = [
    "http://localhost:3000",
    "http://localhost:3001",
]

extra_origins = os.getenv("CORS_ORIGINS", "")

if extra_origins.strip():
    allowed_origins.extend(
        origin.strip()
        for origin in extra_origins.split(",")
        if origin.strip()
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(main_router)
app.include_router(email_router)
app.include_router(reports_router)


@app.get("/health")
def health():
    return {"ok": True}
