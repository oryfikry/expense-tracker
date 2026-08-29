# Budgdt.

Budgdt is a Bun workspace monorepo for a personal-finance application. The release service serves the web client and API from one process backed by one SQLite database.

## Workspaces

- `apps/web` — Vite + React client.
- `apps/api` — Elysia API, Google OIDC integration, opaque server-side sessions, owner-scoped finance APIs, and SQLite migrations.
- `packages/shared` — framework-neutral Zod request contracts and pure utilities.

## Local development

Install the locked workspace dependencies with Bun 1.2.21:

```bash
bun install --frozen-lockfile
```

Run the web client and API in separate terminals:

```bash
bun run dev:web
```

```bash
bun run dev:api
```

The web client runs at `http://127.0.0.1:5173` and proxies `/api` to `http://127.0.0.1:3000`. The API uses `./data/dev.db` by default; Git ignores that directory.

Run the release checks:

```bash
bun run check
```

This runs linting, API and shared type checks, all workspace tests, production builds, and the migration status check.

## Authentication and API scope

Google sign-in is implemented through the API's Google OpenID Connect authorization-code flow with PKCE, nonce validation, and ID-token verification. Configure `SESSION_PEPPER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` before enabling it; all four are required in production.

A successful sign-in creates an opaque, random session token. The browser receives it only as an `HttpOnly`, `SameSite=Lax` cookie scoped to `/api`; the API stores only its peppered hash in SQLite. A separate CSRF cookie/token protects state-changing requests. The API exposes `GET /api/v1/auth/session` and `POST /api/v1/auth/logout` in addition to the Google sign-in and callback routes.

The finance API is owner-scoped. Legacy browser-local data can be imported once through `POST /api/v1/imports/local-v1` after authentication. Submit the validated `local-v1` payload (`version: 1` plus wallets, categories, transactions, goals, and assets) only for an otherwise empty account. Identical payloads are idempotent; any nonempty account rejects the import.

Receipt Scan and AI Advisor are disabled for this release. They do not have API endpoints and must not be presented as server-backed features.

## SQLite operations

Migrations are immutable SQL files in `apps/api/src/db/migrations`. The runner records each file's SHA-256 checksum in `_migrations` and refuses to start if an applied migration changes.

```bash
bun run db:migrate
```

```bash
bun run db:status
```

SQLite uses foreign keys, WAL journaling, full synchronization, a five-second busy timeout, and automatic checkpoints. A database file and its `-wal`/`-shm` companions form one storage unit. Run exactly one API process or container against a given live database directory. Do not use SMB, NFS, or another shared network filesystem for the live directory.

## Docker Compose

The Compose deployment has one `app` service and one named SQLite volume; SQLite is not a network database service.

```bash
APP_ORIGIN=http://localhost:8080 docker compose up --build
```

Open `http://localhost:8080`. The `/var/lib/budgdt` volume is the sole durable database boundary and contains `finance.db` plus its WAL companion files. Do not attach that volume to a second application container or run multiple replicas against it. PostgreSQL/MySQL ports are intentionally not exposed because there is no external database service.

## Backups and restore verification

Do not copy only `finance.db` from a running WAL database. Create a consistent snapshot using SQLite's online backup API or `VACUUM INTO`, store the snapshot outside the live volume with encryption and rotation, and periodically restore it into an isolated directory. Validate the restored copy with `PRAGMA integrity_check` before treating it as recoverable. Stop the application before replacing the live volume during a restore, and retain the prior volume until verification succeeds.
