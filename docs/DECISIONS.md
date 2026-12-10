# AnchorKB decision log

## ADR-001 — Local Windows development with a database container

The project owner approved this architecture and its specification amendments on 2026-12-02.

Run PostgreSQL 17 and pgvector as the only initial Compose service. Run the React/Vite/TypeScript/Tailwind frontend, FastAPI backend, single PostgreSQL-backed worker and inference natively on Windows. SQLAlchemy and Alembic manage persistence and migrations. Use Pytest, Vitest and Playwright where applicable, with Git and GitHub for version control. This topology limits container overhead on the 8 GB development machine. PostgreSQL in Docker provides a reproducible pgvector and full-text search environment for development and tests. Docker Desktop's personal and education use terms fit the stated portfolio use. [Docker Desktop license](https://docs.docker.com/subscription-billing/desktop-license), [pgvector upstream](https://github.com/pgvector/pgvector#docker)

The inspected native PostgreSQL service listens on `5433`. P1.2 verified `127.0.0.1:5432` as AnchorKB’s only host binding. Keep project database data in its own named volume. Docker Desktop's data disk is on `D:`. Use scoped PostgreSQL FTS, CPU all-MiniLM-L6-v2 embeddings, Reciprocal Rank Fusion, and portfolio MiniLM cross-encoder reranking.

## ADR-002 — Local generation and zero additional service cost

The project owner approved this architecture and its specification amendments on 2026-12-02.

