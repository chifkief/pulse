from datetime import timedelta

from conftest import signup
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.db import now
from app.core.security import digest
from app.main import app
from app.models import Check, Monitor, Session, User


def test_auth_session_cookie_hash_logout(client, user, db):
    assert client.get("/api/v1/auth/me").json()["user"]["id"] == user["id"]
    record = db.get(User, user["id"])
    assert record.password_hash.startswith("$argon2id$")
    token = client.cookies.get("pulse_session")
    assert db.get(Session, digest(token))
    assert not db.get(Session, token)
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401
    response = client.post(
        "/api/v1/auth/login", json={"email": user["email"], "password": "long-test-password"}
    )
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"] and "SameSite=lax" in response.headers["set-cookie"]


def test_login_rate_limit_and_bad_password(client, user):
    for _ in range(10):
        assert (
            client.post(
                "/api/v1/auth/login", json={"email": user["email"], "password": "incorrect-password"}
            ).status_code
            == 401
        )
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": user["email"], "password": "incorrect-password"}
        ).status_code
        == 429
    )


def test_csrf_origin_and_session_expiry(client, user, db):
    assert (
        client.patch("/api/v1/users/me", json={"name": "Changed"}, headers={"X-CSRF-Token": ""}).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/v1/users/me", json={"name": "Changed"}, headers={"Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    session = db.get(Session, digest(client.cookies.get("pulse_session")))
    session.expires_at = now() - timedelta(seconds=1)
    db.commit()
    assert client.get("/api/v1/monitors").status_code == 401


def test_profile_password_and_revoked_sessions(client, user):
    other = TestClient(app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"})
    assert (
        other.post(
            "/api/v1/auth/login", json={"email": user["email"], "password": "long-test-password"}
        ).status_code
        == 200
    )
    assert client.patch("/api/v1/users/me", json={"name": "New name"}).json()["name"] == "New name"
    assert (
        client.post(
            "/api/v1/users/password", json={"current_password": "bad", "new_password": "new-long-password"}
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/users/password",
            json={"current_password": "long-test-password", "new_password": "new-long-password"},
        ).status_code
        == 204
    )
    assert other.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me").status_code == 200


def test_monitor_ownership_crud_and_notifications(client, monitor, db):
    identity = monitor["id"]
    other = TestClient(app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"})
    signup(other, "other@example.com")
    assert other.get(f"/api/v1/monitors/{identity}").status_code == 404
    assert other.delete(f"/api/v1/monitors/{identity}").status_code == 404
    assert other.get(f"/api/v1/monitors/{identity}/checks").status_code == 404
    assert other.get("/api/v1/monitors").json()["total"] == 0
    assert other.get("/api/v1/dashboard").json()["uptime"] is None
    data = {"name": "Renamed", "url": "https://example.org", "interval_seconds": 300, "expected_status": 204}
    assert client.put(f"/api/v1/monitors/{identity}", json=data).json()["name"] == "Renamed"
    assert (
        client.patch(f"/api/v1/monitors/{identity}/pause", json={"paused": True}).json()["status"] == "PAUSED"
    )
    assert client.post(f"/api/v1/monitors/{identity}/check").status_code == 409
    assert client.patch(f"/api/v1/monitors/{identity}/pause", json={"paused": False}).status_code == 200
    assert client.post(f"/api/v1/monitors/{identity}/check").status_code == 202
    assert client.post(f"/api/v1/monitors/{identity}/check").status_code == 429
    notices = client.get("/api/v1/notifications").json()
    assert notices["items"][0]["kind"] == "created"
    assert client.post("/api/v1/notifications/read-all").status_code == 204
    assert client.get("/api/v1/notifications").json()["unread"] == 0
    assert client.delete(f"/api/v1/monitors/{identity}").status_code == 204
    assert not db.get(Monitor, identity)
    assert db.scalar(select(func.count(Check.id))) == 0


def test_validation_quota_and_preferences(client, user):
    from app.core.config import settings

    original = settings().max_monitors
    settings().max_monitors = 1
    try:
        assert (
            client.post("/api/v1/monitors", json={"name": "Unsafe", "url": "http://127.0.0.1"}).status_code
            == 422
        )
        assert (
            client.post(
                "/api/v1/monitors",
                json={"name": "Invalid interval", "url": "https://example.com", "interval_seconds": 1},
            ).status_code
            == 422
        )
        assert (
            client.post("/api/v1/monitors", json={"name": "Valid", "url": "https://example.com"}).status_code
            == 201
        )
        assert (
            client.post("/api/v1/monitors", json={"name": "Quota", "url": "https://example.org"}).status_code
            == 409
        )
    finally:
        settings().max_monitors = original
    values = {"down": False, "recovered": True, "created": False, "configuration": True}
    assert client.put("/api/v1/notifications/settings", json=values).status_code == 200
    assert client.get("/api/v1/notifications/settings").json() == values
    assert client.get("/api/v1/integrations/telegram").json()["configured"] is False
    assert client.post("/api/v1/integrations/telegram/link").status_code == 503
    assert client.post("/api/v1/integrations/telegram/webhook", json={"update_id": 1}).status_code == 403


def test_ready_and_docs(client):
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200
    assert "/api/v1/monitors" in client.get("/openapi.json").json()["paths"]
