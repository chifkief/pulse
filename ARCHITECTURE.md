# Pulse architecture

## System boundaries

```mermaid
flowchart LR
    B[React browser UI] -->|same-origin JSON + cookie + CSRF| N[nginx / Vite proxy]
    N --> A[FastAPI API]
    A -->|SQLAlchemy transactions| DB[(PostgreSQL)]
    W[Independent async worker] -->|claim due monitors with leases| DB
    W --> R[Validate URL and resolve public DNS]
    R --> P[HTTPX pinned IP + Host + TLS SNI]
    P --> S[Public HTTP/HTTPS service]
    W -->|check + incident + notification transaction| DB
    W -->|optional configured outbox| T[Telegram Bot API]
    T -->|authenticated webhook / private one-time code| A
```

There are four long-running processes in Compose: nginx/frontend, FastAPI, PostgreSQL and the worker. A short-lived migration service runs before the API. No Redis, broker, Kubernetes or browser-driven scheduler is required. The database is the durable scheduler and queue.

## Frontend

`frontend/src/main.tsx` installs React Router, QueryClient, auth, translations, theme and toast providers. Workspace routes are protected by `layouts/AppLayout.tsx`. The landing and authentication routes remain public. Workspace pages are loaded lazily to keep the first load and chart code separate.

`services/api.ts` sends JSON with `credentials: include` and the in-memory CSRF token. An API 401 clears the session through a window event; the protected layout sends the user to login. Query failures render actionable errors, missing measurements render an em dash, and empty accounts display an add-monitor action. The UI polls every ten seconds; polling fetches observations and **does not trigger the checks**.

TanStack Query caches server data. Mutations invalidate relevant cached views; no monitoring data or credentials are stored in localStorage. Only theme and language preferences persist there. React Hook Form and Zod validate form input, while backend Pydantic independently enforces constraints. `responses.py` specifies public response contracts, stripping database-only fields from documented API results.

`components/Charts.tsx` draws hourly response-time and sampled-uptime charts plus successful/failed counts from server aggregates. A single real sample is a single point/bar, not a fabricated line. Missing hours are not filled with synthetic successes. English is the default; `i18n.tsx` centralizes interface copy. Dates are transmitted as UTC ISO strings ending in `Z` and formatted in the browser's local timezone.

## Persistence model

| Table | Responsibility and integrity |
| --- | --- |
| `users` | Unique normalized email, display name, Argon2id hash |
| `sessions` | SHA-256 digest of high-entropy cookie token, user FK, CSRF token, expiry |
| `monitors` | Owner FK, public URL/config, state, failure count, next due time, lease token/expiry |
| `monitor_checks` | Immutable observations: timestamp, HTTP status, latency, success and safe error |
| `incidents` | Outage confirmation and resolution timestamps, reason, nullable unique open-monitor marker |
| `notifications` | User-visible events and optional delivery outbox, read state, bounded attempt count |
| `notification_settings` | Four per-user event preferences |
| `telegram_connections` | One private chat per user; unique chat ID; hashed expiring link code |
| `rate_limits` | Persistent hashed limiter keys and rolling window counters |

IDs are UUID strings. Owner/resource foreign keys are indexed. A `(monitor_id, checked_at)` check index supports range history and aggregate queries; due monitors have a scheduler index. Database constraints restrict interval, timeout and expected status. A unique nullable `open_monitor_id` prevents two simultaneously open incidents for the same monitor; resolved rows set it to NULL.

Deleting a monitor cascades checks and incidents. Notifications retain their event text but their monitor link becomes NULL. Deleting a user at database level cascades all owned data; account deletion UI is outside this version. Application timestamps are UTC, represented internally as naive UTC `DateTime` columns and explicitly encoded as UTC at API boundaries. Do not interpret these columns as server-local time.

Alembic contains a concrete initial schema migration. Application startup does not silently run `create_all`; schema changes must be migrated. The one-shot Compose migration service prevents each worker from trying to apply migrations. `tests/conftest.py` uses create/drop only against disposable test databases.

SQLite is an explicit developer fallback using a real disk database, foreign keys, WAL and busy timeout. It is suitable for one local API process plus one worker. PostgreSQL row locks and concurrent operations are the deployment target; do not interpret SQLite checks as multi-process production evidence.

## Sessions and ownership

