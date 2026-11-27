"""Explicit public response contracts: database-only and secret fields stay private."""

from pydantic import BaseModel


class PublicUser(BaseModel):
    id: str
    name: str
    email: str
    is_admin: bool = False


class AuthResponse(BaseModel):
    user: PublicUser
    csrf: str


class CheckResponse(BaseModel):
    id: str
    checked_at: str
    success: bool
    status_code: int | None
    response_ms: float
    error_category: str | None
    error: str | None


class Statistics(BaseModel):
    checks: int
    uptime: float | None
    response_ms: float | None


class Point(BaseModel):
    time: str
    total: int
    successful: int
    failed: int
    uptime: float
    response_ms: float


class IncidentResponse(BaseModel):
    id: str
    monitor_id: str
    monitor_name: str
    started_at: str
    resolved_at: str | None
    reason: str
    duration_seconds: int


class MonitorResponse(Statistics):
    id: str
    name: str
    url: str
    status: str
    paused: bool
    interval_seconds: int
    timeout_seconds: int
    expected_status: int
    notify: bool
    next_check_at: str | None
    last_check: CheckResponse | None
    history: list[CheckResponse]


class MonitorDetail(MonitorResponse):
    series: list[Point]
    incidents: list[IncidentResponse]


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class Dashboard(Statistics):
    total: int
    up: int
    down: int
    pending: int
    paused: int
    series: list[Point]


class NotificationResponse(BaseModel):
    id: str
    kind: str
    monitor_name: str
    monitor_id: str | None
    created_at: str
    read: bool
    delivery: str
    duration_seconds: int | None


class NotificationsPage(Page[NotificationResponse]):
    unread: int
