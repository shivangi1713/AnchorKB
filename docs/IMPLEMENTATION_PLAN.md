# AnchorKB implementation plan

## Phase 1 — Repository, tooling, database foundations, and migrations

All tasks in this phase are MVP prerequisites. Estimates describe implementation and local verification effort. TSK IDs refer to the [authoritative blueprint](MASTER_BLUEPRINT.md) and its incorporated baseline. Complete each checkpoint before starting the next one.

| Task | Priority and estimate | Dependencies | Planned files and outcome | Acceptance and verification |
| --- | --- | --- | --- | --- |
| P1.1 — Establish the repository baseline (TSK00), verified | P0, 30–60 min | Repository inspection and approval of the specification amendments | `.gitignore`, `README.md`, `AGENTS.md`, approved blueprint amendments, original PDF, and project records. First commit on `main`. | Check ignore rules, review candidates and the staged diff, and verify the root commit and its remote ref. See the evidence for `1cdd235`. |
| P1.2 — Verify database infrastructure (TSK00), verified locally | P0, 1–2 h | Verified P1.1 root commit and project owner approval to proceed | `compose.yaml`, `.env.example`, `.gitattributes`, `scripts/db/`, and the [local database runbook](LOCAL_DATABASE.md). PostgreSQL 17 and pgvector 0.8.7, loopback host port `5432`, named volume and separate bootstrap, migration and runtime privileges. | Validate Compose configuration and line endings. Start only the database and confirm the image, port binding, limits, health, server and extension versions, privileges, SQL, cosine distance, FTS matching and ranking, persistence and fixture cleanup. Confirm Git exclusions and native PostgreSQL availability on `5433`. Use a dedicated database for later application tests. [Live verification](TEST_REPORT.md) |
| P1.3 — Establish native tooling and contracts (TSK00–TSK01) | P0, 2–4 h | Confirmed P1.2 Git checkpoint and project owner approval | `backend/app/`, `backend/tests/`, `backend/requirements.in`, resolved lock files, `frontend/`, and `docs/openapi.json`. Lock supported native and CI dependencies and scaffold the API, health contracts, and frontend. | Run backend lints and Pytest, frontend type check, Vitest and build, and smoke the health routes. Verify Windows and Linux installs on their respective runners before calling both supported. |
| P1.4 — Implement the initial migration (TSK02) | P0, 3–5 h | P1.3 checkpoint and verified PostgreSQL profile | `backend/alembic.ini`, `backend/migrations/`, schema models and integration tests. Use the blueprint’s schema, workspace foreign keys, checks, and indexes. | Upgrade a fresh dedicated database and test downgrade/re-upgrade on a disposable instance. Test constraint rejection, pgvector and FTS operations, and migration versus runtime privileges. |
| P1.5 — Verify clean setup and CI entry points (TSK00–TSK01) | P1, 1–2 h | P1.4 checkpoint | `README.md`, smoke scripts, `docs/TEST_REPORT.md`, and `.github/workflows/ci.yml` when no-charge private CI is verified. | Reproduce setup from a clean checkout, validate migrations, run local smoke and automated suites. Enable private hosted CI only with a confirmed stop-at-quota configuration. |

Use the inspected Python 3.11 installation for the native Phase 1 bootstrap. The proposed frontend baseline is a supported, patched Node 24 LTS x64 release with Vite 7.3.x, pending lock resolution and smoke tests. The installed Node 20.17.0 is below the Vite 7 minimum. [Node.js release status](https://nodejs.org/en/about/previous-releases), [Vite 7 Node requirements](https://vite.dev/blog/announcing-vite7), [Vite support policy](https://vite.dev/releases.html)

## Repository layout as Phase 1 progresses

| Path | Responsibility |
| --- | --- |
| `backend/app/` | FastAPI application, settings, database interfaces, and later domain modules and worker entry point |
| `backend/migrations/`, `backend/tests/` | Alembic schema history and isolated backend tests |
| `frontend/src/` | React web application, typed API client, and feature modules |
| `scripts/db/`, `compose.yaml`, `.env.example` | Database initialization and reproducible local configuration |
| `docs/` | Specifications, decisions, checkpoints, OpenAPI and verification evidence |
| `.github/workflows/` | CI workflow definitions |
| `tests/e2e/`, `evaluation/`, `deploy/` | Playwright flows, reproducible retrieval evaluation and release packaging in later phases |
