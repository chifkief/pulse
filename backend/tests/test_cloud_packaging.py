import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.frontend import FrontendFiles


def test_managed_postgres_uri_keeps_credentials_and_uses_installed_driver():
    config = Settings(database_url="postgresql://user:example@private-db:5432/pulse")
    assert config.database_url == "postgresql+psycopg://user:example@private-db:5432/pulse"


@pytest.fixture
def frontend(tmp_path):
    (tmp_path / "index.html").write_text("<html>Pulse compiled shell</html>", encoding="utf8")
    (tmp_path / "app.js").write_text('console.log("Pulse")', encoding="utf8")
    app = FastAPI()

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    app.mount("/", FrontendFiles(directory=tmp_path))
    with TestClient(app) as client:
        yield client


def test_compiled_frontend_deep_links_and_api_share_origin(frontend):
    assert frontend.get("/").status_code == 200
    response = frontend.get("/app/monitors", headers={"Accept": "text/html"})
    assert response.status_code == 200 and "Pulse compiled shell" in response.text
    assert "script-src 'self'" in response.headers["content-security-policy"]
    assert frontend.get("/app.js").status_code == 200
    assert frontend.get("/api/ping").json() == {"ok": True}


@pytest.mark.parametrize("path", ["/api/missing", "/assets/missing.js", "/health", "/ready", "/docs/missing"])
def test_spa_fallback_does_not_hide_missing_api_or_assets(frontend, path):
    assert frontend.get(path, headers={"Accept": "text/html"}).status_code == 404
