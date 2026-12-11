# AnchorKB test and verification report

## 2026-12-02 — Phase 1 read-only inspection

| Executed by | Check | Outcome |
| --- | --- | --- |
| Codex | `git --no-optional-locks rev-parse --show-toplevel`, file inventory, specification reads | Git 2.51.2.windows.1 reports that the folder is not a repository. No branch, commit, or remote was available. The complete 42-page blueprint is supplied as a PDF. Only `docs/PROGRESS.md` existed in `docs/` before the baseline changes. |
| Codex | `py.exe -3.11 --version`, `py.exe -3.11 -m pip --version` | Python 3.11.9 and pip 24.0 verified using approved read-only host access. The restricted shell denied access to the Python installation. |
| Codex | `node.exe --version`, `npm.cmd --version` | Node 20.17.0 and npm 10.8.2. Node needs a supported Vite-compatible version before frontend setup. |
| Codex | `docker version`, `docker compose version`, `docker info`, `wsl --list --verbose` | Docker client and responding Linux/amd64 server 29.10.1, Compose 5.8.1, Docker Desktop 4.101.0, and the Docker WSL distribution registered as version 2. Server access required approved read-only host access. |
| Codex | PostgreSQL service, process, client binaries, `netstat`, and `netsh` excluded-port checks | Native PostgreSQL 17 service is running, with PostgreSQL PID 6888 listening on `0.0.0.0:5433` and client tools reporting 17.7. No listener was observed on `5432` or `11434`. IPv4 `5432` was outside the reported excluded ranges. |
| Codex | Drive free-space, WSL registration, and Docker disk file inspection | `C:` 54.49 GiB free and `D:` 727.65 GiB free. Docker Desktop's data disk is `D:\DockerData\disk\docker_data.vhdx`. Its WSL distribution base is `D:\DockerData\main`. |
| Codex | Ollama command, common install paths, registered apps, running processes, and TCP listeners | No Ollama installation found in those checks. Local generation verification is deferred to its milestone. |
| Project owner | Hardware inventory supplied in chat | Windows 11, Intel Core i3-1115G4, 8 GB RAM, Intel UHD Graphics. Docker installation and storage issues reported resolved. |

Before initialization, Codex verified that the eight then-proposed stage targets existed and that the local Markdown links resolved. The environment checks used read-only commands.

## 2026-12-02 — P1.1 pre-commit verification

| Executed by | Check | Outcome |
| --- | --- | --- |
| Project owner | `git init -b main` | Reported successful local initialization and no commits. |
| Codex | `git rev-parse --show-toplevel`, `git symbolic-ref --short HEAD`, `git status`, `git ls-files --stage`, `git remote` | Independently confirmed the expected project root, unborn `main`, an empty index, and no remote. The Git identity resolves. The configured commit email uses an address other than GitHub's noreply domain. |
| Codex | `git check-ignore --no-index --verbose` with 83 paths and separate quiet checks | All 64 rules matched their intended examples. Safe `.env.example` files, commit candidates, and representative source paths remain visible to Git. |
| Codex | File metadata, SHA-256, and stream inspection for `-Path` | A regular zero-byte file with only the unnamed data stream. Excluded from the explicit stage list. |
| Codex | Inventory and review of the nine commit candidates, local Markdown link check, and PDF SHA-256 comparison | The nine files exist and their links resolve. The source PDF is byte-for-byte unchanged. The `backend` and `frontend` directories are empty. |
| Codex | Credential-pattern and personal-email scan of candidate text, extracted PDF text, and PDF metadata | No live credentials or personal email addresses found. The document examples use synthetic values. The PDF's 42 pages were scanned and it has zero embedded attachments. The scan used no external service. |
| Codex | `git diff --no-index --check` for text candidates | Newly written content passes the whitespace check. The two original Markdown hard breaks in `AGENTS.md` remain visible to Git's whitespace checker. |

The staged review and root commit were outstanding at this checkpoint.

## P1.1 completion verification

| Executed by | Check | Outcome |
| --- | --- | --- |
| Project owner | First commit and GitHub push | Reported `1cdd235`, `chore: initialize project repository`, pushed to `origin/main`, and removal of `-Path`. |
| Codex | `git log -1`, `git ls-tree`, `git status`, `git rev-list --left-right --count HEAD...@{u}`, `git ls-remote --exit-code origin refs/heads/main` | Confirmed that root commit `1cdd235e7a7b95469aff1d8579a0cf0679e745ac` contained the nine reviewed paths and matched both the tracked and live remote ref. The working tree was clean at intake, ahead/behind counts were `0 0`, and `-Path` was absent. |

## P1.2 PostgreSQL and pgvector preflight

| Executed by | Check | Outcome |
| --- | --- | --- |
| Codex | `docker version`, `docker compose version`, `docker ps -a`, `netstat`, and `netsh` IPv4 port exclusions | Docker Engine 29.10.1, Linux/amd64, and Compose 5.8.1. No project container was present. Port 5432 had no listener or IPv4 exclusion, and native PostgreSQL was listening on 5433. |
| Codex | `docker buildx imagetools inspect` on tag and Linux/amd64 manifest | Tag `0.8.7-pg17-bookworm` resolved to OCI index `sha256:b513c48566e4777cd3370451400000c78eda6a08131d68f4c31d4a76f27bd8fd`. The amd64 image config reported PostgreSQL package `17.12-1.pgdg12+1` and PGDATA `/var/lib/postgresql/data`. This was registry metadata, with live server and extension versions still to verify. |
| Codex | `docker compose --env-file .env.example config --quiet` and inspection of the resolved service with synthetic process-only environment values | Passed. Only `db` is configured, bound to `127.0.0.1:5432`, with one named data volume, read-only script mounts, the expected image pin, 1 CPU and 512 MiB. The health command retains container-side variable interpolation. |
| Codex | POSIX shell syntax, PowerShell AST parse, smoke token validation, Git attributes and ignore rules, whitespace and local link checks | Passed. Invalid smoke token rejected before connecting. The scripts and Compose use LF. `.env` and `.env.local` are ignored, `.env.example` remains stageable with three empty password values, and no actual `.env` was present at preflight. |

## 2026-12-02 — P1.2 live PostgreSQL verification

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Project owner | DNS and Docker Hub TCP 443 checks, image pull and initial Compose startup | Reported successful connectivity, pinned image pull, creation of `anchorkb_default`, `anchorkb_postgres-data` and `anchorkb-db-1`, and a healthy service on `127.0.0.1:5432`. |
| Codex | `docker compose ps db`, `docker compose config --quiet`, `docker compose config --services`, filtered `docker inspect` and `docker image inspect` | `db` was the only service. The healthy running Linux/amd64 container used the configured pin `sha256:b513c48566e4777cd3370451400000c78eda6a08131d68f4c31d4a76f27bd8fd` and mounted `anchorkb_postgres-data` at `/var/lib/postgresql/data`. Docker and Windows both showed only `127.0.0.1:5432` for AnchorKB. |
| Codex | Windows `psql.exe -X -w -h 127.0.0.1 -p 5432`, SQL server and extension settings, password-free probe | The runtime role connected to `anchorkb` and queried PostgreSQL `17.12 (Debian 17.12-1.pgdg12+1)` and installed `vector` `0.8.7`. The same client was rejected when no password was supplied. Local secrets were supplied through the process environment and omitted from output. |
| Codex | Three authenticated TCP sessions and SQL privilege catalog checks on the fixture | Bootstrap owned the database and extension. All three logins had SCRAM verifiers and the host rules used SCRAM. The restricted migrator created and owned the synthetic table with schema-level write access. The runtime received table CRUD and identity-sequence `USAGE` through default grants and lacked elevated role membership, schema creation, temporary tables, and `TRUNCATE`. |
| Codex | `docker compose exec -T db sh /opt/anchorkb/smoke.sh prepare` and `verify` with the same synthetic marker | Migrator DDL and runtime insert, read, update and delete passed. Three vectors returned ordered cosine distances of `0`, `1` and `2`. The `cat` query matched two documents through English stemming, excluded the unrelated document, and returned `ts_rank_cd` scores `0.2` and `0.1` in the expected order. |
| Codex | `docker compose restart --no-deps db`, filtered container inspection, then smoke `verify` | The PostgreSQL start time advanced from `16:54:45.939298 UTC` to `17:14:26.205779 UTC`. The same container and volume mount returned to `healthy`. All three synthetic rows and their marker survived. |
| Codex | `Get-CimInstance Win32_Service`, `Get-NetTCPConnection` and `pg_isready.exe -h 127.0.0.1 -p 5433` before and after restart | Native PostgreSQL remained running and accepting connections on `5433`. Its service PID `5528` and listener PID `6988` were unchanged during the AnchorKB restart. |
| Codex | Filtered Docker resource inspection, `docker stats --no-stream`, and authenticated PostgreSQL settings | Docker enforced 1 CPU and 512 MiB RAM. The post-restart idle sample was 0.02% CPU and 16.84 MiB RAM. The container was healthy and `OOMKilled` was `false`. PostgreSQL reported `shared_buffers=64MB`, `maintenance_work_mem=32MB` and `max_connections=30`. |
| Codex | Smoke `cleanup` with the same marker and final health inspection | The synthetic table was dropped and a catalog lookup confirmed it was absent. The project database remained healthy. |
| Codex | `git check-ignore`, `git ls-files`, `git log`, `git check-attr` and local candidate-file secret scan | The actual `.env` and representative secret paths were ignored. The index and current Git history contained no local credential files. `.env.example` stayed stageable with empty password fields. No active database password matched any checkpoint candidate. Compose and both mounted shell scripts used LF. |

The local acceptance checks passed on 2026-12-02. The Git results were confirmed at the next checkpoint.

## 2026-12-03 — P1.2 Git checkpoint

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Project owner | Commit, feature branch push, merge PR #1, update local `main` | Reported database commit `1eceddd` and PR merge `7d5b379`. |
| Codex | `git status --short --branch`, `git rev-list --left-right --count HEAD...origin/main`, `git show -s`, root log and `git ls-remote` | Clean local `main`, ahead/behind `0 0`, and live GitHub `main` at `7d5b3791f64b37260b910644351b047ec4af620a`. Merge parents were root `1cdd235` and database commit `1eceddd`. Both the remote feature branch and `refs/pull/1/head` matched the database commit. |

## 2026-12-03 — P1.3 native FastAPI verification

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | `py -3.11 --version`, `node --version`, `npm.cmd --version`, `docker compose ps db` | Python 3.11.9, Node 20.17.0, npm 11.1.0. The PostgreSQL container was healthy at `127.0.0.1:5432`. The installed Node version falls below Vite 7 requirements. |
| Codex | Hash lock resolution using `uv pip compile --universal --python-version 3.11 --generate-hashes` | Runtime and development locks resolved. The development lock installed into a temporary isolated Windows Python 3.11 environment for tests. |
| Codex | `python -m ruff check .`, `python -m pytest -q` in the isolated native environment | Ruff passed. Ten tests passed with the final lock. Tests exercised minimal status bodies, real-driver connection failure, missing extension, actual runtime role privileges, safe errors and logging, CORS, docs and the OpenAPI route. |
| Codex | `python export_openapi.py`, native Uvicorn and loopback HTTP requests | Uvicorn started using Windows Python 3.11.9. Both health endpoints, `/docs` and `/openapi.json` returned HTTP 200. The served contract matched the generated snapshot. |
| Codex | Headless Chrome with bundled Playwright | Swagger UI rendered in Chrome. Its **Try it out** and **Execute** controls issued the readiness request and displayed HTTP 200 with `{"status":"ok"}`. |
| Codex | Candidate file inventory, whitespace and link checks, `git check-ignore` and an in-memory active credential scan | All 22 candidate paths passed. Git ignores the repository `.env` and `.venv`. No candidate contained an active database password. |

### Final workstation acceptance

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Project owner | Branch creation, Node upgrade, project virtual environment and locked wheel installation | Reported branch `codex/native-tooling-health`, Node 24.23.0, Python 3.11.9 and a successful install with clean `pip check`. |
| Codex | Project interpreter, `pip check` and installed package metadata against both locks | Confirmed `D:\resume_project\AnchorKB\.venv\Scripts\python.exe` at 3.11.9 and no broken requirements. All 21 Windows-applicable runtime pins and 31 Windows-applicable development pins matched. |
| Codex | `Get-Command npm,npm.cmd -All`, both npm shims, direct bundled CLI and package manifests | PowerShell resolved the Program Files shim first. Its npm prefix lookup selected the CLI under the roaming user directory, reporting 11.1.0. The bundled CLI reported 11.21.3 when invoked directly. Both declare Node `^20.17.0 \|\| >=22.9.0`. The installed Node 24.23.0 also meets Vite 7.3.8's published requirement. No PATH or installation changes were needed. |
| Codex | `python -m ruff check .` and `python -m ruff format --check .` in the project environment | Lint passed. The first formatting check reported four files. Ruff formatted them, and all eight Python files passed the recheck. |
| Codex | `python -m pytest -q -ra` in the project environment | All 10 tests passed with no skips. The live PostgreSQL test authenticated and confirmed the configured runtime identity without elevated role flags or schema creation permission. |
| Codex | Uvicorn using the project environment on `127.0.0.1:8000`, loopback HTTP and headless Chrome | Both health routes returned 200 with the exact status body, a UUID request header and `Cache-Control: no-store`. Both Swagger UI **Execute** actions returned 200. The served OpenAPI document matched the checked-in snapshot, and a fresh serialization matched the snapshot bytes. |
| Codex | Second native Uvicorn instance configured with an unreachable loopback database port | The real database driver failure returned readiness 503 with `{"status":"unavailable"}`. Liveness still returned 200. The healthy PostgreSQL container remained available. Captured HTTP bodies and server logs did not contain any active database password. |
| Codex | Read-only Git inspection, ignored-path checks and candidate scan | All 22 intended files passed whitespace and credential review. The active `.env`, project virtual environment and generated test caches are ignored. The Git index is empty. |

E34 and E35 passed for the native database and pgvector profile. This checkpoint also verifies the §9.1 error envelope and the explicit development origin and same-origin production behavior in §12.2 and §16.1. The application smoke used read-only database queries. Frontend scaffold, npm lockfile selection and Linux installation verification are tracked in P1.5. Storage and model readiness are release-profile checks for later milestones.

## P1.3 Git checkpoint and P1.4 preflight

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Project owner | Commit, push, merge PR #2 and synchronize `main` | Reported implementation commit `3bc5a60` and merge commit `32d6734`. |
| Codex | `git status --short --branch`, `git rev-list --left-right --count HEAD...origin/main`, `git show -s` and `git ls-remote` | At intake the working tree was clean, ahead/behind was `0 0`, and GitHub and local `main` pointed to `32d673466bc022bf5f34e37bb7213bd987933ef7`. The merge's feature parent, remote feature branch and `refs/pull/2/head` all pointed to `3bc5a6016a69ee04cf3c3a553cac21be0e26b9e6`. |
| Codex | Project interpreter, `pip check`, Docker health, and authenticated read-only PostgreSQL role and catalog queries | Python 3.11.9 with a clean dependency check. The container was healthy with pgvector 0.8.7 and no application tables in `public`. The migrator can create in `public` and lacks database creation privileges. The runtime cannot create in `public`. The existing bootstrap role can provision a disposable database. |

## P1.4 initial migration acceptance

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | Git status and history at intake | Confirmed `codex/initial-alembic-migration` at `32d6734` with only the three expected documentation edits and an empty index. |
| Codex | `uv pip compile --universal --python-version 3.11 --generate-hashes`, project `pip install --require-hashes --only-binary=:all:`, and `pip check` | Alembic 1.20.1 and pgvector's Python adapter 0.5.1 installed in the D-drive virtual environment. No broken dependencies. |
| Codex | `python -m ruff check .`, `python -m ruff format --check .`, `python -m pytest -q -ra --tb=short` | Ruff lint passed and all 13 Python files were formatted. All 16 Pytest tests passed, including six migration tests and ten backend regressions. |
| Codex | Alembic lifecycle and catalog assertions in disposable databases | Upgraded a fresh database to `001_initial`. A repeat upgrade preserved fixture data. Downgrade removed the 14 application tables and preserved pgvector. Re-upgrade recreated the schema. An unmarked database rejected a downgrade and retained its schemas and revision. Alembic found no model drift. Catalog checks covered the 14 primary keys, named table constraints and all 13 specified indexes. |
| Codex | Runtime and migration role checks in the disposable schema | The migrator owned the application tables and revision history. Runtime had application CRUD. PostgreSQL rejected its DDL, truncate, and revision-history update. A runtime-role migration configuration was rejected. |
| Codex | Synthetic integrity checks using the runtime role | PostgreSQL rejected cross-workspace document, chunk, job, message, citation and feedback links, duplicate keys and invalid check values. Citation references blocked chunk deletion until the associated conversation was removed. The cascade checks then passed. |
| Codex | pgvector, full-text generation and catalog checks | PostgreSQL stored 384-dimensional vectors, rejected a three-dimensional replacement, and returned the expected nearest vector by cosine distance. Generated English FTS matched a stemmed term and refreshed after a text update. The catalog confirmed the GIN index. |
| Codex | `alembic current`, read-only catalog probe and filtered Docker inspection after testing | The development database had no revision and zero application tables. pgvector remained at 0.8.7, and the same container and named volume stayed healthy. Zero disposable migration databases remained. |

