# Frontend and CI on Windows

The public overview is at `/` and the system health page is at `/health`. The health page calls the FastAPI liveness and readiness endpoints at `/api/v1/health/live` and `/api/v1/health/ready`. The database card reports the API's authenticated PostgreSQL and pgvector readiness result. Vite forwards the same-origin `/api/` requests to the loopback API. Keep the frontend origin at `http://localhost:5173` for development CORS.

## Install and start

Start the database and native API as described in the [backend runbook](LOCAL_BACKEND.md). Then open another PowerShell window and run:

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\frontend'
$node = 'C:\Program Files\nodejs\node.exe'
$npm = 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js'
& $node --version
& $node $npm --version
& $node $npm ci --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'Frontend locked install failed' }
& $node $npm run dev
```

Expect Node `v24.23.0`, npm `11.21.3`, and Vite's URL `http://localhost:5173/`. PowerShell's `npm.cmd` shim may delegate to user-installed npm 11.1.0. The direct CLI path uses the bundled version without changing PATH. The lockfile pins React 19.3.1, Vite 7.3.8, TypeScript 5.9.3, Tailwind 4.3.5, Vitest 4.1.12 and ESLint 10.16.0.

Open [the overview](http://localhost:5173/) and follow **View system health** or open [system health](http://localhost:5173/health) directly. With both dependencies available, expect two **Operational** cards and a last-checked timestamp. **Refresh status** runs both checks again. If the API returns its readiness 503, the database card shows **Unavailable**. If the API cannot provide a valid readiness response, the database is **Unverified**. Check keyboard access using Tab, then activate **Skip to content** with Enter. On narrow screens use **Open navigation** to reveal the links. An unknown URL offers **Back to overview**.

Keep Vite's default backend target of `http://127.0.0.1:8000` for normal development. For another loopback API port, copy the frontend's `.env.example` to `frontend/.env.local`, change `ANCHORKB_API_PROXY_TARGET`, and restart Vite. The target variable is read only by Vite's server configuration. Keep database settings in the separate, ignored repository-root `.env`; browser requests use relative URLs. For schema setup and revision checks, follow the [migration runbook](LOCAL_MIGRATIONS.md).

## Run the local CI equivalent

With the database container healthy and the locked backend dependencies installed:

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
.\.venv\Scripts\python.exe scripts\verify.py
```

The script checks Python dependencies, Ruff lint and formatting, OpenAPI snapshot parity and Pytest. It then uses the bundled npm CLI for a fresh locked frontend install, API type drift check, lint, type check, Vitest and production build. Migration tests create and clean up disposable databases on the running PostgreSQL container. The live backend test queries the selected database without writing data.

## Generate and check API types

Use the agreed npm binary from the frontend directory. If an approved backend contract changes, refresh `docs/openapi.json` with the backend exporter before regenerating and reviewing the TypeScript declarations.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\frontend'
$node = 'C:\Program Files\nodejs\node.exe'
$npm = 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js'
& $node $npm run api:generate
& $node $npm run api:check
```

The generator writes `src/api/schema.d.ts`. The check exits nonzero on drift and runs through `scripts/verify.py` locally and in hosted CI. The typed client in `src/api/client.ts` supports E01–E15. P2.5.1 connects only the existing health probes to the UI.

The frontend build writes `frontend/dist`. For a local browser check, run `& $node $npm run preview` in the frontend directory, then open [the preview](http://localhost:4173/). For a deployed build, serve static files with an SPA fallback for UI routes and proxy `/api/` to FastAPI on the same origin.

To repeat from a clean source tree after the feature has a commit, export that exact commit into a separate empty folder with `git archive`, create a new `.venv`, and install the locked development requirements. Use an isolated database with pgvector and the project role grants for live verification. Never copy working-tree dependency or build directories into the clean source tree.

## Hosted workflow and cost checks

The workflow uses `workflow_dispatch` and a single standard `ubuntu-24.04` job gated on public repository visibility. It uses no caches, artifact uploads, larger runners or external services beyond package and container registries. It generates its own PostgreSQL credentials on the ephemeral runner and disposes only of the runner's test database resources. Checkout receives read-only permissions and does not persist credentials. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

After merge and separate owner approval, confirm the repository is still public and Actions permits the workflow. In **Actions → AnchorKB checks → Run workflow**, select `main`. In a private repository, use local verification. Before ever changing that policy, confirm the account's included usage and a budget that blocks overage. [Manually running GitHub workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [GitHub spending controls](https://docs.github.com/en/billing/how-tos/set-up-budgets)

## Troubleshoot

| Symptom | Check |
| --- | --- |
| npm engine mismatch | Invoke the bundled npm CLI as shown above and confirm both versions. |
| Vite port in use | Run `Get-NetTCPConnection -State Listen -LocalPort 5173` to identify the listener. |
| API liveness check failed | Confirm Uvicorn is running, then use `curl.exe -i http://localhost:5173/api/v1/health/live` to check the proxy. |
| Database readiness check failed | Run `docker compose ps db` from the root and check the FastAPI readiness log using its request ID. |
| Browser blocks a direct API request | Use the same-origin Vite proxy. For direct development probes, only `http://localhost:5173` is allowed. |

Stop Vite and Uvicorn with **Ctrl+C** in their own terminals.
