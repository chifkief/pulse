"""Serve an optional compiled SPA from the same origin as the API in cloud deployments."""

from html import escape
from pathlib import Path, PurePosixPath

from starlette.exceptions import HTTPException
from starlette.responses import HTMLResponse, RedirectResponse
from starlette.staticfiles import StaticFiles

from app.core.config import settings


class FrontendFiles(StaticFiles):
    async def get_response(self, path, scope):
        # StaticFiles normalizes with the host OS separator; route checks use URL separators.
        path = path.replace("\\", "/").lstrip("/")
        if path in ("", "."):
            path = "index.html"
        elif path == "index.html":
            return RedirectResponse("/", status_code=301)
        original = path
        if path in ("login", "register", "login/", "register/"):
            path = path.rstrip("/") + "/index.html"
        elif path == "app" or path.startswith("app/"):
            path = "app-shell.html" if Path(self.directory, "app-shell.html").is_file() else "index.html"
        unknown = False
        try:
            response = await super().get_response(path, scope)
        except HTTPException as error:
            is_route = (
                error.status_code == 404
                and scope["method"] in ("GET", "HEAD")
                and not PurePosixPath(path).suffix
                and path.split("/", 1)[0] not in ("api", "health", "ready", "docs", "redoc", "openapi.json")
                and any(key == b"accept" and b"text/html" in value for key, value in scope["headers"])
            )
            if not is_route:
                raise
            unknown = True
            shell = "app-shell.html" if Path(self.directory, "app-shell.html").is_file() else "index.html"
            response = await super().get_response(shell, scope)
            response.status_code = 404
        if original == "index.html":
            # Root verification is visible in the initial HTML, without client JavaScript.
            markup = Path(self.directory, "index.html").read_text(encoding="utf8")
            tags = "\n".join(
                f'<meta name="{name}" content="{escape(token, quote=True)}" />'
                for name, token in (
                    ("google-site-verification", settings().google_site_verification),
                    ("msvalidate.01", settings().bing_site_verification),
                    ("yandex-verification", settings().yandex_site_verification),
                )
                if token
            )
            markup = markup.replace("<!-- pulse-site-verification -->", tags)
            response = HTMLResponse(markup if scope["method"] != "HEAD" else "")
        if (
            original not in ("index.html", "robots.txt", "sitemap.xml", "og-image.png", "favicon.svg")
            and not original.startswith("assets/")
            or unknown
        ):
            response.headers["X-Robots-Tag"] = "noindex, nofollow, nosnippet"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        )
        return response
