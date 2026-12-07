# Native FastAPI development on Windows

Use Python 3.11 and the existing AnchorKB PostgreSQL service on `127.0.0.1:5432`. The API uses the restricted runtime role and reads settings from the repository's ignored `.env`. Process environment variables override file settings. The health routes check connectivity and pgvector. See the [database runbook](LOCAL_DATABASE.md) and the [schema migration runbook](LOCAL_MIGRATIONS.md) for database setup.

## Set up the project environment

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
py -3.11 --version
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) { py -3.11 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --require-hashes --only-binary=:all: -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
```

This installs the locked runtime and development wheels into the ignored environment on D:. For runtime-only installation use `backend\requirements.txt`. Invoking the environment's Python directly avoids changing PowerShell's execution policy.

## Start the API and check the contract

```powershell
docker compose ps db
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

Expect the database to be healthy and Uvicorn to report startup on port 8000. Open [Swagger UI](http://127.0.0.1:8000/docs) and try both health operations. The Swagger UI page uses CDN-hosted assets by default. The [raw OpenAPI contract](http://127.0.0.1:8000/openapi.json) is served locally. Run these probes in a second PowerShell window.

```powershell
curl.exe -i http://127.0.0.1:8000/api/v1/health/live
curl.exe -i http://127.0.0.1:8000/api/v1/health/ready
```

Liveness should return HTTP 200 with `{"status":"ok"}`. Readiness returns the same success when the API can authenticate and query the installed `vector` extension. It returns HTTP 503 with `{"status":"unavailable"}` when the database or extension is unavailable. Both probes report a request ID header and disable caching. Storage and model checks belong to their feature and release profiles. Development uses `http://localhost:5173` as the explicit CORS origin and the planned Vite proxy forwards `/api`. Production disables CORS and interactive docs for same-origin deployment.

## Run the checks

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m ruff format --check .
..\.venv\Scripts\python.exe -m pytest -m "not live_db and not migration_db"
..\.venv\Scripts\python.exe -m pytest -m live_db
..\.venv\Scripts\python.exe export_openapi.py
```

The offline suite includes an unreachable loopback port to exercise the real driver failure path. The live suite uses read-only queries against the existing database. The export writes `docs/openapi.json` without connecting to PostgreSQL. For lock maintenance, compile both requirement inputs from the repository root with `uv pip compile --universal --python-version 3.11 --generate-hashes` and their respective `--output-file` paths.

## Enable local authentication

P2.1 publishes the E01–E04 contracts in Swagger and OpenAPI. To enable them for local use, set a stable, independently generated CSRF key in your environment or ignored root `.env`. Keep the existing database credentials. For a PowerShell session with a temporary auth key, run these commands from the repository root before starting Uvicorn in the same terminal:

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
$env:ANCHORKB_CSRF_SECRET = (& .\.venv\Scripts\python.exe -c 'import secrets; print(secrets.token_hex(32))').Trim()
$env:ANCHORKB_PUBLIC_ORIGIN = 'http://localhost:5173'
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

The temporary key remains in that process environment. Use the same key across restarts if local sessions should remain valid. Changing it invalidates sessions derived under the old key. When the key is absent or the generated dotenv field is exactly empty, auth requests return 503 and the health routes remain available. A non-empty value must contain exactly 64 hexadecimal characters. Whitespace-only keys fail validation.

Send auth requests through the same-origin development proxy at `http://localhost:5173/api/v1/auth`. Use the exact configured Origin on registration, login, and logout. Registration returns 201 without a cookie. Login returns 200 and the host-only `anchorkb_session` cookie. A client should send that cookie on `GET /auth/me` and keep the returned CSRF token in memory. Logout also requires `X-CSRF-Token` and returns 204. In HTTPS production use an HTTPS public origin and a Secure cookie. Registration is disabled by default there. Keep reverse-proxy IP trust explicit if a deployment later enables forwarded headers.

To verify auth with synthetic users in a disposable migrated database, run `..\.venv\Scripts\python.exe -m pytest tests/test_auth.py -q` from the backend directory. The tests provision and remove their database using the existing local container. Return only status codes and request IDs when troubleshooting. A 403 on a write can indicate an Origin or CSRF mismatch, and 429 includes the retry delay in seconds.

## Workspace API

Use the same-origin development proxy and the session cookie issued by login. Read the CSRF token from login or `GET /api/v1/auth/me`. On writes send the exact configured Origin and the token in `X-CSRF-Token`. Keep the token and cookie out of shared command output.

| Request | Result |
| --- | --- |
| `GET /api/v1/workspaces?offset=0&limit=25` | 200 with the caller's workspaces, their membership roles, and a membership-scoped total. |
| `POST /api/v1/workspaces` with `{"name":"Northstar"}` | 201 with the new workspace and the caller's `admin` role. |
| `PATCH /api/v1/workspaces/{workspace_id}` with `{"name":"Northstar Research"}` | 200 for a workspace admin. Rename and audit commit together. |

Missing or invalid sessions return 401. A non-member receives 404 for a targeted workspace. A member with insufficient role receives 403. Names are trimmed and must contain 2–100 characters. For disposable API, transaction and isolation tests, run `..\.venv\Scripts\python.exe -m pytest tests/test_workspaces.py -q` from the backend directory.

### Workspace membership API

Use `/api/v1/workspaces/{workspace_id}/members` with the workspace ID returned by the workspace API. All four routes require the workspace's admin role. Writes use the same Origin and CSRF rules as workspace creation and renaming.

| Request relative to the members path | Result |
| --- | --- |
| `GET ?offset=0&limit=25` | 200 with the scoped member list and total. The maximum page size is 100. Order is membership creation time descending, then user UUID ascending. |
| `POST` with `{"email":"analyst@northstar.example","role":"member"}` | 201 for an existing registered account. Email is normalized as in registration. An absent account gives 404 and duplicate enrollment gives 409. |
| `PATCH /{user_id}` with `{"role":"manager"}` | 200 with the updated membership. Demoting the last admin gives 409. |
| `DELETE /{user_id}` | Empty 204. Removing the last admin gives 409. The removed user's conversations in this workspace are deleted with the membership. |

Roles are `admin`, `manager`, and `member`. Each membership response exposes the user's ID, normalized email, role and membership creation time. A 404 can also mean the workspace or target membership is outside the caller's scope. A 403 can indicate an insufficient role or invalid Origin or CSRF on a write. Each successful mutation writes an audit event in the same transaction. The removed account retains its session and its other workspace memberships.

Run the membership tests from the backend directory. They create, migrate and dispose of a separate PostgreSQL database on the existing loopback container.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m pytest -q -ra --tb=short tests/test_memberships.py
```

### Knowledge-base API

Use `/api/v1/workspaces/{workspace_id}/kbs` with the session cookie from login. Send the configured Origin and `X-CSRF-Token` on writes. Any workspace member can list knowledge bases. Admins and managers can write.

| Request relative to the knowledge-base path | Result |
| --- | --- |
| `GET ?offset=0&limit=25` | 200 with workspace-scoped rows and total. The maximum page size is 100. Order is creation time descending, then UUID ascending. |
| `POST` with `{"name":"Runbooks"}` | 201 with the new knowledge base. A case-insensitive duplicate in the same workspace returns 409. |
| `PATCH /{kb_id}` with `{"name":"Platform runbooks"}` | 200 with the same UUID and updated name. A conflicting name returns 409. |
| `DELETE /{kb_id}` | Empty 204 for an empty knowledge base. A document in any state prevents deletion and returns 409. |

Names are trimmed and must contain 2–100 characters. A member without write permission receives 403. An absent or foreign workspace or knowledge-base UUID receives 404. Keep only status codes and request IDs in shared troubleshooting output.

Run the knowledge-base tests in the native environment using a disposable PostgreSQL database. The focused suite includes two transactions racing a KB delete against a document metadata insert.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\backend'
..\.venv\Scripts\python.exe -m pytest -q -ra --tb=short tests/test_knowledge_bases.py
```

## Verify Node for the frontend

Install the Windows x64 MSI for Node.js 24.23.0 LTS, with npm and PATH integration enabled. Leave the optional native build tools unchecked. Open a fresh PowerShell after installation and confirm the expected versions. [Official Node.js release](https://nodejs.org/en/blog/release/v24.23.0)

```powershell
node --version
npm.cmd --version
```

Expect Node `v24.23.0`. On the verified workstation, `npm.cmd` reports `11.1.0` because the Windows launcher selects the npm CLI under the user prefix. The Node installer also provides npm `11.21.3`. Both support Node 24.23.0. Use these read-only commands to inspect PowerShell resolution and query the bundled CLI directly.

```powershell
Get-Command node,npm.cmd -All
& 'C:\Program Files\nodejs\node.exe' 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' --version
```

The frontend lockfile uses the bundled npm CLI. Use the exact commands in the [frontend runbook](LOCAL_FRONTEND.md). FastAPI commands use Python independently of npm.

## Troubleshoot

| Symptom | Check |
| --- | --- |
| Startup rejects settings | Check that the original repository `.env` exists and that the runtime password field has a value. Review only setting names and error types. |
| Liveness works and readiness returns 503 | Run `docker compose ps db` from the repository root. Check the configured host, port and runtime login. Use the request ID to correlate the sanitized warning. |
| Browser rejects a cross-origin call | Use the exact development origin `http://localhost:5173` or route through the Vite proxy when available. |
| Port 8000 is busy | Run `Get-NetTCPConnection -State Listen -LocalPort 8000` to identify the listener. |

Share only sanitized status codes, command errors and request IDs. Stop the API with **Ctrl+C** in its PowerShell window.
