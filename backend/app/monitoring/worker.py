import asyncio
import json
import logging
import signal
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from app.core.config import settings
from app.monitoring.engine import claim_due, cleanup, run_check
from app.services.notifications import deliver_notifications


class JSONLog(logging.Formatter):
    def format(self, record):
        return json.dumps(
            {
                "time": datetime.now(UTC).isoformat(),
                "level": record.levelname,
                "event": record.getMessage(),
                "monitor_id": getattr(record, "monitor_id", None),
                "success": getattr(record, "success", None),
            }
        )


async def main():
    handler = logging.StreamHandler()
    handler.setFormatter(JSONLog())
    logging.basicConfig(level=logging.INFO, handlers=[handler])
    # Telegram credentials occur in Bot API URLs; never emit HTTP client access logs.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            signal.signal(sig, lambda *_: loop.call_soon_threadsafe(stop.set))
    last_cleanup = 0.0
    heartbeat = Path(tempfile.gettempdir()) / "pulse-worker-heartbeat"
    while not stop.is_set():
        try:
            heartbeat.touch()
            # Only this bounded batch exists; shutdown waits for its total timeout.
            jobs = claim_due(settings().check_concurrency)
            # Drain the whole bounded batch even if one target fails unexpectedly.
            results = await asyncio.gather(*(run_check(*job) for job in jobs), return_exceptions=True)
            for result in results:
                if isinstance(result, Exception):
                    logging.getLogger("pulse.worker").error("check_failed_unexpectedly")
            await deliver_notifications()
            if loop.time() - last_cleanup > 3600:
                cleanup()
                last_cleanup = loop.time()
        except Exception:
            logging.exception("worker_iteration_failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=2)
        except TimeoutError:
            pass


if __name__ == "__main__":
    asyncio.run(main())