One early integration run exposed a duplicate chunk ordinal in a negative workspace fixture. The fixture now uses a distinct ordinal, so the foreign key is the constraint exercised. The final suite passed. All application DDL and synthetic writes ran in disposable databases.

## P1.4 Git checkpoint and P1.5 preflight

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | `git status --short --branch`, `git rev-list --left-right --count HEAD...origin/main`, merge parents, `git diff-tree`, `git ls-remote` and GitHub PR #3 API | The working tree was clean at intake. Local `main`, `origin/main` and live GitHub `main` matched at merge `a7b321f7d162dcbf9c2e13358330cb29c7085d3a`, with ahead/behind `0 0`. GitHub confirmed the PR was merged with base `main`. Its feature ref and the local feature branch matched `662722536d3c6d2741c161668556ebe04b7e36b1`. The implementation commit and PR each showed 23 changed files. |
| Codex | Node and both npm launch methods, project Python and `pip check` | Node 24.23.0. The default `npm.cmd` reported 11.1.0. The bundled CLI run directly with the Node executable reported 11.21.3. Project Python 3.11.9 passed `pip check`. |
| Codex | Project `.venv` Ruff lint, Ruff formatting check and `pytest -q -ra --tb=short` after merge | Ruff passed, all 13 Python files were already formatted, and all 16 tests passed in 14.61 seconds. The migration tests used disposable databases. |
| Codex | Filtered Docker inspection and authenticated read-only PostgreSQL catalog queries as migrator | The healthy database container used the existing named volume `anchorkb_postgres-data` and loopback binding `127.0.0.1:5432`. Database `anchorkb` authenticated as `anchorkb_migrator` on PostgreSQL 17 with pgvector 0.8.7, zero public tables and no Alembic version table before the owner approved the upgrade. |
| Codex | GitHub repository and Actions API, GitHub billing documentation | Public repository, default branch `main`, zero registered workflows and zero workflow runs. Personal billing and Actions permissions were unavailable through public metadata. GitHub lists standard hosted runners in public repositories as free. P1.5 will use local checks and guard any hosted jobs against private visibility. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

## P1.5 frontend, migration and CI acceptance

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | Git status at implementation intake | Confirmed `feat/frontend-scaffold-ci` at `a7b321f` with the three expected documentation edits, no staged changes and no matching remote feature branch. |
| Codex | Approved development preflight, `alembic upgrade head`, `current`, `check`, and catalog checks | Verified Docker PostgreSQL 17 at `127.0.0.1:5432`, database `anchorkb`, migrator identity, pgvector 0.8.7, and an empty application schema. Installed `001_initial` with 14 application tables, 72 named constraints and 13 specified indexes. Verified stored English FTS, GIN, `vector(384)`, migrator ownership and restricted runtime CRUD. No model drift. |
| Codex | Filtered Docker inspection and `pg_isready` against the native service | The Docker container and named volume were preserved. Native PostgreSQL continued accepting connections on port 5433. |
| Codex | Bundled npm resolution and registry audit | Used Node 24.23.0 and npm 11.21.3 directly. Replaced the initially selected Vitest 3 with 4.1.12 after the audit flagged the older dependency line. The final lock reported zero advisories. |
| Codex | Live Uvicorn, Vite proxy and headless Chrome | Live probes returned 200 through the Vite proxy. An unreachable database returned readiness 503 while API liveness remained 200. A readable direct CORS response was limited to `http://localhost:5173`, with credentials disallowed. Chrome checked loading, healthy, readiness failure, API failure, refresh, mobile overflow and the production build through preview. |
| Codex | Workflow YAML parse, Actions metadata, action manifests and Linux-targeted wheel download | Verified the manual-only trigger, public-repository guard, standard Ubuntu runner, read-only permissions, immutable action pins and no cache or artifact steps. The Python lock downloaded 35 hash-verified wheels targeting Linux x64 CPython 3.11. Hosted execution and native Linux installation remain unverified. |
| Codex | `python scripts/verify.py` in the existing Windows project environment | Python dependency check, Ruff lint and formatting, and OpenAPI snapshot check passed. 16 Pytest tests passed. npm installed 208 locked packages. ESLint, TypeScript, four Vitest tests and the production build passed. |
| Codex | Fresh Windows source snapshot with `git archive HEAD` plus pending source changes | Created a fresh Python virtual environment and installed the hash-verified Python wheels and npm lock without copying the local environment, dependencies or build output. Upgraded a disposable database, ran `alembic check`, then passed the shared CI command with 16 Pytest tests, four Vitest tests and the production build. Build asset names and sizes matched the working tree build. The scratch directory and temporary database were removed. |
| Codex | Read-only Git inventory, ignore checks, active credential scan and whitespace and link checks | Reviewed 25 commit candidates. No active password appeared in the candidates. Local environment files, generated dependencies, build output and scratch data are ignored. |

The local CI command is `python scripts/verify.py` using the project virtual environment. The first hosted run was verified after merge. [Frontend and CI runbook](LOCAL_FRONTEND.md)

## 2026-12-03 — P1.5 merge and first hosted CI run

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | Git state, remote refs and GitHub PR #4 metadata | At intake the working tree was clean and local `main`, `origin/main` and GitHub `main` matched `86b4206b624405c08d472c0dcca375a83ee6fa5c`. The second merge parent, live feature branch and PR head matched `af2d9ff715450909d73ccbf30503163fe645cc4f`. Both the implementation diff and the PR reported 25 changed files. |
| Codex | Merge-revision workflow source, repository visibility, run and storage metadata | The repository was public and run #1 used only the standard `ubuntu-24.04` runner on `main` through `workflow_dispatch`. The merged job requires public visibility. Checkout uses read-only repository permissions and disables persisted credentials. No artifact or cache steps are configured. GitHub reported zero artifacts and zero repository Actions caches. GitHub's published pricing classifies this runner use as free. Account billing statements were outside this verification. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |
| GitHub Actions, verified by Codex | Job setup and software dependencies | Ubuntu 24.04, Python 3.11.9, hash-locked Python dependencies including Alembic 1.20.1, Node 24.23.0 and npm 11.21.3. Setup and locked installation succeeded. |
| GitHub Actions, verified by Codex | PostgreSQL bootstrap, migration tests and cleanup | The pinned Compose PostgreSQL 17 and pgvector 0.8.7 service became healthy. Health checks authenticated as the runtime role and confirmed the extension. The 16-test suite includes six disposable migration tests. The runner database and volume cleanup completed successfully. |
| GitHub Actions, verified by Codex | Backend and frontend verification | Ruff lint and formatting, OpenAPI snapshot comparison, 16 passing Pytest tests, ESLint, TypeScript, four passing Vitest tests and the Vite 7.3.8 production build passed. GitHub reported every job step successful. |
| Codex | Credential handling and authenticated run-log scan | The workflow generated disposable credentials on the runner and required no project secrets from GitHub settings. The logs contained no active local database password and no unmasked generated database password assignment matching the credential format. |
| Codex | Final branch synchronization check using `git branch -vv`, `git for-each-ref` and `git ls-remote --heads origin` | Local, tracking and live GitHub branch hashes matched for `main` at `86b4206`, `feat/postgres-pgvector` at `1eceddd`, `feat/native-tooling-health` at `3bc5a60`, `feat/initial-alembic-migration` at `6627225`, and `feat/frontend-scaffold-ci` at `af2d9ff`. No old `codex/` branch or remote-tracking ref remained. The only working-tree changes were the five unstaged closeout documents. |