Use a loopback-only Ollama adapter with cloud features disabled. Start benchmarking with `qwen2.5:1.5b`, CPU-first, one in-flight generation, and a bounded context and output budget. Test latency, memory, schema adherence, grounded citations, and abstention on synthetic data before selecting a final model or changing limits. A deterministic fake supports automated tests and an explicitly labeled extractive fallback may support outages. The release gate includes a successful real local generation smoke test. [Ollama local usage](https://docs.ollama.com/cloud), [Qwen2.5 1.5B model card](https://ollama.com/library/qwen2.5:1.5b)

## Approved specification amendments

| Original blueprint reference | Approved amendment |
| --- | --- |
| §4, §7–8, §12, §16, ADR10 | Replace hosted generation, retention and API-key assumptions with local Ollama configuration, structured outputs and server-side validation. Keep provider abstraction, authorized evidence, request deadlines, and usage telemetry. Verify token and context bounds with the actual model. |
| N08, §13–15, T29 | Require zero additional spend on service calls. Replace dollar reservations and reconciliation with local rate and concurrency limits, token counters, fixed deadlines, and tests for enforcement and refusal of nonlocal inference. Preserve the existing cost response field at zero for local execution unless an API amendment is approved. |
| §5.3, §12, §16 | Provide native PowerShell setup and Windows-compatible locks. Verify that the Windows parser isolation can enforce the existing network, privilege, memory, and deadline requirements before implementing document ingestion. |
| R18, §17, §22 and deployment diagram | Use local hosting as the required layout and retain portfolio HTTPS via a local certificate, private database access, encrypted backup and restore, deployment smoke checks and CI. Verify GitHub Actions stays within included usage with spending blocked before hosted CI is enabled. Treat public hosting as separately approved and optional. [Caddy HTTPS](https://caddyserver.com/docs/automatic-https#local-https), [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

The [authoritative blueprint](MASTER_BLUEPRINT.md) records these approved changes and their requirement, test and task references. The original PDF supplies the incorporated baseline.

## ADR-003 — Pinned local PostgreSQL image and role separation

Use pgvector's PostgreSQL 17 Bookworm image with extension version `0.8.7`. Pin the published OCI index digest in Compose so local startup and future Linux checks resolve the same image. Bind only `127.0.0.1:5432` and use a Compose-managed named data volume. The running native PostgreSQL instance on port `5433` is separate. Cap the container at 1 CPU and 512 MiB RAM for the 8 GB development machine. [pgvector Docker tags](https://github.com/pgvector/pgvector#docker)

The official PostgreSQL entrypoint runs one transaction on first initialization to install `vector` and grant scoped access to separate migration and runtime logins. Credentials are generated to the ignored `.env` and are required at startup. The runtime health probe checks authenticated access over TCP and extension availability. Verify privileges and persistence using a uniquely named synthetic fixture in the single project database. Application-level tests will have a dedicated database. Live verification confirmed authenticated access, restricted grants, persistence and continued availability of native PostgreSQL on port `5433`. [Local database runbook](LOCAL_DATABASE.md) · [Verification evidence](TEST_REPORT.md)

## ADR-004 — Native FastAPI foundation and health profiles

Use Python 3.11, FastAPI, Uvicorn, SQLAlchemy 2.0, Psycopg 3 binary wheels and Pydantic Settings. Separate runtime and test inputs and check in hash-locked dependencies. Use the P1.2 environment variables and restricted runtime role for the application. Hold one engine per API process with the baseline pool of five and overflow of two. The connection, pool and SQL timeouts limit time spent on unavailable dependencies. The health routes implement E34 and E35 with public status only. At this checkpoint readiness checks authenticated SQL and pgvector. Storage and local model readiness are release-profile checks when those dependencies are introduced.

Use the exact development origin `http://localhost:5173` and a Vite `/api` proxy once the frontend is scaffolded. Production uses same-origin routing without CORS and disables Swagger. The API generates request IDs and logs event codes without exception strings or access logs in the documented local command. [Native backend runbook](LOCAL_BACKEND.md)

Node 24.23.0 satisfies the Vite 7 runtime requirement. The Windows npm launcher delegates to user-installed npm 11.1.0 even when its own shim resolves from Program Files. Bundled npm 11.21.3 is available directly, and both versions declare Node 24 support. P1.5 will choose a reproducible npm invocation before generating the frontend lockfile. [Native backend runbook](LOCAL_BACKEND.md)

## ADR-005 — Initial schema and migration roles

Use Alembic 1.20.1 with SQLAlchemy 2.0.58 and pgvector's Python adapter 0.5.1. Keep Alembic in the tooling lock and the vector adapter in the runtime lock. Use separate settings and a short-lived connection for migration commands. The existing bootstrap role owns the database and pgvector extension. Alembic verifies the dedicated migrator and the extension before running. Runtime receives application CRUD through PostgreSQL's existing default grants. The initial revision revokes its access to `alembic_version`.

Use blueprint §8 as the baseline for `001_initial`. Apply the declared workspace name range to knowledge-base names as well. Give UUID-ID workspace tables the composite uniqueness described in §8.1, including feedback, audit logs and usage records. Use server-generated UUIDs except for deterministic chunk IDs. Keep the English GIN full-text index and `vector(384)` with exact cosine distance. ANN and optional RLS remain separate from this schema. Composite foreign keys enforce workspace consistency between related rows. Application queries will still need explicit authorization and workspace filters.

Verify rollback in databases created solely for migration tests. Require both the generated test name and a bootstrap-owned database comment before the revision executes a downgrade. Keep the pgvector extension through the rollback. [Schema migration runbook](LOCAL_MIGRATIONS.md)

## ADR-006 — Frontend health shell and zero-cost CI

Use same-origin health requests through the Vite loopback proxy. Derive database status from FastAPI readiness, distinguishing a reported dependency failure from an unavailable or invalid probe. Keep the original blueprint's React 19, Vite 7 and TypeScript 5.9 lines. Pin Vitest 4.1.12 because the original Vitest 3 line pulled dependencies with published advisories. Use npm 11.21.3 directly from the Node installation on Windows. [Frontend and CI runbook](LOCAL_FRONTEND.md) · [Vitest security advisory](https://github.com/advisories/GHSA-qxg6-89mg-rqv8)

Run the same backend and frontend checks locally and in the Actions workflow. The repository is public. Limit hosted CI to a manually dispatched job on the standard runner with a public-visibility check and read-only checkout access. Generate disposable credentials on the runner and omit caches and artifacts. Use local checks if the repository becomes private or hosted eligibility is unclear. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

The first manual run on the merged `main` commit `86b4206` passed on the standard Ubuntu 24.04 runner. GitHub reported zero uploaded artifacts and zero repository Actions caches at verification. Keep the public-repository condition and recheck eligibility before any future dispatch after a visibility or plan change. [Hosted run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

## ADR-007 — Local authentication, sessions and abuse controls

Implement E01–E04 using the existing users and sessions tables. Use Argon2id with 32 MiB, three iterations and one lane. Limit concurrent hashing to two operations per native API process. Normalize validated email addresses locally without DNS deliverability checks. Use the database unique constraint for concurrent duplicate registrations.

Use the host-only `anchorkb_session` cookie and store only token and CSRF digests. Give each successful login a new random token, revoke any replaced browser session, enforce an absolute 24-hour expiry, and prune expired rows daily while the service is active. Derive CSRF from an independent local key and require the configured Origin for auth writes. A new key invalidates sessions derived with the old key. Unconfigured auth returns 503. HTTPS requires the Secure cookie, and production registration defaults to disabled.

Use an in-memory, synchronized sliding window for the single API process. Share five requests per minute per client IP across register and login and apply 60 requests per minute per authenticated user. This limit resets with the process and uses the direct client IP in the native profile. Keep forwarded headers disabled unless a deployed proxy is explicitly trusted. [Backend runbook](LOCAL_BACKEND.md)

Treat an exactly empty optional CSRF setting as unconfigured. This lets the generated dotenv template start the health routes while authentication returns 503 until a separate key is supplied. Reject whitespace-only keys and other invalid non-empty values through the existing validation. Apply the normalization only to `csrf_secret` so required settings keep their existing validation.

## ADR-008 — Workspace authorization and lock ordering

Build workspace scope from the authenticated user ID and the workspace UUID in the membership table. Missing membership and missing workspace use the same 404 response. Known members who lack the required role receive 403. Workspace responses use no-store because they contain user-specific data.

Use one SQL statement over the same membership-filtered rows for pagination and its total. Order by creation timestamp descending and UUID ascending. Create the workspace and its first admin membership in one transaction. For a rename, acquire the workspace lock first and reread the caller's membership under a shared row lock before updating. Commit the name and audit event together. Membership mutations in the next milestone must follow the same workspace-first lock order. [PostgreSQL explicit locking](https://www.postgresql.org/docs/17/explicit-locking.html)

## ADR-009 — Membership administration and the last-admin invariant

E08 resolves the caller's role and reads the scoped count and page in one repeatable-read transaction. An in-flight list uses the authorization and rows from the same snapshot. A subsequent request sees the committed change. Lists expose only user ID, normalized email, membership role and membership creation time.

E09–E11 use read-committed transactions and the workspace-first lock from ADR-008. Recheck the caller's membership and admin role after acquiring the workspace lock. Lock the target membership before changing or removing it. Check for another admin before removing or demoting an admin. Serializing the check and write on the workspace row prevents two requests from removing the last remaining admin. A same-role update returns the current membership and records the requested update as a successful audit event. [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html)

Use the same email normalization as registration and the composite membership key to reject duplicate enrollment. Record `membership.add`, `membership.update_role`, or `membership.remove` with the actor, workspace, target user ID and success outcome in the write transaction. Removal deletes conversations by workspace and owner. Existing cascades remove their messages, citations and feedback. The account, sessions, shared documents and other workspaces remain accessible under their existing permissions. Use revision `001_initial` and the existing runtime grants.

## ADR-010 — Knowledge-base identity, names and deletion

E12 resolves membership, counts rows and reads the page in one repeatable-read transaction. The database's `kb_name` index governs case-insensitive uniqueness within each workspace. The API trims names before validating them, preserves their display case and keeps the UUID stable on rename. Translate only the known name-index and document-FK violations to 409 after the transaction rolls back.

E13–E15 use read-committed transactions. Acquire the workspace row lock, recheck admin or manager membership, then lock the target KB for rename or deletion. E15 checks for documents in every state after acquiring the target lock. The lock conflicts with the parent-key lock a document insert takes through the non-cascading composite foreign key. A committed insert prevents deletion, and a committed deletion prevents a subsequent insert from referencing that KB. [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS)

Future ingestion must acquire the workspace lock and recheck the actor before resolving and locking the scoped KB, then write document metadata, its job and its audit event in one short transaction. Keep file staging outside that transaction and clean up staged data on failure. Knowledge-base writes already commit atomically with audit rows tagged with the workspace, actor, KB UUID, action and outcome. This design uses revision `001_initial` and the existing dependency locks.

## ADR-011 — Frontend routing, API types and server-state scope

Use React Router's declarative browser mode with a shared layout for the overview, health and not-found pages. Keep the existing health probe and reuse it within the shell. Use Tailwind and system fonts for the blueprint tokens and keep the installed application runtime to the approved routing and query dependencies.

Generate type-only E01–E15 bindings from the committed OpenAPI snapshot with `openapi-typescript`. Check the generated file in the shared local and hosted verification script. The native fetch wrapper uses relative API paths, same-origin credentials, bounded deadlines, caller cancellation and safe error messages. It attaches CSRF only for authenticated writes and leaves Origin and the HttpOnly cookie to the browser.

Use TanStack Query with user and workspace key prefixes, bounded cache lifetimes and explicit retries. Generations for concurrent session or scope transitions will be owned by the feature that owns the state. On scope changes, cancel reads, remove the old workspace prefix, and discard late results and mutation callbacks if their captured identity changed. A cancelled browser request can leave a committed mutation on the server, so revalidate the original scope on return. The Phase 2 frontend roadmap specifies when to wire these transitions. [Query cancellation](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## ADR-012 — Browser session lifecycle and sign-out recovery

Use a single authentication controller per application instance. Keep CSRF in its in-memory closure and tie it to the current authenticated signal. On logout or identity change, invalidate the generation, cancel stale session and private reads, and remove the affected Query cache and mutation data. The public health interface stays available. Sign-in uses the internal return-target allowlist with `/account` as its fallback.

Serialize cookie-changing requests in each application instance. If a user cancels pending sign-in, wait for the browser's request to settle within the API client's timeout, then check E03 and revoke any session through E04. Browser cookie updates are independent of React state. Resolve uncertain sign-out through an explicit retry that uses E03 only to check session absence or obtain the current CSRF value for E04. Keep private UI hidden until recovery finishes. A page reload restores the session according to the server's E03 response. Recheck on window focus and apply private-request 401 callbacks only to their captured current signal. [Fetch cookie handling](https://fetch.spec.whatwg.org/#set-cookie-header)

## ADR-013 — Browser workspace scope and mutation synchronization

Use `/workspaces` as the authenticated landing page. Keep explicit return routes on the internal allowlist. A workspace URL goes through an E05 membership scan with batches of 100 before the scoped layout can render. The dashboard and switcher use membership pages of 25. Missing and foreign IDs share the same recovery screen. An interrupted scan offers a retry from the beginning.

Use the session controller's authenticated abort signal plus the query cancellation signal for reads. Removing a workspace screen drops its query prefix when its last observer leaves. Keep pending writes tied to their initial session and workspace. Completion from a departed form can refresh the original scope while the session is current. It cannot change the new view or navigate it. Backend authorization and the rename audit transaction remain authoritative.

## ADR-014 — Membership UI access lifecycle

Keep member data under the authenticated user and workspace member query prefix. Mount membership administration inside administrator settings and pause it while the workspace scope is being rechecked. Scope the duplicate-write guard to one authenticated generation and workspace. Recheck E05 after an authorization failure before telling an administrator that a target account or membership is missing.

A successful self-demotion or removal clears member pages and updates the original workspace scope immediately, including if the caller has switched workspaces. Refresh E05 before showing the summary after demotion. Self-removal returns an active settings view to the picker with its account session intact. The API keeps responsibility for role checks, last-admin protection and workspace conversation deletion.

## ADR-015 — Knowledge-base UI scope and conflict handling

Keep KB list pages under the authenticated user and workspace KB query prefix. The E05 gate supplies membership and role. E12 results must identify the same workspace. Scope the write guard to the authenticated generation and workspace. A late write can invalidate its original scope for the next read. It cannot patch rows or show feedback in a different view.

Use E13 and E14 conflicts for name uniqueness. E15 determines empty-only deletion using the existing transaction and row locks. Its conflict leaves the list row in place and explains that the KB contains documents. Revalidate E05 after 403 or 404 before restoring write controls or presenting target-specific recovery.

## ADR-016 — Disposable browser acceptance

Pin Playwright 1.65.2 and Axe for Playwright 4.14.1 as development dependencies. Install only Chromium Headless Shell revision 1255 and its platform helpers in an external cache. Use one worker, isolated browser contexts and a fresh disposable PostgreSQL database for each suite. Start the native services on dedicated loopback origins. Guard both the API and fixed-operation fixture helper with the disposable database name, marker, role and extension check. Fresh API lifecycles preserve the real authentication rate limits across scenarios.

The public-repository guard and manual dispatch continue on the existing standard Ubuntu runner. Run the browser stage after existing regressions and keep browser recordings disabled. Automated accessibility scans and manual keyboard and layout checks supply separate evidence. [Browser verification](BROWSER_VERIFICATION.md)

## ADR-017 — Hosted Phase 2 browser acceptance

Approved by the owner on 2026-12-09. The Windows workstation reported 7.75 GiB total and 0.25 GiB available against the approved 2 GiB launch threshold. Use the existing public-only GitHub Actions workflow on standard `ubuntu-24.04` for all eight Playwright tests and required Axe scans. Record Windows Playwright as resource-blocked. Keep the Windows audit, regression and service smoke evidence. Complete targeted manual accessibility checks with native Edge when memory permits. [Test report](TEST_REPORT.md#p256-revised-browser-acceptance) · [Standard runner eligibility](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job)

With separate owner approval for the provisional checkpoint and push, use `feat/phase-2-browser-verification` for the first browser run. The default branch already registers `ci.yml` for manual dispatch. Dispatching that workflow on the feature ref uses its workflow definition and commit. Keep `main` on the verified baseline until the acceptance evidence and merge approval are available. [GitHub workflow dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [Workflow version selection](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflows)

Retain one worker, deterministic request and readiness gates, isolation per batch and scoped cleanup. Use generated runner credentials and a Compose project scoped to the workflow run and attempt. Keep package and browser pins, the public visibility guard, and the existing policy against dependency caches and artifact uploads. Axe findings cover the rules and states scanned. [Browser verification](BROWSER_VERIFICATION.md)

Run #13 returned HTTP 429 at the delayed KB read after the mutation journey. Exercise the delayed read in the separately launched pagination case using the same authenticated administrator for that case. Keep the production rate limit and real cross-workspace request assertions. Before propagating a nonzero Playwright exit, verify that tracked batch processes exited and both the temporary directory and exact disposable database are absent. Report Axe findings by rule, application state and sanitized structural selector. [Hosted failure evidence](TEST_REPORT.md#p256-hosted-run-13)
