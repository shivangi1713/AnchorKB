# AnchorKB project progress

## Active checkpoint on 2026-12-11

**P2.5.6 · Corrective checkpoint approved, hosted verification pending.** Draft PR #16 and its remote feature branch point to `9805d357a34bdddaa9018f2182fc2c415d76fdc3`. Hosted run #17 passed **130 Pytest** and **149 Vitest** tests, seven of eight Playwright cases and 17 of 18 planned Axe scans. Six fixture batches and the runner Compose project cleaned up. The workspace-switching case timed out waiting for the simulated 503 alert, before the retry, contrast and later workspace assertions. The separate pagination-focus case passed. [Run #17 evidence](TEST_REPORT.md#p256-hosted-run-17) · [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)

The Python and frontend dependency audits reported zero known advisories. A fresh services-only smoke verified startup and cleanup of its own disposable fixture. Read-only checks confirmed the original manual launcher, its marked database and its temporary directory are still active. The development database retained revision `001_initial`, pgvector `0.8.7`, the existing named volume and zero rows across all 14 application tables. Wait for the owner's Edge results and normal launcher exit, then check cleanup against the original fixture. The external Chromium cache already contains revision 1255. Windows remained below 2 GiB available. [Closeout evidence](TEST_REPORT.md#2026-12-11-phase-2-closeout-checks)

The correction keeps the scoped failure active until the alert appears and observes an exact GET 503 followed by a real GET 200 initiated through keyboard Retry. The deterministic query cancellation diagnostic, targeted lint, TypeScript and eight-case discovery passed. The owner approved one provisional corrective commit. Push and hosted dispatch each require separate approval. The Phase 3 roadmap and instruction edits remain outside the correction. Prepare PR #16 for merge after all automated and manual acceptance passes. Phase 3 is gated by formal closeout. [Corrective evidence](TEST_REPORT.md#run-17-corrective-verification) · [Edge checklist](BROWSER_VERIFICATION.md#accessibility-and-responsive-acceptance)

## Phase 0 — Development environment assessment and project initialization

| Task | Prerequisite | Status | Exit evidence |
| --- | --- | --- | --- |
| P0.1 — Inventory the Windows development environment | Access to the workspace and a normal PowerShell session | Verified | Project owner provided the hardware inventory. Read-only inspection verified installed tools and captured remaining software gaps on 2026-12-02. |
| P0.2 — Select and verify the zero-cost runtime | P0.1 results | Profile selected | Project owner finalized the Windows-native profile with a database-only Compose stack. The engine and disk configuration were verified. The database container and Node upgrade have separate Phase 1 checkpoints. |
| P0.3 — Initialize the repository | Reviewed bootstrap file list | Verified in P1.1 | The project owner initialized the local repository on `main`, committed and pushed the baseline. |

## Phase 1 checkpoints

P1.1 — Verified. The working tree was clean at intake. Root commit `1cdd235e7a7b95469aff1d8579a0cf0679e745ac` on `main` contained the nine reviewed paths and matched both the local `origin/main` and the live GitHub ref. The project owner removed the stray `-Path` file. [Verification evidence](TEST_REPORT.md)

P1.2 — Verified and merged. Database implementation `1eceddd` reached `main` through PR #1, merge `7d5b379`. Local and remote `main` matched and the working tree was clean at intake. AnchorKB PostgreSQL 17.12 with pgvector 0.8.7 still reports healthy at `127.0.0.1:5432`. [Verification evidence](TEST_REPORT.md)

P1.3 — Verified and merged. PR #2 merged implementation commit `3bc5a60` into `main` as `32d6734`. At intake, local and remote `main` matched and the working tree was clean. The Windows virtual environment passed Ruff, all ten Pytest tests, the live database and failure-path probes, and Swagger verification. Node 24.23.0 meets the Vite 7 requirement. P1.5 will select the npm invocation for the frontend lockfile. [Verification evidence](TEST_REPORT.md)

