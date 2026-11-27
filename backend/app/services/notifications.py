import secrets
from datetime import timedelta

import httpx
from sqlalchemy import select, update

from app.core.config import settings
from app.core.db import SessionLocal, now
from app.models import Notification, NotificationSetting, TelegramConnection


def notify(db, monitor, kind, duration=None):
    preferences = db.get(NotificationSetting, monitor.user_id)
    if not monitor.notify or (preferences and not getattr(preferences, kind)):
        return
    connection = db.get(TelegramConnection, monitor.user_id)
    enabled = bool(settings().telegram_bot_token and connection and connection.chat_id)
    db.add(
        Notification(
            user_id=monitor.user_id,
            monitor_id=monitor.id,
            kind=kind,
            monitor_name=monitor.name,
            url=monitor.url,
            duration_seconds=duration,
            delivery="pending" if enabled else "disabled",
        )
    )


async def deliver_notifications():
    if not settings().telegram_bot_token:
        return
    # Claim before I/O. Ambiguous deliveries are never resent automatically.
    with SessionLocal() as db:
        ids = db.scalars(
            select(Notification.id)
            .where(Notification.delivery == "pending", Notification.deliver_after <= now())
            .limit(4)
        ).all()
    for identity in ids:
        with SessionLocal() as db:
            claimed = db.execute(
                update(Notification)
                .where(Notification.id == identity, Notification.delivery == "pending")
                .values(delivery="sending", attempts=Notification.attempts + 1)
            )
            db.commit()
            if not claimed.rowcount:
                continue
            notification = db.get(Notification, identity)
            connection = db.get(TelegramConnection, notification.user_id)
            if not connection or not connection.chat_id:
                notification.delivery = "disabled"
                db.commit()
                continue
            text = (
                f"Pulse · {notification.kind.upper()}\n{notification.monitor_name}\n{notification.url}\n"
                f"{notification.created_at.isoformat()}Z"
            )
            if notification.duration_seconds is not None:
                text += f"\nDowntime: {notification.duration_seconds}s"
            state = "unknown"
            retry = False
            try:
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    response = await client.post(
                        f"https://api.telegram.org/bot{settings().telegram_bot_token}/sendMessage",
                        json={
                            "chat_id": connection.chat_id,
                            "text": text,
                            "link_preview_options": {"is_disabled": True},
                        },
                    )
                    if response.status_code == 200 and response.json().get("ok"):
                        state = "sent"
                    elif response.status_code == 429:
                        state, retry = "pending", True
                    elif response.status_code < 500:
                        state = "failed"
            except (httpx.ConnectTimeout, httpx.ConnectError):
                state, retry = "pending", True
            except (httpx.HTTPError, ValueError):
                pass
            notification.delivery = "failed" if retry and notification.attempts >= 3 else state
            notification.deliver_after = now() + timedelta(seconds=60 * 2**notification.attempts)
            db.commit()


def linking_code():
    return secrets.token_urlsafe(24)