`api/auth.py` issues a 48-byte random session token and stores only its SHA-256 digest in the database. The cookie is HttpOnly, SameSite=Lax, scoped to `/` and optionally Secure. `COOKIE_SECURE=true` is required behind production HTTPS. The CSRF token is returned by authentication and `/auth/me`, held in memory and required in a custom header for mutating authenticated requests. These requests also require the exact configured Origin. Registration/login check Origin too, preventing login CSRF.

`core/security.current_user` resolves the session and validates expiry, CSRF and Origin. Every monitor operation filters by both ID and current owner. Check history and incident/notification lists inherit this ownership boundary. Private database fields and password hashes never appear in public responses.

Login attempts are limited by client address and a digest of normalized email, using database state rather than a process-only dictionary. Password verification uses Argon2id with a dummy hash for unknown users. Changing a password verifies the old password and revokes all other sessions. The current cookie session stays valid. Logout deletes the session row. Expired sessions are removed hourly by the worker.

This is a basic self-hosted limiter, not a complete anti-abuse platform. Behind nginx the API sees the proxy address; this makes the address limiter shared across visitors. Do not trust arbitrary forwarded headers. A production reverse proxy and distributed abuse design need explicit review. Email uniqueness can reveal account existence; email verification, password recovery and multi-factor authentication are not implemented.

## Scheduler and worker

`monitoring/worker.py` runs a bounded loop, independent of the API/browser. `engine.claim_due(limit)` selects unpaused due monitors and conditionally updates each row with a random lease token and a 90-second lease. The update predicate checks due time and lease expiry again. Competing processes cannot both claim the same current lease. PostgreSQL's concurrent UPDATE predicate re-evaluation is central to this guarantee.

The worker starts at most `CHECK_CONCURRENCY` probes in one batch and waits for the batch. It does not accumulate unbounded tasks. Each probe has one total timeout of at most 30 seconds, including DNS, redirects and body. A batch result is saved only if its lease token still matches. Editing or pausing invalidates the token so a stale in-flight probe cannot overwrite changed configuration. A crashed worker's lease expires and the task becomes reclaimable.

After a completed check, the next time is `completed_at + interval_seconds`. This is interval-after-completion scheduling, not a promise of checks on exact minute boundaries. Worker downtime creates missing samples, never synthetic successes. Failed checks are observed again at the next scheduled interval; there is no hidden burst of immediate probe retries. Manual queueing has an atomic per-monitor 30-second cooldown and cannot interrupt an active lease. Per-account monitor quota creation locks the owner row on PostgreSQL.

After the follow-up security review, a persisted `last_started_at` also enforces minimum spacing at the worker's atomic claim, regardless of whether a check was scheduled through editing, pause/resume or the manual endpoint. All monitor writes share a per-user budget. Mutating monitor routes lock the monitor row before changing lease/configuration; login/password changes similarly serialize on the user row. See [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

SIGINT/SIGTERM set the shutdown event on Linux and Windows. The loop finishes its bounded current work before stopping; hard kills recover through lease expiry. JSON logs include time, level, event, monitor ID and outcome. HTTP client INFO logging is suppressed to avoid Telegram-token URLs. A local heartbeat file lets the Compose worker healthcheck detect a stalled loop. Check/session/limiter cleanup runs hourly.

The outbox sends at most four notifications per iteration. Very slow Telegram requests can delay the next monitor batch. This deliberate simple architecture suits small installations; larger scale should separate delivery scheduling. Per-worker concurrency is bounded, but the total across workers increases when additional workers are added.

## Network safety

`monitoring/network.py` validates all URLs before requests, including each redirected URL:

- HTTP/HTTPS only; ports 80/443 only; no URL credentials, fragments, control characters or backslashes.
- Reject loopback, private, link-local, shared address space, reserved, multicast and unspecified addresses.
- Reject mapped, 6to4, Teredo and the well-known NAT64 IPv6 prefix.
- Resolve all DNS addresses and reject the whole destination if any returned address is nonpublic.
- Connect to a selected validated numeric IP, while keeping the original hostname in Host and TLS SNI/certificate verification. There is no second hostname resolution at connection time.
- Follow at most five redirects manually; never rely on automatic redirect following.
- Enforce a 1 MiB streamed raw response limit and total request timeout; do not disable TLS verification.
- Use a fresh HTTP client with no user cookies, no credentials and `trust_env=False`, so host proxy variables cannot silently route monitoring traffic.

