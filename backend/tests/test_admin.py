from conftest import signup
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.main import app
from app.models import AdminAudit, Monitor


def test_admin_disabled_by_default_and_user_cannot_promote(client, user):
    for route in ("overview", "users", "monitors", "audit"):
        assert client.get("/api/v1/admin/" + route).status_code == 403
    response = client.patch("/api/v1/users/me", json={"name": "Owner", "is_admin": True})
    assert response.json()["is_admin"] is False
    assert client.get("/api/v1/admin/users").status_code == 403


def test_admin_requires_session(client):
    assert client.get("/api/v1/admin/overview").status_code == 401


def test_owner_lists_hide_secrets_and_regular_user_is_denied(client, user, monkeypatch):
    monkeypatch.setattr(settings(), "admin_user_id", user["id"])
    assert client.get("/api/v1/auth/me").json()["user"]["is_admin"] is True
    response = client.get("/api/v1/admin/users")
    assert response.headers["cache-control"] == "no-store"
    assert set(response.json()["items"][0]) == {"id", "name", "email", "created_at", "monitors"}
    assert client.get("/api/v1/admin/overview").json()["users"] == 1
    with TestClient(
        app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"}
    ) as other:
        signup(other, "ordinary@example.com")
        assert other.get("/api/v1/admin/overview").status_code == 403
        assert (
            other.post(
                "/api/v1/admin/monitors/anything/pause",
                json={"password": "long-test-password", "paused": True},
            ).status_code
            == 403
        )
    monkeypatch.setattr(settings(), "admin_user_id", "")
    assert client.get("/api/v1/admin/overview").status_code == 403


def test_pause_requires_password_csrf_and_audits_without_secrets(client, monitor, user, db, monkeypatch):
    monkeypatch.setattr(settings(), "admin_user_id", user["id"])
    url = f"/api/v1/admin/monitors/{monitor['id']}/pause"
    assert client.post(url, json={"password": "wrong", "paused": True}).status_code == 403
    csrf = client.headers.pop("X-CSRF-Token")
    assert client.post(url, json={"password": "long-test-password", "paused": True}).status_code == 403
    client.headers["X-CSRF-Token"] = csrf
    assert client.post(url, json={"password": "long-test-password", "paused": True}).status_code == 204
    db.expire_all()
    assert db.get(Monitor, monitor["id"]).paused
    row = db.scalar(select(AdminAudit))
    assert row.actor_id == user["id"] and row.target_id == monitor["id"]
    response = client.get("/api/v1/admin/audit")
    assert "password" not in response.text and "token" not in response.text
    assert response.json()[0]["action"] == "pause_monitor"
    assert client.post(url, json={"password": "long-test-password", "paused": False}).status_code == 204
    db.expire_all()
    assert not db.get(Monitor, monitor["id"]).paused


def test_owner_confirmation_rate_limit(client, user, monkeypatch):
    monkeypatch.setattr(settings(), "admin_user_id", user["id"])
    for _ in range(5):
        assert (
            client.post(
                "/api/v1/admin/monitors/missing/pause", json={"password": "wrong", "paused": True}
            ).status_code
            == 403
        )
    assert (
        client.post(
            "/api/v1/admin/monitors/missing/pause", json={"password": "wrong", "paused": True}
        ).status_code
        == 429
    )
