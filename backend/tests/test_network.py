import socket

import httpx
import pytest

from app.monitoring import network


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://example.com",
        "http://localhost",
        "http://127.0.0.1",
        "http://0.0.0.0",
        "http://10.0.0.1",
        "http://172.16.0.1",
        "http://192.168.1.1",
        "http://169.254.169.254",
        "http://100.64.0.1",
        "http://224.0.0.1",
        "http://240.0.0.1",
        "http://[::1]",
        "http://[fe80::1]",
        "http://[fc00::1]",
        "http://[::ffff:127.0.0.1]",
        "http://[2002:7f00:1::]",
        "http://example.com:8080",
        "https://user:pass@example.com",
        "https://example.com/#secret",
        "http://metadata.internal",
        "https://example.com/\n",
    ],
)
def test_unsafe_urls(url):
    with pytest.raises(network.UnsafeURL):
        network.validate_url(url)


@pytest.mark.asyncio
async def test_dns_mixed_addresses_rejected(monkeypatch):
    class Loop:
        async def getaddrinfo(self, *args, **kwargs):
            return [
                (socket.AF_INET, 1, 6, "", ("93.184.216.34", 80)),
                (socket.AF_INET, 1, 6, "", ("127.0.0.1", 80)),
            ]

    monkeypatch.setattr(network.asyncio, "get_running_loop", lambda: Loop())
    with pytest.raises(network.UnsafeURL):
        await network.resolve_public("example.com", 80)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["ok", "http", "timeout", "dns", "tls", "redirect", "large", "loop"])
async def test_probe_controlled_transport(monkeypatch, case):
    async def resolve(host, port):
        if case == "dns":
            raise socket.gaierror()
        return ["93.184.216.34"]

    monkeypatch.setattr(network, "resolve_public", resolve)
    requested = []

    class Body(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"x" * (1024 * 1024 + 1) if case == "large" else b"ok"

    def handler(request):
        requested.append(request)
        assert request.url.host == "93.184.216.34"
        assert request.headers["host"] == "example.com"
        assert request.extensions["sni_hostname"] == "example.com"
        assert "cookie" not in request.headers
        if case == "timeout":
            raise httpx.ReadTimeout("test")
        if case == "tls":
            raise httpx.ConnectError("CERTIFICATE_VERIFY_FAILED")
        if case == "redirect":
            return httpx.Response(302, headers={"location": "http://127.0.0.1"})
        if case == "loop":
            return httpx.Response(302, headers={"location": "https://example.com/again"})
        return httpx.Response(503 if case == "http" else 200, stream=Body())

    original = httpx.AsyncClient
    monkeypatch.setattr(
        network.httpx,
        "AsyncClient",
        lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs),
    )
    result = await network.probe("https://example.com", 2, 200)
    assert result.success == (case == "ok")
    expected = {
        "ok": None,
        "http": "http",
        "timeout": "timeout",
        "dns": "dns",
        "tls": "tls",
        "redirect": "configuration",
        "large": "configuration",
        "loop": "configuration",
    }
    assert result.error_category == expected[case]
    if case == "redirect":
        assert len(requested) == 1
    if case == "loop":
        assert len(requested) == 6
