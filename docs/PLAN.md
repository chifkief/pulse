# PULSE implementation plan

1. FastAPI + SQLAlchemy schema, Alembic, hashed cookie sessions and ownership enforcement.
2. Separate bounded async monitoring worker, database leases, pinned DNS HTTP transport, incident state machine and durable notification outbox.
3. React/TypeScript dashboard, landing, authentication, monitor CRUD/detail, incidents, notifications and settings with English/Russian and light/dark modes.
4. Docker Compose PostgreSQL deployment and local SQLite developer fallback (explicitly documented), CI and meaningful automated tests.
5. Run builds, backend integration/security tests, real public HTTP checks and browser flows where supported; document actual evidence and limitations.

No external publication, purchased services or system configuration changes. Telegram delivery requires explicit server configuration. SMTP password reset is optional and unavailable unless configured.
