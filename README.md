# Pulse

**Know when things go down.**

SEO positioning: **Pulse — Website Uptime & Performance Monitoring**, created by **Phutow**. [Indexing and Google Search Console setup](docs/SEO.md).

[Open the live demo](https://pulse-production-ec4c3de3.up.railway.app) · [Source code](https://github.com/chifkief/pulse) · [Deployment guide](deploy/README.md)

**По-русски:** Pulse следит за доступностью сайтов и API, сохраняет время ответа и историю сбоев. Демо работает на Railway; для начала создайте свой аккаунт и добавьте публичный адрес сайта. Панель владельца доступна только назначенному сервером аккаунту.

Pulse is a self-hosted website and API availability monitor. An independent Python worker performs real HTTP checks, PostgreSQL stores results, and a React workspace shows availability, response time and incident history. This is an AI-assisted portfolio project with executable tests and documented limits, not a production certification.

![Pulse overview from the running application](docs/screenshots/dashboard.png)

## What it does

- Email/password registration, Argon2id hashes, revocable HttpOnly cookie sessions, CSRF and owner checks.
- Monitor create/edit/delete, pause/resume, manual check queueing and server-enforced limits.
- Public HTTP/HTTPS probes with TLS verification, per-hop DNS validation and connection pinning.
- Independent worker with bounded concurrency, atomic leases, crash recovery and configurable retention.
- Two consecutive failed checks confirm an outage; recovery closes the incident and creates an update.
- Real dashboard metrics and hourly charts over 24 hours, 7 days or 30 days; no invented user data.
- Check history, incident timeline, notification center and event preferences.
- Optional Telegram bot linking through a single-use private-chat code and a durable delivery outbox.
- English/Russian, persistent light/dark themes, keyboard focus, modal focus trapping and mobile navigation.
- Owner-only administration: service overview, users, monitors, password-confirmed pause/resume and an audit trail. Authority is assigned through the server's `ADMIN_USER_ID`, never through registration or the browser.

The public landing illustration is explicitly labeled as an example. New accounts start empty. No demo credentials or fake monitoring rows are seeded.

## Stack

React, strict TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide, React Hook Form, Zod; Python 3.12, FastAPI, Pydantic, SQLAlchemy, Alembic, HTTPX, PostgreSQL 18; Docker Compose, Pytest, Vitest and Playwright. Exact installed versions are in `backend/requirements.txt`, `frontend/package.json` and `frontend/pnpm-lock.yaml`.

## Quick start with Docker

Requires Docker Engine/Desktop with Compose v2. Run commands from this directory:

```sh
cp .env.example .env
# Set a unique POSTGRES_PASSWORD in .env before exposing this installation.
docker compose up --build
```

PowerShell equivalent of the first command: `Copy-Item .env.example .env`.

Open **http://localhost:8080**. Create your own account. Add `https://example.com`; the first check normally completes within a few seconds. Checks continue while the browser is closed.

Compose starts PostgreSQL with a persistent volume, applies Alembic migrations, waits for API readiness, then starts the worker and frontend. PostgreSQL and the API are not published to the host. The frontend binds only to loopback by default. Do not delete the volume if you want to keep your data.

```sh
docker compose logs -f worker
docker compose ps
docker compose down
```

`down` preserves the database volume. Back up PostgreSQL with `pg_dump` before upgrades. Do not use `down -v` unless you intend to erase the database.

**Validation limit:** The cloud web and worker Dockerfiles have been built and deployed on Railway, with PostgreSQL migrations and a real end-to-end HTTP check verified. The complete local Docker Compose launch has not been executed in the authoring environment. See [DEVELOPMENT_REPORT.md](DEVELOPMENT_REPORT.md) for the original local evidence.

## Local development without Docker

Requires Python 3.12, Node.js 24, pnpm 10.32.1 and a running PostgreSQL server. Do not reuse a production database for tests.

### Backend — Windows PowerShell

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:DATABASE_URL = 'postgresql+psycopg://pulse:YOUR_PASSWORD@localhost:5432/pulse'
$env:APP_ORIGIN = 'http://localhost:5173'
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers --limit-concurrency 64
```

In a second terminal, with the **same environment variables**:

```powershell
cd backend
$env:DATABASE_URL = 'postgresql+psycopg://pulse:YOUR_PASSWORD@localhost:5432/pulse'
.\.venv\Scripts\python.exe -m app.monitoring.worker
```

For a small local evaluation without PostgreSQL, omit `DATABASE_URL` in both terminals. The explicit fallback is a real on-disk SQLite database at `backend/pulse.db`. Run `alembic upgrade head` first. Use one API process and one worker in this mode; concurrency guarantees and deployment guidance target PostgreSQL.

### Backend — Linux/macOS

```sh
cd backend
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL='postgresql+psycopg://pulse:YOUR_PASSWORD@localhost:5432/pulse'
export APP_ORIGIN='http://localhost:5173'
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers --limit-concurrency 64
# Second terminal with the same virtualenv and DATABASE_URL:
python -m app.monitoring.worker
```

### Frontend — third terminal, all platforms

```sh
cd frontend
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open **http://localhost:5173**. Use this exact origin consistently; `127.0.0.1` and `localhost` are different origins. Vite proxies `/api` to `127.0.0.1:8000`. Interactive OpenAPI docs are at http://127.0.0.1:8000/docs for direct local backend runs. They are intentionally not exposed by the Docker nginx configuration.

## Configuration

FastAPI and worker read environment variables and optionally `backend/.env`. Compose reads the root `.env` and passes variables explicitly. Keep secrets out of version control.

| Variable | Default / purpose |
| --- | --- |
| `DATABASE_URL` | `sqlite:///./pulse.db` locally; Compose supplies PostgreSQL |
| `APP_ORIGIN` | Exact frontend origin; local `http://localhost:5173`, Compose `http://localhost:8080` |
| `COOKIE_SECURE` | `false` for local HTTP; **true behind production HTTPS** |
| `SESSION_DAYS` | 14; session lifetime |
| `MAX_MONITORS` | 30 per account |
| `MANUAL_COOLDOWN` | 30 seconds per monitor |
| `CHECK_CONCURRENCY` | 8 per worker |
| `FAILURE_THRESHOLD` | 2 consecutive failed checks |
| `RETENTION_DAYS` | 90 days of check history; cleanup hourly |
| `TELEGRAM_BOT_TOKEN` | Optional server-only Bot API token |
| `TELEGRAM_BOT_NAME` | Bot username, without `@` |
| `TELEGRAM_WEBHOOK_SECRET` | Random webhook authentication secret |
| `GITHUB_URL` | Optional real repository URL; landing link appears only when configured |
| `ADMIN_USER_ID` | Immutable UUID of the one owner account; empty disables administration |

Avoid passwords containing unescaped URL special characters in `DATABASE_URL`, or URL-encode the password. Configuration values such as concurrency and retention should be reasonable positive numbers. This version is intended for a small self-hosted installation.

## Telegram setup

1. Create a bot using Telegram's BotFather. Keep the token only in backend/worker environment variables.
2. Configure all three Telegram variables above and restart backend/worker.
3. Give Telegram a publicly reachable **HTTPS** webhook URL ending in `/api/v1/integrations/telegram/webhook`, with `secret_token` equal to `TELEGRAM_WEBHOOK_SECRET`, using Bot API `setWebhook` from your secure server administration tooling. Never paste the token into the frontend or commit it. Localhost cannot receive Telegram webhooks without a user-configured HTTPS tunnel.
4. In Settings → Telegram, click Connect Telegram. Open the generated link and press Start in a **private** chat. The code is single use and expires in ten minutes; only its SHA-256 digest is stored.
5. Down/recovery notifications include monitor name, URL, UTC time and recovery duration. Event preferences and each monitor's notification toggle apply.

No bot token was provided during development, and no real Telegram messages were sent. Without configuration, Pulse displays “Not configured” and continues working.

Connect failures and rate limits retry at most three delivery attempts with backoff. An ambiguous timeout is marked unconfirmed and is not automatically resent: Telegram has no general idempotency key for `sendMessage`. A crash after sending may leave `sending` records for manual investigation. Exactly-once delivery is not claimed.

## Tests

```sh
cd backend
python -m pytest -q
python -m ruff check .
python -m ruff format --check .
```

The default test database is isolated temporary SQLite. For PostgreSQL, set `TEST_DATABASE_URL` to a **dedicated empty disposable database** first. The test suite drops and recreates tables in that test database. It does not use `DATABASE_URL` for tests. Never point `TEST_DATABASE_URL` at real data.

```sh
cd frontend
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium
# Start backend, worker and frontend first:
pnpm test:e2e
```

On a computer with existing Chrome, set `PULSE_BROWSER_CHANNEL=chrome` to avoid installing Chromium. The E2E test makes a real request to example.com through the worker. Network restrictions may affect the check outcome; it requires a completed result and never fabricates success. It creates and removes its own monitor but retains its generated test account.

For the stricter real-network lifecycle test, create a separate database, set `DATABASE_URL` to it, then run `python ../scripts/smoke_live.py` from `backend`. It launches and restarts its own API on port 8001 and worker, verifies actual HTTPS success, two deliberate expected-status mismatches, incident recovery, persistence and cascading deletion. It removes its own generated account afterwards. Evidence is saved to `docs/verification/live-smoke.json`.

GitHub Actions runs backend checks on SQLite and PostgreSQL, frontend lint/tests/build and Compose configuration validation. A manually selected browser job can run the real E2E test. See the Actions tab for the actual status of each revision.

## Architecture and learning

See [ARCHITECTURE.md](ARCHITECTURE.md), the Russian [LEARNING_GUIDE.md](LEARNING_GUIDE.md), and the evidence-based Russian [DEVELOPMENT_REPORT.md](DEVELOPMENT_REPORT.md). The project is organized by API, security, persistence, monitoring, notification delivery and UI responsibilities.

## Deployment limits

The live demo runs on Railway with separate web, worker and PostgreSQL services; see [deploy/README.md](deploy/README.md). Its availability depends on the hosting account's remaining trial or paid resources. Local verification after the administration update: 76 tests passed on PostgreSQL; 75 passed and one skipped on SQLite; six frontend tests, lint, type checking and production build passed.

The follow-up [security review](SECURITY_AUDIT.md) records reproduced defects, fixes and regression coverage. When upgrading an existing checkout, run `alembic upgrade head` and restart both API and worker; the new probe-spacing column preserves existing data.

This version is **not declared ready for unrestricted public production**. Before public deployment, review SSRF defenses with infrastructure egress rules, put the service behind HTTPS, enable secure cookies, configure database backups and restore tests, add account lifecycle/email verification and abuse controls suited to your traffic, restrict secrets, and monitor worker health. See the architecture document for specific limits, including one selected DNS address per check, sampled uptime, SQLite concurrency, notification ambiguity, and untested Docker packaging.

Password reset through SMTP is not implemented; the UI clearly states that email recovery is unavailable. Do not promise password recovery when no email service exists. No email is simulated or sent. Basic account name/password editing is implemented; email changes and account deletion UI are outside this version.

## License

Original source: [MIT](LICENSE). Dependencies retain their own licenses. The logo and interface SVGs are original; no paid imagery or fabricated customer claims are used.
