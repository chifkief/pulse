"""Owner-only operations. Authority comes exclusively from server configuration."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.config import settings
from app.core.db import get_db, now
from app.core.security import current_user, rate_limit, verify
from app.models import AdminAudit, Check, Incident, Monitor, User

router = APIRouter(prefix="/api/v1/admin", tags=["Owner"])


def owner(response: Response, user=Depends(current_user)):
    response.headers["Cache-Control"] = "no-store"
    if not settings().admin_user_id or user.id != settings().admin_user_id:
        raise HTTPException(403, "owner_only")
    return user


@router.get("/overview")
def overview(user=Depends(owner), db=Depends(get_db)):
    def count(model, *where):
        return db.scalar(select(func.count()).select_from(model).where(*where))

    latest = db.scalar(select(func.max(Check.checked_at)))
    return {
        "users": count(User),
        "monitors": count(Monitor),
        "paused": count(Monitor, Monitor.paused.is_(True)),
        "open_incidents": count(Incident, Incident.resolved_at.is_(None)),
        "checks_24h": count(Check, Check.checked_at >= now() - timedelta(days=1)),
        "last_check_at": latest.isoformat() + "Z" if latest else None,
    }


@router.get("/users")
def users(page: int = Query(1, ge=1, le=10000), user=Depends(owner), db=Depends(get_db)):
    rows = db.execute(
        select(User, func.count(Monitor.id))
        .outerjoin(Monitor, Monitor.user_id == User.id)
        .group_by(User.id)
        .order_by(User.created_at.desc(), User.id)
        .offset((page - 1) * 30)
        .limit(30)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "name": item.name,
                "email": item.email,
                "created_at": item.created_at.isoformat() + "Z",
                "monitors": count,
            }
            for item, count in rows
        ],
        "total": db.scalar(select(func.count()).select_from(User)),
        "page": page,
        "page_size": 30,
    }


@router.get("/monitors")
def monitors(page: int = Query(1, ge=1, le=10000), user=Depends(owner), db=Depends(get_db)):
    rows = db.execute(
        select(Monitor, User.email)
        .join(User, User.id == Monitor.user_id)
        .order_by(Monitor.created_at.desc(), Monitor.id)
        .offset((page - 1) * 30)
        .limit(30)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "name": item.name,
                "url": item.url,
                "email": email,
                "paused": item.paused,
                "status": item.status,
            }
            for item, email in rows
        ],
        "total": db.scalar(select(func.count()).select_from(Monitor)),
        "page": page,
        "page_size": 30,
    }


class Pause(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    paused: bool


@router.post("/monitors/{identity}/pause", status_code=204)
def pause(identity: str, data: Pause, user=Depends(owner), db=Depends(get_db)):
    rate_limit(db, "admin-confirm:" + user.id, limit=5, seconds=300)
    actor = db.scalar(select(User).where(User.id == user.id).with_for_update())
    if not verify(data.password, actor.password_hash):
        raise HTTPException(403, "invalid_password")
    monitor = db.scalar(select(Monitor).where(Monitor.id == identity).with_for_update())
    if not monitor:
        raise HTTPException(404, "monitor_not_found")
    if monitor.paused != data.paused:
        monitor.paused = data.paused
        monitor.lease_token, monitor.lease_until = None, None
        if not data.paused:
            from app.api.monitors import queue_after_cooldown

            queue_after_cooldown(monitor)
        db.add(
            AdminAudit(
                actor_id=user.id,
                target_id=identity,
                action="pause_monitor" if data.paused else "resume_monitor",
            )
        )
        db.commit()


@router.get("/audit")
def audit(user=Depends(owner), db=Depends(get_db)):
    rows = db.scalars(select(AdminAudit).order_by(AdminAudit.created_at.desc()).limit(50)).all()
    return [
        {
            "id": row.id,
            "actor_id": row.actor_id,
            "target_id": row.target_id,
            "action": row.action,
            "created_at": row.created_at.isoformat() + "Z",
        }
        for row in rows
    ]
