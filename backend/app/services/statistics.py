from datetime import timedelta

from sqlalchemy import case, func, select

from app.core.db import now
from app.models import Check, Monitor


def iso(value):
    return value.isoformat(timespec="milliseconds") + "Z" if value else None


def check_dict(check):
    return {
        "id": check.id,
        "checked_at": iso(check.checked_at),
        "success": check.success,
        "status_code": check.status_code,
        "response_ms": check.response_ms,
        "error_category": check.error_category,
        "error": check.error,
    }


def aggregate(db, ids, days):
    count, successful, latency = db.execute(
        select(
            func.count(Check.id),
            func.sum(case((Check.success.is_(True), 1), else_=0)),
            func.avg(Check.response_ms),
        ).where(Check.monitor_id.in_(ids), Check.checked_at >= now() - timedelta(days=days))
    ).one()
    return {
        "checks": count,
        "uptime": round(100 * (successful or 0) / count, 3) if count else None,
        "response_ms": round(latency, 1) if latency is not None else None,
    }


def monitor_dict(db, monitor, days=1):
    recent = db.scalars(
        select(Check).where(Check.monitor_id == monitor.id).order_by(Check.checked_at.desc()).limit(40)
    ).all()
    last = recent[0] if recent else None
    return {
        "id": monitor.id,
        "name": monitor.name,
        "url": monitor.url,
        "status": "PAUSED" if monitor.paused else monitor.status,
        "paused": monitor.paused,
        "interval_seconds": monitor.interval_seconds,
        "timeout_seconds": monitor.timeout_seconds,
        "expected_status": monitor.expected_status,
        "notify": monitor.notify,
        "next_check_at": None if monitor.paused else iso(monitor.next_check_at),
        "last_check": check_dict(last) if last else None,
        "history": [check_dict(check) for check in reversed(recent)],
        **aggregate(db, [monitor.id], days),
    }


def series(db, ids, days):
    bucket = (
        func.date_trunc("hour", Check.checked_at)
        if db.bind.dialect.name == "postgresql"
        else func.strftime("%Y-%m-%dT%H:00:00", Check.checked_at)
    )
    rows = db.execute(
        select(
            bucket.label("bucket"),
            func.count(Check.id),
            func.sum(case((Check.success.is_(True), 1), else_=0)),
            func.avg(Check.response_ms),
        )
        .where(Check.monitor_id.in_(ids), Check.checked_at >= now() - timedelta(days=days))
        .group_by(bucket)
        .order_by(bucket)
    ).all()
    return [
        {
            "time": (stamp.isoformat() if hasattr(stamp, "isoformat") else stamp) + "Z",
            "total": count,
            "successful": successful,
            "failed": count - successful,
            "uptime": round(successful / count * 100, 3),
            "response_ms": round(latency, 1),
        }
        for stamp, count, successful, latency in rows
    ]


def incident_dict(db, incident):
    monitor = db.get(Monitor, incident.monitor_id)
    return {
        "id": incident.id,
        "monitor_id": incident.monitor_id,
        "monitor_name": monitor.name,
        "started_at": iso(incident.started_at),
        "resolved_at": iso(incident.resolved_at),
        "reason": incident.reason,
        "duration_seconds": int(((incident.resolved_at or now()) - incident.started_at).total_seconds()),
    }
