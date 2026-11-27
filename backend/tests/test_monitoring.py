from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.db import now
from app.models import Check, Incident, Monitor, Notification
from app.monitoring.engine import claim_due, cleanup, record_result, run_check
from app.monitoring.network import ProbeResult
from app.services.statistics import aggregate


def test_incident_confirmation_recovery_and_uptime(db, monitor):
    item = db.get(Monitor, monitor["id"])
    good = ProbeResult(True, 125, 200)
    bad = ProbeResult(False, 500, 503, "http", "Expected 200; received 503")
    record_result(db, item, good)
    db.commit()
    record_result(db, item, bad)
    db.commit()
    assert item.status == "UP"
    assert db.scalar(select(func.count(Incident.id))) == 0
    record_result(db, item, bad)
    db.commit()
    assert item.status == "DOWN"
    record_result(db, item, bad)
    db.commit()
    assert db.scalar(select(func.count(Incident.id))) == 1
    incident = db.scalar(select(Incident))
    assert incident.open_monitor_id == item.id
    record_result(db, item, good)
    db.commit()
    assert item.status == "UP" and incident.resolved_at and not incident.open_monitor_id
    stats = aggregate(db, [item.id], 1)
    assert stats["checks"] == 5 and stats["uptime"] == 40
    kinds = db.scalars(select(Notification.kind)).all()
    assert sorted(kinds) == ["created", "down", "recovered"]


@pytest.mark.asyncio
async def test_lease_exclusion_stale_result_and_real_persistence(db, monitor, monkeypatch):
    item = db.get(Monitor, monitor["id"])
    jobs = claim_due(8)
    assert len(jobs) == 1 and claim_due(8) == []

    async def controlled(*args):
        return ProbeResult(True, 75, 200)

    monkeypatch.setattr("app.monitoring.engine.probe", controlled)
    await run_check(*jobs[0])
    db.expire_all()
    assert db.get(Monitor, item.id).status == "UP"
    assert db.scalar(select(func.count(Check.id))) == 1
    await run_check(*jobs[0])
    assert db.scalar(select(func.count(Check.id))) == 1


def test_lease_recovers_and_cleanup(db, monitor):
    item = db.get(Monitor, monitor["id"])
    item.lease_token = "expired"
    item.lease_until = now() - timedelta(seconds=1)
    db.add(Check(monitor_id=item.id, checked_at=now() - timedelta(days=100), success=True, response_ms=10))
    db.commit()
    assert len(claim_due(1)) == 1
    cleanup()
    assert db.scalar(select(func.count(Check.id))) == 0


def test_empty_aggregate_and_pause_excluded(db, monitor):
    assert aggregate(db, [monitor["id"]], 1)["uptime"] is None
    item = db.get(Monitor, monitor["id"])
    item.paused = True
    db.commit()
    assert claim_due(8) == []
