import os
import tempfile
from pathlib import Path

import pytest

# A private temporary database per test process; never touches developer data.
_temp = tempfile.TemporaryDirectory(prefix="pulse-tests-")
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", "sqlite:///" + str(Path(_temp.name) / "test.db"))
os.environ["APP_ORIGIN"] = "http://localhost:5173"

from fastapi.testclient import TestClient  # noqa: E402

from app.core.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def database():
    Base.metadata.drop_all(engine)
    engine.dispose()
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client():
    with TestClient(
        app, base_url="http://localhost:5173", headers={"Origin": "http://localhost:5173"}
    ) as client:
        yield client


def signup(client, email="developer@example.com"):
    response = client.post(
        "/api/v1/auth/register", json={"email": email, "name": "Developer", "password": "long-test-password"}
    )
    assert response.status_code == 201, response.text
    client.headers["X-CSRF-Token"] = response.json()["csrf"]
    return response.json()["user"]


@pytest.fixture
def user(client):
    return signup(client)


@pytest.fixture
def monitor(client, user):
    response = client.post(
        "/api/v1/monitors", json={"name": "Example", "url": "https://example.com", "interval_seconds": 60}
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def db():
    with SessionLocal() as db:
        yield db
