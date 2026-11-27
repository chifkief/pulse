from datetime import timedelta

from app.core.config import settings
from app.core.db import now
from app.core.security import digest
from app.models import TelegramConnection


def test_one_time_private_link(client, user, db):
    config = settings()
    original = config.telegram_webhook_secret
    config.telegram_webhook_secret = "controlled-secret"
    try:
        db.add(
            TelegramConnection(
                user_id=user["id"],
                code_hash=digest("test-code"),
                code_expires_at=now() + timedelta(minutes=10),
            )
        )
        db.commit()
        body = {"update_id": 1, "message": {"text": "/start test-code", "chat": {"id": 123, "type": "group"}}}
        headers = {"X-Telegram-Bot-Api-Secret-Token": "controlled-secret"}
        assert (
            client.post("/api/v1/integrations/telegram/webhook", json=body, headers=headers).status_code
            == 204
        )
        db.expire_all()
        assert db.get(TelegramConnection, user["id"]).chat_id is None
        body["message"]["chat"]["type"] = "private"
        assert (
            client.post("/api/v1/integrations/telegram/webhook", json=body, headers=headers).status_code
            == 204
        )
        db.expire_all()
        connection = db.get(TelegramConnection, user["id"])
        assert connection.chat_id == "123" and connection.code_hash is None
        body["message"]["chat"]["id"] = 456
        client.post("/api/v1/integrations/telegram/webhook", json=body, headers=headers)
        db.expire_all()
        assert db.get(TelegramConnection, user["id"]).chat_id == "123"
    finally:
        config.telegram_webhook_secret = original
