# AnchorKB

AnchorKB is an enterprise knowledge retrieval project for searching workspace-scoped documents and answering questions with inspectable citations. The blueprint defines a React web application, a FastAPI modular monolith, and a separate durable ingestion worker using PostgreSQL full-text search and pgvector.

## Development status

The database foundation, authentication, workspace administration and knowledge-base management are implemented. Phase 2 is in integrated browser and accessibility acceptance. Document ingestion, retrieval and grounded answers are planned. See [current progress](docs/PROGRESS.md), the [implementation plan](docs/IMPLEMENTATION_PLAN.md) and [verification evidence](docs/TEST_REPORT.md).

The development profile runs PostgreSQL 17 with pgvector in Docker Compose and the frontend and API natively on Windows. The approved profile also specifies native execution for the planned worker and local inference. The [authoritative blueprint](docs/MASTER_BLUEPRINT.md) records the approved amendments and incorporates the [complete original blueprint](Enterprise_Knowledge_Retrieval_Blueprint.pdf). The [decision log](docs/DECISIONS.md) records approval and rationale.

The [local database runbook](docs/LOCAL_DATABASE.md) covers credential generation, database startup, smoke verification, restart and shutdown.

The [native backend runbook](docs/LOCAL_BACKEND.md) covers the Python environment, startup, health probes, Swagger UI and tests.

The [schema migration runbook](docs/LOCAL_MIGRATIONS.md) covers Alembic setup, initial upgrade, disposable testing and recovery.

The [frontend and CI runbook](docs/LOCAL_FRONTEND.md) covers the health dashboard, locked npm installation, local checks and the hosted CI cost guard.
