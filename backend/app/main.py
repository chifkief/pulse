import logging
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api import activity, admin, auth, monitors
from app.core.config import settings
from app.core.db import engine
from app.core.frontend import FrontendFiles
from app.core.middleware import RequestBoundaryMiddleware

app = FastAPI(title="Pulse API", version="1.0.0", description="Public website availability monitoring")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings().app_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)
app.include_router(auth.router)
app.include_router(monitors.router)
app.include_router(activity.router)
app.include_router(admin.router)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=[
        "localhost",
        "127.0.0.1",
        "backend",
        urlsplit(settings().app_origin).hostname,
        *settings().additional_allowed_hosts,
    ],
    www_redirect=False,
)
app.add_middleware(RequestBoundaryMiddleware)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError):
    # Pydantic's default input/ctx fields can echo passwords and other sensitive data.
    errors = [{"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in exc.errors()]
    return JSONResponse({"detail": errors}, status_code=422)


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    logging.getLogger("pulse.api").exception("request_failed")
    return JSONResponse({"detail": "server_error"}, status_code=500)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1 FROM users LIMIT 1"))
        return {"status": "ready"}
    except Exception:
        return JSONResponse({"status": "not_ready"}, status_code=503)


@app.get("/api/v1/config")
def config():
    return {"github_url": settings().github_url, "password_reset_available": False}


if settings().frontend_dist:
    app.mount("/", FrontendFiles(directory=settings().frontend_dist), name="frontend")
