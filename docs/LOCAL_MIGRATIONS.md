# Initial schema migration on Windows

P1.4 adds Alembic revision `001_initial` for the 14 application tables in blueprint §8. PostgreSQL bootstrap installs pgvector and prepares the roles. Alembic connects as the migrator using the repository's ignored `.env`. The runtime role has CRUD on application tables. The migrator owns the tables and Alembic revision history.

## Prepare and inspect

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
docker compose ps db
.\.venv\Scripts\python.exe -m pip install --require-hashes --only-binary=:all: -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m alembic heads
..\.venv\Scripts\python.exe -m alembic current
```

Expect `db` to be healthy, `No broken requirements found.` and `001_initial (head)` from `heads`. On a fresh database, `current` shows no revision after its informational messages. Verify that the existing ignored `.env` targets the intended database and contains the original migrator settings. Check setting names locally without printing values.

## Test the complete migration cycle

From `D:\resume_project\AnchorKB\backend` run:

```powershell
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m ruff format --check .
..\.venv\Scripts\python.exe -m pytest -q -ra
```

Expect all checks to pass. Tests use the bootstrap role only to create and clean up uniquely named databases and prepare the extension and grants. Schema changes use the migration role. Constraint, vector and FTS checks use the runtime role with synthetic data. The suite verifies upgrade, repeated upgrade, downgrade, re-upgrade, schema parity, workspace references and database permissions. The test database fixture drops only the database it created, and the development database receives only the existing read-only health check.

## Apply the migration to your development database

Run this separately when you are ready to create the application tables. Take a database backup first if the target already contains data. From `D:\resume_project\AnchorKB\backend` run:

```powershell
..\.venv\Scripts\python.exe -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Schema upgrade failed' }
..\.venv\Scripts\python.exe -m alembic current
..\.venv\Scripts\python.exe -m alembic check
```

Expect `Running upgrade  -> 001_initial`, followed by `001_initial (head)` and `No new upgrade operations detected.`. A second upgrade leaves the schema and data in place.

The current AnchorKB development database reached `001_initial` with owner approval during P1.5. On that database, use `alembic current` to verify the installed revision. The upgrade block is also used when setting up a fresh local database.

## Recovery and troubleshooting

PostgreSQL runs the initial DDL in a transaction. If the upgrade fails, run `alembic current` using the command above to inspect the recorded revision. Fix the cause and retry `upgrade head` if the migration is still pending. Use a backup or a reviewed forward migration to recover a database with data. The initial downgrade drops the application tables and requires both a disposable database name and the test bootstrap marker. The Pytest command exercises that path.

| Symptom | Check |
| --- | --- |
| Invalid migration settings | Confirm the original ignored `.env` exists at the repository root and has the required migration settings. |
| Migration role rejected | Verify the migration login has `CREATE` in `public` and uses credentials distinct from the runtime and bootstrap roles. |
| Missing pgvector | Check the selected database. Follow the [database bootstrap runbook](LOCAL_DATABASE.md) for the local service. |
| SQLSTATE `unavailable` or `28P01` | Check container health and the migrator's host, port and credentials. |
| SQLSTATE `55P03` | A session held a conflicting lock. Stop relevant local workers or requests and retry after it clears. |
| SQLSTATE `42P07` | The target already contains a table the revision expects to create. Compare `alembic current` with the existing schema before proceeding. |

Share only the sanitized error, command, revision and SQLSTATE.
