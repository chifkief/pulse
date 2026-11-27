import logging
import uuid
from datetime import timedelta

from sqlalchemy import delete, or_, select, update

from app.core.config import settings
from app.core.db import SessionLocal, now
from app.models import Check, Incident, Monitor, RateLimit, Session
from app.monitoring.network import probe
from app.services.notifications import notify

logger = logging.getLogger("pulse.worker")


def claim_due(limit):
    stamp = now()
    earliest = stamp - timedelta(seconds=settings().manual_cooldown)
    spacing = or_(Monitor.last_started_at.is_(None), Monitor.last_started_at <= earliest)
    claimed = []
    with SessionLocal() as db:
        candidates = db.scalars(
            select(Monitor.id)
            .where(
                Monitor.paused.is_(False),
                Monitor.next_check_at <= stamp,
                spacing,
                or_(Monitor.lease_until.is_(None), Monitor.lease_until < stamp),
            )
            .order_by(Monitor.next_check_at)
            .limit(limit)
        ).all()
        for identity in candidates:
            token = str(uuid.uuid4())
            result = db.execute(
                update(Monitor)
                .where(
                    Monitor.id == identity,
                    Monitor.paused.is_(False),
                    Monitor.next_check_at <= stamp,
                    spacing,
                    or_(Monitor.lease_until.is_(None), Monitor.lease_until < stamp),
                )
                .values(lease_until=stamp + timedelta(seconds=90), lease_token=token, last_started_at=stamp)
            )
            if result.rowcount:
                claimed.append((identity, token))
        db.commit()
    return claimed


def record_result(db, monitor, result):
    stamp = now()
    db.add(
        Check(
            monitor_id=monitor.id,
            checked_at=stamp,
            status_code=result.status_code,
            response_ms=result.response_ms,
            success=result.success,
            error_category=result.error_category,
            error=result.error,
        )
    )
    incident = db.scalar(select(Incident).where(Incident.open_monitor_id == monitor.id))
    if result.success:
        monitor.failures = 0
        monitor.status = "UP"
        if incident:
            incident.resolved_at, incident.open_monitor_id = stamp, None
            notify(db, monitor, "recovered", int((stamp - incident.started_at).total_seconds()))
    else:
        monitor.failures += 1
        if monitor.failures >= settings().failure_threshold:
            monitor.status = "DOWN"
            if not incident:
                db.add(
                    Incident(
                        monitor_id=monitor.id,
                        open_monitor_id=monitor.id,
                        started_at=stamp,
                        reason=result.error or "Unavailable",
                    )
                )
                notify(db, monitor, "down")
        if result.error_category == "configuration" and monitor.failures == 1:
            notify(db, monitor, "configuration")
    monitor.next_check_at = stamp + timedelta(seconds=monitor.interval_seconds)
    monitor.lease_until, monitor.lease_token = None, None


async def run_check(identity, token):
    with SessionLocal() as db:
        monitor = db.get(Monitor, identity)
        if not monitor or monitor.lease_token != token:
            return
        url, timeout, expected = monitor.url, monitor.timeout_seconds, monitor.expected_status
    result = await probe(url, timeout, expected)
    with SessionLocal() as db:
        monitor = db.scalar(select(Monitor).where(Monitor.id == identity).with_for_update())
        if not monitor or monitor.lease_token != token or monitor.paused:
            return
        record_result(db, monitor, result)
        db.commit()
    logger.info(
        "check_completed",
        extra={"monitor_id": identity, "success": result.success, "category": result.error_category},
    )


def cleanup():
    with SessionLocal() as db:
        db.execute(delete(Check).where(Check.checked_at < now() - timedelta(days=settings().retention_days)))
        db.execute(delete(Session).where(Session.expires_at < now()))
        db.execute(delete(RateLimit).where(RateLimit.resets_at < now()))
        db.commit()
