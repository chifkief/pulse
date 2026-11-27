"""Serve an optional compiled SPA from the same origin as the API in cloud deployments."""

from pathlib import PurePosixPath

from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles


class FrontendFiles(StaticFiles):
    async def get_response(self, path, scope):
        # StaticFiles normalizes with the host OS separator; route checks use URL separators.
        path = path.replace("\\", "/").lstrip("/")
        if path in ("", "."):
            path = "index.html"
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
            response = await super().get_response("index.html", scope)
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        )
        return response