The first hosted run succeeded on its first attempt in 1 minute 8 seconds. P1.5 and Phase 1 are complete. Hosted verification covers the Linux regression suite and production build. The browser checks were performed on Windows. [Hosted run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

## P2.1 preflight

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | Local Git, remote refs and GitHub PR #5 metadata | The working tree was clean at intake. Local `main`, `origin/main` and GitHub matched at `d4e539e667cf7583c466d7afb86f31610b35d627`. The merged PR and implementation commit `94cb026aabec4e09492257912e71955a759e8798` contained the five expected documentation files. |
| Codex | Read-only live database and SQLAlchemy catalog inspection | Docker PostgreSQL 17.12 on port 5432 had pgvector 0.8.7 and revision `001_initial`. The users table has a unique lowercase email and password hash. The sessions table has a digest primary key, CSRF digest, user FK with cascade, and expiry index. Runtime can insert users and delete sessions and lacks public-schema creation privilege. The existing schema supports P2.1. |
| Codex | Project `.venv` Ruff lint and format check, `python export_openapi.py --check`, and `pytest -q -ra --tb=short` | Ruff and OpenAPI snapshot check passed. All 16 baseline backend tests passed in 14.97 seconds before authentication implementation. |

## P2.1 authentication and session acceptance

| Executed by | Check | Actual outcome |
| --- | --- | --- |
| Codex | Read-only Git intake | Confirmed `feat/auth-sessions` at `d4e539e`, with exactly the two preflight documents unstaged and an empty index. |
| Codex | Python 3.11 lock compilation and project environment install with `--require-hashes --only-binary=:all:` | Installed Argon2-cffi 25.1.0, email-validator 2.4.0 and their hash-pinned dependencies. `pip check` passed. |
| Codex | Argon2id benchmark using the installed implementation on the i3-1115G4 | At 32 MiB, three iterations, one lane, nine hashes had a 268.8 ms median, range 242.0–423.0 ms. Nine verifies had a 253.7 ms median, range 239.4–298.1 ms. Ten operations across five two-thread verification pairs had a 281.3 ms median, range 268.9–305.9 ms. The API caps hashing at two concurrent operations, corresponding to 64 MiB of Argon2 working memory at the selected setting. |
| Codex | Native loopback Uvicorn with an isolated migrated database and synthetic credentials | Observed ready 200, registration 201, login and authenticated user 200, missing CSRF 403, logout 204 and revoked-cookie replay 401. The test scanned response bodies and captured server logs without printing credentials. The log scan found no password, cookie token, raw CSRF token, CSRF key or database password. The disposable database was removed. |
| Codex | OpenAPI and Git preflight | Confirmed E01–E04 operation IDs, cookie security declarations and empty logout 204 in the generated snapshot. No migration or frontend source changed. Git ignores the local environment and the candidate credential scan passed. |
| Codex | Final project `.venv` Ruff lint and formatting, `python export_openapi.py --check`, and `pytest -q -ra --tb=short` | Ruff and snapshot verification passed. **41 tests passed** in 91.40 seconds, including 25 auth cases and all 16 baseline backend cases. Tests covered boundary inputs, concurrent duplicate registration, credential and digest storage, login, expiration, revocation, key rotation, CSRF, cookie policy, both rate limits, sanitized failures, and protected routes. |
| Codex | Shared local CI frontend steps and final read-only database inspection | Locked npm install, ESLint, TypeScript, four Vitest tests and production build passed. Development remained at `001_initial` with zero users or sessions and its existing volume healthy. No disposable databases remained. |
| Codex | Local and remote refs, merge parents, and GitHub PR #6 and Actions metadata | PR #6 merged the 19-file implementation commit `1c1c52e42c6734d7c65e9d4bb6f478c9df44bcfa` as `ae10f9c6ef81478a8733997ec5e1fd8bc82eec5a`. Local `main`, `origin/main`, and GitHub agreed, with a clean working tree at intake. GitHub reported no workflow runs for the feature branch or the merge commit at verification. |
| Codex | P2.1 hosted dispatch preflight | Confirmed the repository was public and the workflow on `ae10f9c` was active, manual-only, public-only, and used the standard Ubuntu 24.04 runner without artifact uploads or cache. Checkout does not persist credentials. The runner generates database credentials and the auth test fixtures generate fresh 32-byte CSRF keys. The workflow references no repository secrets. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

## P2.1 hosted CI run #2

Codex inspected the complete authenticated log archive for the manual run on `main` at `ae10f9c6ef81478a8733997ec5e1fd8bc82eec5a`. Job `verify` on standard Ubuntu 24.04 failed in **Run backend and frontend checks**. Setup, hash-locked Python installation including the Argon2 Linux wheel, PostgreSQL startup, Ruff and OpenAPI verification passed. Pytest reported `1 failed, 36 passed, 4 errors in 5.57s` and exited with code 1. The verification script stopped before the frontend checks, and the runner database cleanup succeeded. [Run #2 and job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47165889387/job/144465761329)

```text
pydantic_core._pydantic_core.ValidationError: 1 validation error for Settings
csrf_secret
  Value should have at least 64 items after validation, not 0 [type=too_short]
  For further information visit https://errors.pydantic.dev/2.14/v/too_short
```

The runner generates `.env` from `.env.example` and fills the three database passwords. The P2.1 template also includes `ANCHORKB_CSRF_SECRET=`, which remains blank. Unoverridden `Settings()` calls reject that value. The live database readiness test failed and four migration tests errored in their runtime fixture. All 25 auth cases passed because their fixtures inject fresh valid keys.

A Windows reproduction using synthetic temporary dotenv files accepted an absent key and rejected the blank and malformed keys with the same validation category as the runner. The existing Windows `.env` predates the template entry and omits it, which explains the 41 local passes. Hosted run #1 used the Phase 1 template and settings before P2.1 introduced the CSRF option, and its 16 backend tests and frontend checks passed. This is a fresh-environment configuration and startup regression across platforms. The log scan found no active local credential, unmasked runner credential assignment or raw session cookie. [Run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

On 2026-12-05, Codex also ran the unchanged `scripts/db/New-DatabaseEnv.ps1` against a copy of the current template in a temporary Windows directory. Loading its generated `.env` in the project virtual environment reproduced `csrf_secret` with validation type `too_short`. The reproduction used no database connection and left the project `.env` untouched.

## 2026-12-06 — CSRF settings correction

| Check | Actual outcome |
| --- | --- |
| Branch and working tree | Confirmed `fix/auth-csrf-env` at `ae10f9c` with the two expected unstaged records and an empty index. |
| Before-fix reproduction | Two new cases reproduced the `too_short` validation error for an empty process environment variable and for dotenv generated by `New-DatabaseEnv.ps1`. Five other focused cases passed. |
| After-fix targeted Pytest | All seven cases passed. They cover absent, empty, valid, short, non-hex and whitespace-only values. The generated dotenv loads, liveness returns 200 and authenticated-user resolution returns 503. |
| Complete local CI | Ran the unmodified `scripts/verify.py` in an isolated source snapshot with a new virtual environment, hash-locked dependencies, freshly generated dotenv and a separate Docker Compose project. `pip check`, Ruff lint and formatting, OpenAPI snapshot verification, all **48 Pytest cases**, ESLint, TypeScript, all **four Vitest cases** and the production build passed. |
| Database isolation | The disposable project used fresh database credentials and its own PostgreSQL container, network and volume. Its Docker resources and contained test databases were removed. The pre-existing development container remained stopped and retained its volume. |

### Corrective hosted CI checkpoint

- Verified PR #7 merged the seven-file implementation commit `7a6a9ad3bcc868fc1f3873387eff90833ea1e828` as `ac72152b527cccebc35501ef8fcfcebc5fba77c9`. Local `main`, `origin/main`, and GitHub agreed. The index and working tree were clean at intake. [PR #7](https://github.com/shivangi1713/AnchorKB/pull/7)
- The repository is public and the merged workflow is manual-only, with a public-visibility guard, one standard Ubuntu 24.04 job, and no artifact uploads or dependency caches. The workflow and generator still exercise the fresh dotenv with an empty CSRF field. The regression test checks the generated field and verifies liveness 200 and authentication 503. No CSRF key is supplied by the workflow. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- No run existed for `ac72152` at preflight. The owner-approved manual dispatch subsequently completed successfully as run #3.

## 2026-12-06 — P2.1 hosted acceptance

Codex inspected the complete authenticated log archive for run #3 on `main` at `ac72152b527cccebc35501ef8fcfcebc5fba77c9`. The manual run succeeded on its first attempt in 1 minute and 11 seconds. [Run #3](https://github.com/shivangi1713/AnchorKB/actions/runs/47634548341) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47634548341/job/146034537224)

| Check | Actual outcome |
| --- | --- |
| Runner and dependencies | Ubuntu 24.04, Python 3.11.9, Node 24.23.0, and npm 11.21.3. The hash-locked Python installation passed, including Argon2-cffi 25.1.0 and the Linux Argon2 bindings 26.2.0 wheel. The locked npm installation and `pip check` passed. |
| Fresh dotenv and PostgreSQL | The unchanged generator created the runner dotenv and filled the three database passwords. The CSRF field was left empty. PostgreSQL became healthy using the pinned pgvector image and its authenticated extension health check. The full suite passed with that configuration. |
| Backend | Ruff lint passed, all 20 checked files were formatted, and the saved OpenAPI snapshot matched. Pytest reported **48 passed in 8.41 seconds**. The merged test file collects seven CSRF cases, including the generated dotenv case for liveness 200 and auth 503. The full run reported no skipped or deselected tests. The health and migration tests affected by run #2 passed. |
| Frontend | ESLint, TypeScript, all **four Vitest tests**, and the Vite 7.3.8 production build passed. The build produced `dist/index.html`. |
| Cleanup and credentials | The runner removed its disposable PostgreSQL container and volume. GitHub reported zero uploaded artifacts. The log scan found no active local credentials, raw session cookie, or unmasked runner credential assignment matching the generator format. |

P2.1 hosted acceptance is complete. The fresh dotenv startup failure from run #2 is resolved without injecting a CSRF key into the workflow.

## P2.2 workspace creation and authorization acceptance

| Check | Actual outcome |
| --- | --- |
| Branch and database preflight | Verified `feat/workspace-scope` at `ac72152` with only the three expected documentation edits and an empty index. Started the existing container using `docker compose start --wait --wait-timeout 90 db`. PostgreSQL 17.12 became healthy on port 5432, with pgvector 0.8.7 and revision `001_initial`. The runtime role had the required workspace and membership permissions and audit insert, with no schema creation or migration revision update privilege. |
| Scope, pagination and API guards | The 20-case workspace suite passed. It checks deterministic ordering for identical timestamps, scoped totals even beyond the last page, independent workspaces, role output, strict input validation, valid and invalid sessions, Origin and CSRF, and identical 404 error envelopes for unknown and foreign workspace IDs. |
| Transaction and concurrency integration | PostgreSQL rejected injected constraint violations on membership or audit inserts. The creation and rename transactions rolled back fully. Two concurrently blocked rename tests verified the wait using PostgreSQL lock metadata. After administrator demotion or membership deletion, the rename returned 403 or 404 respectively with no workspace or audit change. |
| Native HTTP smoke | With Uvicorn on loopback and a separate migrated disposable database, registration and login produced two independent sessions. E05 returned scoped 200 and missing-session 401, E06 returned 201 with admin role, and E07 returned 200 for the admin, 403 without CSRF and 404 for the other workspace's admin. Workspace bodies and captured Uvicorn logs contained no tested synthetic credentials. The smoke database was removed. |
| Complete local CI | The shared `scripts/verify.py` command exited 0. `pip check`, Ruff lint, Ruff format on 26 files, and the OpenAPI snapshot passed. All **68 Pytest tests** passed in 46.30 seconds, including 20 workspace and 48 existing tests. Locked npm install, ESLint, TypeScript, all **four Vitest tests** and the Vite production build passed. |
| Final database and Git checks | The original container and volume stayed healthy. The development database remained at `001_initial` with zero users, workspaces, memberships or audits. No disposable databases remained. All 16 intended files passed whitespace and local credential checks, and the Git index was empty. |

The first focused run found that sharing a cookie jar across synthetic logins revoked the earlier session as designed. The fixtures now isolate those login sessions, and all 20 focused tests pass.

P2.2 local acceptance is complete.

### P2.2 merge and hosted CI preflight

- Verified PR #8 merged `b34ab1f00f20b3c2c87ebdebc6145246884e42f1` from `feat/workspace-scope` at base `ac72152` as `759e624131b421d5b365b36a3cbad8ebd94a3597`. Git and GitHub agree on 16 files, 1,185 insertions and 13 deletions. Local `main`, `origin/main`, and the live GitHub `main` ref matched, with a clean index and working tree at intake. [PR #8](https://github.com/shivangi1713/AnchorKB/pull/8)
- Verified the repository is public and the merged `AnchorKB checks` workflow is manual-only. Its public-repository guard, standard Ubuntu 24.04 runner, read-only checkout, package-manager cache opt-out and lack of artifact steps meet the owner’s zero-additional-cost requirement. The unchanged runner generator creates fresh database credentials without printing them or populating the blank CSRF setting. The seven CSRF regression cases remain in the suite. [Workflow](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- The GitHub Actions API returned zero runs for the merge SHA at preflight. The owner approved hosted verification and manually dispatched run #4 on `main`.

### P2.2 hosted acceptance — 2026-12-06

Codex verified run #4, attempt 1, and inspected the complete authenticated log archive. The run succeeded in **1 minute 14 seconds** on `main` at `759e624131b421d5b365b36a3cbad8ebd94a3597`. [Hosted run #4](https://github.com/shivangi1713/AnchorKB/actions/runs/47662183159) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47662183159/job/146121998156)

| Check | Actual outcome |
| --- | --- |
| Ubuntu and locked dependencies | The standard runner used Ubuntu 24.04.5, CPython 3.11.9, Node 24.23.0 and npm 11.21.3. The hash-checked Python wheel install passed, including Argon2id bindings. The locked npm install and `pip check` passed. |
| Fresh dotenv and disposable PostgreSQL | The normal generator created the runner dotenv with three fresh database credentials. The workflow supplied no CSRF key. The pinned PostgreSQL 17 and pgvector 0.8.7 container became healthy, which required an authenticated extension check. Disposable migration tests passed with the backend suite. |
| Backend and coverage | Ruff lint passed, 26 files were already formatted, and OpenAPI matched. The hosted quiet run reported **68 passed in 14.65 seconds** with no skips or deselections. Local collection on the same commit confirmed 20 workspace and seven CSRF configuration cases. The workspace cases cover scoped pagination, atomic creation and rollback, admin-only rename, audit rollback, concurrent demotion and removal rechecks, cross-workspace isolation, and Origin and CSRF rejection. The fresh dotenv test covers liveness 200 and unconfigured authentication 503. |
| Frontend | ESLint and TypeScript passed, all **four Vitest tests** passed, and the Vite production build generated `dist/index.html`. |
| Cleanup and log review | The cleanup step removed the runner container, network and volume. GitHub reported zero uploaded artifacts. The complete log scan found no matches for checked local credentials, raw session cookies or CSRF tokens, unmasked runner credential assignments, credential-bearing database URLs or GitHub tokens. |

P2.2 is complete. The hosted evidence and P2.3 preflight notes are ready to carry forward into the next approved feature checkpoint.

## P2.3 membership administration local acceptance — 2026-12-07

Codex verified `feat/workspace-memberships` at `759e624` with an empty index and the three expected unstaged documentation changes at intake. Test writes used synthetic fixtures in disposable PostgreSQL databases migrated to `001_initial`.

| Check | Actual outcome |
| --- | --- |
| E08 pagination and authorization | Scoped rows, total and tied-timestamp order passed, including an out-of-range page. A deterministic test confirmed that an in-flight list uses a consistent snapshot through a concurrent demotion and the next list returns 403. |
| E09–E11 and transaction integrity | All three roles, normalized email, duplicate and missing account outcomes, role change, last-admin guard, valid self-removal, and sanitized success audits passed. Injected audit failure rolled back enrollment, role change, and removal, including deleted conversations and their message, citation and feedback rows. Successful removal preserved the account, active session, source data and other workspace access. |
| Concurrency and access controls | Blocked requests were observed using PostgreSQL lock metadata. Concurrent duplicate enrollment produced one membership and audit. Concurrent self-demotions, removals and mixed requests left one admin. All three mutations rechecked actor removal or demotion after the workspace lock. Two-workspace tests verified the 401, 403 and 404 boundaries, Origin and CSRF rejection and no leak on foreign lookups. |
| Complete local CI | `.\.venv\Scripts\python.exe scripts/verify.py` exited 0. `pip check`, Ruff lint and format on 28 files, OpenAPI, ESLint, TypeScript, all **97 Pytest cases** in 60.31 seconds, all **four Vitest tests** and Vite production build passed. Pytest included all 68 existing tests and 29 new membership cases. Existing OpenAPI operations and shared schemas matched the previous snapshot. |
| Native HTTP and safe output | Uvicorn on Windows loopback with a separate, migrated disposable database passed E08–E11 using real registration, login, cookies, and CSRF. Verified duplicate and last-admin 409, cross-workspace 404, and preserved session after removal. Workspace responses and captured logs had no tested synthetic secrets. |
| Cleanup and development database | The original container and volume remained healthy. PostgreSQL 17.12 and pgvector 0.8.7 remained at revision `001_initial`, with zero users, sessions, workspaces, memberships, conversations or audit rows in development. The runtime role retained membership CRUD and could not create in the schema. Zero disposable test databases remained. |

The initial concurrency runs exposed a stale PostgreSQL activity snapshot in the test observer, including one prior workspace rename regression case during the first full CI run. Both observers now poll in autocommit to acquire a fresh view. The API authorization and lock assertions still run. The final full suite passed. [PostgreSQL statistics behavior](https://www.postgresql.org/docs/17/monitoring-stats.html)

P2.3 local acceptance is complete.

### P2.3 merge and hosted CI preflight

- Verified that PR #9 merged `0a2bd6f10f8a01a43653e09cb68abf1215a91f91` from `feat/workspace-memberships` at base `759e624` as `c0e27c37893454e414a0067982ca75921d215b87`. Git and GitHub agree on 14 files, 1,794 insertions and 37 deletions. Local `main`, `origin/main` and live GitHub `main` matched, with a clean index and working tree at intake. [PR #9](https://github.com/shivangi1713/AnchorKB/pull/9)
- Verified the repository is public and the merged manual workflow uses one standard `ubuntu-24.04` runner, a public-repository guard, read-only checkout, and no dependency caching or artifact upload. The workflow, dotenv generator, blank optional CSRF setting, and CSRF regression coverage are unchanged. Local collection at the merge SHA found 97 cases, including 29 membership cases and seven CSRF configuration cases. [Workflow](https://github.com/shivangi1713/AnchorKB/blob/c0e27c37893454e414a0067982ca75921d215b87/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- Both corrected lock observers poll PostgreSQL in autocommit, which avoids reusing a transaction's `pg_stat_activity` snapshot. The same PostgreSQL image and driver pins apply on Ubuntu. The observer still requires PostgreSQL to report real blockers before the tests release the workspace lock. The hosted run will verify timing on Ubuntu. [PostgreSQL activity statistics](https://www.postgresql.org/docs/17/monitoring-stats.html)
- The Actions API returned zero runs for the merge SHA at preflight. The owner approved the hosted check and manually dispatched run #5 on `main`.

### P2.3 hosted acceptance — 2026-12-07

Codex inspected all files in the authenticated log archive for run #5, attempt 1. The runner checked out `c0e27c37893454e414a0067982ca75921d215b87` on `main` and completed successfully in **1 minute 29 seconds**. [Hosted run #5](https://github.com/shivangi1713/AnchorKB/actions/runs/47752604408) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47752604408/job/146408666356)

| Check | Actual outcome |
| --- | --- |
| Runner and locked dependencies | Standard Ubuntu 24.04.5 runner, CPython 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-verified Python installation passed, including Argon2 bindings. The locked npm install and `pip check` passed. |
| Fresh dotenv and database | The existing generator created the fresh runner dotenv with three database credentials. The optional CSRF key stayed empty. The pinned PostgreSQL and pgvector container passed the authenticated extension health check. |
| Backend and coverage | Ruff lint passed, 28 files were already formatted, and the OpenAPI snapshot matched. The quiet run reported **97 Pytest passes in 18.60 seconds**, with zero skips or deselections. Local collection at the same commit identified 29 membership cases, seven CSRF regression cases, and 61 other regression cases. The membership cases cover scoped pagination and enrollment, role changes and removal, actual lock waits with concurrent last-admin protection and authorization rechecks, conversation cascades and preservation of other resources, audit rollback, cross-workspace isolation, and session, Origin and CSRF guards. The PostgreSQL lock observers passed on Ubuntu. |
| Frontend | ESLint, TypeScript and all **four Vitest tests** passed. Vite produced `dist/index.html`. |
| Cleanup and log review | The runner removed its disposable database container, network and volume. GitHub reported zero uploaded artifacts. The full archive scan found no matches for tested local credentials, runner credential assignments, raw cookies or CSRF values, credential-bearing database URLs or GitHub tokens. |

P2.3 is complete. Carry the hosted evidence and P2.4 preflight notes into the next approved feature checkpoint.

## P2.4 knowledge-base management local acceptance — 2026-12-07

Codex verified `feat/knowledge-bases` at `c0e27c3` with an empty index and the three expected unstaged documentation edits. Tests used synthetic accounts and document metadata in disposable PostgreSQL databases migrated to `001_initial`.

| Check | Actual outcome |
| --- | --- |
| Listing and permissions | All three workspace roles could list scoped rows and totals. Tests verified tied timestamps, empty and out-of-range pages, and a consistent authorization and data snapshot across a concurrent membership removal. Admin and manager writes passed. Member and foreign workspace denials, foreign KB UUIDs, session, Origin and CSRF checks passed. |
| Names, locking and audit | Tested strict name validation, case-insensitive duplicates within a workspace, same names in independent workspaces, stable UUIDs on rename, and concurrent create/create and create/rename conflicts. All writes rechecked a demoted or removed manager after workspace lock acquisition. Each successful mutation produced its audit event. Injected audit failures rolled back create, rename and delete. |
| Empty deletion and ingestion races | Empty deletion returned 204. Documents in each of the five states blocked deletion with 409 and were preserved. PostgreSQL confirmed an actual lock wait in both delete/insert orderings. Insert-first returned 409 and kept the document. Delete-first returned 204 and the delayed insert failed with the expected composite FK violation. |
| Complete local CI | `.\.venv\Scripts\python.exe scripts/verify.py` exited 0. `pip check`, Ruff lint and formatting on 32 files, OpenAPI verification, locked npm install, ESLint, TypeScript, **130 Pytest tests** in 146.94 seconds (97 existing and 33 new), all **four Vitest tests**, and the Vite production build passed. The exported snapshot preserved all previous paths and components and added E12–E15 with their response and authentication contracts. |
| Native HTTP and safe output | Uvicorn on Windows loopback passed E12–E15 using real synthetic registration and login. Confirmed scope, duplicate 409, member and CSRF 403, UUID preservation, and an empty 204. Checked responses and captured logs for the generated passwords, session tokens and CSRF secrets. No matches were found. |
| Cleanup and Git | The development container and volume remained healthy on PostgreSQL 17.12 with pgvector 0.8.7 at revision `001_initial`. The runtime role retained KB CRUD rights. Zero KBs, documents and audits were present in development, and no disposable databases remained. The 14 checkpoint files passed whitespace and credential-value checks. |

The membership and knowledge-base suites share the existing autocommit lock observer and disposable fixture helpers. Existing membership assertions are intact and passed in the full suite. P2.4 local acceptance is complete.

### P2.4 merge and hosted CI preflight

- Verified PR #10 merged `9bb86460ce50f0f996ae56196cf2eeeb668e1049` from `feat/knowledge-bases` at base `c0e27c3` as `788b9d3ef6151ecf40a18718572200bcfa90baad`. Git and GitHub agree on 14 files, 1,581 insertions and 155 deletions. Local `main`, `origin/main`, and the live GitHub `main` ref matched. The Git index and working tree were clean at intake. [PR #10](https://github.com/shivangi1713/AnchorKB/pull/10)
- Verified the public repository's manual workflow uses one standard Ubuntu 24.04 runner with a public-repository guard, read-only checkout, and no paid services, dependency caching or artifact uploads. The fresh dotenv generator, blank optional CSRF setting and regression file are unchanged. Local collection found 130 cases, including 33 knowledge-base cases and the seven CSRF configuration regressions. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/788b9d3ef6151ecf40a18718572200bcfa90baad/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- The shared observer uses the autocommit PostgreSQL polling logic verified in run #5. It checks real blocking chains with `pg_stat_activity` and `pg_blocking_pids`. The shared fixtures use the existing engine, migration and generated disposable database helpers and resolve paths through `pathlib`. Hosted execution will verify the fixture registration and knowledge-base races on Ubuntu. [PostgreSQL activity statistics](https://www.postgresql.org/docs/17/monitoring-stats.html)
- The Actions API returned zero runs for the merge SHA at preflight. The owner approved the hosted check and manually dispatched run #6 on `main`.

### P2.4 hosted acceptance — 2026-12-07

Codex inspected all files in the authenticated archive for run #6, attempt 1. Checkout and GitHub metadata verified `788b9d3ef6151ecf40a18718572200bcfa90baad` on `main`. The run completed successfully in **1 minute 27 seconds**. [Hosted run #6](https://github.com/shivangi1713/AnchorKB/actions/runs/47783932017) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47783932017/job/146509345941)

| Check | Actual outcome |
| --- | --- |
| Runner and dependencies | Standard Ubuntu 24.04.5, CPython 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-locked Python wheels, `pip check` and locked npm install passed. |
| Fresh environment and database | The runner generated fresh database credentials and left the optional CSRF key empty. The pinned PostgreSQL 17 and pgvector 0.8.7 container passed the authenticated extension health check. |
| Backend and coverage | Ruff lint passed, all 32 files were formatted, and the OpenAPI snapshot matched. The quiet run reported **130 Pytest passes in 20.37 seconds** with no skips or deselections. Local collection at the same merge commit confirmed 33 knowledge-base cases and 97 regressions, including seven CSRF configuration tests. |
| Knowledge-base integration and concurrency | Linux execution covered the shared fixtures and real PostgreSQL lock observers, including insert-first and delete-first KB races, case-insensitive duplicate create and rename races, scoped lists and UUID preservation, role rechecks, cross-workspace isolation, audit rollback, and session, Origin and CSRF guards. |
| Frontend | ESLint, TypeScript, all **four Vitest tests**, and the Vite production build passed. The build emitted `dist/index.html`. |
| Cleanup and log review | The runner removed its disposable PostgreSQL container, network and volume. GitHub reported zero uploaded artifacts. Scanning the full archive found no matches for checked local credentials, raw session or CSRF values, credential-bearing database URLs, unmasked runner credential assignments or GitHub tokens. |

P2.4 is complete. Carry the hosted evidence and P2.5 roadmap into the first approved frontend checkpoint.

## P2.5.1 frontend foundation local acceptance — 2026-12-07

Verified `feat/phase-2-user-journey` at `788b9d3`. Intake showed an empty index, the three expected unstaged documentation edits, and no whitespace errors.

| Check | Actual outcome |
| --- | --- |
| Dependency preflight | npm metadata confirmed the three exact MIT pins and their Node, React and TypeScript ranges. npm's bulk advisory lookup found no matches on the approved versions. An isolated lock resolution followed by npm audit reported zero advisories for the resolved tree before project installation. Native Node 24.23.0 and bundled npm 11.21.3 installed the lock with scripts disabled. [React Router security advisories](https://github.com/remix-run/react-router/security/advisories) |
| Type generation | Regeneration from the saved OpenAPI JSON matched the committed declaration candidate byte for byte. A temporary schema with a changed property type failed the drift check. The check is included in the shared local and hosted entry point. |
| Client, routes and query state | Vitest covered all 15 request mappings, typed responses, safe status and error handling, empty 204, cancellation and late response rejection, scoped query keys, no automatic retries, and the three public render paths. The four existing health cases passed. |
| Native Windows browser | Installed Microsoft Edge with an isolated temporary profile verified the landing and health routes, direct links and unknown-path recovery, no horizontal scrolling at 320, 390 and 1280 px, keyboard skip link with a visible 2 px ring, focus transfer, and keyboard activation of the mobile navigation. The dashboard reported both services operational with the native API running, then API unavailable and database unverified after stopping only the temporary API. |
| Complete local CI | `.\.venv\Scripts\python.exe scripts/verify.py` exited 0. Passed pip check, Ruff lint and formatting on 32 files, backend OpenAPI, **130 Pytest cases in 97.88 seconds**, locked npm install, frontend type drift, ESLint, TypeScript, **22 Vitest tests**, and Vite production build. The build emitted 295.55 kB JavaScript before gzip and 93.27 kB gzipped. |
| Resources | The original PostgreSQL container stayed healthy with `anchorkb_postgres-data` mounted. Verification used the existing disposable test fixtures and the read-only health checks. No schema, dependency changes outside the three approved pins and their resolved transitives, paid service, or browser installation was required. |

P2.5.1 local acceptance is complete.

### P2.5.1 resumed checkout verification

- Verified the existing `feat/phase-2-user-journey` checkout at `788b9d3` with an empty index and the same 22 checkpoint paths. The implementation and earlier acceptance evidence were already present.
- Reused the installed dependencies. Bundled npm 11.21.3 validated the full dependency tree. All 244 installed package versions checked matched the lockfile, including the three approved pins and their runtime or development classifications. The lockfile advisory audit reported zero findings.
- Reran every check from `scripts/verify.py` with an installed-tree check in place of the previously verified clean npm installation. All **130 Pytest tests** passed in 117.38 seconds. Ruff, backend OpenAPI, generated TypeScript drift, ESLint, TypeScript, **22 Vitest tests** and the production build passed. Temporary type generation was byte-identical and the changed-schema fixture was rejected.
- Repeated native Edge verification at 320, 390 and 1280 px, including keyboard focus, the skip link, mobile navigation, route recovery and healthy and stopped-API dashboard states. The minimum contrast across seven size-independent text and status color pairs was 5.91:1.
- Credential-value and whitespace checks passed on all 22 paths. The frontend source scan found no browser credential storage or console logging. PostgreSQL retained its original healthy container, volume, and revision `001_initial`. The database count check found no disposable test databases.

### P2.5.1 merge and hosted CI preflight

- Verified PR #11 merged `a9c65510fae3ad0d99251c33eade49a485e10a4d` from `feat/phase-2-user-journey` at base `788b9d3` as `b6342a4836cb4702b68e7280ff637d7d117dd70c`. Git and GitHub agree on 22 files, 2,925 insertions and 158 deletions. Local `main`, `origin/main` and GitHub's live `main` ref matched, with a clean index and working tree at intake. [PR #11](https://github.com/shivangi1713/AnchorKB/pull/11)
- The public repository's unchanged manual-only workflow uses one standard Ubuntu 24.04 runner with a public-visibility guard, read-only checkout and no paid services, dependency caches or artifact uploads. The merge retains the existing dotenv generator, blank optional CSRF field, Compose image, Python lockfiles and backend tests. Local collection found 130 backend tests, including seven CSRF configuration regressions. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/b6342a4836cb4702b68e7280ff637d7d117dd70c/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- Verified that the three approved npm pins are integrity-locked and compatible with Node 24.23.0, React 19.3.1 and TypeScript 5.9.3 per published metadata. The lockfile includes the Linux x64 Vite and Tailwind binaries. The shared script runs a clean `npm ci`, then `api:check` against the saved OpenAPI snapshot and committed declarations. Both OpenAPI checks passed locally at the merge. Linux execution is pending.
- GitHub returned zero runs for the merge at preflight. The owner approved hosted verification and manually dispatched run #7 on `main`. Native Edge results were verified separately on Windows.

### P2.5.1 hosted acceptance — 2026-12-07

Reviewed all 14 files in the authenticated log archive. GitHub metadata and the runner checkout confirmed `b6342a4836cb4702b68e7280ff637d7d117dd70c` on `main`. Run #7 passed on attempt 1 in **1 minute 41 seconds**. [Hosted run #7](https://github.com/shivangi1713/AnchorKB/actions/runs/47829246437) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/47829246437/job/146663487412)

| Check | Actual outcome |
| --- | --- |
| Ubuntu and dependency installation | Ubuntu 24.04.5, CPython 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-locked Python wheels and `pip check` passed. Clean `npm ci` installed 237 packages in 3 seconds. The install log reports the aggregate. The manifest and lockfile confirm `react-router@7.18.7`, `@tanstack/react-query@5.108.6` and `openapi-typescript@7.13.0`. The generator printed its pinned version. |
| PostgreSQL and backend | Fresh dotenv generation and the authenticated PostgreSQL 17 and pgvector health check passed. Ruff lint passed and all 32 checked files were formatted. **130 Pytest tests passed in 23.92 seconds**, with zero skips or deselections. Collection at the same merge confirmed the seven CSRF configuration cases. |
| OpenAPI and generated types | Backend snapshot verification and hosted `openapi-typescript --check` both passed. Independent regeneration at the merge on Windows reproduced the committed declarations byte for byte. The earlier isolated changed-schema test verified that drift fails the check. |
| Frontend automation and build | **22 Vitest tests passed** across four files. The 13 client tests include one test covering all 15 E01–E15 mappings, HTTP error normalization, bodyless 204 responses, CSRF headers, cancellation and rejection of late results. The other suites passed four health, three route-rendering and two query-scope cases. ESLint, TypeScript and the Vite production build passed. |
| Native browser evidence | The separate Windows Edge acceptance at 320, 390 and 1280 px covered keyboard navigation, responsive layout, route recovery and live dashboard states. The Ubuntu workflow ran the automated frontend checks. |
| Cleanup and credential review | The runner removed its disposable PostgreSQL container, network and volume. GitHub reported zero uploaded artifacts. The full archive scan found zero matches for checked local credentials, credential-bearing database URLs, unmasked runner secrets, raw session or CSRF values, and GitHub credentials. |

P2.5.1 is complete. Its hosted evidence is carried into the authentication frontend checkpoint.

## P2.5.2 authentication UI local acceptance

Verified `feat/frontend-auth` at `b6342a4836cb4702b68e7280ff637d7d117dd70c`. The index was empty and three P2.5.1 verification records were already modified when work began.

| Check | Actual outcome |
| --- | --- |
| Shared Windows CI checks | Ran `scripts/verify.py` with a process-local substitution of `npm ls --all --silent` for the already-installed locked npm tree. `pip check`, Ruff lint and format (32 files), backend OpenAPI and **130 Pytest tests** passed. The backend suite ran for 140.09 seconds. Bundled npm 11.21.3 passed the generated API type check, ESLint, TypeScript, Vitest and the Vite production build. No install was needed. |
| Frontend automated tests | **59 Vitest tests** across seven files, including all 22 existing tests and 37 new cases. New coverage includes validation and exact password preservation, safe return targets, auth-aware navigation, duplicate submission prevention, retryable errors, session generation and cancellation, cookie write ordering, cache clearing, and confirmed and uncertain logout. |
| Native Windows Edge and PostgreSQL | The installed Edge browser used a temporary profile, temporary Vite and FastAPI processes, and a disposable PostgreSQL database migrated to `001_initial`. Verified signed-out account-route protection, labeled forms and keyboard validation, registration redirect, duplicate enrollment feedback, rejection of a trimmed password, sign-in with the original password, rate limiting, authenticated reload, session expiry, confirmed logout, and recovery after API and logout network failures. Verified sign-in, registration and account layouts at 320, 390 and 1280 px. |
| Browser race and storage | With the actual login request delayed, **Cancel sign-in** locked the account view. The delayed request returned HTTP 200, then the frontend revoked that browser session and returned to sign-in with no session cookie. A simulated logout network failure hid account data until retry succeeded. Confirmed the HttpOnly and SameSite=Lax cookie attributes, empty localStorage and sessionStorage, and no session cookie available to JavaScript. |
| Cleanup and repository exclusions | The successful Edge checks removed their disposable database and stopped their temporary services. One earlier probe lost its cleanup connection. The marked fixture had no active connections and was removed separately. The final check found zero disposable databases. Development `anchorkb` remained at `001_initial` with zero users and sessions on the same healthy `anchorkb_postgres-data` volume. Root and frontend local env files, dependencies and build artifacts are Git-ignored. |

Local acceptance is complete.

### P2.5.2 merge and hosted CI preflight — 2026-12-07

- Verified that PR #12 merged implementation `70f92f8f868c64f2de85a85e259bdf129fdab661` from `feat/frontend-auth` at base `b6342a4` as `995719f63916fa5af1d768c8092b5e7ae7acc98d`. Git and GitHub agree on 18 files, 972 insertions and 8 deletions. Local `main`, `origin/main` and the live GitHub `main` ref matched. The index and working tree were clean at intake. [PR #12](https://github.com/shivangi1713/AnchorKB/pull/12)
- The repository is public. The merged workflow is still manual-only with a public visibility guard, one standard `ubuntu-24.04` job, read-only checkout, and fresh runner-local PostgreSQL credentials. It configures no paid service, dependency cache, or artifact upload. The backend, pinned Compose image, dotenv generator, Python and npm locks, typed API client, generated bindings, and shared verification script were unchanged by the merge. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/995719f63916fa5af1d768c8092b5e7ae7acc98d/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- Reran Vitest with the verbose reporter at the merge. All **59 tests** passed in seven files on Windows. The three added suites cover auth form rules, auth-route rendering and session lifecycle. The native Edge verification and delayed-login evidence above are separate from hosted automation.
- GitHub returned zero workflow runs for the merge at preflight. The owner approved manual dispatch on `main`. [AnchorKB checks](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml)

### P2.5.2 hosted acceptance

The GitHub run metadata and both runner checkouts independently confirmed `995719f63916fa5af1d768c8092b5e7ae7acc98d` on `main`. Both runs were manually dispatched and succeeded on attempt 1. Start times below are in IST (UTC+05:30).

| Run | Start | Duration | Outcome |
| --- | --- | --- | --- |
| [#8](https://github.com/shivangi1713/AnchorKB/actions/runs/47890275665) | 2026-12-07 23:54:39 | 1 min 33 s | Initial hosted acceptance. 130 Pytest in 20.04 s and 59 Vitest in 1.06 s. [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/47890275665/job/146878359750) |
| [#9](https://github.com/shivangi1713/AnchorKB/actions/runs/47984832956) | 2026-12-08 09:43:06 | 1 min 35 s | Additional verification of the same merge. 130 Pytest in 20.65 s and 59 Vitest in 1.10 s. [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/47984832956/job/147202637870) |

| Check | Actual outcome in both runs |
| --- | --- |
| Runner and locked installation | Standard Ubuntu 24.04.5 runner, Python 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-verified Python wheel installation and `pip check` passed. Clean `npm ci --ignore-scripts --no-audit --no-fund` installed 237 packages. |
| PostgreSQL and backend | Fresh dotenv generation succeeded. The pinned PostgreSQL 17 container passed its authenticated runtime-role pgvector health check. **130 Pytest tests** passed with no reported skips or deselections. The merged suite includes migration verification and session, Origin, CSRF, and fresh dotenv regressions. Ruff lint and format checks passed on 32 files. |
| Auth UI coverage | **59 Vitest tests** passed across seven files. The 37 auth cases comprise 21 session tests, seven route tests and nine form tests. The merged tests cover validation, exact passwords, auth success and failure, duplicate submissions, safe return paths, protected content, session restoration and expiry, stale-generation rejection, serialized login and logout, private request cancellation, cache cleanup and uncertain logout recovery. |
| Contract, tooling and build | Backend OpenAPI parity, generated TypeScript drift, ESLint and TypeScript passed. The production Vite build succeeded in 914 ms in each run. |
| Cleanup and review | Each runner removed its disposable PostgreSQL container, network and volume. GitHub reported zero uploaded artifacts. Both complete combined job logs contained 608 lines. Run #9 also supplied copies split by step. Review found no discrepancies in checks or outcomes, and scans found no matching local secret values, credential-bearing database URLs, raw session or CSRF values, unmasked disposable credential assignments, private keys or GitHub credentials. |
| Native Edge evidence | The separate Windows acceptance covered 320, 390 and 1280 px. After canceling a deliberately delayed login that returned 200, the browser journey verified server-session revocation and cookie cleanup. The hosted runs executed automated tests on Ubuntu. |

P2.5.2 is complete. Run #9 is repeat evidence for this checkpoint.

## P2.5.3 workspace UI local acceptance

Verified `feat/frontend-workspaces` at `995719f63916fa5af1d768c8092b5e7ae7acc98d` with an empty index and the three carried-forward P2.5.2 verification records unstaged.

| Check | Actual outcome |
| --- | --- |
| Shared Windows suite | Ran the shared CI checks through `scripts/verify.py` using `npm ls --all --silent` in place of reinstalling the unchanged locked tree. `pip check`, Ruff lint and format (32 files), OpenAPI parity, and **130 Pytest cases** passed. Pytest ran for 94.50 seconds. Bundled npm 11.21.3 passed generated-type drift, ESLint, TypeScript and the production build. |
| Frontend automated coverage | **108 Vitest cases** across ten files, 59 previous and 49 new. New cases cover workspace data and route rendering, contract validation, later-page membership scans, safe returns, cancellation, mutation ordering, error handling, and private cache cleanup. |
| Native Windows Edge and PostgreSQL | Used an isolated Edge profile, native Vite and FastAPI processes, and a disposable PostgreSQL database migrated to `001_initial`. Verified registration and sign-in to the empty dashboard, accessible name validation, creation and server-assigned administrator role, 106 membership-scoped results, URL pagination and reload, and an authorized deep link requiring both offsets 0 and 100. |
| Access changes and races | Verified admin rename, manager and member settings denial, and identical recovery for invalid, missing and foreign IDs. Live demotion hid the rename form and membership removal hid the workspace. A delayed E05 response was canceled during a switch. An E07 rename returned 200 after the browser switched workspaces, left the current view unchanged, and appeared in the original workspace after revalidation. |
| Layout and session safety | Checked 320, 390 and 1280 px with a 100-character name, including keyboard validation and picker Escape with focus restoration. Verified expiration, independent membership and role after signing in as a different account, logout, cookie cleanup, and empty web storage. |
| Cleanup and repository | Zero disposable databases remained. Development `anchorkb` stayed at `001_initial` with zero users and sessions on its existing volume. The 20 checkpoint paths passed whitespace and local credential checks. Local config, dependencies and built files are ignored. |

The first shared Windows run returned 503 in `test_local_postgres_is_ready_as_restricted_runtime_role` while a native browser fixture was running. The database was healthy afterward. The sequential rerun passed the full suite after the browser fixture and its temporary services stopped. The exact cause of the 503 was undetermined.

### P2.5.3 merge and hosted CI preflight

- Verified PR #13 merged implementation `d0c3d9c6cd93594e9c07d71f25a765495bbfedd3` from `feat/frontend-workspaces`, based on `995719f`, into `main` as `523eb1fa0200e5de4f04d69ce1c8c0e1fa2e2f25`. Git and GitHub agree on 20 files, 1,017 insertions and 11 deletions. Local `main`, `origin/main` and the live GitHub ref matched. The index and working tree were clean at intake. [PR #13](https://github.com/shivangi1713/AnchorKB/pull/13)
- The repository is public. The manual-only workflow uses one standard `ubuntu-24.04` job with a public-repository guard and read-only checkout. It configures no paid services, dependency caches or artifact uploads. The merge preserves the dependency locks, generated API types, shared verification script, backend tests, Compose configuration and database scripts. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/523eb1fa0200e5de4f04d69ce1c8c0e1fa2e2f25/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- The runner generates fresh database credentials before starting the pinned PostgreSQL image. Compose waits for an authenticated runtime-role query that confirms pgvector. The existing tests exercise both readiness and failure paths. The cleanup step removes the runner's disposable database services and volume. [Database configuration](../compose.yaml)
- Reran Vitest with the verbose reporter at the merge. All 108 tests passed across ten files, including the 49 cases added for workspace management. The real delayed-rename, role-change and membership-removal browser evidence remains in the native Edge record above.
- GitHub reported zero runs for the merge at preflight. The owner approved one manual dispatch on `main`. [AnchorKB checks](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml)

### P2.5.3 hosted acceptance

Validated the GitHub metadata and reviewed all 14 entries in the job log archive. Run #10 was manually dispatched on `main`, checked out `523eb1fa0200e5de4f04d69ce1c8c0e1fa2e2f25`, and succeeded on attempt 1. It ran from 14:21:26 to 14:22:54 IST on 2026-12-08, a duration of **1 minute 28 seconds**. [Hosted run #10](https://github.com/shivangi1713/AnchorKB/actions/runs/48023569298) · [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/48023569298/job/147330470207)

| Check | Actual outcome |
| --- | --- |
| Hosted environment and dependencies | Ubuntu 24.04.5, Python 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-verified Python wheels installed successfully and `pip check` passed. Clean `npm ci --ignore-scripts --no-audit --no-fund` installed 237 packages from the lockfile. |
| PostgreSQL and backend | The runner generated its own dotenv credentials. The pinned PostgreSQL 17 and pgvector container passed the authenticated runtime-role health check. **130 Pytest cases** passed in 20.29 seconds. The merged suite includes E05–E07 ordering, scoped totals, atomic creation and first-admin assignment, guarded rename and post-lock checks after role change or removal, plus authentication, Origin, CSRF and migration regressions. Ruff lint and format passed for 32 files. |
| Workspace and auth UI automation | **108 Vitest cases** passed across ten files in 1.65 seconds. The 49 new cases include 28 data and return-route cases, 13 scoped read and mutation cases, and eight route rendering cases. Coverage includes pagination, safe internal returns, fresh membership gating, later-page scans, role-specific settings, cancellation and stale-response rejection, original-scope refresh, and identity and session cleanup. The 59 previous cases include auth-generation and logout regressions. |
| Contracts, tooling and build | OpenAPI parity, generated TypeScript drift, ESLint, and TypeScript passed. Vite built the production frontend in 1.00 second. |
| Cleanup and credentials | The cleanup step removed the runner container, network and volume. GitHub reported zero uploaded artifacts. The archive scan found no matches for local secrets, credential-bearing database URLs, unmasked disposable credentials, raw session or CSRF values, private keys, or GitHub credentials. |
| Native Edge evidence | The separate Windows checks at 320, 390 and 1280 px verified live role-demotion and membership-removal recovery. A delayed rename returned HTTP 200 after switching workspaces, left the new view unchanged, and appeared in the original workspace on return. The cause of the initial local readiness 503 remains undetermined. The full sequential rerun passed. |

P2.5.3 is complete. Run native browser fixtures and the full local CI suite sequentially on the 8 GB workstation. [Frontend runbook](LOCAL_FRONTEND.md#run-the-local-ci-equivalent)

## P2.5.4 membership UI local acceptance

Verified `feat/frontend-memberships` at `523eb1fa0200e5de4f04d69ce1c8c0e1fa2e2f25` with an empty index and four carried-forward documentation updates.

| Check | Actual outcome |
| --- | --- |
| Native Windows Edge | Used a temporary Edge profile, native Vite and FastAPI, and a migrated disposable PostgreSQL database with synthetic accounts. Verified member-scoped pagination across 27 rows, a paginated direct settings return after sign-in, existing-account enrollment with mixed-case email, missing account, duplicate membership, changes across the three roles, removal, and accessible validation and confirmation focus at 320, 390 and 1280 px. |
| Authorization and races | Verified admin-only listing, manager direct-route denial before E08, external demotion to member, recovery after both last-admin conflicts, self-demotion, and self-removal. Canceling a delayed E08 read during a workspace switch discarded its response. An E10 request completed with HTTP 200 after switching and showed its result only when revisiting the original scope. Expiry redirected to sign-in and logout cleared browser auth access. |
| Database effects | The removed account and its membership in another workspace remained. SQL verification found that only its conversation in the selected workspace was deleted. The API regression suite covers preservation of existing sessions. |
| Sequential local CI | `pip check`, Ruff lint and format (32 files), OpenAPI and generated-type verification, ESLint, TypeScript, and production build passed. **130 Pytest tests** passed in 86.52 seconds and **133 Vitest tests** passed across 11 files, including 25 new cases. Used bundled npm 11.21.3 and verified the installed locked tree with `npm ls --all --silent` in place of reinstalling it. |
| Cleanup and repository | Zero disposable databases remained after both verification suites. Development `anchorkb` stayed at revision `001_initial` with zero users and sessions on its existing healthy volume. Credential and whitespace scans passed for all 15 checkpoint paths. |

The database container was stopped at intake. Starting the existing container with its original named volume restored local readiness. The browser verification process and temporary API and frontend were stopped and the disposable database was removed before starting the full local suite. One earlier browser harness run reached the existing rate limit while repeating the journeys. The final harness used a fresh temporary API process between scenarios.

### P2.5.4 merge and hosted CI preflight

- Verified that PR #14 merged implementation `1d6d0c9b4b61bb664ea8fb1e670791659c4ddf6a` from `feat/frontend-memberships` at base `523eb1f` as `8d9413a02ead815e25494c533803b4d5df6494c1`. Git and GitHub agree on 15 changed files, 661 insertions and 15 deletions. Local `main`, `origin/main` and live GitHub `main` matched with a clean index and working tree at intake. [PR #14](https://github.com/shivangi1713/AnchorKB/pull/14)
- AnchorKB is public. The unchanged workflow uses one manually dispatched standard `ubuntu-24.04` job gated on public visibility, with read-only checkout and no paid services, dependency caches, or artifact uploads. The merge preserves both dependency locks, Compose and the dotenv generator, the shared verification script, backend regressions and generated API types. The runner creates fresh credentials, waits for authenticated PostgreSQL and pgvector readiness, and disposes of its temporary database resources. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/8d9413a02ead815e25494c533803b4d5df6494c1/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- GitHub reported zero runs for the merge at preflight. The owner approved manual dispatch on `main`. [AnchorKB checks](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml)
- Reran Vitest and the generated API type check on the merged checkout. All 133 Vitest cases passed across 11 files, including the 25 new membership cases. The API type check passed. The membership race and viewport evidence above comes from native Windows Edge.

### P2.5.4 hosted acceptance

GitHub metadata and the runner checkout both confirmed `8d9413a02ead815e25494c533803b4d5df6494c1` on `main`. The manually dispatched run succeeded on its first attempt on 2026-12-08 from 18:57:47 to 18:59:19 IST, a duration of **1 minute 32 seconds**. Reviewed all 14 archive entries and confirmed each job step succeeded. [Hosted run #11](https://github.com/shivangi1713/AnchorKB/actions/runs/48070404058) · [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/48070404058/job/147491427313)

| Check | Actual outcome |
| --- | --- |
| Ubuntu and dependencies | Ubuntu 24.04.5, Python 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-verified Python wheels and `pip check` passed. Clean `npm ci --ignore-scripts --no-audit --no-fund` installed 237 packages from the lockfile. |
| Database and backend | Generated fresh runner-local dotenv credentials. PostgreSQL 17 and pgvector passed the runtime-role health check. **130 Pytest tests** passed in 20.32 seconds, including the existing membership authorization, scoped pagination, enrollment errors, role changes and removal, last-admin serialization, session preservation, post-lock permission rechecks, Origin, CSRF and migration cases. |
| Frontend | **133 Vitest tests** passed across 11 files, including all **25 new membership cases**. Verified the E08–E11 request and response mapping, pagination and ordering, role checks, operation-specific errors, actor-access classification, cancellation, scoped cache cleanup and duplicate-write guarding. The previously verified workspace and auth suites cover stale generations, expiry, logout and delayed mutation handling. |
| Contracts, tooling and build | Ruff lint and formatting passed across 32 files. OpenAPI parity, generated TypeScript drift, ESLint and TypeScript passed. The production Vite build succeeded in 991 ms. |
| Cleanup and credentials | The runner removed its disposable PostgreSQL container, volume and network. GitHub reported zero uploaded artifacts. The full archive scan found no matches for local secrets, credential-bearing database URLs, unmasked disposable credentials, raw session or CSRF values, private keys or GitHub credentials. |
| Native Edge | Separate Windows verification at 320, 390 and 1280 px exercised immediate privileged-data cleanup on self-demotion and self-removal, external role-change recovery, cancellation of delayed E08 during a switch, and a delayed E10 HTTP 200 result that appeared only when returning to its original workspace. |

P2.5.4 is complete. Continue running native browser fixtures and full local CI sequentially. The P2.5.3 local readiness 503 remains documented with its cause undetermined.

## P2.5.5 knowledge-base UI local acceptance

Verified `feat/frontend-knowledge-bases` at `8d9413a02ead815e25494c533803b4d5df6494c1` with an empty index and three carried-forward documentation updates.

| Check | Actual outcome |
| --- | --- |
| Native Windows Edge | The temporary Edge profile, native API and Vite used a migrated disposable PostgreSQL database. Verified admin and manager create, rename and delete, member read-only access, safe paginated deep links, restoration of the last valid page after deletion, name validation and case-insensitive duplicate feedback. A 100-character name fit at 320, 390 and 1280 px. Keyboard checks included validation focus, initial delete-dialog focus and Escape with focus restoration. |
| Empty-only deletion | Verified HTTP 204 on empty deletion and stable UUID across rename and delete. A KB with a synthetic failed document returned HTTP 409 and remained visible. A database check confirmed the document was retained. |
| Isolation and authorization | A delayed list request was canceled on workspace switch and its response did not reach the new view. A delayed rename returned HTTP 200 after the switch and appeared only on return to its original workspace. Verified demotion to read-only, membership removal, foreign direct-route request suppression, expiry and logout. |
| Sequential local CI | `pip check`, Ruff lint and formatting, backend OpenAPI and generated type checks, ESLint, TypeScript and Vite production build passed. **130 Pytest** passed in 91.41 seconds, including the existing concurrent deletion and insertion tests. **149 Vitest** passed across 12 files, including 16 new KB cases. Bundled npm 11.21.3 verified the installed locked dependency tree in place of reinstalling it. |
| Cleanup and repository | Zero disposable databases remained. Development `anchorkb` stayed at revision `001_initial` with zero users, sessions and KB rows on the same healthy volume. Credential and whitespace scans passed for the 14 checkpoint paths. |

The browser fixture and its temporary services stopped and its disposable database was removed before full local CI began. The earlier P2.5.3 readiness failure remains documented with an undetermined cause.

### P2.5.5 merge and hosted CI preflight

- PR #15 merged `197b12e5935d873935ebb8e1e3a2fe615249cec1` from `feat/frontend-knowledge-bases`, based on `8d9413a`, as `834153c9a342b9db21fadd6ce598f332157a16f8`. The local and remote main refs, feature ref, and change totals agreed. There were 14 changed files, 629 insertions and six deletions. The index and worktree were clean at intake. [PR #15](https://github.com/shivangi1713/AnchorKB/pull/15)
- The public repository uses a manual-only public-gated standard `ubuntu-24.04` job. The workflow uses read-only checkout, generates fresh runner-local database credentials, waits for authenticated PostgreSQL and pgvector readiness, and removes its disposable resources. It requires no paid service, dependency cache or artifact upload. The merge preserved Compose, both dependency locks, all backend tests, the generated client types and the shared CI script. [Merged workflow](https://github.com/shivangi1713/AnchorKB/blob/834153c9a342b9db21fadd6ce598f332157a16f8/.github/workflows/ci.yml) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- The owner approved a manual dispatch. GitHub reported zero runs for this commit at preflight. [AnchorKB checks](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml)
- Reran the merged Windows frontend with bundled npm. All 149 Vitest tests passed across 12 files, including 16 knowledge-base cases. The generated API type check also passed. The separate native Edge results above cover browser interaction and delayed requests.

### P2.5.5 hosted acceptance

GitHub metadata and the runner checkout both confirmed `834153c9a342b9db21fadd6ce598f332157a16f8` on `main`. Manual run #12 passed on attempt 1 on 2026-12-08 from 23:50:03 to 23:51:46 IST. Total duration was **1 minute 43 seconds**, and the verification job took **1 minute 36 seconds**. Reviewed the combined job log and runner system log, totaling 628 lines. All job steps succeeded. [Hosted run #12](https://github.com/shivangi1713/AnchorKB/actions/runs/48128924694) · [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/48128924694/job/147699484580)

| Check | Actual outcome |
| --- | --- |
| Environment and dependencies | Ubuntu 24.04.5, Python 3.11.9, Node 24.23.0 and npm 11.21.3. Hash-verified Python wheel installation and `pip check` passed. Clean `npm ci --ignore-scripts --no-audit --no-fund` installed 237 packages from the committed lockfile. |
| Database and backend | Fresh runner-local dotenv configuration and authenticated PostgreSQL 17 and pgvector readiness passed. **130 Pytest tests** passed in 25.99 seconds. The suite covers list roles, scoped totals, write permissions, case-insensitive names, UUID preservation, empty-only deletion and both outcomes of the concurrent document insertion/deletion race. It also covers authentication, sessions, Origin and CSRF. |
| Frontend and tooling | **149 Vitest tests** passed across 12 files, including all **16 new KB tests**. The KB suite covers role-based rendering, request scope and order, pagination, conflict and 204 handling, UUID validation, cancellation and original-scope invalidation. Existing workspace and session cases cover delayed effects and auth-generation changes. Ruff lint and formatting, OpenAPI parity, generated type drift, ESLint and TypeScript passed. Vite built the frontend in 1.43 seconds. |
| Cleanup and credentials | The runner removed its disposable container, network and volume. GitHub reported zero uploaded artifacts. The archive scan found no matches for local credentials, GitHub tokens, credential-bearing database URLs, raw session or CSRF values, unmasked runner passwords or private keys. |
| Native Windows Edge | The earlier separate browser run at 320, 390 and 1280 px verified keyboard focus, a 100-character KB name, HTTP 204 for empty deletion, HTTP 409 for nonempty deletion with the seeded document retained, canceling a delayed read, and a delayed rename visible only on return to the original workspace. |

P2.5.5 is complete. The P2.5.3 readiness 503 remains recorded with its cause undetermined. Keep native browser and full CI execution sequential.

### P2.5.6 dependency and environment preflight

- Registry checks confirmed the proposed package versions and their dependencies. npm Bulk Advisory and OSV returned no matches for the five exact npm package versions. The installed dependency tree and Chromium have their own acceptance checks. [Dependency evidence](IMPLEMENTATION_PLAN.md#dependencies-licensing-and-resource-estimates)
- HEAD requests confirmed the exact Chromium Headless Shell build 1255 archives at 129,830,431 bytes on Windows x64 and 131,851,262 bytes on Linux x64. Windows FFmpeg and the dependency checker add 1,792,261 bytes. Linux FFmpeg adds 2,302,701 bytes. No archive bodies or npm packages were downloaded. [Browser manifest](https://github.com/microsoft/playwright/blob/v1.65.2/packages/playwright-core/browsers.json)
- The workstation reported Node 24.23.0, npm 11.21.3, 51.11 GiB free on C, 726.01 GiB on D and 0.46 GiB available RAM in the snapshot. Package installation, browser launch, accessibility scans and the integrated browser suite await approval.

#### 2026-12-09 workstation recheck

- Windows reported 7.75 GiB physical memory and 0.79 GiB available initially. Later performance-counter samples showed 477–489 MiB available. Free space was 48.82 GiB on C and 726.04 GiB on D.
- Docker responded on `desktop-linux` with four visible CPUs and about 5.79 GiB guest-visible RAM. The running WSL2 `docker-desktop` VM process used about 0.95–1.00 GiB of working set. In the later snapshot, the Docker Desktop and backend process groups used 123 and 122 MiB of working set. There were no running containers. `anchorkb-db-1` was stopped with exit code 255, `OOMKilled=false`, and its existing `anchorkb_postgres-data` mount. The exit cause is undetermined.
- No AnchorKB API, Vite or test worker was identified, and ports 5173, 4173 and 8000 had no listener. The native PostgreSQL listener remained on 5433. In the two host process snapshots, Chrome had 13–14 processes using 363–775 MiB combined working set. VS Code had 15 processes using 672–698 MiB. Working-set sums can include shared memory.
- Before the browser suite, close unused browser tabs or windows and idle workloads through their own UI. Keep Docker available for the fixture. Recheck available memory after bringing the existing database back to authenticated readiness. Target at least 2 GiB available, preferably near 3 GiB. No services, settings, limits or persistent data were changed for this recheck.

### P2.5.6 Windows implementation evidence

| Check | Actual outcome |
| --- | --- |
| Repository at intake | `feat/phase-2-browser-verification`, `HEAD` and `origin/main` at `834153c9a342b9db21fadd6ce598f332157a16f8`. The index was empty. The three prior progress files were modified and unstaged. |
| Dependency audit and install | Bundled npm 11.21.3 resolved the two approved exact pins and their three transitive packages. The lockfile includes the registry integrity hashes. The full `npm audit --json` reported **0 advisories** across all severities. Locked `npm ci --ignore-scripts --no-audit --no-fund` installed 243 packages. |
| Browser download | The locked Playwright CLI downloaded Chromium Headless Shell **1255** (`159.0.8154.6`), FFmpeg **1013** and Winldd **1007** into the external D-drive cache. Installed files totaled 290.8 MiB. Windows browser launch and Axe results remain pending. |
| PostgreSQL | Restarted the existing `anchorkb-db-1` on Docker 29.10.1 / WSL2, with the same `anchorkb_postgres-data` volume and loopback binding. PostgreSQL was healthy. Authenticated SQL identified PostgreSQL 17.12, pgvector 0.8.7, runtime DML access and no schema `CREATE`. The migration role confirmed revision `001_initial`. The previous shutdown showed exit 255 and `OOMKilled=false`. Its cause remains undetermined. The earlier P2.5.3 readiness 503 retains its separate undetermined cause. |
| Local regression | `scripts/verify.py` exited 0. `pip check`, Ruff lint and formatting, OpenAPI, generated API types, ESLint and TypeScript passed. **130 Pytest cases** passed in 242.34 s and **149 Vitest cases** in 23.37 s across 12 files. Vite built the frontend in 11.35 s. |
| Disposable service smoke | `scripts/verify_browser.py --services-only` created and marked a fixture database, applied `001_initial`, verified direct FastAPI and Vite-proxied readiness and exited 0. The former listeners were gone. Authenticated follow-up found zero verification databases and zero development users, sessions and workspaces. The run-owned temporary directory was removed. A direct fixture invocation naming `anchorkb` was rejected with exit 1 before opening a connection. |
| Browser discovery and fixtures | The locked Playwright CLI listed **8 tests in 3 files** without launching a browser. A separate invocation verified all seven fixture operations in a marked disposable database. Browser results and accessibility findings require execution. |
| Workstation and remaining gates | Measured free physical RAM was **347 MiB** after the existing database came up. The full launcher refused to start Chromium at **901 MiB**, below the 2 GiB threshold. The full Chromium suite and manual accessibility review are pending on this machine. Hosted Ubuntu execution remains pending separate dispatch approval. |

After the owner closed unused applications, three idle samples showed **1,123–1,205 MiB** available out of **7,933 MiB**. PostgreSQL remained healthy on its original volume and used **65.71 MiB** of its 512 MiB container limit. A second services-only smoke passed, including authenticated pgvector readiness. Follow-up again found zero disposable databases and no browser-run temporary directories.

### P2.5.6 revised browser acceptance

| Check | Evidence and status |
| --- | --- |
| Windows Playwright | **Resource-blocked.** Owner-reported on 2026-12-09, **0.25 GiB available of 7.75 GiB total**. The approved Windows browser threshold is **2 GiB**. No local Chromium execution was attempted for this revision. |
| Preserved Windows results | The earlier `scripts/verify.py` result remains **130 Pytest passed, 149 Vitest passed** with both API contract checks, linting, formatting, type checks and the production build. The existing audit found **0 advisories**. Prior services-only readiness and teardown evidence remains valid for that run. |
| Dispatch preflight | Read-only repository metadata confirmed `shivangi1713/AnchorKB` is public with default branch `main`. `git ls-remote --symref origin HEAD refs/heads/feat/phase-2-browser-verification` showed `main` at `834153c9a342b9db21fadd6ce598f332157a16f8` and no feature ref at review time. The default branch registers `ci.yml` with `workflow_dispatch`. Run #12 is prior successful manual CI evidence. GitHub documents dispatching the existing workflow using the pushed feature ref. Actual feature dispatch is pending. [Run #12](https://github.com/shivangi1713/AnchorKB/actions/runs/48128924694) · [Manual dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) |
| Workflow and lock review | In-memory YAML and lock checks passed for the public visibility guard, standard `ubuntu-24.04`, read-only checkout, locked installs, matching browser paths, stage order and always-run Compose teardown. The run and attempt now scope the Compose project. Installed Playwright and Axe match the npm lock. The repo-local Playwright `--version` reported **1.65.2**. `install --dry-run --only-shell chromium` selected Headless Shell and its platform helpers on Windows. The manifest pins Shell revision **1255**, version **159.0.8154.6**. Actual Ubuntu system dependency installation, Chromium launch and cleanup remain pending. |
| Browser source review | Static inventory confirmed **8 cases**, **18 planned Axe scans** and one workspace test per grep filter. Axe **4.14.1** provided rules for all five configured tags. An in-memory launcher check simulated a failed browser batch and confirmed that the remaining batches ran through the stub and the launcher reported failure. Added the workspace picker scan, delayed role-change isolation, duplicate KB rename and last-page deletion recovery. Axe logs flag rules for manual review. |
| Checks executed for this revision | The installed `.venv` passed `ruff check --no-cache backend scripts` and `ruff format --check --no-cache backend scripts`. The installed frontend tools passed `node .\node_modules\typescript\bin\tsc --noEmit` and `node .\node_modules\eslint\bin\eslint.js .` from `frontend`. `git diff --check` passed. An ignore check covered local credentials, dependencies, browser outputs, storage and model files. The index was empty. |
| Hosted acceptance | **Pending** owner-approved provisional branch checkpoint, push and dispatch. Record branch SHA, run link and duration, all eight case results, zero skips, all Axe scan results, E01–E15 outcomes and both launcher and Compose teardown evidence. |
| Manual Edge acceptance | **Pending** sufficient workstation memory and hands-on verification. The launcher now has a manual mode for a marked disposable database. An in-memory check reached the four readiness gates and confirmed that the service, temporary directory and database contexts unwound after a simulated input failure. Record the viewport, interaction, outcome and any Axe rules needing manual review. Automated Axe results cover the selected states and rules. |

### P2.5.6 hosted run #13

Manual run #13, attempt 1, executed on `feat/phase-2-browser-verification` at `35a5bf629cb76b706f7d891e661b93210c1d72c2`. Runner checkout printed the same full SHA. The run lasted **3 min 7 s** on 2026-12-10 from **14:10:25 to 14:13:32 IST**. Job `verify` took **3 min**. Codex reviewed the authenticated archive in memory, including the combined job log, individual steps and runner system log. The archive had 14 entries and 2,347 lines including repeated content. PR #16 was independently confirmed open and in draft at the same SHA. [Run #13](https://github.com/shivangi1713/AnchorKB/actions/runs/48506831851) · [Job log](https://github.com/shivangi1713/AnchorKB/actions/runs/48506831851/job/149014770468) · [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)

| Check | Actual result |
| --- | --- |
| Ubuntu and locked Python dependencies | **Passed.** Standard Ubuntu 24.04.5, Python 3.11.9 and Node 24.23.0. The hash-locked wheel install and `pip check` succeeded. |
| PostgreSQL and pgvector | **Passed.** Fresh runner dotenv and the pinned database image reached authenticated health. The browser launcher confirmed pgvector 0.8.7 with runtime access in each fixture. |
| Backend regressions and tools | **Passed.** 130 Pytest tests in 27.31 s, Ruff lint and format on 33 files, and OpenAPI snapshot verification. |
| Clean frontend install and checks | **Passed.** npm 11.21.3 installed 242 packages in 4 s. Generated API types, ESLint and TypeScript passed. Vitest passed 149 cases across 12 files in 2.78 s. The production build took 1.44 s. |
| Browser installation and startup | **Passed.** Ubuntu browser dependencies, Chromium Headless Shell 159.0.8154.6 (revision 1255) and FFmpeg 1013 installed. All six serial batches migrated a marked disposable database to `001_initial` and reached FastAPI and Vite readiness. Each batch used one Chromium worker. |
| Integrated browser step | **Failed.** Step 9, **Run integrated browser and accessibility checks**, exited 1 after 68 s. All eight tests started, five passed, three failed and zero were skipped. Full E01–E15 acceptance remains incomplete. |
| Axe | **14 scans with no violations, one failed, three not reached.** The workspace switcher was the only completed scan to flag `color-contrast` for manual review. The available log recorded the rule ID without node selectors for that manual-review item. |
| Cleanup | All six API processes logged graceful shutdown. Three successful batches printed the launcher cleanup summary. The failed batches also unwind the service, temp-directory and database contexts, but the summary is after the exception path and was absent. The archive contains no teardown exception. Step 10 confirmed removal of the runner container, network and volume, including its database files. There is no independent failed-batch browser process or directory inventory in the log. |
| Credential review | The archive scan found no matching local or access credentials, unmasked session cookies, CSRF values, database passwords, credential-bearing database URLs, GitHub tokens, authorization values or private keys. Four masked markers appeared. GitHub reported zero uploaded artifacts. |

| Playwright case | Actual outcome |
| --- | --- |
| E01–E04 registration, session recovery, expiry and revocation | **Failed** at `frontend/e2e/auth.spec.ts:32` and `frontend/e2e/support.ts:55`. Initial registration returned 201. Duplicate registration expected 409 but `page.waitForResponse` timed out after 15,000 ms. No matching response was observed. The logs do not establish whether the form dispatched a request. Subsequent login, recovery, expiry and revocation assertions in this case and the protected-account and session-unavailable Axe scans were not reached. |
| Authentication reflow and keyboard feedback at 320 px | **Passed**, including Axe. |
| Authentication reflow and keyboard feedback at 390 px | **Passed**, including Axe. |
| Delayed login cancellation, revocation and identity change | **Passed.** |
| E05–E07 workspace access, switching and delayed rename | **Passed.** Two Axe scans found no violations. The open switcher flagged manual contrast review. |
| E08–E11 administer memberships and isolate access changes | **Failed** at `frontend/e2e/workspace.spec.ts:122` and `frontend/e2e/support.ts:63`. Axe `label-content-name-mismatch` targeted `.member-row-actions > .button-secondary.button[type="button"]:nth-child(2)` in administrator settings. `WorkspaceMembers.tsx:33`–`35` renders **Change role** with the accessible name **Review role change for [account]**. Axe expected zero violations and reported one. The remaining assertions in this case and the member-removal confirmation scan were not reached. |
| E12–E15 authorize knowledge bases and isolate delayed responses | **Failed** at `frontend/e2e/workspace.spec.ts:328`. The first gated list response was HTTP **429** where **200** was required. This route uses the unchanged authenticated 60-request sliding window keyed to the account in `backend/app/auth/router.py:106`. The run did not log a request-by-request budget. Five Axe scans and earlier role, conflict, deletion and delayed-rename checks ran. The final delayed read and subsequent isolation assertions did not complete. |
| E05 E08 E12 E15 verify scope, totals and pagination recovery | **Passed**, including the paginated picker scan. |

The confirmed application issue is the role button's accessible name. The knowledge-base failure is a test scenario hitting an active rate limit. Duplicate registration requires an observable form and request check to identify the exact cause. The archive has no evidence of memory exhaustion or failed browser startup. The proposed follow-up stays on the same branch and draft PR, and keeps all eight tests, 18 Axe scans and current security controls. Manual Edge remains pending. No corrective source or workflow edits were made during investigation.

Corrective checkpoint approved after run #13. The changes below preserve the original run evidence and await a hosted rerun:

1. The second registration now waits for a ready form and enabled submit control, verifies input state without logging values, and distinguishes missing requests, failed requests and received responses. It still requires HTTP 409 and the duplicate-account message. The exact cause of the original timeout remains undetermined, and application authentication logic is unchanged.
2. The member button now starts its accessible name with **Change role** and includes the account identifier. The membership test checks the visible and accessible label across three rows and retains the Axe violation assertion. Axe diagnostics report rule IDs and sanitized structural selectors for violations and manual-review items, including a future switcher contrast result.
3. The final delayed KB read now runs at the start of the isolated pagination case. It still requires an authenticated HTTP 200 and holds the real response until the destination workspace's KB list displays. The test verifies the source rows remain absent after releasing the response. The delayed rename and role and deletion cases remain in their original test. The production rate limit and one-worker configuration are unchanged.
4. The launcher verifies its tracked child process exits and the absence of the temporary directory and exact disposable database after each returned browser batch, before propagating a nonzero result. The always-run workflow teardown is unchanged. Draft PR #16 awaits the corrective commit and a separately approved hosted dispatch. Manual Edge checks remain pending.

#### Corrective Windows verification

| Check | Actual result |
| --- | --- |
| Full local regression | `scripts/verify.py` exited 0. Dependency integrity checks, Ruff lint and formatting on 33 files, both API contract checks, ESLint and TypeScript passed. **130 Pytest tests** passed in **133.11 s**, **149 Vitest tests** passed across 12 files in **12.01 s**, and the Vite production build passed in **5.85 s**. Bundled npm 11.21.3 installed 243 locked packages. |
| Browser verification inventory | Playwright discovery listed **8 cases in 3 files**. Static inspection accounted for **18 planned Axe scans**, with no added skip or rule suppression. The delayed E12 test moved to the pagination case with its real authenticated response and cross-workspace assertions. Existing E01–E15 checks, backend authorization and dependency locks remain intact. |
| Focused non-browser checks | A Node harness verified missing, failed, response-less, and HTTP 409 observation paths plus listener removal. A separate check verified structural Axe selectors and redaction of ID and attribute values. These checks did not exercise a rendered page. |
| Readiness and teardown | After the full regression suite, three local disposable batches reached `001_initial`, pgvector and native service readiness. A services-only path and controlled test-child exits **0** and **7** each verified termination of tracked processes, removal of the temporary directory, and absence of the exact disposable database. Exit 7 propagated after verification. A follow-up query found **zero leftover disposable databases**. The existing PostgreSQL container used its original volume. |
| Remaining verification | Windows was below the 2 GiB gate. No Chromium launched. The stub does not provide evidence about Chromium processes or actual Axe results. The corrective hosted run must prove the duplicate-registration path, the corrected label across multiple rows, the delayed KB read and all eight cases and 18 scans. Native Edge accessibility checks at 320, 390 and 1280 px remain open, including switcher contrast. |

### P2.5.6 hosted run #14

Manual run #14, attempt 1, checked out `8e38bb67d11d78b312f70b20169c31a1cb46f149` on `feat/phase-2-browser-verification`. The job confirmed the full SHA with `git log -1`. The run lasted **2 min 56 s** on 2026-12-10 from **15:21:51 to 15:24:47 IST**. Job `verify` took **2 min 51 s**. Codex reviewed the complete authenticated archive in memory, including 14 entries and 2,289 lines counting duplicate step output. Step 9 **Run integrated browser and accessibility checks** was the only failed step and exited 1. PR #16 remains open and in draft at this SHA. [Run #14](https://github.com/shivangi1713/AnchorKB/actions/runs/48518957508) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/48518957508/job/149056349379) · [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)

| Check | Actual result |
| --- | --- |
| Runner and dependencies | **Passed.** Single standard `ubuntu-24.04` runner on Ubuntu 24.04.5. Python 3.11.9, hash-locked wheel install, Node 24.23.0, and npm 11.21.3. Clean npm installed 242 locked packages in 4 s. |
| Backend, frontend and build | **Passed.** `pip check`, Ruff lint and formatting on 33 files, OpenAPI and generated types, ESLint and TypeScript. All 130 Pytest passed in 27.31 s. All 149 Vitest passed across 12 files in 2.85 s. Vite built in 1.46 s. |
| Database and browser startup | **Passed.** PostgreSQL health checked authenticated pgvector. All six serial browser batches migrated their isolated database to `001_initial`, checked pgvector 0.8.7, and reached direct FastAPI and Vite-proxied readiness. Ubuntu browser dependencies, Chromium Headless Shell 159.0.8154.6 revision 1255, and FFmpeg 1013 installed. Each batch used one Chromium worker. |
| Playwright and Axe | **Failed.** All eight cases ran, six passed, two failed, zero skipped. Sixteen Axe scans completed without violations. The account and session-recovery scans were not reached. The workspace switcher flagged a manual contrast item. |
| Cleanup | **Passed for tracked resources.** Six `Cleanup verified` messages covered all batches including both failures. The launcher checked the API, Vite and Playwright child exit status, the exact run database and the temporary directory. All six Uvicorn processes logged graceful shutdown. The archive contains no independent Chromium descendant-process listing. Always-run step 10 removed the run-scoped Compose container, network and volume. |
| Credential review | **No matches found** for known local credentials or common unmasked password, token, cookie, database URL, authorization and private-key patterns. Four masked markers appeared. GitHub reported zero uploaded artifacts. |

| Browser case | Run #13 | Run #14 |
| --- | --- | --- |
| E01–E04 registration, recovery, expiry and revocation | Failed waiting for duplicate response | Duplicate 409 and duplicate UI error passed. Failed filling the email field before invalid sign-in. |
| Authentication keyboard and reflow at 320 px | Passed | Passed |
| Authentication keyboard and reflow at 390 px | Passed | Passed |
| Delayed login cancellation, revocation and identity change | Passed | Passed |
| E05–E07 workspace access, switching and delayed rename | Passed | Passed |
| E08–E11 membership administration and access changes | Failed membership Axe | Corrected button and both membership Axe scans passed. Failed on a later session lookup with HTTP 429. |
| E12–E15 KB authorization, mutation and isolation | Failed on delayed KB list HTTP 429 | Passed, including delayed rename and original-scope refresh. |
| E05 E08 E12 E15 scope and pagination | Passed | Passed, including moved delayed KB GET 200 and destination-scope assertions. |

| Axe state | Run #13 | Run #14 |
| --- | --- | --- |
| Landing | Passed | Passed |
| Sign-in form | Passed | Passed |
| Registration form | Passed | Passed |
| Registration validation | Passed | Passed |
| Protected account | Not reached | Not reached |
| Session unavailable and recovery | Not reached | Not reached |
| Registration errors at 320 px | Passed | Passed |
| Registration errors at 390 px | Passed | Passed |
| Workspace dashboard | Passed | Passed |
| Open workspace switcher | Passed with manual contrast review | Passed with manual contrast review and a sanitized selector |
| Workspace settings and membership | Failed `label-content-name-mismatch` | Passed |
| Member removal confirmation | Not reached | Passed |
| KB page | Passed | Passed |
| KB creation dialog | Passed | Passed |
| Duplicate KB validation | Passed | Passed |
| Long-name KB deletion dialog at 320 px | Passed | Passed |
| Long-name KB deletion dialog at 390 px | Passed | Passed |
| Workspace picker with pagination | Passed | Passed |

The auth case passed registration `201`, signed-out navigation, duplicate `409`, `aria-invalid` and duplicate text. At `frontend/e2e/auth.spec.ts:44`, `credentials()` reported `Email field contains the intended synthetic account` with expected `true`, received `false` at `frontend/e2e/support.ts:45`. This occurred after clicking the sign-in link and before attaching the E02 request observer or clicking the sign-in button. The form uses React state for email and remounts when the route's mode changes. The test's page-wide locators can resolve across that transition, but the log does not reveal whether it filled the outgoing form or whether the incoming input value was reset. The log establishes an input mismatch before submission. The prior missing registration response is no longer reproduced and its original cause remains undetermined.

The membership case completed the new accessible-name assertions, both Axe scans, last-admin guards, enrollment, delayed member read and delayed promotion, then manager self-demotion. At `frontend/e2e/workspace.spec.ts:195`, `csrfWrite()` returned HTTP 429 from the admin's `GET /api/v1/auth/me` where `frontend/e2e/support.ts:112` required HTTP 200. The subsequent promotion PATCH was never sent. This is the existing 60-request authenticated sliding window keyed by account, independent of browser session. One API process served the whole membership batch. Navigation, scope refetches, membership refreshes and CSRF lookups contribute to the workload. The archive has no per-request tally. External role refresh, responsive membership checks, scoped removal and self-removal were not reached in this case.

Run #14 recorded zero Axe violations. Its `color-contrast` manual-review item points to `li:nth-child(1) > .workspace-link[attribute] > span:nth-child(1)` on the open switcher. The span contains a workspace title within a link whose accessible name combines the title and role badge. The sanitized report omits the evaluated name and color ratio. The run does not establish a contrast violation. Keep the manual Edge measurement pending.

Local targeted verification after the run passed **78 Vitest tests** across the auth form, auth session, routes, membership and KB files and **four Pytest tests** for duplicate registration, concurrent registration, and public and per-user throttling. These verify existing behavior independently of Chromium. They do not reproduce the browser's route-transition field mismatch. Windows reported 359 MiB free against the 2 GiB browser gate. No browser launched.

Proposed next checkpoint, subject to owner approval. Bind credential input and submission to the confirmed destination sign-in form and assert its state before entry. Preserve every registration and subsequent session assertion. Separate logically independent membership lifecycle checks across existing disposable scenarios, remove redundant full-page reloads and CSRF lookups where scope and session continuity are established, and report sanitized route-family request counts and first 429 status. Preserve rate limits, genuine API mutations and all eight cases and 18 scans. Run full local regressions, discovery, and disposable service checks before a separately approved hosted dispatch. Manual Edge remains required at 320, 390 and 1280 px. No corrective source or workflow changes were made during this investigation.

#### Run #14 corrective implementation

- Auth journeys now synchronize on the destination URL and named form region, wait for the ready and enabled form, and keep input and submit actions scoped to it. The duplicate registration, invalid sign-in, session recovery, expiry and revocation assertions remain. The precise cause of the run #14 input mismatch remains unconfirmed. Production auth code is unchanged.
- The existing workspace switching batch now verifies external role refresh and self-removal using the manager it already enrolls. The membership batch retains delayed reads and role changes, self-demotion, last-admin protection, mobile checks and scoped removal. In-app navigation replaces redundant reloads. The KB mutation case gets the empty catalog ID from the real create response. The production per-account limit remains 60 requests per window.
- Request-budget review covered all eight cases and six API lifecycles. The main auth and delayed-login cases each use five public auth requests against their separate process limits. Mobile auth cases submit invalid data locally and share the main auth batch. The four workspace cases start with independent processes and databases. The workspace fixture uses distinct account contexts, while navigation, focus refresh, membership gates, mutation invalidations, pagination and delayed requests can still consume the same account budget. Repeated CSRF lookups were reduced by using UI writes where applicable. Actual per-case headroom awaits the hosted run.
- The disposable API logs HTTP method and route-template totals and the first 429 family. These totals include API requests from Playwright's direct request client and intercepted responses fetched from the API. Totals aggregate across identities and omit cookies, bodies, account identifiers and query strings. The existing cleanup checks remain in place.

| Local check | Actual result |
| --- | --- |
| Full regression | `scripts/verify.py` exited 0. **130 Pytest** passed in **183.05 s** and **149 Vitest** passed across 12 files in **19.89 s**. Python dependency check, Ruff lint and formatting on 33 files, OpenAPI, generated types, ESLint, TypeScript and Vite build passed. Bundled npm installed 243 locked packages and Vite built in 11.56 s. |
| Browser inventory | Playwright listed eight cases in three files. Static review found 18 planned Axe scans and the original E01–E15 assertions, including relocated external role refresh and self-removal. No Chromium launched. |
| Sanitized diagnostics | An in-process test verified route template totals, exactly one first-429 message, and omission of actual IDs and query values. Native disposable HTTP checks observed registration 201 and 409, sign-in 200, 60 authenticated successes, and the first real 429 on the next request. Windows forced service teardown does not print the graceful-shutdown totals. Hosted Linux totals await verification. |
| Cleanup | After full regression, three disposable runs verified API and Vite readiness and cleanup of tracked children, temporary directories and exact database names. The test used a services-only run and native HTTP stand-ins returning 0 and 7. The failure exit propagated after cleanup and a follow-up query found zero remaining disposable databases. |
| Pending | Hosted browser results for the revised form transition and request budgets, plus all eight test outcomes, 18 Axe outcomes and Chromium cleanup. Manual Edge at 320, 390 and 1280 px remains pending, including switcher contrast. |

### P2.5.6 hosted run #15

The complete authenticated archive (14 entries, 2,305 lines including repeated content) confirms that run #15, attempt 1, checked out `e9393e673d007d552cc55eb5ee8b8140af8daa37` on `feat/phase-2-browser-verification`. It took **3 min 24 s** on 2026-12-10, from 19:28:41 to 19:32:05 IST. Job `verify` took **3 min 20 s**. Step 9, **Run integrated browser and accessibility checks**, was the only failed step. PR #16 is open and in draft at the same SHA. [Run #15](https://github.com/shivangi1713/AnchorKB/actions/runs/48562309295) · [Job logs](https://github.com/shivangi1713/AnchorKB/actions/runs/48562309295/job/149207684227)

Standard Ubuntu 24.04.5, hash-locked Python installation, Node setup, and clean npm installation (242 packages in 4 s) passed. All **130 Pytest** passed in **26.36 s**, all **149 Vitest** across 12 files in **3.06 s**, and Vite built in **1.46 s**. Python dependency checks, Ruff, OpenAPI, generated types, ESLint and TypeScript passed. Chromium Headless Shell revision 1255, version 159.0.8154.6, and FFmpeg 1013 installed. All six one-worker batches confirmed PostgreSQL with pgvector, migration `001_initial`, API and Vite readiness, tracked process exit, and absence of the exact disposable database and temporary directory. There was no independent Chromium descendant inventory. Always-run teardown removed the runner container, network and volume. The archive scan found no known local credential values or unmasked credential patterns. GitHub reported zero artifacts.

| Browser case | #13 | #14 | #15 |
| --- | --- | --- | --- |
| E01–E04 auth | Duplicate POST timed out | Duplicate 409 passed, sign-in input mismatch | Passed all auth and session assertions |
| Auth at 320 px | Pass | Pass | Pass |
| Auth at 390 px | Pass | Pass | Pass |
| Delayed sign-in cancellation | Pass | Pass | Pass |
| Workspace switching and rename | Pass | Pass | Rename and external demotion passed. Second promotion emitted no observed PATCH. |
| Membership administration | Axe label mismatch | Label fixed. Session lookup 429 before promotion. | Both scans and removal DELETE 204 passed. Picker GET 429, then destination link timeout. |
| KB authorization and mutations | Delayed read 429 | Pass | Pass |
| Scoped pagination and delayed KB read | Pass | Pass with moved read | Pass |

All **18 Axe scans** completed in run #15 with zero violations. Compared with the run #14 scan matrix above, protected account and session-unavailable recovery changed from not reached to pass. All other results matched #14, including manual `color-contrast` review for `li:nth-child(1) > .workspace-link[attribute] > span:nth-child(1)` in the open switcher. The required manual review remains open.

| Browser API batch | Route totals | First 429 |
| --- | --- | --- |
| Auth | 25 (17 session reads, 2 registrations, 3 logins, 3 logouts) | None |
| Auth cancellation | 19 (12 session reads, 3 registrations, 2 logins, 2 logouts) | None |
| Workspace switching | 70 (37 workspace lists, 14 session reads, 8 member reads, 1 KB read, 2 workspace PATCH, 2 member PATCH, 3 logins, 2 workspace POST, 1 member POST) | None |
| Membership | 91 (45 workspace lists, 13 session reads, 18 member reads, 3 member PATCH, 2 member DELETE, 3 logins, 2 workspace POST, 5 member POST) | `GET /api/v1/workspaces` |
| KB mutations | 78 (27 workspace lists, 15 session reads, 15 KB reads, 4 member reads, 10 KB writes, 3 logins, 2 workspace POST, 2 member POST) | None |
| Scoped pagination | 61 (29 workspace lists, 14 session reads, 9 KB reads, 3 member reads, 1 KB DELETE, 3 logins, 2 workspace POST) | None |

Totals aggregate accounts, include failed requests returned by the API, and cannot be compared directly to the per-account limit. Earlier runs lack matching totals. The redistributed workspace case added genuine role requests, but the archive shows no throttle in that batch. The membership batch still exhausted a per-account budget later than in run #14.

- At `frontend/e2e/workspace.spec.ts:140`, the second role promotion expected 200 but `frontend/e2e/support.ts:85` reported `PATCH …/members/…: request was not observed`. The first promotion and external demotion both returned 200, and the manager's reload showed access denied. The writer's tab had no required refresh after its direct API write. It can still have an admin row cached, which disables the **Change role** button for an admin selection at `WorkspaceMembers.tsx:33`. This is a source-supported leading explanation. The archive does not contain the writer's row snapshot or submit-guard state. Self-removal and session preservation in this case were not reached.
- At `frontend/e2e/workspace.spec.ts:245`, the destination link click timed out after 15,000 ms. The real removal DELETE returned 204 at line 243 and its response was held. Opening the switcher then hit the first logged 429 on the workspace list. `WorkspacePages.tsx:65` shows feedback instead of links for a failed list. The subsequent workspace isolation and conversation checks were not reached. The earlier E03 CSRF lookup now succeeds in this case. The later picker confirms the overall budget issue remains.
- Local verification passed 61 existing targeted Vitest cases and three Pytest cases for per-account throttling, role transitions and last-admin protection, and scoped removal cascades. A non-browser check with two independent TanStack Query clients reproduced stale role data until the writer refreshed its list. This check does not establish the actual hosted row state. Windows reported 307 MiB available. No Chromium launched. The full auth case and both later auth scans passed with the existing credential helper, so there is no evidence from this run for changing its password setter or input event.

Proposed corrective checkpoint, subject to approval. Use the mounted writer UI for both role mutations, require the row to show Manager after demotion and check the second confirmation dialog before the promotion. Verify both the affected account's refreshed permissions and the final self-removal and session. In membership, remove duplicate data reads and separate long, independent scenarios between existing cases as needed. Keep a real switch during the held removal and verify its list response before locating the link. Record budget consumption by run-local synthetic actor label and route family at the existing limiter boundary using test-only diagnostics. Keep request limits, actual status assertions, eight cases, 18 scans, and E01–E15 unchanged. Validate with existing regression suites, focused diagnostics and disposable service checks before a separately approved hosted run. Manual Edge remains pending.

#### Run #15 corrective implementation

- The external demotion uses the writer's UI and verifies HTTP 200 and the updated Manager row. The second promotion verifies the target role in its confirmation dialog and waits for an enabled confirm button before installing the PATCH observer. Loss of access, self-removal and session-preservation checks remain in the same case.
- The membership-only batch starts from two marked disposable workspace fixtures with the minimum pre-existing roles. Real workspace creation and first-admin assertions stay in the other workspace batches. The membership journey still enrolls the primary member through E09, but skips two unrelated workspace creations, one duplicate listing, and the secondary enrollment and CSRF request. The manager and member start at the protected routes where they are first needed. After the real DELETE returns 204, the test holds its response through a workspace switch and verifies the picker page's HTTP 200 before looking for a link. Target-session and conversation-scope assertions remain.
- Browser-only instrumentation calls the original limiter once with its original arguments, records admitted and rejected outcomes by run-local actor and route template, and re-raises the original rejection. Counts are collected at the limiter boundary. No identities, credentials, concrete route IDs or query strings are emitted. The aggregate totals are retained. A disposable HTTP check verified two actors, the shared public bucket, 60 admitted checks plus two actual 429s for one actor, and a separate successful request for the other. It also verified that fixtures grant the intended scopes and that tested secrets and identifiers were absent from output.
- The explicit setup removals save five administrator requests before associated scope reads and invalidations. Exact headroom remains unmeasured because run #15 provided aggregate totals, a new browser execution has not run, and focus transitions can add queries. Remaining post-switch checks mostly run under the removed member or directly inspect the disposable database. Preserve the eight-case structure for this checkpoint. Consider a separate approval for additional isolation if hosted actor totals show inadequate margin.
- `scripts/verify.py` exited 0. **130 Pytest** passed in **107.40 s**, **149 Vitest** passed in **17.13 s**, and the production build took **9.90 s**. Dependency checks, Ruff, OpenAPI, generated types, ESLint and TypeScript passed. Playwright discovery reported eight cases and one match for each workspace batch. Static review confirmed 18 planned Axe scans and the E01–E15 assertions. Production and auth sources, dependency locks and the workflow are unchanged.
- Services-only and controlled exit 0 and 7 runs verified native API and Vite readiness, tracked process exit, and exact database and temporary-directory removal. Both controlled runs emitted one redacted first-429 line for the expected actor. Follow-up found zero disposable databases. Hosted browser acceptance and native Edge checks remain pending.
- The pre-dispatch locator check on `508f3bd` reproduced two exact `Manager` text matches in a synthetic row using the installed Playwright selector engine. After the one-line correction, the same diagnostic matched one role badge with exact text `Manager`. Targeted TypeScript, ESLint, Playwright discovery and `git diff --check` passed. Discovery listed eight cases and source review confirmed 18 planned Axe scans and unchanged E01–E15 assertions. Full regression and browser execution remain pending for the next hosted run, with manual Edge acceptance still outstanding.

### P2.5.6 hosted run #16

Manual run #16, attempt 1, passed on `feat/phase-2-browser-verification`. Checkout printed the full SHA `63cc058df98cb318f153bb6b56ce92307458b3ca`. GitHub recorded **4 min 5 s** overall and **3 min 9 s** for `verify`. The authenticated log archive contained 16 entries and 2,211 lines, including repeated job and step output. [Run #16](https://github.com/shivangi1713/AnchorKB/actions/runs/48599982024) · [Verify job](https://github.com/shivangi1713/AnchorKB/actions/runs/48599982024/job/149343205110) · [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)

| Check | Observed result |
| --- | --- |
| Runner and dependencies | Ubuntu 24.04.5 on the standard runner. Python 3.11.9 and hash-locked wheel installation passed, including Argon2 bindings. `pip check` found no broken requirements. Node 24.23.0 and npm 11.21.3 installed 242 locked packages. The disposable Compose database reached healthy. Chromium Headless Shell 159.0.8154.6 revision 1255 and FFmpeg 1013 installed. |
| Regressions and tooling | **130 Pytest passed** in 27.90 s. **149 Vitest passed** across 12 files in 2.85 s. Ruff lint and formatting, both API contract drift checks, ESLint, TypeScript and Vite production build passed. The build took 1.64 s. |
| Browser acceptance | **Eight Playwright passed, zero skipped** across six serial batches with one worker. All reached disposable `001_initial`, pgvector, FastAPI and Vite readiness. The complete E01–E15 matrix passed, including duplicate-registration 409, delayed KB GET 200 with isolation, both 200 promotions and 200 demotion with the updated Manager badge and loss of admin access, self-removal 204 with session lookup 200, and held-removal 204 with a picker GET 200 and a real workspace switch. The removed member lost access to the source workspace, kept their session and destination access, and only the source conversation was deleted. |
| Accessibility | All **18 Axe scans** completed without violations. The open workspace switcher still flagged `color-contrast` for manual review on `li:nth-child(1) > .workspace-link[attribute] > span:nth-child(1)`. The archive supplies no measured ratio. |
| Cleanup and log safety | All six batches logged graceful API shutdown and verified tracked API, Vite and Playwright process exit and absence of their temporary directory and exact disposable database. GitHub also logged orphan-process cleanup. The archive has no independent Chromium descendant inventory. Always-run step 10 confirmed removal of the Compose container, network and volume. The archive scan found no matching local credential values or unmasked credential patterns. Four masked markers appeared and GitHub returned zero artifacts. |

The four workspace batches each completed within 15 seconds, so their admitted counts fit within one 60-second limit window. The cells show admitted requests and remaining headroom out of 60. Public authentication uses a separate five-request bucket. Actor labels are local to a batch.

| Workspace batch | `signed-in-2` used / left | `signed-in-3` used / left | `signed-in-4` used / left | HTTP 429 |
| --- | ---: | ---: | ---: | ---: |
| Switching and rename | 42 / 18 | 25 / 35 | 7 / 53 | 0 |
| Membership administration | 49 / 11 | 11 / 49 | 11 / 49 | 0 |
| Knowledge-base mutations | 45 / 15 | 14 / 46 | 10 / 50 | 0 |
| Scoped pagination and delayed reads | 48 / 12 | 2 / 58 | 2 / 58 | 0 |

Public authentication admitted 3 of 5 in each workspace batch and 5 of 5 in each auth batch. The signed-in counts in the two auth batches were 8, and 2 plus 1, respectively. All six batches emitted actor and route-family diagnostics with no 429 or limiter error counts. No account IDs, concrete paths or query values appeared in those diagnostics.

| Run | Playwright pass / fail / skip | Axe without violations / failed / unreached | Main browser result |
| --- | --- | --- | --- |
| [#13](#p256-hosted-run-13) | 5 / 3 / 0 | 14 / 1 / 3 | Duplicate registration timeout, membership accessible-name mismatch and delayed KB GET 429. |
| [#14](#p256-hosted-run-14) | 6 / 2 / 0 | 16 / 0 / 2 | Duplicate 409, membership Axe and KB checks passed. Sign-in field mismatch and membership session lookup 429 remained. |
| [#15](#p256-hosted-run-15) | 6 / 2 / 0 | 18 / 0 / 0 | Full auth passed. Second promotion sent no observed PATCH and the held-removal picker GET returned 429. |
| #16 | 8 / 0 / 0 | 18 / 0 / 0 | Both membership journeys passed through session and conversation-preservation assertions. No browser 429. |

Hosted automated acceptance passed. With the local PostgreSQL container healthy, Windows reported 541 MiB and then 468 MiB free of 7,933 MiB on 2026-12-10. Manual native Edge acceptance at 320, 390 and 1280 px remains blocked by the 2 GiB gate. Keep PR #16 in draft until the manual checks pass. No local browser was launched for this review. [Manual checklist](BROWSER_VERIFICATION.md#run-targeted-manual-checks-in-native-edge-when-memory-is-sufficient)

On 2026-12-11 the owner reported starting the manual launcher above the gate and exercising the workspace, knowledge-base and switcher UI. No individual accessibility outcomes or contrast readings were supplied. Read-only checks confirmed the marked disposable database, temporary directory and launcher processes were still present. Development database `anchorkb` remained at revision `001_initial` with pgvector `0.8.7`, zero rows in the checked account, workspace and ingestion tables, and the existing `anchorkb_postgres-data` volume. Available memory during the active session was 1,080 MiB and then 925 MiB. Final cleanup verification is pending normal launcher exit.

## 2026-12-11 audit and switcher follow-up

GitHub's public API independently confirmed that PR #16 is the only open PR and remains in draft, the other 15 PRs are merged, and the non-PR issues list is empty. The live branch references match local `main` at `834153c` and feature HEAD at `63cc058`. Run #16 succeeded on the full SHA, with successful regression, browser acceptance and runner disposal steps. The unauthenticated log archive returned HTTP 403. Detailed counts and the Axe manual review target remain evidence from the previously retrieved log. [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16) · [Run #16](https://github.com/shivangi1713/AnchorKB/actions/runs/48599982024)

The P2.5.6 follow-up on the existing feature branch moves focus to the named switcher region before replacing the pagination controls. The first workspace link becomes the next Tab stop after the list loads. Workspace links use explicit opaque foreground and background colors from the existing palette. The browser assertions measure computed title contrast in resting, hovered and keyboard-focused states at 320, 390 and 1280 px. They also check visible keyboard focus, Escape focus restoration, and return to the list after keyboard pagination.

| Executed check | Outcome |
| --- | --- |
| Project Python 3.11.9, `python -m pip check`, `ruff check backend scripts`, `ruff format --check backend scripts` | Passed. No broken requirements, 33 Python files formatted. `pip check` verifies compatibility of installed requirements. The Python vulnerability audit remains pending. |
| `python export_openapi.py --check` and `python -m pytest -q -ra --tb=short` in `backend` | Snapshot matches. **130 passed in 63.43 s**, zero skips, including disposable PostgreSQL migration, authorization, race and rollback cases. |
| Bundled npm `run api:check`, `run lint`, `run typecheck`, `run test`, `run build` in `frontend` | All passed. **149 Vitest tests across 12 files** in 9.10 s. Vite build passed in 4.20 s. Checks reused the installed dependency tree while the manual Vite session was active. |
| Bundled npm `audit --json` | Exit 0, zero advisories reported for the frontend dependency graph. |
| `node node_modules/playwright/cli.js test --list` in `frontend` | Initial invocation exited 1 because the Playwright configuration requires the launcher environment. Repeated with a loopback placeholder origin and a temporary output path for discovery only. **Eight cases across three files** discovered. |
| Switcher palette calculation | Source colors give **16.27:1** for ink on white and **14.95:1** for ink on soft blue. Rendered ratios and focus visibility require browser evidence. [WCAG contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| Active Vite root and proxied `/api/v1/health/ready` | Both returned HTTP 200. Read-only PostgreSQL inspection found one marked disposable database. The development database was on `001_initial` with pgvector `0.8.7` and zero rows in the checked user, workspace, knowledge-base, document, job and chunk tables. |
| Local browser execution and manual launcher cleanup | Pending. Available Windows memory ranged from about 665 to 1,570 MiB during checks against the 2 GiB browser-launch threshold. The manual launcher, API, Vite, marked database and temporary directory were active. The Edge walkthrough, measured ratios, and post-exit cleanup remain open. |

## 2026-12-11 Phase 2 closeout checks

### Python dependency audit

Ran PyPA `pip-audit` 2.10.1 via `uvx` on the project Python 3.11.9 interpreter. The scanner used an isolated tool environment and the PyPI advisory service. Both hash-pinned lockfiles were audited directly with strict collection and dependency resolution disabled. [PyPA pip-audit](https://github.com/pypa/pip-audit)

```powershell
$auditPython = (Resolve-Path -LiteralPath '.venv/Scripts/python.exe').Path
foreach ($lock in @('backend/requirements.txt', 'backend/requirements-dev.txt')) {
    uvx --python $auditPython --from 'pip-audit==2.10.1' pip-audit -r $lock --require-hashes --no-deps --disable-pip --strict --progress-spinner off --timeout 12 --format json --desc off
}
```

| Lockfile | Audited | Skipped | Known vulnerability findings | Exit |
| --- | ---: | ---: | ---: | ---: |
| `backend/requirements.txt` | 28 | 0 | 0 | 0 |
| `backend/requirements-dev.txt` | 41 | 0 | 0 | 0 |

### Manual session, database and browser readiness

At intake, the manual launcher and its API and Vite children were live. The same marked disposable database and browser temporary directory were present. The development database was queried in read-only transactions. Its identity was `anchorkb` (OID `16384`), its revision was `001_initial`, and pgvector was `0.8.7`. All 14 application tables contained zero rows. The PostgreSQL container was healthy and mounted `anchorkb_postgres-data`.

The existing external cache contains Chromium Headless Shell revision 1255 and FFmpeg 1013. Available physical memory ranged from about 893 to 1,570 MiB, below the 2 GiB gate. At the last check, the same three processes, marked database and temporary directory were still present. The development database identity, revision, pgvector version and empty application tables matched the intake check. The updated Playwright run, the owner's per-viewport Edge results, and post-exit fixture cleanup are pending.

### Change scope and Git status

The local index was empty, with eight tracked working-tree paths and no untracked paths. `git diff --check` passed, and the added lines contained no matches for configured local secret values. The three frontend files are scoped to switcher focus and contrast acceptance. The README and project evidence updates describe the Phase 2 checkpoint. The existing Phase 3 and later roadmap section of `docs/IMPLEMENTATION_PLAN.md` is a separate hunk to leave outside the PR #16 checkpoint. GitHub confirmed PR #16 is open in draft with feature head `63cc058` and base `834153c`. Updated hosted acceptance requires a user-approved checkpoint, push and dispatch. [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)

### Switcher retry follow-up and fresh verification

Source review found a second focus loss when the switcher replaces **Retry** with its loading state. Retry now moves focus to **Available workspaces** before starting the fetch, using the same focus target as pagination. The existing E05–E07 case now simulates one list HTTP 503, invokes Retry from the keyboard, and expects a real GET 200 and focus on the switcher region after the list returns. The eight-case and 18-scan matrix is retained.

| Executed check | Outcome |
| --- | --- |
| `scripts/verify_browser.py --services-only` using the project virtual environment | Exit 0. Fresh disposable `001_initial`, pgvector, FastAPI, Vite and proxied readiness passed. `Cleanup verified` confirmed the smoke run's tracked processes, temporary directory and exact disposable database had been removed. |
| `pip check`, Ruff lint and format checks, OpenAPI snapshot check and `pytest -q -ra --tb=short` | Passed. **130 Pytest tests in 74.02 s**, zero skips. Includes disposable migration, authorization, isolation, concurrency and rollback coverage. |
| Bundled npm `run api:check`, `run lint`, `run typecheck`, `run test`, `run build`, and `audit --json` | Passed. **149 Vitest tests across 12 files in 12.24 s**, production build in **6.23 s**, and zero known npm vulnerabilities. Checks reused the installed dependencies while the original manual launcher was active. The audited Python lockfiles have no working-tree changes. |
| Playwright discovery, then `scripts/verify_browser.py` with the pinned external cache | Discovery listed **eight cases in three files**. The launcher measured **1,090 MiB** available, exited 1 at the 2 GiB guard, and started no browser batch. The contrast, pagination and retry assertions remain pending. |
| Existing manual session | The loopback readiness endpoint returned HTTP 200. The three tracked processes, original marked disposable database and original temporary directory were still present. Computer Use inventory returned no open Edge window. Read-only development database checks still showed the same identity and revision, pgvector `0.8.7`, and zero rows across all 14 application tables. |

### Provisional checkpoint preflight

The public repository's `AnchorKB checks` workflow is active and supports manual dispatch from the default branch. The feature branch workflow runs the regression and the eight browser cases with a single pinned Chromium worker and disposes of the runner fixture. The follow-up's responsive, keyboard, retry, pagination, Escape, focus indicator and rendered contrast assertions are in that matrix. Source review establishes coverage. The approved checkpoint still needs an updated hosted run and targeted native Edge and Narrator evidence. [Coverage and dispatch procedure](BROWSER_VERIFICATION.md#coverage-of-the-switcher-follow-up)

Read-only memory inspection found 831 and 951 MiB available. The three processes in the original manual launcher used about 49 MiB of combined working set. PostgreSQL was healthy and reported about 82 MiB of container memory usage. Closing the manual session normally after collecting results remains part of acceptance. The measured launcher memory is too small to account for the gap to 2 GiB. No essential service was stopped, and no memory or database setting was changed. Use the hosted runner for automated acceptance when local memory remains below the guard.

### Provisional checkpoint resume

Verified local commit `9805d357a34bdddaa9018f2182fc2c415d76fdc3` on `feat/phase-2-browser-verification`. It modifies eight Phase 2 paths and excludes the unstaged Phase 3 roadmap hunk. GitHub reported draft PR #16 and the latest completed run #16 on `63cc058`. The new commit awaits push approval and a separate approved hosted dispatch. Playwright discovery on the committed source succeeded with eight cases across three files.

The original manual fixture and its temporary directory were present, and its PowerShell launcher was still active. The Vite root, proxied liveness and proxied readiness returned HTTP 200. Read-only database inspection matched development identity `16384`, revision `001_initial`, pgvector `0.8.7` and zero rows across all 14 application tables. Windows reported 675 MiB and then 842 MiB available against the 2 GiB guard. Browser execution, the native Edge and Narrator results, and normal shutdown of the original launcher remain pending.

### Phase 2 checkpoint push

After owner approval, pushed the exact commit `9805d357a34bdddaa9018f2182fc2c415d76fdc3` to `refs/heads/feat/phase-2-browser-verification` on `origin`. Git reported a fast-forward from `63cc058`. `git ls-remote` confirmed the new feature ref and `main` at `834153c`. A fresh GitHub API request confirmed draft PR #16 at `9805d35` against `834153c`. The index was empty, and the four working-tree documentation edits remained local. The public repository's `AnchorKB checks` workflow is active. The hosted run on this commit awaits separate dispatch approval. [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16) · [AnchorKB checks](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml)

### P2.5.6 hosted run #17

Dispatched once after explicit approval. GitHub confirmed `workflow_dispatch`, attempt 1, branch `feat/phase-2-browser-verification` and exact SHA `9805d357a34bdddaa9018f2182fc2c415d76fdc3`. Run #17 failed after 2 min 56 s. The `verify` job took 2 min 51 s. Results below come from the job metadata and authenticated log archive. [Run #17](https://github.com/shivangi1713/AnchorKB/actions/runs/48783024264) · [Verify job](https://github.com/shivangi1713/AnchorKB/actions/runs/48783024264/job/149976119385)

| Check | Observed outcome |
| --- | --- |
| Regression and security | Locked setup, dependencies, Ruff, API contract and types, ESLint, TypeScript and Vite build passed. **130 Pytest passed** in 22.32 s and **149 Vitest passed** across 12 files. Auth, membership and knowledge-base browser cases passed. The previous vulnerability audits still apply to the same dependency locks. |
| Browser and Axe | **Seven passed, one failed, zero skipped**. **17 scans passed** with no violations. E05–E07 timed out after 15 seconds waiting for the switcher error alert, so the switcher Axe scan, keyboard retry, contrast readings and later workspace assertions for that case were unreached. The separate pagination case passed its switcher focus and scope checks. |
| Cleanup | All six batches emitted `Cleanup verified`, including the failure. The runner removed its own database container, network and volume in the always-run step. Extracted log sections contained no matches for configured local secret values. |

### Run #17 corrective verification

The failed assertion was at `frontend/e2e/workspace.spec.ts:156` on `9805d35`. Source review showed React StrictMode and TanStack Query's cancellation when the last observer unmounts. An in-memory exercise using the installed `QueryClient` and `QueryObserver` unsubscribed and resubscribed during the initial read. It reproduced a canceled request consuming a one-shot failure, a succeeding replacement read and an absent error state. Keeping the failure active made the replacement read report the error, then an explicit retry succeeded once the failure was removed. The hosted archive reports the missing alert and aggregate request counts, so it does not identify which request consumed the original interception.

The updated browser fixture matches `GET /api/v1/workspaces` with offset 0 and limit 25 for response observation, holds the simulated 503 through the observed alert and removes the route in `finally` before testing keyboard Retry. It asserts both exact response statuses and retains focus, contrast and the subsequent workspace checks. Targeted ESLint, `tsc --noEmit`, eight-case Playwright discovery and `git diff --check` passed. Windows had 1,129 MiB available against the 2 GiB guard. The updated browser test remains unverified. Production code, dependency locks and the CI workflow are outside this correction.
