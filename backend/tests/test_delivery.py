import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.db import now
from app.models import Notification, TelegramConnection
from app.services.notifications import deliver_notifications


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["sent", "rate_limit", "ambiguous"])
async def test_outbox_claim_retries_and_no_duplicate(db, monitor, monkeypatch, outcome):
    notification = db.scalar(select(Notification))
    notification.delivery = "pending"
    db.add(TelegramConnection(user_id=notification.user_id, chat_id="12345"))
    db.commit()
    config = settings()
    original_token = config.telegram_bot_token
    config.telegram_bot_token = "controlled-test-token"
    calls = []

    def handler(request):
        calls.append(request)
        if outcome == "rate_limit":
            return httpx.Response(429, json={"ok": False})
        if outcome == "ambiguous":
            raise httpx.ReadTimeout("controlled ambiguous delivery")
        return httpx.Response(200, json={"ok": True})

    original = httpx.AsyncClient
    monkeypatch.setattr(
        "app.services.notifications.httpx.AsyncClient",
        lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs),
    )
    try:
        await deliver_notifications()
        db.expire_all()
        notification = db.get(Notification, notification.id)
        assert notification.attempts == 1
        expected = {"sent": "sent", "rate_limit": "pending", "ambiguous": "unknown"}
        assert notification.delivery == expected[outcome]
        await deliver_notifications()
        assert len(calls) == 1
        if outcome == "rate_limit":
            for _ in range(2):
                notification.deliver_after = now()
                db.commit()
                await deliver_notifications()
                db.expire_all()
            assert notification.attempts == 3 and notification.delivery == "failed"
    finally:
        config.telegram_bot_token = original_token
