"""Bounded regression probes against disposable databases; never third-party targets."""

from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.security import digest, rate_limit
from app.main import app
from app.models import Monitor, RateLimit
from app.monitoring.engine import claim_due, record_result
from app.monitoring.network import ProbeResult


@pytest.mark.asyncio
@pytest.mark.parametrize("headers", [{}, {"content-length": "1"}])
async def test_actual_body_limit_without_trusting_client_length(headers):
    async def chunks():
        yield b"x" * 16384
        yield b"x" * 16385

    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost:5173") as client:
        response = await client.request("GET", "/health", content=chunks(), headers=headers)
    assert response.status_code == 413
    assert response.headers["x-content-type-options"] == "nosniff"


@pytest.mark.parametrize("length", ["-1", "invalid", "1, 1"])
def test_malformed_body_length_is_client_error(client, length):
    with type(client)(app, base_url="http://localhost:5173", raise_server_exceptions=False) as raw:
        assert raw.get("/health", headers={"Content-Length": length}).status_code == 400


@pytest.mark.parametrize("action", ["edit", "resume"])
def test_settings_and_pause_cannot_bypass_probe_start_spacing(client, monitor, db, action):
    assert len(claim_due(8)) == 1
    item = db.get(Monitor, monitor["id"])
    db.refresh(item)
    record_result(db, item, ProbeResult(True, 10, 200))
    db.commit()
    path = f"/api/v1/monitors/{item.id}"
    if action == "edit":
        assert client.put(path, json={"name": "Renamed", "url": "https://example.com"}).status_code == 200
    else:
        assert client.patch(path + "/pause", json={"paused": True}).status_code == 200
        assert client.patch(path + "/pause", json={"paused": False}).status_code == 200
    assert claim_due(8) == []


def test_large_pagination_is_rejected_before_query(client, user):
    for path in ["/monitors", "/incidents", "/notifications"]:
        assert client.get("/api/v1" + path + "?page=999999999999999999999999999").status_code == 422


def test_rate_counter_is_atomic_across_connections(db):
    key = "bounded-concurrent-test"

    def attempt(_):
        with SessionLocal() as connection:
            try:
                rate_limit(connection, key, limit=4)
                return True
            except HTTPException as error:
                assert error.status_code == 429
                return False

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(attempt, range(12)))
    db.expire_all()
    count = db.scalar(select(RateLimit.count).where(RateLimit.key == digest(key)))
    assert count == 12
    assert sum(results) == 4


@pytest.mark.asyncio
async def test_malformed_redirect_is_safe_result_not_worker_exception(monkeypatch):
    from app.monitoring import network

    async def resolve(*_):
        return ["93.184.216.34"]

    monkeypatch.setattr(network, "resolve_public", resolve)
    original = httpx.AsyncClient
    transport = httpx.MockTransport(lambda _: httpx.Response(302, headers={"location": "http://[invalid"}))
    monkeypatch.setattr(
        network.httpx, "AsyncClient", lambda **kwargs: original(transport=transport, **kwargs)
    )
    result = await network.probe("https://example.com", 2, 200)
    assert not result.success and result.error_category == "configuration"


def test_untrusted_host_is_rejected(client):
    assert client.get("/health", headers={"Host": "untrusted.example"}).status_code == 400


def test_sensitive_body_is_not_reflected_in_validation_errors(client):
    secret = "do-not-reflect-this-password" * 6
    response = client.post(
        "/api/v1/auth/register", json={"email": "invalid", "password": secret, "name": None}
    )
    assert response.status_code == 422
    assert secret not in response.text


def test_non_ascii_csrf_token_is_rejected_not_server_error(client, user):
    response = client.patch("/api/v1/users/me", json={"name": "unchanged"}, headers={"X-CSRF-Token": b"\xff"})
    assert response.status_code == 403


def test_monitor_mutation_budget_is_shared_across_action_routes(client, monitor, db):
    # The fixture has already consumed one write; use the real owner from the database.
    item = db.get(Monitor, monitor["id"])
    key = digest("monitor-writes:" + item.user_id)
    counter = db.get(RateLimit, key)
    counter.count = 60
    db.commit()
    path = "/api/v1/monitors/" + item.id
    assert client.post(path + "/check").status_code == 429
    assert client.patch(path + "/pause", json={"paused": False}).status_code == 429
    assert client.delete(path).status_code == 429


def test_all_monitor_actions_deny_other_owner(client, monitor):
    from conftest import signup
    from fastapi.testclient import TestClient

    with TestClient(
        app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"}
    ) as other:
        signup(other, "security-other@example.com")
        path = "/api/v1/monitors/" + monitor["id"]
        assert other.put(path, json={"name": "stolen", "url": "https://example.com"}).status_code == 404
        assert other.patch(path + "/pause", json={"paused": True}).status_code == 404
        assert other.post(path + "/check").status_code == 404
        assert other.get("/api/v1/incidents?monitor_id=" + monitor["id"]).json()["items"] == []
        notification = client.get("/api/v1/notifications").json()["items"][0]
        assert other.post("/api/v1/notifications/" + notification["id"] + "/read").status_code == 404


@pytest.mark.asyncio
async def test_body_ingestion_has_total_deadline():
    import asyncio

    from app.core.middleware import RequestBoundaryMiddleware

    messages = []

    async def downstream(*_):
        pytest.fail("Timed-out request reached application")

    async def slow_receive():
        await asyncio.sleep(1)
        return {"type": "http.request", "body": b"", "more_body": False}

    async def capture(message):
        messages.append(message)

    middleware = RequestBoundaryMiddleware(downstream, body_timeout=0.01)
    await middleware({"type": "http", "headers": []}, slow_receive, capture)
    assert messages[0]["status"] == 408


def test_password_write_serializes_login_and_rejects_old_password(db, user, monkeypatch):
    from threading import Event

    from fastapi.testclient import TestClient
    from sqlalchemy import event

    from app.api import auth
    from app.core.db import engine
    from app.core.security import hasher
    from app.models import User

    if engine.dialect.name != "postgresql":
        pytest.skip("PostgreSQL row-lock regression")
    locked = db.scalar(select(User).where(User.id == user["id"]).with_for_update())
    locked.password_hash = hasher.hash("new-controlled-password")
    db.flush()
    query_started, verified = Event(), Event()
    original = auth.verify

    def checking(password, encoded):
        verified.set()
        return original(password, encoded)

    monkeypatch.setattr(auth, "verify", checking)

    def observe(connection, cursor, statement, parameters, context, many):
        if "users.email =" in statement:
            query_started.set()

    event.listen(engine, "before_cursor_execute", observe)

    def login():
        with TestClient(
            app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"}
        ) as client:
            return client.post(
                "/api/v1/auth/login", json={"email": user["email"], "password": "long-test-password"}
            )

    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(login)
            try:
                assert query_started.wait(5)
                assert not verified.wait(0.2), (
                    "Login verified stale credentials before password transaction committed"
                )
            finally:
                db.commit()
            assert future.result(timeout=10).status_code == 401
    finally:
        event.remove(engine, "before_cursor_execute", observe)


def test_password_hashing_has_a_bounded_concurrency_budget(monkeypatch):
    from app.core import security

    class Saturated:
        def acquire(self, **_):
            return False

    monkeypatch.setattr(security, "argon_slots", Saturated())
    with pytest.raises(HTTPException) as error:
        security.hash_password("controlled-password")
    assert error.value.status_code == 503
    with pytest.raises(HTTPException) as error:
        security.verify("controlled-password", security.DUMMY_HASH)
    assert error.value.status_code == 503
