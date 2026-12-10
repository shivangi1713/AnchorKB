# Phase 2 browser verification

The P2.5.6 browser tests send real requests through Vite to FastAPI. One Chromium worker uses independently marked disposable databases and synthetic identities. The existing regression suite covers PostgreSQL concurrency, rollback and the API contract. Browser recordings and persisted authentication state are disabled.

## Run automated acceptance on GitHub Actions

On 2026-12-09 the owner approved standard hosted Ubuntu for all eight Playwright tests and required Axe scans. Windows reported 0.25 GiB available of 7.75 GiB total against the 2 GiB threshold. Windows Playwright is resource-blocked. The successful Windows regression, audit and service smoke evidence remains in the [test report](TEST_REPORT.md#p256-windows-implementation-evidence).

1. After owner approval for the provisional commit and push, confirm that `origin` is the existing public `shivangi1713/AnchorKB` repository and that `.github/workflows/ci.yml` remains registered for `workflow_dispatch` on `main`. Push `feat/phase-2-browser-verification` and record its full commit SHA. Keep the PR to `main` in draft while acceptance is pending. [Repository](https://github.com/shivangi1713/AnchorKB) · [Manual workflow dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
2. With owner approval for dispatch and repository write access, go to **Actions → AnchorKB checks → Run workflow**, select `feat/phase-2-browser-verification`, then choose **Run workflow**. If an authenticated GitHub CLI is already available, use the commands below. Confirm the run page shows `workflow_dispatch`, the feature branch and the pushed SHA. [Workflow page](https://github.com/shivangi1713/AnchorKB/actions/workflows/ci.yml) · [Git ref selection](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflows)

```powershell
gh workflow run ci.yml --repo shivangi1713/AnchorKB --ref feat/phase-2-browser-verification
gh run list --repo shivangi1713/AnchorKB --workflow ci.yml --branch feat/phase-2-browser-verification --event workflow_dispatch --limit 5
```

3. Open the run's `verify` job. Confirm the standard `ubuntu-24.04` runner and the public-repository guard. Standard runners are free for public repositories under GitHub's current policy. The job installs hash-locked Python packages and the npm lock with lifecycle scripts disabled. The repo-local CLI installs Chromium Headless Shell and its Linux dependencies using `install --with-deps --only-shell chromium`. The first auth test checks Chromium version `159.0.8154.6`. Workflow logs provide the evidence. [Standard runner eligibility](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job) · [Playwright browser installation](https://playwright.dev/docs/browsers#chromium-headless-shell)
4. Confirm 130 Pytest and 149 Vitest cases pass with contract, lint, format, type and build checks. In **Run integrated browser and accessibility checks**, expect six sequential batches, with three auth cases, one cancellation case and four workspace batches of one case each. Record all eight passing with zero skips, the 18 Axe scan results and rules flagged for manual review, and the E01–E15 results. Record any failures by test name, HTTP status or Axe rule ID and target.
5. Check for `Cleanup verified` after every completed Playwright batch, including a batch returning nonzero. The launcher checks that its tracked processes exited, its temporary directory is absent and the exact disposable database no longer appears in PostgreSQL. Check **Dispose of the runner database** for removal of the container, network and volume under `anchorkb-ci-<run-id>-<attempt>`. Record the run URL, feature SHA, duration, case and scan results, and cleanup evidence in the test report. Keep credentials, cookies and raw request headers out of the report.

If **Run workflow** or the branch is unavailable, check write access, Actions policy, the pushed branch and the default branch copy of `ci.yml`. If the job is skipped, recheck repository visibility and pause hosted verification. Investigate install, readiness, test or teardown failures from the first failing step before authorizing another run. A successful run of the `main` workflow without a browser stage cannot supply P2.5.6 evidence.

## Run targeted manual checks in native Edge when memory is sufficient

Use the existing PostgreSQL container and virtual environment. Recheck available memory with PostgreSQL healthy. Leave the manual check pending below 2 GiB. The manual launcher starts the loopback services against a marked database and prints the exact URL for Edge. It leaves the services running while you work and cleans up when you press Enter.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
docker inspect anchorkb-db-1 --format '{{.State.Status}} {{.State.Health.Status}} {{range .Mounts}}{{.Name}} {{end}}'
$os = Get-CimInstance Win32_OperatingSystem
[math]::Round($os.FreePhysicalMemory / 1MB, 2)
```

Expect `running healthy` and `anchorkb_postgres-data`. If the existing container is stopped, start it with `docker start anchorkb-db-1`, wait for `healthy`, then recheck memory. If the container remains unhealthy, follow the [database runbook](LOCAL_DATABASE.md).

```powershell
& .\.venv\Scripts\python.exe scripts/verify_browser.py --manual
```

Visit the printed `http://127.0.0.1:` URL in Edge and register two synthetic accounts. Sign in with one to create a workspace, enroll the second account from settings and create a knowledge base. Use the manual checklist below. Close the test tabs, press Enter at the launcher and confirm its cleanup line. Use `--services-only` for a service smoke that exits after readiness. After a forced shutdown, report the exact remaining fixture database name or test process for review. Keep the development database and its volume intact.

## Acceptance matrix

| API | Integrated browser assertions | Complementary coverage |
| --- | --- | --- |
| E01 | Registration, field announcements, normalization and duplicate rejection | Backend password handling and validation |
| E02 | Valid and invalid login, cancel delayed login, distinct browser identities | Rate limits, production cookies and session rotation |
| E03 | Protected routes, reload, 503 recovery, expiry and stale focus refresh | Revoked sessions and safe response contents |
| E04 | Missing CSRF and foreign Origin rejection, failed logout recovery, 204 and replay denial | Database revocation and cookie policy |
| E05 | Scoped dashboard totals, page navigation, switcher and foreign routes | Ordering, scoping and unauthorized API results |
| E06 | Create two isolated workspaces and observe first-admin assignment | Atomic assignment and rollback |
| E07 | Role restrictions, delayed rename, refreshed original workspace | Workspace locks and audit rollback |
| E08 | Admin page, role-based denial, long email rows and pagination | Pagination snapshot and scoped totals |
| E09 | Normalized existing accounts, different roles, missing account and duplicate rejection | Concurrent duplicate protection |
| E10 | Role edits, last-admin conflict, self-demotion, external demotion and delayed update isolation | Concurrent demotion and authorization rechecks |
| E11 | Last-admin conflict, delayed removal, self-removal and session preservation | Scoped conversation deletion, cascade and rollback |
| E12 | All roles, foreign workspace denial, scoped pagination and delayed read | Snapshot, ordering and scoped rows |
| E13 | Admin and manager create, member denies, case-insensitive conflict | Concurrent duplicate conflict and audit |
| E14 | Manager and admin rename, stable KB UUID, duplicate rejection and delayed rename isolation | Locking, audit rollback and case-only rename |
| E15 | Empty deletion returns 204 and recovers pagination. Nonempty deletion returns 409 and the document survives | Both insert/delete outcomes and atomic audit |

## Accessibility and responsive acceptance

The automated matrix exercises 1280 px and targeted 320 and 390 px paths. Axe checks selected states using the supported WCAG A and AA tags through WCAG 2.2. For manual acceptance, use synthetic records and record viewport, page, action and outcome for each check.

1. At each width, use Tab and Shift+Tab from page entry. Check the skip link, focus order, contrast and visibility, clipped or obscured focus, and mobile navigation.
2. Visit registration and sign-in. Submit empty fields, then verify that the feedback is perceivable, explicitly identifies the fields and returns focus to the invalid field.
3. In an administrator workspace, open the switcher with the keyboard. Use Escape to close it and confirm focus returns to the button. Check long names, stacked member rows, labels and reachable controls without page-wide horizontal scrolling.
4. Open a membership or knowledge-base dialog. Verify initial focus, containment, Escape dismissal, focus restoration, readable copy, and the text and position of error and status announcements. Check text and focus ring contrast using DevTools on representative elements. At narrow widths, check control target sizes and spacing.

Axe and keyboard checks provide evidence for the states inspected. Include flagged rule IDs and sanitized structural selectors when recording the Edge results. Run #13 flagged `color-contrast` on the open workspace switcher for manual review. Check the elements reported by the corrective run, including text and focus indicators at each supported width. Verify the membership action is visibly **Change role** and its accessible name includes the corresponding account for multiple rows. Full WCAG 2.2 AA conformance and assistive-technology coverage require additional assessment.
