# AnchorKB changelog

## Unreleased

- P2.5.6 adds an integrated Chromium and Axe verification path in the existing public-gated manual workflow. The test launcher uses isolated databases and loopback services for automated browser checks and targeted manual accessibility review. Verification is pending. [Browser verification](BROWSER_VERIFICATION.md)
- P2.5.5 adds workspace knowledge-base listing for members and create, rename and empty-only deletion for managers and administrators. [Frontend runbook](LOCAL_FRONTEND.md#verify-knowledge-base-management)
- P2.5.4 adds administrator-only membership listing, existing-account enrollment, role changes and removal to workspace settings. The UI refreshes permissions and clears privileged data when access changes. [Frontend runbook](LOCAL_FRONTEND.md#verify-membership-administration)
- P2.5.3 adds a paginated workspace dashboard, a membership-verified workspace switcher and admin-only rename settings. Sign-in opens the workspace dashboard by default. [Frontend runbook](LOCAL_FRONTEND.md#verify-workspace-management)
- P2.5.2 adds registration, sign-in, session restoration, and the protected account page. Sign-out clears private data immediately and offers recovery if server revocation cannot be confirmed. [Frontend runbook](LOCAL_FRONTEND.md#verify-registration-and-sign-in)
- P2.5.1 adds the public AnchorKB overview, shared responsive navigation, the system health route, E01–E15 TypeScript bindings, and an API contract drift check. [Frontend runbook](LOCAL_FRONTEND.md)
- P2.4 adds workspace-scoped knowledge-base listing and manager or admin writes. PostgreSQL enforces case-insensitive names per workspace, and deletion requires an empty knowledge base. Writes commit with their audit events. [Knowledge-base API](LOCAL_BACKEND.md#knowledge-base-api)
- P2.3 adds admin-only member listing, enrollment of registered accounts, role updates, and removal with workspace-scoped conversation cleanup. Membership writes enforce last-admin protection and commit their audit events atomically. [Membership API](LOCAL_BACKEND.md#workspace-membership-api)
- P2.2 adds membership-scoped workspace listing, atomic workspace creation with a first admin, and admin-only renaming with audit records. [Workspace plan](IMPLEMENTATION_PLAN.md#p22--workspace-creation-and-authorization-scope)
- Fix fresh dotenv startup when the optional CSRF key is empty. Authentication returns 503 until a valid key is configured.
- P2.1 adds registration, Argon2id password hashing, database-backed login and logout, session cookies, CSRF protection and auth rate limits. [Backend runbook](LOCAL_BACKEND.md)
- P1.5 adds a native React health dashboard, a same-origin Vite proxy, locked frontend dependencies and a shared local and GitHub CI entry point. [Frontend and CI runbook](LOCAL_FRONTEND.md)
- Phase 1 passed its final hosted Ubuntu check on merge `86b4206`, completing repository, database, native tooling and frontend foundations. [Hosted run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

## Initial schema — 2026-12-03

- P1.4 adds the initial Alembic revision and 14-table SQLAlchemy schema, with workspace-scoped references, 384-dimensional vectors and a generated English full-text index. [Schema migration runbook](LOCAL_MIGRATIONS.md)

## Native API foundation — 2026-12-03

- P1.3 adds a native FastAPI foundation with a restricted PostgreSQL connection, liveness and readiness contracts, and development Swagger UI. [Native backend runbook](LOCAL_BACKEND.md)

## Database foundation — 2026-12-03

- P1.2 added a local PostgreSQL 17 and pgvector 0.8.7 service with a pinned image, loopback access, persistent storage and separate migration and runtime logins. [Local database runbook](LOCAL_DATABASE.md)
- Verified authenticated access, role permissions, vector distances, ranked full-text search and persistence across a restart on Windows. [Verification evidence](TEST_REPORT.md)

## Repository baseline — 2026-12-02

- P1.1 established the repository and tracked the approved zero-cost architecture, original blueprint and project records at `1cdd235`.
