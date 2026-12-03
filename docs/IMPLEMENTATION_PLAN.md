# AnchorKB implementation plan

## Phase 1 — Repository, tooling, database foundations, and migrations

All tasks in this phase are MVP prerequisites. Estimates describe implementation and local verification effort. TSK IDs refer to the [authoritative blueprint](MASTER_BLUEPRINT.md) and its incorporated baseline. Complete each checkpoint before starting the next one.

| Task | Priority and estimate | Dependencies | Planned files and outcome | Acceptance and verification |
| --- | --- | --- | --- | --- |
| P1.1 — Establish the repository baseline (TSK00), verified | P0, 30–60 min | Repository inspection and approval of the specification amendments | `.gitignore`, `README.md`, `AGENTS.md`, approved blueprint amendments, original PDF, and project records. First commit on `main`. | Check ignore rules, review candidates and the staged diff, and verify the root commit and its remote ref. See the evidence for `1cdd235`. |
| P1.2 — Verify database infrastructure (TSK00), verified and merged | P0, 1–2 h | Verified P1.1 root commit and project owner approval to proceed | `compose.yaml`, `.env.example`, `.gitattributes`, `scripts/db/`, and the [local database runbook](LOCAL_DATABASE.md). PostgreSQL 17 and pgvector 0.8.7, loopback host port `5432`, named volume and separate bootstrap, migration and runtime privileges. | Validate Compose configuration and line endings. Start only the database and confirm the image, port binding, limits, health, server and extension versions, privileges, SQL, cosine distance, FTS matching and ranking, persistence and fixture cleanup. Confirm Git exclusions and native PostgreSQL availability on `5433`. Use a dedicated database for later application tests. [Live verification](TEST_REPORT.md) |
| P1.3 — Establish native tooling and FastAPI health contracts (TSK00–TSK01), verified and merged | P0, 2–4 h | Confirmed P1.2 Git checkpoint and project owner approval | `backend/app/`, `backend/tests/`, Python dependency inputs and locks, `docs/openapi.json`, and the [native backend runbook](LOCAL_BACKEND.md). Configure the Windows Python environment and verify the supported Node/npm baseline. | Run backend lint, formatting and Pytest in the Windows project virtual environment, smoke the native health routes and Swagger, and verify the workstation's Python and Node/npm tooling. [Acceptance evidence](TEST_REPORT.md) |
| P1.4 — Implement the initial migration (TSK02), verified locally | P0, 3–5 h | Verified P1.3 merge, verified PostgreSQL profile and project owner approval | `backend/alembic.ini`, `backend/migrations/`, schema models and integration tests. Implement all 14 tables in blueprint §8, with composite workspace foreign keys, checks, unique and lookup indexes, `vector(384)`, and generated English FTS with a GIN index. | Exercise a fresh upgrade, repeat upgrade, downgrade and re-upgrade in a disposable database. Test constraint rejection, pgvector and FTS operations, migration versus runtime privileges, and backend regressions. [Acceptance evidence](TEST_REPORT.md) |
| P1.5 — Verify clean setup and CI entry points (TSK00–TSK01) | P1, 1–2 h | P1.4 checkpoint | `README.md`, smoke scripts, `docs/TEST_REPORT.md`, and `.github/workflows/ci.yml` when no-charge private CI is verified. | Reproduce setup from a clean checkout, validate migrations, run local smoke and automated suites. Enable private hosted CI only with a confirmed stop-at-quota configuration. |

The plan originally bundled the frontend scaffold with P1.3. Track that as P1.5 frontend tooling work after the native FastAPI checkpoint. It retains the React/Vite scaffold, npm lock, type check, Vitest, build and development proxy to `/api`. P1.5 also verifies locked installs on Linux before Linux support is claimed.

The Windows workstation now runs Python 3.11.9 and Node 24.23.0 LTS. The planned frontend baseline is Vite 7.3.x, pending lock resolution and smoke tests. Both the effective user npm 11.1.0 and bundled npm 11.21.3 declare support for the installed Node version. Select and document the npm version and invocation used for the project lockfile in P1.5. [Node.js release](https://nodejs.org/en/blog/release/v24.23.0) · [Vite 7 Node requirements](https://vite.dev/blog/announcing-vite7)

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