P1.4 — Verified and complete. PR #3 merged implementation commit `6627225` into `main` as `a7b321f`. The implementation commit changed 23 files. At intake, local `main`, `origin/main`, and GitHub agreed and the working tree was clean. The 16 passing tests include the disposable Alembic migration lifecycle and schema integrity checks. [Verification evidence](TEST_REPORT.md)

P1.5 — Verified and complete. PR #4 merged implementation `af2d9ff` into `main` as `86b4206`. Windows, clean-source and hosted Ubuntu checks passed with 16 backend and four frontend tests. The dashboard and Vite proxy passed browser checks. The development database is at revision `001_initial` with 14 application tables, 72 constraints, 13 specified indexes and restricted runtime grants. [Verification evidence](TEST_REPORT.md) · [Hosted run #1](https://github.com/shivangi1713/AnchorKB/actions/runs/47090212861)

Phase 1 is complete. The repository, Windows-native tooling, PostgreSQL and pgvector schema, frontend health dashboard, clean-source setup and hosted CI have verified evidence.

## Evidence recorded on 2026-11-30

- Read `AGENTS.md` and all 42 pages of the project-root `Enterprise_Knowledge_Retrieval_Blueprint.pdf`, including its diagrams. At that checkpoint, the PDF was the sole blueprint file.
- Read-only Git inspection returned `fatal: not a git repository`. The `backend` and `frontend` directories were empty. No branch, commits or remote exist in this folder.
- User-terminal checks and application tests are pending. No commit, push or tool installation has been performed.

## Blueprint reconciliation

On 2026-12-02 the project owner approved the local generation, zero-cost, Windows and deployment amendments. Version 1.1 of the [authoritative blueprint](MASTER_BLUEPRINT.md) incorporates the complete original PDF and records the approved changes. [Decision log](DECISIONS.md)

## Resume point

P2.1 is complete. PR #6 merged the authentication implementation at `ae10f9c`, and PR #7 merged the CSRF configuration fix at `ac72152`. Hosted run #3 on the corrected `main` passed with 48 Pytest and four Vitest tests in 1 minute and 11 seconds. This resolves the fresh-dotenv failure from run #2. [Test report](TEST_REPORT.md) · [Hosted run #3](https://github.com/shivangi1713/AnchorKB/actions/runs/47634548341)

P2.2 is complete. PR #8 merged implementation `b34ab1f` into `main` as `759e624`. Local acceptance included native workspace HTTP checks. Manually dispatched hosted run #4 on that exact merge passed in 1 minute 14 seconds with 68 Pytest tests, four Vitest tests, and a successful production build. The runner removed its disposable database volume. [PR #8](https://github.com/shivangi1713/AnchorKB/pull/8) · [Hosted run #4](https://github.com/shivangi1713/AnchorKB/actions/runs/47662183159) · [Test report](TEST_REPORT.md)

P2.3 is complete. PR #9 merged implementation `0a2bd6f` into `main` as `c0e27c3`. Local acceptance included native E08–E11 HTTP tests. Hosted run #5 passed on that merge in 1 minute 29 seconds with 97 Pytest cases, four Vitest tests and a successful production build. The lock-wait observers passed on Ubuntu and the runner removed its disposable database volume. [PR #9](https://github.com/shivangi1713/AnchorKB/pull/9) · [Hosted run #5](https://github.com/shivangi1713/AnchorKB/actions/runs/47752604408) · [Test report](TEST_REPORT.md)

P2.4 is complete. PR #10 merged implementation `9bb8646` into `main` as `788b9d3`. Local acceptance included native E12–E15 verification. Hosted run #6 passed on the same merge in 1 minute 27 seconds with 130 Pytest cases, four Vitest tests and a successful production build. The shared fixtures and lock observers passed on Ubuntu, including both KB deletion races, and the runner removed its disposable database volume. [PR #10](https://github.com/shivangi1713/AnchorKB/pull/10) · [Hosted run #6](https://github.com/shivangi1713/AnchorKB/actions/runs/47783932017) · [Test report](TEST_REPORT.md)

