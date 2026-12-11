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

## Verify registration and sign-in

Configure the backend's local CSRF key and exact public origin as described in the [backend runbook](LOCAL_BACKEND.md). The standard Vite origin is `http://localhost:5173`. Using `127.0.0.1` in the browser or changing the port changes the origin. Backend registration is enabled by default in development and disabled by default in production. Use synthetic accounts and a disposable migrated PostgreSQL database for browser acceptance. Serve production authentication over HTTPS with `ANCHORKB_PUBLIC_ORIGIN` set to the exact external origin.

1. Open [Create an account](http://localhost:5173/register). Use a synthetic email address and a password of 12–128 characters. Successful registration takes you to sign-in. An existing email shows a field error. The password field clears when the request is submitted.
2. Open [Your account](http://localhost:5173/account) while signed out. It redirects to sign-in. Sign in, reload the account page, and check that the account returns after the session check. The account page shows the current user's email and creation date.
3. Choose **Sign out**. Private content disappears immediately. Confirmed sign-out returns to sign-in. If sign-out cannot be confirmed, keep the page open and use **Retry sign-out**. A full reload checks the actual server session through E03. An unavailable API shows a session-check error and a retry action.
4. On both forms, use Tab and Enter to submit, verify focus moves to the first invalid field, and check the layout at 320, 390 and 1280 px. When inspecting DevTools, keep credential values, request bodies, CSRF responses and cookie values out of screenshots and shared logs.

The browser manages the HttpOnly session cookie. The app keeps the CSRF value in memory and clears user-scoped query data and pending private reads on sign-out or an identity change. FastAPI remains responsible for authentication, authorization, Origin and CSRF checks.

## Verify workspace management

Use the database, API and Vite setup above. For acceptance use synthetic accounts and a migrated disposable database. A normal sign-in opens [Your workspaces](http://localhost:5173/workspaces). A recognized protected address can be restored after sign-in. AnchorKB checks current membership again before displaying a workspace deep link.

1. Create an account and sign in. Expect **No workspaces yet**. Enter a name with 2–100 characters after trimming, then select **Create workspace**. The new workspace opens with the administrator role returned by the server.
2. Open **Workspaces** to view the membership-scoped list. At more than 25 memberships, use **Next** and **Previous**. Reload a later page and verify that its URL offset persists. In a workspace, use **Switch workspace** to choose and open another workspace. Escape closes the picker and returns focus to its button.
3. As an administrator, open **Settings**, change the name and choose **Save name**. Verify that the name updates in the heading, picker and dashboard. Managers and members can view the summary. A direct link to settings displays access denial for these roles.
4. Verify a direct link beyond the first membership page, an unavailable workspace, session expiry, and **Sign out**. Test keyboard navigation and long workspace names at 320, 390 and 1280 px.

If a write cannot be confirmed, use **Refresh workspace data** before deciding whether to submit again. Creation has no idempotency key and workspace names can repeat. A write may finish while another workspace is open. The new workspace remains isolated, and returning to the original workspace checks its current state.

## Verify membership administration

Use the native Vite and FastAPI setup above with a migrated disposable database and synthetic accounts. Choose a workspace you administer and open **Settings → Members**.

1. Verify the member order and total. With more than 25 members, use **Next members**, then reload and check that the URL preserves the page. Check a long email address at 320, 390 and 1280 px.
2. Enter the email of a registered account, select a role, and choose **Add member**. An absent registered account and a duplicate membership have separate messages. Enrollment uses the account already in the database.
3. Choose a different role next to a member, select **Change role**, and confirm. Test Escape and focus restoration before confirming. Choose **Remove** to review the workspace conversation deletion notice. The server rejects changes that would remove the last administrator.
4. Use separate synthetic accounts to verify manager and member settings denial, admin self-demotion, and self-removal. After self-removal, the workspace picker remains available under the same signed-in account. If a write times out, use **Refresh members** to check what committed before attempting another change.

## Verify knowledge-base management

Use a migrated disposable database and synthetic accounts. Open a workspace and select **Knowledge bases**. A verified member can view the name and creation date of each KB. Administrators and managers also see the create, rename and delete controls.

1. Verify the order and total. With more than 25 KBs, use **Next** and **Previous**, then reload a later page to confirm the URL restores it.
2. Create a knowledge base with a trimmed name of 2–100 characters. Submit the same name using different letter case to verify the conflict message. Rename the original and confirm that its name changes in the list.
3. Open **Delete**, check that the dialog identifies the KB, and use Escape to return focus to the trigger. Confirm deletion of an empty KB. For a KB with a synthetic document in the disposable database, verify the conflict message and the retained row.
4. Check member read-only access, the loss of controls after demotion, and the unavailable-workspace view after membership removal. Verify keyboard interaction and a long name at 320, 390 and 1280 px. After an uncertain write, use **Refresh knowledge bases** before submitting again.

## Run the local CI equivalent

With the database container healthy and the locked backend dependencies installed:

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
.\.venv\Scripts\python.exe scripts\verify.py
```

The script checks Python dependencies, Ruff lint and formatting, OpenAPI snapshot parity and Pytest. It then uses the bundled npm CLI for a fresh locked frontend install, API type drift check, lint, type check, Vitest and production build. Migration tests create and clean up disposable databases on the running PostgreSQL container. The live backend test queries the selected database without writing data. Run native browser acceptance and the full CI suite sequentially on the 8 GB workstation. Before starting the suite, close the browser fixture and stop its temporary API and Vite processes.

## Generate and check API types

Use the agreed npm binary from the frontend directory. If an approved backend contract changes, refresh `docs/openapi.json` with the backend exporter before regenerating and reviewing the TypeScript declarations.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB\frontend'
$node = 'C:\Program Files\nodejs\node.exe'
$npm = 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js'
& $node $npm run api:generate
& $node $npm run api:check
```

The generator writes `src/api/schema.d.ts`. The check exits nonzero on drift and runs through `scripts/verify.py` locally and in hosted CI. The typed client in `src/api/client.ts` supports E01–E15. The frontend uses the health probes and E01–E04 for the authentication pages.

The frontend build writes `frontend/dist`. For a local browser check, run `& $node $npm run preview` in the frontend directory, then open [the preview](http://localhost:4173/). For a deployed build, serve static files with an SPA fallback for UI routes and proxy `/api/` to FastAPI on the same origin.

To repeat from a clean source tree after the feature has a commit, export that exact commit into a separate empty folder with `git archive`, create a new `.venv`, and install the locked development requirements. Use an isolated database with pgvector and the project role grants for live verification. Never copy working-tree dependency or build directories into the clean source tree.

## Run integrated browser acceptance

P2.5.6 uses the locked Playwright runner on standard public Ubuntu. It starts loopback API and Vite processes, migrates an isolated PostgreSQL database and cleans up the test data. Native Edge covers targeted manual accessibility checks when Windows has sufficient available memory. [Hosted commands, acceptance matrix and manual checks](BROWSER_VERIFICATION.md)

## Hosted workflow and cost checks

The workflow uses `workflow_dispatch` and a single standard `ubuntu-24.04` job gated on public repository visibility. It uses no caches, artifact uploads, larger runners or external services beyond package and container registries. It generates its own PostgreSQL credentials on the ephemeral runner and disposes only of the runner's test database resources. Checkout receives read-only permissions and does not persist credentials. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

After separate owner approval, confirm the repository is public and Actions permits the workflow. For P2.5.6, choose the pushed `feat/phase-2-browser-verification` branch in **Actions → AnchorKB checks → Run workflow**. Use `main` for verified baseline checks. In a private repository, use local verification where resources permit. [Browser verification](BROWSER_VERIFICATION.md#run-automated-acceptance-on-github-actions) · [Manually running GitHub workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

## Troubleshoot

| Symptom | Check |
| --- | --- |
| npm engine mismatch | Invoke the bundled npm CLI as shown above and confirm both versions. |
| Vite port in use | Run `Get-NetTCPConnection -State Listen -LocalPort 5173` to identify the listener. |
| API liveness check failed | Confirm Uvicorn is running, then use `curl.exe -i http://localhost:5173/api/v1/health/live` to check the proxy. |
| Database readiness check failed | Run `docker compose ps db` from the root and check the FastAPI readiness log using its request ID. |
| Browser blocks a direct API request | Use the same-origin Vite proxy. For direct development probes, only `http://localhost:5173` is allowed. |
| Registration or sign-in is unavailable | Check the backend CSRF configuration, the exact public origin and whether registration is enabled. Restart the API after a configuration change. |
| Session check or sign-out cannot be confirmed | Check API liveness through Vite, then use the retry action on the page. Share the status code or request ID if you need help. |

Stop Vite and Uvicorn with **Ctrl+C** in their own terminals.
