# Local PostgreSQL and pgvector

P1.2 runs one PostgreSQL 17 container with pgvector 0.8.7. Native clients connect to `127.0.0.1:5432`. The separate Windows PostgreSQL service uses port `5433`. Docker stores AnchorKB data in the `anchorkb_postgres-data` named volume. The container is capped at 1 CPU and 512 MiB RAM, with 64 MiB shared buffers, 32 MiB maintenance memory and 30 DB connections.

The image uses pgvector's `0.8.7-pg17-bookworm` tag and the Docker Hub OCI index digest `sha256:b513c48566e4777cd3370451400000c78eda6a08131d68f4c31d4a76f27bd8fd`. The digest contains a Linux/amd64 manifest for Docker Desktop on this laptop. [pgvector Docker image documentation](https://github.com/pgvector/pgvector#docker)

## Start from PowerShell

Start Docker Desktop, open PowerShell and run these commands in order. The generator writes three random passwords to the Git-ignored `.env` and refuses to overwrite one. `RemoteSigned` here applies to this PowerShell process. Keep your initial `.env` with the named volume. The database roles are initialized on first startup, so editing the file later does not change stored database passwords.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
if (-not (Test-Path -LiteralPath '.env')) {
    powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\db\New-DatabaseEnv.ps1
    if ($LASTEXITCODE -ne 0) { throw 'Database credential setup failed' }
}
docker compose config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose configuration failed validation' }
docker compose up -d --wait --wait-timeout 120 --no-recreate db
```

The first startup downloads the pinned database image and initializes the named volume. Expect the `db` service to become `Healthy`. The health probe connects over TCP as the runtime role and checks for `vector`. Check the host binding with `docker compose port db 5432` and expect `127.0.0.1:5432`.

The bootstrap login installs the extension and creates the restricted migration and runtime logins. The migrator creates and owns application tables in `public`. The runtime can use that schema and read or modify tables created by the migrator through default grants. Both logins authenticate with SCRAM. Keep the bootstrap and migration credentials out of application processes. Use `docker compose config --quiet` for validation because rendering the full configuration displays local credentials. [PostgreSQL default privileges](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html)

After bootstrap, use the [schema migration runbook](LOCAL_MIGRATIONS.md) to apply the application schema under the migration role.

## Verify SQL and data persistence

Run the following blocks in sequence from the same PowerShell session. The smoke script uses one uniquely named synthetic table in AnchorKB's local project database. It signs in as the migrator to create the table, then uses the runtime login for SQL CRUD, cosine distance, and English full-text matching and ranking. Future application tests use a dedicated test database.

```powershell
$anchorKbSmokeToken = [guid]::NewGuid().ToString('N')
docker compose exec -T db sh /opt/anchorkb/smoke.sh prepare $anchorKbSmokeToken
```

Expect `PostgreSQL 17.12`, `pgvector 0.8.7` and `prepare passed`, followed by the marker. The fixture checks cosine distances of `0`, `1` and `2`, English stemming of `cats` for the query `cat`, and two matches in descending `ts_rank_cd` order. Keep the marker for the next checks.

```powershell
docker compose restart --no-deps db
if ($LASTEXITCODE -ne 0) { throw 'Database restart failed' }
docker compose up -d --wait --wait-timeout 120 --no-recreate db
if ($LASTEXITCODE -ne 0) { throw 'Database did not become healthy after restart' }
docker compose exec -T db sh /opt/anchorkb/smoke.sh verify $anchorKbSmokeToken
```

Expect `verify passed` with the same marker and a later server start time. This confirms the same rows survived the restart. If you reopened PowerShell, restore the marker first with `$anchorKbSmokeToken = Read-Host 'Paste the marker printed by prepare'`.

After recording both passing results, run cleanup with that marker. The script drops only the synthetic table for that marker and confirms it is absent. Expect `Removed smoke fixture`. For a failed smoke run that printed a marker, preserve the error and use the same marker to clean up any fixture it created.

```powershell
docker compose exec -T db sh /opt/anchorkb/smoke.sh cleanup $anchorKbSmokeToken
```

## Stop and resume

```powershell
docker compose stop db
```

This retains the container and data volume. To resume, use the `docker compose up` command above with the original `.env`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Port binding fails | Run `Get-NetTCPConnection -State Listen -LocalPort 5432,5433 -ErrorAction SilentlyContinue`. AnchorKB needs `5432`. The existing native listener on `5433` can continue running. |
| Database is unhealthy | Run `docker compose ps -a db` and `docker compose logs --tail 80 db`. A first-run error can leave an initialized PostgreSQL data directory without the project's roles or extension. Preserve the volume and inspect the initialization error before trying recovery. |
| Missing variable or auth failure | Run `docker compose config --quiet` and check that you have the original `.env`. Use the `anchorkb` database and the intended login at `127.0.0.1:5432`. Keep passwords out of shared output. |
| Init script fails with a carriage return error | Review the script line endings in your editor. Git attributes specify LF for the scripts mounted into Linux. |

For a failed checkpoint, share the service status, failing command, and relevant log lines with secrets redacted.
