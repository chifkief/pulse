import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select, update

from app import responses as out
from app.core.config import settings
from app.core.db import get_db, now
from app.core.security import current_user, digest, rate_limit
from app.models import (
    Incident,
    Monitor,
    Notification,
    NotificationSetting,
    TelegramConnection,
)
from app.schemas import Preferences
from app.services.notifications import linking_code
from app.services.statistics import incident_dict, iso

router = APIRouter(prefix="/api/v1", tags=["Activity and integrations"])


@router.get("/incidents", response_model=out.Page[out.IncidentResponse])
def incidents(
    status: str = "all",
    monitor_id: str | None = None,
    page: int = Query(1, ge=1, le=10000),
    user=Depends(current_user),
    db=Depends(get_db),
):
    query = select(Incident).join(Monitor).where(Monitor.user_id == user.id)
    if monitor_id:
        query = query.where(Incident.monitor_id == monitor_id)
    if status == "open":
        query = query.where(Incident.resolved_at.is_(None))
    elif status == "resolved":
        query = query.where(Incident.resolved_at.is_not(None))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(Incident.started_at.desc()).offset((page - 1) * 30).limit(30)).all()
    return {
        "items": [incident_dict(db, item) for item in items],
        "total": total,
        "page": page,
        "page_size": 30,
    }


@router.get("/notifications", response_model=out.NotificationsPage)
def notifications(page: int = Query(1, ge=1, le=10000), user=Depends(current_user), db=Depends(get_db)):
    query = select(Notification).where(Notification.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    unread = db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id, Notification.read.is_(False)
        )
    )
    items = db.scalars(query.order_by(Notification.created_at.desc()).offset((page - 1) * 30).limit(30)).all()
    return {
        "items": [
            {
                "id": item.id,
                "kind": item.kind,
                "monitor_name": item.monitor_name,
                "monitor_id": item.monitor_id,
                "created_at": iso(item.created_at),
                "read": item.read,
                "delivery": item.delivery,
                "duration_seconds": item.duration_seconds,
            }
            for item in items
        ],
        "total": total,
        "unread": unread,
        "page": page,
        "page_size": 30,
    }


@router.post("/notifications/read-all", status_code=204)
def read_all(user=Depends(current_user), db=Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == user.id).values(read=True))
    db.commit()


@router.post("/notifications/{identity}/read", status_code=204)
def read_one(identity: str, user=Depends(current_user), db=Depends(get_db)):
    item = db.scalar(select(Notification).where(Notification.id == identity, Notification.user_id == user.id))
    if not item:
        raise HTTPException(404, "not_found")
    item.read = True
    db.commit()


@router.get("/notifications/settings")
def preferences(user=Depends(current_user), db=Depends(get_db)):
    item = db.get(NotificationSetting, user.id)
    return {key: getattr(item, key) for key in Preferences.model_fields}


@router.put("/notifications/settings")
def save_preferences(data: Preferences, user=Depends(current_user), db=Depends(get_db)):
    item = db.get(NotificationSetting, user.id)
    for key, value in data.model_dump().items():
        setattr(item, key, value)
    db.commit()
    return data


@router.get("/integrations/telegram")
def telegram_state(user=Depends(current_user), db=Depends(get_db)):
    connection = db.get(TelegramConnection, user.id)
    return {
        "configured": bool(
            settings().telegram_bot_token
            and settings().telegram_bot_name
            and settings().telegram_webhook_secret
        ),
        "connected": bool(connection and connection.chat_id),
    }


@router.post("/integrations/telegram/link")
def telegram_link(user=Depends(current_user), db=Depends(get_db)):
    if not (
        settings().telegram_bot_token and settings().telegram_bot_name and settings().telegram_webhook_secret
    ):
        raise HTTPException(503, "telegram_not_configured")
    rate_limit(db, "telegram:" + user.id, limit=5)
    code = linking_code()
    connection = db.get(TelegramConnection, user.id)
    if not connection:
        connection = TelegramConnection(user_id=user.id)
        db.add(connection)
    connection.code_hash, connection.code_expires_at = digest(code), now() + timedelta(minutes=10)
    db.commit()
    return {"url": f"https://t.me/{settings().telegram_bot_name}?start={code}", "expires_in": 600}


@router.delete("/integrations/telegram", status_code=204)
def telegram_disconnect(user=Depends(current_user), db=Depends(get_db)):
    connection = db.get(TelegramConnection, user.id)
    if connection:
        db.delete(connection)
        db.commit()


class TelegramUpdate(BaseModel):
    update_id: int
    message: dict | None = None


@router.post("/integrations/telegram/webhook", status_code=204)
def telegram_webhook(data: TelegramUpdate, request: Request, db=Depends(get_db)):
    secret = settings().telegram_webhook_secret
    if not secret or not secrets.compare_digest(
        request.headers.get("x-telegram-bot-api-secret-token", "").encode(), secret.encode()
    ):
        raise HTTPException(403, "webhook_rejected")
    message = data.message or {}
    chat = message.get("chat", {})
    text = message.get("text", "")
    if chat.get("type") != "private" or not text.startswith("/start "):
        return
    connection = db.scalar(
        select(TelegramConnection)
        .where(
            TelegramConnection.code_hash == digest(text.split(" ", 1)[1]),
            TelegramConnection.code_expires_at > now(),
        )
        .with_for_update()
    )
    if connection:
        existing = db.scalar(select(TelegramConnection).where(TelegramConnection.chat_id == str(chat["id"])))
        if existing and existing.user_id != connection.user_id:
            raise HTTPException(409, "telegram_already_linked")
        connection.chat_id = str(chat["id"])
        connection.code_hash, connection.code_expires_at = None, None
        db.commit()
