"""Public HTTP probe: validate each hop, pin the validated address, preserve TLS SNI."""

import asyncio
import ipaddress
import socket
import ssl
import time
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx


class UnsafeURL(ValueError):
    pass


def public_ip(value):
    ip = ipaddress.ip_address(value)
    if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped or ip.sixtofour or ip.teredo or ip in ipaddress.ip_network("64:ff9b::/96"):
            return False
    return True


def validate_url(url):
    try:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise UnsafeURL("http_https_only")
        if parts.username is not None or parts.password is not None or parts.fragment:
            raise UnsafeURL("url_credentials_or_fragment")
        if parts.port not in (None, 80, 443):
            raise UnsafeURL("port_not_allowed")
        host = parts.hostname.encode("idna").decode("ascii")
        if "%" in host or "\\" in url or any(ord(c) < 33 for c in url):
            raise UnsafeURL("invalid_url")
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            if "." not in host or host.endswith((".localhost", ".local", ".internal")):
                raise UnsafeURL("public_host_required") from None
        else:
            if not public_ip(str(address)):
                raise UnsafeURL("public_ip_required")
        return parts, host
    except (ValueError, UnicodeError) as exc:
        if isinstance(exc, UnsafeURL):
            raise
        raise UnsafeURL("invalid_url") from None


async def resolve_public(host, port):
    records = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    addresses = sorted({record[4][0] for record in records})
    if not addresses or not all(public_ip(address) for address in addresses):
        raise UnsafeURL("dns_non_public_address")
    return addresses


@dataclass
class ProbeResult:
    success: bool
    response_ms: float
    status_code: int | None = None
    error_category: str | None = None
    error: str | None = None


async def probe(url, timeout, expected):
    start = time.perf_counter()
    code = None
    category = None
    message = None
    try:
        # Total timeout covers DNS, all redirects and streamed payload together.
        async with asyncio.timeout(timeout):
            async with httpx.AsyncClient(
                trust_env=False, follow_redirects=False, timeout=timeout, verify=True
            ) as client:
                for hop in range(6):
                    parts, host = validate_url(url)
                    port = parts.port or (443 if parts.scheme == "https" else 80)
                    addresses = await resolve_public(host, port)
                    # No second DNS lookup: socket destination is the validated numeric IP.
                    pinned = httpx.URL(url).copy_with(host=addresses[0])
                    client.cookies.clear()
                    authority = host if parts.port is None else f"{host}:{parts.port}"
                    if ":" in host:
                        authority = f"[{host}]" + (f":{parts.port}" if parts.port else "")
                    async with client.stream(
                        "GET",
                        pinned,
                        headers={
                            "Host": authority,
                            "User-Agent": "Pulse/1.0 uptime monitor",
                            "Accept-Encoding": "identity",
                        },
                        extensions={"sni_hostname": host},
                    ) as response:
                        code = response.status_code
                        if code in (301, 302, 303, 307, 308) and response.headers.get("location"):
                            if hop == 5:
                                raise UnsafeURL("redirect_limit")
                            url = urljoin(url, response.headers["location"])
                            continue
                        size = 0
                        async for chunk in response.aiter_raw():
                            size += len(chunk)
                            if size > 1024 * 1024:
                                raise UnsafeURL("response_too_large")
                        if code != expected:
                            category, message = "http", f"Expected {expected}; received {code}"
                        break
    except (TimeoutError, httpx.TimeoutException):
        category, message = "timeout", "Request exceeded its time limit"
    except UnsafeURL as exc:
        category, message = "configuration", str(exc)
    except (ValueError, UnicodeError, httpx.InvalidURL):
        category, message = "configuration", "invalid_url"
    except socket.gaierror:
        category, message = "dns", "Public hostname could not be resolved"
    except (httpx.ConnectError, ssl.SSLError) as exc:
        category = (
            "tls" if "CERTIFICATE" in str(exc).upper() or isinstance(exc, ssl.SSLError) else "connection"
        )
        message = "TLS verification failed" if category == "tls" else "Connection failed"
    except httpx.HTTPError:
        category, message = "connection", "HTTP transport failed"
    return ProbeResult(
        category is None, round((time.perf_counter() - start) * 1000, 2), code, category, message
    )
