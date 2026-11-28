import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.core.frontend import FrontendFiles
from app.core.middleware import RequestBoundaryMiddleware


@pytest.fixture
def seo_client(tmp_path):
    (tmp_path / "index.html").write_text(
        '<html><head><!-- pulse-site-verification --><meta name="robots" content="index, follow"></head><body>Pulse public landing</body></html>'
    )
    (tmp_path / "app-shell.html").write_text(
        '<html><head><meta name="robots" content="noindex, nofollow"></head><body>Private shell</body></html>'
    )
    for route in ("login", "register"):
        (tmp_path / route).mkdir()
        (tmp_path / route / "index.html").write_text(
            f'<title>{route} | Pulse</title><meta name="robots" content="noindex, nofollow">'
        )
    (tmp_path / "robots.txt").write_text(
        "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n"
    )
    (tmp_path / "sitemap.xml").write_text(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.com/</loc></url></urlset>'
    )
    application = FastAPI()
    application.add_middleware(RequestBoundaryMiddleware)
    application.mount("/", FrontendFiles(directory=tmp_path))
    with TestClient(application) as client:
        yield client


@pytest.mark.parametrize("agent", ["Googlebot", "bingbot", "YandexBot", "Twitterbot", "facebookexternalhit"])
def test_landing_available_without_js_or_session(seo_client, agent):
    response = seo_client.get("/", headers={"User-Agent": agent})
    assert response.status_code == 200
    assert "Pulse public landing" in response.text
    assert "noindex" not in response.headers.get("x-robots-tag", "")
    assert "set-cookie" not in response.headers


@pytest.mark.parametrize(
    "route",
    ["/login", "/register", "/app", "/app/monitors", "/app/admin", "/api/missing", "/health", "/docs"],
)
def test_non_public_responses_not_indexed(seo_client, route):
    response = seo_client.get(route, headers={"Accept": "text/html"})
    assert response.headers["x-robots-tag"] == "noindex, nofollow, nosnippet"
    assert "Pulse public landing" not in response.text


def test_missing_routes_return_real_404_and_noindex(seo_client):
    response = seo_client.get("/not-a-page", headers={"Accept": "text/html"})
    assert response.status_code == 404
    assert "noindex" in response.headers["x-robots-tag"]


def test_root_verification_in_initial_html(seo_client, monkeypatch):
    monkeypatch.setattr(settings(), "google_site_verification", "public-google-token")
    response = seo_client.get("/")
    assert '<meta name="google-site-verification" content="public-google-token" />' in response.text
    assert "google-site-verification" not in seo_client.get("/app").text
    assert seo_client.head("/").status_code == 200


def test_verification_configuration_cannot_inject_markup():
    with pytest.raises(ValueError):
        Settings(google_site_verification='"><script>alert(1)</script>')


def test_discovery_files_remain_crawlable(seo_client):
    for route in ("/robots.txt", "/sitemap.xml"):
        response = seo_client.get(route)
        assert response.status_code == 200
        assert "noindex" not in response.headers.get("x-robots-tag", "")


def test_api_private_data_keeps_auth_and_noindex(client):
    response = client.get("/api/v1/monitors")
    assert response.status_code == 401
    assert response.headers["x-robots-tag"] == "noindex, nofollow, nosnippet"
