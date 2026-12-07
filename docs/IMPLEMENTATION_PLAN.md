# AnchorKB implementation plan

## Phase 1 — Repository, tooling, database foundations, and migrations

All tasks in this phase are MVP prerequisites. Estimates describe implementation and local verification effort. TSK IDs refer to the [authoritative blueprint](MASTER_BLUEPRINT.md) and its incorporated baseline. Complete each checkpoint before starting the next one.

| Task | Priority and estimate | Dependencies | Planned files and outcome | Acceptance and verification |
| --- | --- | --- | --- | --- |
| P1.1 — Establish the repository baseline (TSK00), verified | P0, 30–60 min | Repository inspection and approval of the specification amendments | `.gitignore`, `README.md`, `AGENTS.md`, approved blueprint amendments, original PDF, and project records. First commit on `main`. | Check ignore rules, review candidates and the staged diff, and verify the root commit and its remote ref. See the evidence for `1cdd235`. |
| P1.2 — Verify database infrastructure (TSK00), verified and merged | P0, 1–2 h | Verified P1.1 root commit and project owner approval to proceed | `compose.yaml`, `.env.example`, `.gitattributes`, `scripts/db/`, and the [local database runbook](LOCAL_DATABASE.md). PostgreSQL 17 and pgvector 0.8.7, loopback host port `5432`, named volume and separate bootstrap, migration and runtime privileges. | Validate Compose configuration and line endings. Start only the database and confirm the image, port binding, limits, health, server and extension versions, privileges, SQL, cosine distance, FTS matching and ranking, persistence and fixture cleanup. Confirm Git exclusions and native PostgreSQL availability on `5433`. Use a dedicated database for later application tests. [Live verification](TEST_REPORT.md) |
| P1.3 — Establish native tooling and FastAPI health contracts (TSK00–TSK01), verified and merged | P0, 2–4 h | Confirmed P1.2 Git checkpoint and project owner approval | `backend/app/`, `backend/tests/`, Python dependency inputs and locks, `docs/openapi.json`, and the [native backend runbook](LOCAL_BACKEND.md). Configure the Windows Python environment and verify the supported Node/npm baseline. | Run backend lint, formatting and Pytest in the Windows project virtual environment, smoke the native health routes and Swagger, and verify the workstation's Python and Node/npm tooling. [Acceptance evidence](TEST_REPORT.md) |
| P1.4 — Implement the initial migration (TSK02), complete | P0, 3–5 h | Verified P1.3 merge, verified PostgreSQL profile and project owner approval | `backend/alembic.ini`, `backend/migrations/`, schema models and integration tests. Implement all 14 tables in blueprint §8, with composite workspace foreign keys, checks, unique and lookup indexes, `vector(384)`, and generated English FTS with a GIN index. | Exercise a fresh upgrade, repeat upgrade, downgrade and re-upgrade in a disposable database. Test constraint rejection, pgvector and FTS operations, migration versus runtime privileges, and backend regressions. Verified and merged through PR #3. [Acceptance evidence](TEST_REPORT.md) |
| P1.5 — Frontend scaffold, clean checkout and CI (TSK00–TSK01), complete | P1, 3–5 h | Verified P1.4 merge and project owner approval | React, Vite, TypeScript and Tailwind shell, npm lockfile, health UI, Vite API proxy, local CI and a guarded GitHub Actions workflow. | Windows and hosted Ubuntu checks passed, including locked installs, browser health and CORS on Windows, backend and migration tests, frontend checks and build. The approved development migration was applied and verified. PR #4 merged at `86b4206`. [Acceptance evidence](TEST_REPORT.md) |

