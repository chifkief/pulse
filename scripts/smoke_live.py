"""Opt-in live verification. Uses a dedicated DATABASE_URL, real public example.com, no mocks.

Run from backend: python ../scripts/smoke_live.py
Requires dependencies installed. Never run against an existing user's production database.
Creates a unique test account, removes that account at the end and restarts only its own subprocesses.
"""

import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
from sqlalchemy import delete, func, select  # noqa: E402

from app.core.db import SessionLocal  # noqa: E402
from app.models import Check, Monitor, User  # noqa: E402


def wait_for(callback, message, timeout=45):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            result = callback()
            if result:
                return result
        except (httpx.HTTPError, KeyError):
            pass
        time.sleep(0.5)
    raise AssertionError(message)


def main():
    if not os.environ.get("DATABASE_URL"):
        raise RuntimeError("Set DATABASE_URL to a dedicated smoke-test database")
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, check=True)
    processes = []
    log_dir = tempfile.TemporaryDirectory(prefix="pulse-live-")
    log = open(Path(log_dir.name) / "processes.log", "w", encoding="utf8")
    user_id = None
    evidence = {"timestamp_utc": datetime.now(timezone.utc).isoformat(), "mocked": False, "steps": []}
    env = {**os.environ, "APP_ORIGIN": "http://localhost:5173"}

    def start():
        processes.extend(
            [
                subprocess.Popen(
                    [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "app.main:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        "8001",
                        "--no-proxy-headers",
                    ],
                    cwd=BACKEND,
                    env=env,
                    stdout=log,
                    stderr=log,
                ),
                subprocess.Popen(
                    [sys.executable, "-m", "app.monitoring.worker"],
                    cwd=BACKEND,
                    env=env,
                    stdout=log,
                    stderr=log,
                ),
            ]
        )
        wait_for(
            lambda: httpx.get("http://127.0.0.1:8001/ready", trust_env=False).status_code == 200,
            "API did not become ready",
        )

    def stop():
        for process in processes:
            if process.poll() is None:
                if sys.platform == "win32":
                    subprocess.run(
                        ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        check=False,
                    )
                else:
                    process.terminate()
        for process in processes:
            try:
                process.wait(timeout=40)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        processes.clear()

    def port_closed():
        try:
            httpx.get("http://127.0.0.1:8001/health", trust_env=False, timeout=3)
            return False
        except (httpx.ConnectError, httpx.ConnectTimeout):
            return True

    try:
        start()
        with httpx.Client(
            base_url="http://127.0.0.1:8001/api/v1",
            headers={"Origin": env["APP_ORIGIN"]},
            trust_env=False,
            timeout=15,
        ) as client:
            response = client.post(
                "/auth/register",
                json={
                    "email": f"smoke-{secrets.token_hex(8)}@example.com",
                    "name": "Live verification",
                    "password": secrets.token_urlsafe(24),
                },
            )
            response.raise_for_status()
            user_id = response.json()["user"]["id"]
            client.headers["X-CSRF-Token"] = response.json()["csrf"]
            data = {
                "name": "Live example.com",
                "url": "https://example.com",
                "interval_seconds": 60,
                "expected_status": 200,
            }
            response = client.post("/monitors", json=data)
            response.raise_for_status()
            identity = response.json()["id"]

            def detail():
                response = client.get(f"/monitors/{identity}")
                response.raise_for_status()
                return response.json()

            first = wait_for(
                lambda: value if (value := detail())["checks"] >= 1 else None, "No real check completed"
            )
            assert first["last_check"]["success"] and first["last_check"]["status_code"] == 200, first[
                "last_check"
            ]
            evidence["first_check"] = first["last_check"]
            evidence["steps"].append("Real HTTPS 200 from example.com saved in database")

            # Actual HTTP responses deliberately differ from the configured expected status.
            # Re-saving settings queues a fresh check; only four public requests are needed.
            data["expected_status"] = 503
            client.put(f"/monitors/{identity}", json=data).raise_for_status()
            wait_for(lambda: detail()["checks"] >= 2, "First failure missing")
            assert detail()["incidents"] == []
            client.post(f"/monitors/{identity}/check").raise_for_status()
            down = wait_for(
                lambda: value if (value := detail())["status"] == "DOWN" else None, "Confirmed outage missing"
            )
            assert len(down["incidents"]) == 1 and down["incidents"][0]["resolved_at"] is None
            evidence["steps"].append("Two real mismatched HTTP responses confirmed one incident")
            data["expected_status"] = 200
            client.put(f"/monitors/{identity}", json=data).raise_for_status()
            recovered = wait_for(
                lambda: (
                    value
                    if (value := detail())["status"] == "UP" and value["incidents"][0]["resolved_at"]
                    else None
                ),
                "Recovery not saved",
            )
            assert recovered["checks"] == 4 and recovered["uptime"] == 50
            evidence["steps"].append("Real recovery closed incident; 2/4 checks = 50% uptime")
            evidence["incident"] = recovered["incidents"][0]
            assert (
                client.patch(f"/monitors/{identity}/pause", json={"paused": True}).json()["status"]
                == "PAUSED"
            )
            stop()
            wait_for(port_closed, "Old API remained reachable after stopping process tree", timeout=10)
            evidence["steps"].append("Old API port became unreachable before starting replacement processes")
            start()
            persisted = detail()
            assert persisted["checks"] == 4 and persisted["status"] == "PAUSED"
            assert client.get("/auth/me").status_code == 200
            evidence["steps"].append(
                "API and worker restarted; session, settings, checks and incident persisted"
            )
            client.patch(f"/monitors/{identity}/pause", json={"paused": False}).raise_for_status()
            client.delete(f"/monitors/{identity}").raise_for_status()
            assert client.get(f"/monitors/{identity}").status_code == 404
            with SessionLocal() as db:
                assert db.get(Monitor, identity) is None
                assert db.scalar(select(func.count(Check.id)).where(Check.monitor_id == identity)) == 0
            evidence["steps"].append("Monitor removed; dependent check rows removed by database cascade")
        evidence["passed"] = True
        target = ROOT / "docs/verification/live-smoke.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(evidence, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
        print(json.dumps(evidence, indent=2, ensure_ascii=False))
    finally:
        stop()
        if user_id:
            with SessionLocal() as db:
                db.execute(delete(User).where(User.id == user_id))
                db.commit()
        log.close()
        log_dir.cleanup()


if __name__ == "__main__":
    main()
