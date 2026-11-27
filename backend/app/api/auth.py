import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app import responses as out
from app.core.config import settings
from app.core.db import get_db, now
from app.core.security import (
    DUMMY_HASH,
    current_user,
    digest,
    hash_password,
    rate_limit,
    verify,
)
from app.models import NotificationSetting, Session, User
from app.schemas import Credentials, PasswordChange, Profile, Register

router = APIRouter(prefix="/api/v1", tags=["Authentication"])


def public_user(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "is_admin": bool(settings().admin_user_id and user.id == settings().admin_user_id),
    }


def issue_session(db, user, response):
    token, csrf = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    db.add(
        Session(
            token_hash=digest(token),
            csrf=csrf,
            user_id=user.id,
            expires_at=now() + timedelta(days=settings().session_days),
        )
    )
    db.commit()
    response.set_cookie(
        "pulse_session",
        token,
        httponly=True,
        secure=settings().cookie_secure,
        samesite="lax",
        max_age=settings().session_days * 86400,
        path="/",
    )
    return {"user": public_user(user), "csrf": csrf}


def auth_guard(request, db):
    if request.headers.get("origin") != settings().app_origin:
        raise HTTPException(403, "origin_rejected")
    rate_limit(db, "auth-ip:" + (request.client.host if request.client else "unknown"), limit=30)


@router.post("/auth/register", status_code=201, response_model=out.AuthResponse)
def register(data: Register, request: Request, response: Response, db=Depends(get_db)):
    auth_guard(request, db)
    user = User(
        email=str(data.email).lower(),
        name=data.name.strip() or "User",
        password_hash=hash_password(data.password),
    )
    db.add(user)
    try:
        db.flush()
        db.add(NotificationSetting(user_id=user.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "email_unavailable") from None
    return issue_session(db, user, response)


@router.post("/auth/login", response_model=out.AuthResponse)
def login(data: Credentials, request: Request, response: Response, db=Depends(get_db)):
    auth_guard(request, db)
    email = str(data.email).lower()
    rate_limit(db, "auth-email:" + email, limit=10)
    # Serialize password verification/session issuance with password changes.
    user = db.scalar(
        select(User).where(User.email == email).with_for_update().execution_options(populate_existing=True)
    )
    valid = verify(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid:
        raise HTTPException(401, "invalid_credentials")
    old_token = request.cookies.get("pulse_session")
    if old_token:
        db.execute(delete(Session).where(Session.token_hash == digest(old_token)))
    return issue_session(db, user, response)


@router.get("/auth/me", response_model=out.AuthResponse)
def me(request: Request, user=Depends(current_user)):
    return {"user": public_user(user), "csrf": request.state.session.csrf}


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response, user=Depends(current_user), db=Depends(get_db)):
    db.delete(request.state.session)
    db.commit()
    response.delete_cookie("pulse_session", path="/")


@router.patch("/users/me", response_model=out.PublicUser)
def profile(data: Profile, user=Depends(current_user), db=Depends(get_db)):
    user.name = data.name.strip() or user.name
    db.commit()
    return public_user(user)


@router.post("/users/password", status_code=204)
def password(data: PasswordChange, request: Request, user=Depends(current_user), db=Depends(get_db)):
    rate_limit(db, "password:" + user.id, limit=5)
    user = db.scalar(
        select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True)
    )
    if not verify(data.current_password, user.password_hash):
        raise HTTPException(400, "invalid_password")
    user.password_hash = hash_password(data.new_password)
    db.execute(
        delete(Session).where(
            Session.user_id == user.id, Session.token_hash != request.state.session.token_hash
        )
    )
    db.commit()
