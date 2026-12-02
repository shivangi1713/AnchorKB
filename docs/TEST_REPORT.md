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

The owner still needs to review the staged diff and make the first commit. Root commit verification, database startup, extension verification, migrations, and application tests are pending. No remote operation took place.