The frontend scaffold moved from P1.3 to P1.5 after the native FastAPI checkpoint. Locked installs passed in an isolated Windows source directory and on the hosted Ubuntu 24.04 runner. [Hosted run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

The Windows workstation runs Python 3.11.9 and Node 24.23.0 LTS. The frontend lockfile uses Vite 7.3.8 and the bundled npm 11.21.3 CLI directly. The user-scoped npm 11.1.0 installation remains available. [Frontend and CI runbook](LOCAL_FRONTEND.md) · [Vite 7 Node requirements](https://vite.dev/blog/announcing-vite7)

## Phase 2 — Authentication and Workspace Management

All tasks are MVP scope and cover TSK03–TSK04 and requirements R01–R04 and R17. Merge the Phase 1 closeout and obtain explicit approval for P2.1 before implementation. Follow the listed dependency order and verify each checkpoint before opening the next feature branch.

Reuse the Windows-native FastAPI and React processes, the existing PostgreSQL 17 Compose service, and the restricted runtime role. Revision `001_initial` already provides the required tables and indexes. Validate them in disposable PostgreSQL databases and add a forward migration only if a concrete schema gap emerges. Keep dependencies local and pinned. Use the shared local CI command and the existing public-only manual workflow where approved. Phase 2 introduces no hosted services, email delivery or additional containers.

All API paths below are relative to `/api/v1`, and `W` means `/workspaces/{workspace_id}`. Use the §9 success, pagination and safe error envelopes with request IDs. Successful deletes return an empty 204 response. List defaults are offset 0 and limit 25, with a maximum limit of 100 and stable `created_at DESC, id` order using `user_id` for memberships. Use UUID identifiers, UTC timestamps, and strict input schemas. Return 401 without a valid session, 404 for foreign or missing tenant resources, and 403 when a known workspace member lacks permission.

### P2.1 — Registration and sessions

Complete. PR #6 merged the authentication implementation and PR #7 merged the CSRF settings correction. The native smoke used a disposable PostgreSQL database. Hosted run #3 at `ac72152` passed with the fresh dotenv and the full backend and frontend suites. [Backend runbook](LOCAL_BACKEND.md#enable-local-authentication) · [Test report](TEST_REPORT.md)

- **Scope and prerequisites.** TSK03, R01, P0, 8–12 h. Start after the closeout merge and explicit approval. Extend the API factory, security settings, auth service and router, backend tests, and OpenAPI snapshot. Reuse the SQLAlchemy engine and error handlers.
- **Database.** Use `users` for unique normalized email and Argon2id hashes, and `sessions` for the token digest, CSRF digest and expiration. Reuse the session expiry index. Register with a conflict-safe insert and revoke the current session on logout.
- **API.** E01 `POST /auth/register` accepts email and password, returns 201 `UserPublic` and returns 409 for a duplicate normalized email. E02 `POST /auth/login` takes the same fields and returns 200 `AuthResult` and a session cookie, or a generic 401. E03 `GET /auth/me` returns 200 `AuthResult`. E04 `POST /auth/logout` returns 204 and clears the cookie. `UserPublic` exposes only ID, email and creation time. `AuthResult` contains the public user and CSRF token.
- **Frontend.** Export the typed OpenAPI contract and exercise it with API fixtures. P2.5 wires the registration, sign-in and session restoration screens after backend authorization is established.
- **Security.** Accept 12–128 character passwords. Pin Argon2id and benchmark at or above 19 MiB, two iterations and parallelism one on the Windows laptop. Use per-password salts, rehash on login when parameters change, and bound concurrency. Generate 32 random bytes for a new login token, persist only its SHA-256 digest, and expire it after 24 hours. Use HttpOnly and SameSite=Lax, with Secure required outside loopback HTTP development or tests. Check the exact configured Origin on register and login. Require Origin and a session-bound HMAC CSRF token for authenticated mutations, including logout, and compare in constant time. Keep the HMAC key independent of database credentials. Rate-limit public auth at five requests per minute per trusted client IP, with 429 and Retry-After. Exclude secrets from logs and JSON.
- **Tests and acceptance.** T01 and T02 cover case-normalized duplicates, wrong credentials, expiry, revoked cookie replay, cookie attributes, CSRF, foreign or missing Origin and generic errors. Also verify registration creates no session, fresh login issues a new token, digest only is persisted, rehash works, rate-limit buckets behave as specified, and auth responses contain no raw session token. The health contracts and disposable migration tests still pass. [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- **Git checkpoint.** `feat/auth-sessions` · `feat(auth): add registration and database-backed sessions`.

### P2.2 — Workspace creation and authorization scope

Complete. E05–E07 passed local and hosted acceptance. PR #8 merged the implementation at `759e624`, and hosted run #4 passed in 1 minute 14 seconds. [Acceptance evidence](TEST_REPORT.md) · [Hosted run #4](https://github.com/shivangi1713/AnchorKB/actions/runs/47662183159)

- **Scope and prerequisites.** TSK03–TSK04, R02 and R17, P0, 5–8 h. Depends on P2.1. Add workspace scope dependencies, repository, service, router, tests and OpenAPI changes.
- **Database.** Use `workspaces`, `memberships` and `audit_logs`. Create the workspace and first admin membership in one transaction. Scope reads through membership and record successful workspace updates atomically.
- **API.** E05 `GET /workspaces` returns 200 paginated workspaces for the session user. E06 `POST /workspaces` accepts a name and returns 201. E07 `PATCH W` accepts a name and returns 200 for admins. Workspace responses include ID, name, the caller's role and creation time.
- **Frontend.** Define the list, create, rename and workspace picker states for P2.5. The UI will derive permissions from the returned role.
- **Security.** Validate the 2–100 character name. Resolve scope using the authenticated user and workspace UUID before any tenant resource lookup. Recheck scope in write transactions. Apply Origin, CSRF and the default authenticated rate limit of 60 requests per minute per user. Audit IDs, action and outcome without sensitive payloads.
- **Tests and acceptance.** Verify atomic creation and rollback on membership failure, empty and paginated lists, a caller seeing only their workspaces, admin rename, audit writes, 403 for insufficient role, 404 for a foreign workspace, and session or CSRF rejection. Cover the applicable T02 and T25 cases with two workspaces.
- **Git checkpoint.** `feat/workspace-scope` · `feat(workspaces): add workspace creation and authorization scope`.

### P2.3 — Membership administration

E08–E11 passed local acceptance on `feat/workspace-memberships` using revision `001_initial`. The existing membership key, role constraint, normalized unique email, audit table and workspace-owner conversation index with dependent-row cascades support the feature. The milestone uses the existing dependencies and local infrastructure. Git checkpoint and hosted verification are pending. [Verification evidence](TEST_REPORT.md)

- **Scope and prerequisites.** TSK04, R02–R03 and R17, P0, 6–9 h. Depends on P2.2. Extend the workspace service and router with member administration, transaction and concurrency tests, and OpenAPI changes.
- **Database.** Use `users`, `memberships`, `workspaces`, `audit_logs` and `conversations`. For each mutation use the workspace-first protocol from ADR-008, recheck the actor’s current role after acquiring the lock, then inspect the target membership and check for a remaining admin before demoting or removing an admin. Commit the membership change and successful, sanitized audit event together. On removal, delete only conversations matching both the workspace and target owner in the same transaction, using existing cascades for messages, citations and feedback. Roll back the membership and conversation changes if audit insertion fails.
- **API.** E08 `GET W/members` returns 200 paginated members. E09 `POST W/members` accepts email and role and returns 201, 404 for an absent registered account, or 409 for an existing membership. E10 `PATCH W/members/{user_id}` accepts a role and returns 200, or 409 if the workspace would lose its last admin. E11 `DELETE W/members/{user_id}` returns 204, with the same last-admin conflict rule. All four routes require admin access. Membership responses include user ID, email, role and creation time.
- **Frontend.** Define the admin member list, add-by-email, role editor, remove confirmation and last-admin feedback for P2.5.
- **Security.** Check admin authority before account lookup. Use the same email normalization as registration, and keep account lookup inside the authorized enrollment route. Scope target lookups by both IDs and member rows and totals to the same workspace and authorized view. Preserve unrelated workspace access and sessions on removal. Apply the existing session guard to all four routes and Origin and CSRF checks to mutations. Audit the workspace ID, actor ID, target user ID, action and outcome.
- **Tests and acceptance.** On disposable PostgreSQL, cover T02, T03, T04 and the membership portion of T25. Verify pagination with tied timestamps, each role, concurrent duplicate enrollment, self-demotion and self-removal with and without a second admin, simultaneous admin demotion or removal, actor authorization after waiting for the workspace lock, and 401/403/404 boundaries using two workspaces. Verify successful audit writes and rollback on audit failure, including restoration of removed conversations and their dependent rows. A removed account loses access to the affected workspace and retains access elsewhere. Run local CI and verify the OpenAPI snapshot and native HTTP behavior.
- **Git checkpoint.** `feat/workspace-memberships` · `feat(workspaces): add membership administration and last-admin protection`.

### P2.4 — Knowledge-base management

- **Scope and prerequisites.** TSK04, R04 and R17, P0, 4–6 h. Depends on P2.2's workspace scope. Verify and merge after P2.3. Add the knowledge-base repository, service and router, API tests, and OpenAPI changes.
- **Database.** Use `knowledge_bases` and the existing case-insensitive unique index per workspace. Use the composite `documents` foreign key and a scoped emptiness check to protect a populated knowledge base. Handle integrity conflicts at the transaction boundary.
- **API.** E12 `GET W/kbs` returns 200 paginated knowledge bases for any member. E13 `POST W/kbs` and E14 `PATCH W/kbs/{kb_id}` accept a name and return 201 and 200 respectively, with 409 for a case-insensitive duplicate. E15 `DELETE W/kbs/{kb_id}` returns 204 for an empty knowledge base and 409 when it contains documents. E13–E15 require manager or admin. Responses include ID, workspace ID, name and creation time.
- **Frontend.** Define knowledge-base list, create, rename and empty-delete flows for P2.5. Hide member write controls and explain duplicate and nonempty conflicts.
- **Security.** Apply scoped lookups and mutation rechecks, the shared Origin and CSRF controls, and the existing 2–100 character DB name rule. Deliberately seed document metadata only in disposable tests for nonempty-delete coverage.
- **Tests and acceptance.** T05 and applicable T25 cases cover case-insensitive duplicates within a workspace, the same name across workspaces, nonempty deletion, member read-only access, manager/admin writes, and foreign knowledge-base IDs. Verify that conflicts preserve existing rows.
- **Git checkpoint.** `feat/knowledge-bases` · `feat(kb): add workspace-scoped management`.

### P2.5 — Browser integration and Phase 2 acceptance

- **Scope and prerequisites.** TSK03–TSK04 integration, P0, 10–15 h. Integrate verified P2.1–P2.4 contracts into the React shell. Add feature pages, generated API types and browser fixtures, and update the shared CI entry point for the applicable checks.
- **Database.** Use the same disposable schema and synthetic users with two workspaces and different roles. Keep browser operations on the API and preserve the existing health dashboard.
- **API.** Consume E01–E15 through the same-origin proxy. Use `/auth/me` to restore auth and the in-memory CSRF token. Generate TypeScript contracts from the committed OpenAPI snapshot and verify drift in CI.
- **Frontend.** Deliver accessible registration and login at `/register` and `/login`, selection at `/workspaces`, and workspace summary, settings and knowledge-base screens under `/w/:w`. Provide logout and loading, empty, validation and error states. Use the blueprint's routing and query-cache architecture. Key tenant queries by user and workspace, abort pending requests on scope changes, and clear scoped cache on switch or logout. Pin browser and frontend tooling as introduced.
- **Security.** Keep session credentials out of JavaScript storage. Send cookies same-origin and the CSRF token only with authenticated mutations. Treat frontend role gates as presentation and rely on server authorization. Handle 401, 403, 404, 409, 429 and 503 without leaking another workspace's data or stale cached responses.
- **Tests and acceptance.** Add Vitest coverage for auth responses, form errors, cache isolation and role-aware controls. Use Playwright for sign-in, restore, logout, manager/admin/member journeys, switching, and tenant URL tampering. Verify keyboard operation, focus, labels and status announcements. Run the full backend and frontend suite, a native Windows browser smoke, and record results for T01–T05 and the P2 slice of T25. Cross-tenant tests for later endpoints remain with those milestones.
- **Git checkpoint.** `feat/phase-2-user-journey` · `feat(frontend): integrate auth and workspace management`.

Document the demo account policy and the current limits on email verification, password recovery and invitation delivery. Use the Phase 2 tenant-isolation matrix as the starting point for tests on each later router.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `backend/app/` | FastAPI application, settings, database interfaces, and later domain modules and worker entry point |
| `backend/migrations/`, `backend/tests/` | Alembic schema history and isolated backend tests |
| `frontend/src/` | React web application, typed API client, and feature modules |
| `scripts/db/`, `compose.yaml`, `.env.example` | Database initialization and reproducible local configuration |
| `docs/` | Specifications, decisions, checkpoints, OpenAPI and verification evidence |
| `.github/workflows/` | CI workflow definitions |
| `tests/e2e/`, `evaluation/`, `deploy/` | Playwright flows, reproducible retrieval evaluation and release packaging in later phases |