HTTPX documents the `sni_hostname` extension for verified IP-pinned connections: [official HTTPX extension reference](https://www.python-httpx.org/advanced/extensions/). The test transport asserts the numeric destination, original Host/SNI and absence of a cookie header. Real HTTPS to example.com was also exercised.

Only one validated address is tried per check. IPv6-only connectivity, unusual CDN behavior, a blocked first address or a body over 1 MiB may produce a failure although a normal browser can reach the site. GET requests measure elapsed time through the bounded body download, including DNS/TLS/redirects; this is not pure server processing time. Response bodies are neither stored nor parsed. Availability monitoring must be limited to services you own or are authorized to check.

Application defenses do not replace an egress firewall. Before public exposure, independently audit URL parsing and DNS behavior, prevent network routes/proxies that can transform a public destination into an internal service, test deployment-specific IPv6/NAT64 behavior and add infrastructure-level deny rules. This project has not undergone an external security review, penetration test or production traffic soak. It is not labeled public-production ready.

## State and incident transitions

- A new monitor starts PENDING. A successful check moves it to UP.
- The first failure increments the counter but keeps the previous state. The configured number of consecutive failures, two by default, confirms DOWN.
- A monitor that is already DOWN does not get duplicate open incidents. Even an initially unreachable PENDING monitor creates an incident once its failure threshold is reached.
- A successful check clears the failure counter, moves the monitor UP, and resolves any open incident.
- PAUSED is a presentation/state override; paused time does not produce checks or count as uptime. Existing incidents remain open during a pause until an actual recovery check confirms resolution.

Check insertion, monitor state, incident creation/resolution and notification creation are committed together. Incident start time is confirmation time, not an estimate of the exact outage start. The timeline shows confirmation and recovery events derived from those persisted timestamps. Duration is confirmation-to-recovery; open durations use current time.

## Availability and chart arithmetic

`services/statistics.aggregate` computes:

```text
sampled uptime = 100 × successful completed checks / all completed checks in the period
average response = arithmetic mean elapsed milliseconds of completed checks
```

Timeouts and other failed checks are included in the denominator and latency average. Missing samples, paused intervals and future scheduled checks do not enter either calculation. An empty denominator returns NULL, displayed as an em dash. Overall uptime is weighted by check count across monitors, rather than an unweighted average of monitor percentages. This is sampled availability, not a time-weighted SLA measurement.

Hourly SQL aggregates produce chart points. History lists are paginated (50 checks; 30 incidents/notifications/monitors). Monitor rows carry at most 40 recent checks. Query cost grows with retained checks; large installations need query profiling, additional compound indexes or precomputed rollups. Retention removes old checks, so a requested period may contain partial history if configured retention is shorter.

## Telegram and notifications

Notification preferences are evaluated when the event is recorded, so changing preferences does not rewrite past notifications. Unconfigured Telegram delivery is `disabled`. Configured, linked accounts get an outbox record in `pending`; the worker atomically claims it as `sending` before I/O. Successful delivery is `sent`. Definite connection failure/429 retries with exponential delay, up to three attempts. Ambiguous transport/server results become `unknown` and are not retried to avoid duplicate messages. A hard crash after sending can leave `sending`; investigate manually.

The Bot API cannot guarantee exactly-once delivery. Pulse favors avoiding duplicate recovery/outage messages over resending an ambiguous request. Linking uses a random code stored as a hash with a ten-minute expiry, consumed under a database lock. Webhooks require Telegram's secret header, and only private-chat `/start` messages can bind an account. Tokens never reach the browser. The integration is optional, and no external delivery was attempted without a supplied bot configuration.

## Why this stack

React and TypeScript make component/data contracts visible; Vite gives a small development setup. Query separates remote state from local form state. FastAPI and Pydantic make validation and OpenAPI straightforward. SQLAlchemy supports transactions, PostgreSQL locks and an explicit local fallback. Alembic keeps schema history reviewable. HTTPX gives async streaming and TLS-aware pinning. PostgreSQL handles durable state and scheduling without another broker. Docker Compose describes a portable small deployment; it does not conceal the fact that container execution was unavailable in the development environment.
