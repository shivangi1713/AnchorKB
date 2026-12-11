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

### Coverage of the switcher follow-up

| Check | Hosted assertion |
| --- | --- |
| Responsive layout and keyboard focus | E05–E07 checks the open switcher at 320, 390 and 1280 px for page-wide overflow, Tab order and a visible CSS focus outline. The auth, membership and knowledge-base cases cover representative narrow forms and dialogs. |
| Error recovery and pagination | E05–E07 injects one list HTTP 503 and requires a keyboard retry to produce a real HTTP 200 while focus stays in the switcher. The pagination case requires focus on the switcher after keyboard paging and on its first link after the next Tab. |
| Escape and contrast | E05–E07 requires Escape to close the switcher and restore focus to its trigger. It logs the rendered title contrast at each width in resting, hover and keyboard-focus states and requires at least 4.5:1. |

The follow-up needs a successful workflow run on the pushed provisional commit. Use those results for repeatable Chromium checks. The targeted native Edge review remains the acceptance check for keyboard operation and focus as seen by the user, rendered accessibility in Edge and Windows Narrator announcements. [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)

## Run the updated Playwright suite on Windows

When the manual session has finished and Windows has at least 2 GiB free with PostgreSQL healthy, run the full suite using the existing browser cache. The launcher rechecks available physical memory, runs the six batches serially and verifies fixture cleanup after each batch. Record test and scan counts, the three widths' contrast ratios and any failed checks. The feature SHA still needs hosted acceptance for PR #16.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
$env:PLAYWRIGHT_BROWSERS_PATH = 'D:\AnchorKB-test-tools\playwright-browsers'
& .\.venv\Scripts\python.exe scripts/verify_browser.py
```

## Run targeted manual checks in native Edge when memory is sufficient

Use the existing PostgreSQL container and virtual environment. Recheck available memory with PostgreSQL healthy. Leave the manual check pending below 2 GiB. The manual launcher starts the loopback services against a marked database and prints the exact URL for Edge. It leaves the services running while you work and cleans up when you press Enter.

```powershell
Set-Location -LiteralPath 'D:\resume_project\AnchorKB'
docker inspect anchorkb-db-1 --format '{{.State.Status}} {{.State.Health.Status}} {{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}'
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

5. Check the accessible names of the switcher, form fields, dialogs and membership row actions in the Edge Accessibility pane. Exercise one validation error and one status update. Use Windows Narrator briefly to confirm announcements, then close it before continuing to the next viewport.
6. Run #16 flagged `color-contrast` for `li:nth-child(1) > .workspace-link[attribute] > span:nth-child(1)` in the open switcher. At each width, inspect the first workspace title in Edge DevTools and measure its text against the rendered background in default, hover and keyboard-focus states. Use the Color Picker contrast ratio or calculate it from the effective colors if the tool cannot derive a ratio. Record the foreground, background, lowest ratio, and whether normal text meets **4.5:1**. Check the focus indicator separately for visibility. [Edge contrast measurement](https://learn.microsoft.com/en-us/microsoft-edge/devtools/accessibility/color-picker) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

The follow-up Playwright workspace case measures rendered contrast in those three states, checks Escape and verifies that a keyboard retry after a simulated read failure keeps focus in **Available workspaces** and completes a real successful read. The pagination case checks that pressing Enter on **Next** moves focus to **Available workspaces** while the new page loads, then Tab reaches its first workspace link. Use the hosted fixture for repeatable error and pagination coverage. Perform the same pagination check in Edge if the synthetic workspace list has more than 25 items.

Run one viewport at a time in a single Edge tab. Verify the membership action is visibly **Change role** and its accessible name includes the corresponding account for multiple rows. Record only synthetic evidence. Automated checks cover the inspected states and rules. Full WCAG 2.2 AA conformance and broader assistive-technology coverage require additional assessment. [Hosted run #16 evidence](TEST_REPORT.md#p256-hosted-run-16)
