from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update

from app import responses as out
from app.core.config import settings
from app.core.db import get_db, now
from app.core.security import current_user, rate_limit
from app.models import Check, Incident, Monitor, User
from app.schemas import MonitorInput, Toggle
from app.services.notifications import notify
from app.services.statistics import (
    aggregate,
    check_dict,
    incident_dict,
    monitor_dict,
    series,
)

router = APIRouter(prefix="/api/v1", tags=["Monitors"])


def mutation_user(user=Depends(current_user), db=Depends(get_db)):
    # Includes create/delete/edit/pause so another write path cannot bypass the budget.
    rate_limit(db, "monitor-writes:" + user.id, limit=60, seconds=60)
    return user


def owned(db, identity, user, lock=False):
    query = select(Monitor).where(Monitor.id == identity, Monitor.user_id == user.id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    monitor = db.scalar(query)
    if not monitor:
        raise HTTPException(404, "monitor_not_found")
    return monitor


def queue_after_cooldown(monitor):
    stamp = now()
    earliest = (
        monitor.last_started_at + timedelta(seconds=settings().manual_cooldown)
        if monitor.last_started_at
        else stamp
    )
    monitor.next_check_at = max(stamp, earliest)
    monitor.lease_token, monitor.lease_until = None, None


@router.get("/monitors", response_model=out.Page[out.MonitorResponse])
def monitors(
    search: str = "",
    status: str | None = None,
    page: int = Query(1, ge=1, le=10000),
    user=Depends(current_user),
    db=Depends(get_db),
):
    query = select(Monitor).where(Monitor.user_id == user.id)
    if search:
        query = query.where(Monitor.name.ilike("%" + search[:100] + "%"))
    if status == "PAUSED":
        query = query.where(Monitor.paused.is_(True))
    elif status:
        query = query.where(Monitor.paused.is_(False), Monitor.status == status)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(Monitor.created_at.desc()).offset((page - 1) * 30).limit(30)).all()
    return {
        "items": [monitor_dict(db, item) for item in items],
        "total": total,
        "page": page,
        "page_size": 30,
    }


@router.post("/monitors", status_code=201, response_model=out.MonitorResponse)
def create_monitor(data: MonitorInput, user=Depends(mutation_user), db=Depends(get_db)):
    # Lock the owner to make the quota atomic across API processes.
    db.scalar(select(User).where(User.id == user.id).with_for_update())
    count = db.scalar(select(func.count(Monitor.id)).where(Monitor.user_id == user.id))
    if count >= settings().max_monitors:
        raise HTTPException(409, "monitor_limit")
    monitor = Monitor(user_id=user.id, **data.model_dump())
    db.add(monitor)
    db.flush()
    notify(db, monitor, "created")
    db.commit()
    return monitor_dict(db, monitor)


@router.get("/monitors/{identity}", response_model=out.MonitorDetail)
def detail(identity: str, days: int = Query(1, ge=1, le=30), user=Depends(current_user), db=Depends(get_db)):
    monitor = owned(db, identity, user)
    incidents = db.scalars(
        select(Incident).where(Incident.monitor_id == identity).order_by(Incident.started_at.desc()).limit(20)
    ).all()
    return {
        **monitor_dict(db, monitor, days),
        "series": series(db, [identity], days),
        "incidents": [incident_dict(db, item) for item in incidents],
    }


@router.put("/monitors/{identity}", response_model=out.MonitorResponse)
def edit_monitor(identity: str, data: MonitorInput, user=Depends(mutation_user), db=Depends(get_db)):
    monitor = owned(db, identity, user, lock=True)
    for key, value in data.model_dump().items():
        setattr(monitor, key, value)
    queue_after_cooldown(monitor)
    monitor.failures = 0
    db.commit()
    return monitor_dict(db, monitor)


@router.patch("/monitors/{identity}/pause", response_model=out.MonitorResponse)
def pause(identity: str, data: Toggle, user=Depends(mutation_user), db=Depends(get_db)):
    monitor = owned(db, identity, user, lock=True)
    monitor.paused = data.paused
    queue_after_cooldown(monitor)
    db.commit()
    return monitor_dict(db, monitor)


@router.post("/monitors/{identity}/check", status_code=202)
def manual(identity: str, user=Depends(mutation_user), db=Depends(get_db)):
    monitor = owned(db, identity, user, lock=True)
    stamp = now()
    if monitor.paused:
        raise HTTPException(409, "monitor_paused")
    result = db.execute(
        update(Monitor)
        .where(
            Monitor.id == identity,
            (
                Monitor.manual_at.is_(None)
                | (Monitor.manual_at < stamp - timedelta(seconds=settings().manual_cooldown))
            ),
            (Monitor.lease_until.is_(None) | (Monitor.lease_until < stamp)),
        )
        .values(
            manual_at=stamp,
            next_check_at=max(stamp, monitor.last_started_at + timedelta(seconds=settings().manual_cooldown))
            if monitor.last_started_at
            else stamp,
        )
    )
    db.commit()
    if not result.rowcount:
        raise HTTPException(429, "check_cooldown")
    return {"queued": True}


@router.delete("/monitors/{identity}", status_code=204)
def remove(identity: str, user=Depends(mutation_user), db=Depends(get_db)):
    db.delete(owned(db, identity, user, lock=True))
    db.commit()


@router.get("/monitors/{identity}/checks", response_model=out.Page[out.CheckResponse])
def checks(
    identity: str,
    days: int = Query(1, ge=1, le=30),
    success: bool | None = None,
    page: int = Query(1, ge=1, le=10000),
    user=Depends(current_user),
    db=Depends(get_db),
):
    owned(db, identity, user)
    query = select(Check).where(
        Check.monitor_id == identity, Check.checked_at >= now() - timedelta(days=days)
    )
    if success is not None:
        query = query.where(Check.success == success)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(Check.checked_at.desc()).offset((page - 1) * 50).limit(50)).all()
    return {"items": [check_dict(item) for item in items], "total": total, "page": page, "page_size": 50}


@router.get("/dashboard", response_model=out.Dashboard)
def dashboard(days: int = Query(1, ge=1, le=30), user=Depends(current_user), db=Depends(get_db)):
    monitors = db.scalars(select(Monitor).where(Monitor.user_id == user.id)).all()
    ids = [monitor.id for monitor in monitors]
    return {
        "total": len(ids),
        "up": sum(not m.paused and m.status == "UP" for m in monitors),
        "down": sum(not m.paused and m.status == "DOWN" for m in monitors),
        "pending": sum(not m.paused and m.status == "PENDING" for m in monitors),
        "paused": sum(m.paused for m in monitors),
        **aggregate(db, ids, days),
        "series": series(db, ids, days),
    }
