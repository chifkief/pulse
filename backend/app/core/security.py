import hashlib
import secrets
from datetime import timedelta
from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request
from sqlalchemy import case
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.core.db import get_db, now
from app.models import RateLimit, Session, User

hasher = PasswordHasher()
DUMMY_HASH = hasher.hash("constant-dummy-password-never-valid")
argon_slots = BoundedSemaphore(2)


def hash_password(password):
    if not argon_slots.acquire(timeout=0.25):
        raise HTTPException(503, "auth_busy", headers={"Retry-After": "2"})
    try:
        return hasher.hash(password)
    finally:
        argon_slots.release()


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def verify(password, encoded):
    if not argon_slots.acquire(timeout=0.25):
        raise HTTPException(503, "auth_busy", headers={"Retry-After": "2"})
    try:
        return hasher.verify(encoded, password)
    except (VerificationError, InvalidHashError):
        return False
    finally:
        argon_slots.release()


def rate_limit(db, key, limit=10, seconds=900):
    key = digest(key)
    stamp = now()
    insert = pg_insert if db.bind.dialect.name == "postgresql" else sqlite_insert
    expired = RateLimit.resets_at <= stamp
    count = db.scalar(
        insert(RateLimit)
        .values(key=key, count=1, resets_at=stamp + timedelta(seconds=seconds))
        .on_conflict_do_update(
            index_elements=["key"],
            set_={
                "count": case((expired, 1), else_=RateLimit.count + 1),
                "resets_at": case((expired, stamp + timedelta(seconds=seconds)), else_=RateLimit.resets_at),
            },
        )
        .returning(RateLimit.count)
    )
    db.commit()
    if count > limit:
        raise HTTPException(429, "rate_limited", headers={"Retry-After": str(seconds)})


def current_user(request: Request, db=Depends(get_db)):
    token = request.cookies.get("pulse_session", "")
    session = db.get(Session, digest(token)) if token else None
    if not session or session.expires_at < now():
        raise HTTPException(401, "session_expired")
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        from app.core.config import settings

        if request.headers.get("origin") != settings().app_origin:
            raise HTTPException(403, "origin_rejected")
        if not secrets.compare_digest(
            request.headers.get("x-csrf-token", "").encode(), session.csrf.encode()
        ):
            raise HTTPException(403, "csrf_rejected")
    user = db.get(User, session.user_id)
    if not user:
        raise HTTPException(401, "session_expired")
    request.state.session = session
    return user
