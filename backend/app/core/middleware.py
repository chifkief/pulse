"""Bounded ASGI request ingestion: headers are hints, actual bytes are authoritative."""

import asyncio

from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse


class RequestBoundaryMiddleware:
    def __init__(self, app, max_body_size=32768, body_timeout=10):
        self.app = app
        self.max_body_size = max_body_size
        self.body_timeout = body_timeout

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def secure_send(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "no-referrer"
                headers["Cache-Control"] = "no-store"
                path = scope.get("path", "/")
                if path not in (
                    "/",
                    "/robots.txt",
                    "/sitemap.xml",
                    "/og-image.png",
                    "/favicon.svg",
                ) and not path.startswith("/assets/"):
                    headers["X-Robots-Tag"] = "noindex, nofollow, nosnippet"
            await send(message)

        async def reject(status, detail):
            await JSONResponse({"detail": detail}, status_code=status)(scope, receive, secure_send)

        lengths = [value for key, value in scope["headers"] if key.lower() == b"content-length"]
        if len(lengths) > 1 or (lengths and (not lengths[0].isdigit() or len(lengths[0]) > 12)):
            return await reject(400, "invalid_content_length")
        declared = int(lengths[0]) if lengths else None
        if declared is not None and declared > self.max_body_size:
            return await reject(413, "request_too_large")
        if lengths and any(key.lower() == b"transfer-encoding" for key, _ in scope["headers"]):
            return await reject(400, "ambiguous_request_length")

        body = bytearray()
        try:
            async with asyncio.timeout(self.body_timeout):
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        return
                    chunk = message.get("body", b"")
                    if len(body) + len(chunk) > self.max_body_size:
                        return await reject(413, "request_too_large")
                    body.extend(chunk)
                    if not message.get("more_body", False):
                        break
        except TimeoutError:
            return await reject(408, "request_timeout")
        if declared is not None and declared != len(body):
            return await reject(400, "invalid_content_length")

        delivered = False

        async def bounded_receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, bounded_receive, secure_send)
