import hashlib
import hmac
import os
import secrets
import time

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_session
from .models import User
from .pipeline import audit

SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
router = APIRouter(prefix="/auth", tags=["auth"])
oauth2 = OAuth2PasswordBearer(tokenUrl="/auth/login")


def hash_password(pw: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    salt = stored.split("$")[0]
    return hmac.compare_digest(hash_password(pw, salt), stored)


def create_token(user: User) -> str:
    return jwt.encode({"sub": user.username, "role": user.role, "exp": int(time.time()) + 8 * 3600}, SECRET_KEY, algorithm="HS256")


def create_user(s: Session, username, password, role="staff", full_name=""):
    u = User(username=username, password_hash=hash_password(password), role=role, full_name=full_name or username)
    s.add(u)
    s.commit()
    return u


def current_user(token: str = Depends(oauth2), s: Session = Depends(get_session)) -> User:
    try:
        sub = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])["sub"]
    except jwt.PyJWTError:
        raise HTTPException(401, "Session expired or invalid. Sign in again.")
    user = s.scalar(select(User).where(User.username == sub, User.active.is_(True)))
    if not user:
        raise HTTPException(401, "Account not found or disabled.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Only an admin can do this.")
    return user


@router.post("/login")
def login(form: OAuth2PasswordRequestForm = Depends(), s: Session = Depends(get_session)):
    user = s.scalar(select(User).where(User.username == form.username, User.active.is_(True)))
    if not user or not verify_password(form.password, user.password_hash):
        audit(s, form.username[:60], "login_failed")
        s.commit()
        raise HTTPException(401, "Wrong username or password.")
    audit(s, user.username, "login", "user", user.username)
    s.commit()
    return {"access_token": create_token(user), "token_type": "bearer",
            "user": {"username": user.username, "role": user.role, "full_name": user.full_name}}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return {"username": user.username, "role": user.role, "full_name": user.full_name}