P2.5.1 is complete. PR #11 merged implementation `a9c6551` into `main` as `b6342a4`. Native Windows Edge acceptance passed at 320, 390 and 1280 px. Hosted run #7 passed on that merge in 1 minute 41 seconds with 130 Pytest tests, 22 Vitest tests, both OpenAPI checks and a successful production build. The runner removed its disposable PostgreSQL resources. [PR #11](https://github.com/shivangi1713/AnchorKB/pull/11) · [Hosted run #7](https://github.com/shivangi1713/AnchorKB/actions/runs/47829246437) · [Test report](TEST_REPORT.md)

P2.5.2 is complete. PR #12 merged implementation `70f92f8` into `main` as `995719f`. The E01–E04 browser journey passed native Windows Edge checks at 320, 390 and 1280 px. Hosted run #8 passed in 1 minute 33 seconds with 130 Pytest and 59 Vitest tests. Run #9 repeated the verification on the same commit in 1 minute 35 seconds with the same results. [PR #12](https://github.com/shivangi1713/AnchorKB/pull/12) · [Hosted run #8](https://github.com/shivangi1713/AnchorKB/actions/runs/47890275665) · [Hosted run #9](https://github.com/shivangi1713/AnchorKB/actions/runs/47984832956) · [Hosted acceptance](TEST_REPORT.md#p252-hosted-acceptance)

P2.5.3 is complete. PR #13 merged implementation `d0c3d9c` into `main` as `523eb1f`. Hosted run #10 passed on that merge in 1 minute 28 seconds with 130 Pytest and 108 Vitest tests. Native Windows Edge separately verified the workspace journeys, including the delayed rename and original-scope refresh. [PR #13](https://github.com/shivangi1713/AnchorKB/pull/13) · [Hosted run #10](https://github.com/shivangi1713/AnchorKB/actions/runs/48023569298) · [Verification evidence](TEST_REPORT.md#p253-hosted-acceptance)

P2.5.4 is complete. PR #14 merged implementation `1d6d0c9` into `main` as `8d9413a`. Hosted run #11 passed on that merge in 1 minute 32 seconds with 130 Pytest and 133 Vitest tests. Native Edge separately verified E08–E11 and workspace access transitions, including the canceled member read and delayed role change. [PR #14](https://github.com/shivangi1713/AnchorKB/pull/14) · [Hosted run #11](https://github.com/shivangi1713/AnchorKB/actions/runs/48070404058) · [Verification evidence](TEST_REPORT.md#p254-hosted-acceptance)

P2.5.5 is complete. PR #15 merged implementation `197b12e` into `main` as `834153c`. Hosted run #12 passed on the full merge in 1 minute 43 seconds with 130 Pytest and 149 Vitest tests. Native Edge separately verified scoped KB access, all three roles, empty-only deletion and delayed responses. [PR #15](https://github.com/shivangi1713/AnchorKB/pull/15) · [Hosted run #12](https://github.com/shivangi1713/AnchorKB/actions/runs/48128924694) · [Verification evidence](TEST_REPORT.md#p255-hosted-acceptance)

P2.5.6 hosted automated acceptance passed on `feat/phase-2-browser-verification` at `63cc058df98cb318f153bb6b56ce92307458b3ca`. Run #16 passed 130 Pytest tests, 149 Vitest tests, all eight Playwright cases with zero skips and all 18 Axe scans without violations. The complete E01–E15 browser matrix passed with no browser HTTP 429 responses. All six batches confirmed tracked cleanup, and the runner removed its Compose resources. [Hosted run #16](https://github.com/shivangi1713/AnchorKB/actions/runs/48599982024) · [Test report](TEST_REPORT.md#p256-hosted-run-16)

On 2026-12-11 the owner reported starting the manual Edge environment above the memory gate and exercising the workspace, knowledge-base and switcher UI. Viewport-level accessibility outcomes and contrast readings are pending. A read-only check found the launcher still active with its marked disposable database and temporary directory. After the session, confirm launcher cleanup and recheck the same database and directory. Keep PR #16 in draft. P2.5.6 and Phase 2 remain open. [Manual checklist](BROWSER_VERIFICATION.md#run-targeted-manual-checks-in-native-edge-when-memory-is-sufficient) · [Draft PR #16](https://github.com/shivangi1713/AnchorKB/pull/16)
