# AnchorKB

AnchorKB is an enterprise knowledge retrieval project for searching workspace-scoped documents and answering questions with inspectable citations. The blueprint defines a React web application, a FastAPI modular monolith, and a separate durable ingestion worker using PostgreSQL full-text search and pgvector.

## Development status

Phase 1 covers repository and database foundations. See the [implementation plan](docs/IMPLEMENTATION_PLAN.md), [progress](docs/PROGRESS.md), and [verification evidence](docs/TEST_REPORT.md) for the active checkpoint.

The development profile runs PostgreSQL 17 with pgvector in Docker Compose. The frontend, backend, worker, and local inference run natively on Windows. The [authoritative blueprint](docs/MASTER_BLUEPRINT.md) records the approved amendments and incorporates the [complete original blueprint](Enterprise_Knowledge_Retrieval_Blueprint.pdf). The [decision log](docs/DECISIONS.md) records approval and rationale.

The [local database runbook](docs/LOCAL_DATABASE.md) covers credential generation, database startup, smoke verification, restart and shutdown.

The [native backend runbook](docs/LOCAL_BACKEND.md) covers the Python environment, startup, health probes, Swagger UI and tests.

The [schema migration runbook](docs/LOCAL_MIGRATIONS.md) covers Alembic setup, initial upgrade, disposable testing and recovery.

The [frontend and CI runbook](docs/LOCAL_FRONTEND.md) covers the health dashboard, locked npm installation, local checks and the hosted CI cost guard.
