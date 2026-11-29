# PR27 consolidated acceptance

The runtime under review is `302953a9e68c4b4cc726845364df32632b7f4790`, tree `befb2c1f25925730c8dc17088d4fe9d4afe0377d`. **R** below means that frozen source. **G** is read-only GitHub and local Git. **N** is Windows 11 build 26200 x64, Python 3.12.16, PostgreSQL 17.7, loopback Redis and solo Celery with disposable databases and capture storage. **B** adds Node 22.18.0 and Chrome 158. **W** means mocked Windows launcher or offline Compose checks on the development host. **A** is archive and replay verification. Evidence paths start at the review ZIP root.

| ID | Expected result | Observed result | Revision and environment | Evidence | Status | Remaining limit |
| --- | --- | --- | --- | --- | --- | --- |
| 27-T01 | Identify main and every relevant local and remote PR ref | Main and PR19–26 matched GitHub, with the dependency PRs still open. A local PR27 already existed. No PR27 remote ref or PR metadata was found. | R, G | `evidence/git-baseline.txt` | PASS | Recheck refs before authorized publication. |
| 27-T02 | Verify accepted PR28 branches and commits are preserved | Accepted IDs, runtime tree, bundle prerequisites and exact delivery patch matched. Local PR28 worktrees retain their refs. | R, G | `revision.json`, `evidence/git-baseline.txt` | PASS | PR28 remains local. |
| 27-T03 | Maintain a distinct pre-PR28 scope | PR28A–E commits are outside PR27 ancestry. PR27 contains Core, PR26 and independent workflow repairs. | R, G | Integration baseline, `revision.json` | PASS | Historical product review scope. |
| 27-T04 | Integrate pinned chains by dependency | All eight exact heads are ancestors. The reviewed Core qualification tip and Harbourline PR26 are the integration parents. | R, G | Integration baseline, `revision.json` | PASS | Original PRs remain open. |
| 27-T05 | Resolve shared routes, proxy and execution seams | One API served Core and company routes with the shared execution runtime. Native tests exercised both applications. | R, N/B | `evidence/core/core-browser.txt`, `evidence/marketing-live/browser-company-selection.txt` | PASS | Container execution has a separate gate. |
| 27-T06 | Keep stable migration identities and one current head | Alembic reported `pr27_integration_01` and metadata check found no schema drift. | R, N | `evidence/migrations/existing-data-upgrade.txt` | PASS | Existing downgrade guards apply. |
| 27-T07 | Initialize a fresh database | Native PostgreSQL upgraded from empty and passed drift checks. | R, N | `evidence/migrations/existing-data-upgrade.txt` | PASS | Fresh Windows Compose installation remains open. |
| 27-T08 | Upgrade shared main with fixture data | Upgraded `0015`; compared retained IDs, record payload, source, profile, capture, company, member and campaign rows. | R, N | `evidence/migrations/existing-data-upgrade.txt` | PASS | Controlled records represent the exercised schema. |
| 27-T09 | Upgrade Harbourline and Core schemas | Upgraded `0034` and the combined Core tails; retained historical and confirmed runs, reports, trend linkage, rendered metadata and worker state. | R, N | `evidence/migrations/existing-data-upgrade.txt` | PASS | No private backup was imported. |
| 27-T10 | Start API, database, Redis, dispatcher and worker | Native health and browser execution used real Uvicorn, PostgreSQL, Redis, dispatcher and solo Celery. | R, N/B | `evidence/core/core-browser.txt`, `evidence/marketing-live/browser-company-selection.txt` | PASS | Packaged/prefork release gates remain. |
| 27-T11 | Run manual and scheduled collection | HTML and CSV jobs ran in the browser, and data tests exercised scheduled trend collection and ingestion. | R, N/B | `evidence/core/core-browser.txt`, `evidence/data/data-tests.txt` | PASS | Controlled sites and publisher fixtures. |
| 27-T12 | Authorize a source and validate and pin a profile | Browser tests registered sources, exercised preview and failure validation, and traced immutable versions through collection. | R, B | `evidence/core/core-browser.txt` | PASS | Independent field-selection and timed usability evaluation remains open. |
| 27-T13 | Observe heartbeat, bound leases and recover | Maintained tests covered heartbeat, worker identity, lease renewal, worker-loss recovery and stale publication rejection. | R, N | `evidence/data/data-tests.txt` | PASS | Physical target and container-loss suite remain open. |
| 27-T14 | Respect pause, resume and cancellation semantics | Native browser paused, resumed and confirmed cancellation of a deferred fixture attempt. Data tests exercised active-attempt completion and cancelled-attempt fencing. | R, N/B | `evidence/core/core-browser.txt`, `evidence/data/data-tests.txt` | PASS | Container redelivery scenarios remain in the full release suite. |
| 27-T15 | Show current job status and actionable failure | Browser ran controlled failed and partial jobs. Mocked browser tests covered active polling, stale observations and recovery controls. | R, N/B | `evidence/core/core-browser.txt`, `evidence/mock/mock.txt` | PASS | Independent monitoring-latency target remains open. |
| 27-T16 | Preserve bounded rendered documents and evidence | Controlled Chromium and persisted publication tests passed under sandboxed local renderer settings. | R, N | `evidence/unit/unit.txt`, `evidence/data/data-tests.txt` | CONDITIONAL | Packaged renderer and external origins remain unqualified. |
| 27-T17 | Preserve Trends schedules, scope, provenance, zero and gaps | Native browser opened both Trends routes. The Wikimedia comparison showed a paused schedule, failure, two gaps, zero and 14 pageviews, with a clickable validated record. Service tests covered RSS deduplication and corrected observations. | R, N/B | `evidence/trend_browser/trends-browser.txt`, `evidence/core/core-browser.txt`, `evidence/data/data-tests.txt` | CONDITIONAL | Provider coverage remains fixture-based. |
| 27-T18 | Trace records to evidence and source/profile/job | Controlled keyword, pagination, HTML and CSV tests traversed record, capture hash, source and pinned version. | R, N/B | `evidence/core/core-browser.txt` | PASS | No new live provider evidence acquired. |
| 27-T19 | Reconcile CSV, JSON and REST output | Maintained browser compared request download rows with persisted REST records and evidence. | R, N/B | `evidence/core/core-browser.txt` | PASS | Tested matched controlled output. |
| 27-T20 | Sign in and separate company workspaces | Controlled company signed in through the real UI; another company’s campaign and run were denied. | R, N/B | `evidence/marketing-live/browser-company-selection.txt` | PASS | Synthetic companies. |
| 27-T21 | Review conflicts and confirm the bound proposal | Age conflict required a deliberate decision. Existing tests checked preview-only behavior, fingerprint, idempotence, stale proposals and historic receipts. | R, N/B | `evidence/marketing/browser-company-selection.txt`, `evidence/data/data-tests.txt` | PASS | Requirements for genuine evidence are separate. |
| 27-T22 | Execute research and reopen its findings | The run reached Ready via the worker and returned actual stored results through the same company API. | R, N/B | `evidence/marketing-live/browser-company-selection.txt` | PASS | Fixture market coverage. |
| 27-T23 | Distinguish direct, background and missing evidence | Browser exercised manufactured mixed evidence states in the maintained contract cases; the live worker case displayed the authorized empty result. | R, N/B | `evidence/marketing/browser-company-selection.txt`, `evidence/marketing-live/browser-company-selection.txt` | CONDITIONAL | No genuine evidence qualified the original cases. |
| 27-T24 | Preserve campaign identity and reopen | Finished research opened the exact persisted campaign, with browser Back and Forward. | R, N/B | `evidence/marketing-live/browser-company-selection.txt` | PASS | Synthetic data. |
| 27-T25 | Preserve currency, scenario and authorized export | Maintained checks covered currency changes, separate assumptions, missing/zero values and company export behavior. | R, N/B | `evidence/marketing/browser-company-selection.txt`, `evidence/data/data-tests.txt` | PASS | Forecast accuracy and commercial allocation are separate obligations. |
| 27-T26 | Enforce company and operator access separation | Company-only sessions were denied Core source and Trends endpoints; cross-company reads were denied. | R, N/B | `evidence/marketing-live/browser-company-selection.txt`, `evidence/data/data-tests.txt` | PASS | Trusted loopback Core is a separate supported mode. |
| 27-T27 | Keep restricted M1 within operator research | Maintained Marketing and MCP tests exercised unavailable provider paths and operator/company separation. | R, N | `evidence/unit/unit.txt`, `evidence/data/data-tests.txt` | PASS | Provider access disabled, zero provider requests. |
| 27-T28 | Preserve REST and existing MCP boundaries | REST served both applications. Standalone and authenticated company MCP suites exercised controlled reads and approved writes. | R, N | `evidence/mcp/mcp.txt`, `evidence/data/data-tests.txt` | PASS | Production-like externally authorized clients are a later gate. |
| 27-T29 | Exercise desktop/mobile workflows and focus | Native desktop, tablet and mobile checks cover collection, evidence and company research navigation. Mocked coverage adds keyboard, accessibility, loading, empty and error states. | R, B | `screenshots/`, `evidence/core/core-browser.txt`, `evidence/mock/mock.txt` | CONDITIONAL | No independent human usability study or broad device matrix. |
| 27-T30 | Keep maintained Windows entry points working | Launcher fixture suite passed 32 cases and offline Compose files resolved. | R, W | `evidence/static-and-release.txt`, `evidence/launcher.txt` | CONDITIONAL | Actual containerized launch blocked. |
| 27-T31 | Retain records, campaigns and current permissions after restart | Native restart of API, frontend, dispatcher, worker, PostgreSQL and Redis retained company session, campaign, draft export, Core record and evidence metadata. Browser reopened both workspaces with the separate operator gate. | R, N/B | `evidence/restart/restart-readback.txt`, `evidence/restart/restart-browser-after.txt` | PASS | Full Compose restart remains blocked. |
| 27-T32 | Execute maintained frozen regression | Backend, database, MCP, browser, typecheck, build, Ruff, migration and launcher selections ran on the frozen source or an identical runtime file set. | R, N/B/W | `evidence/`, `revision.json` | PASS | Compose-only and physical checks are separate below. |
| 27-T33 | Complete maintained Compose release verification | Docker client resolved offline configuration. The Linux Engine pipe was absent, and WSL listed Docker Desktop stopped. | R, W | `evidence/static-and-release.txt` | BLOCKED | Build, release startup, container job recovery and restart require a running isolated engine. |
| 27-T34 | Run on a physical Windows 11 8 GB machine | The available workstation reported approximately 32 GiB. | R, W | `evidence/static-and-release.txt` | NOT EXECUTED | Actual physical target and resource measurements required. |
| 27-T35 | Demonstrate non-destructive PR28 continuation | Detached merge kept semantic resolutions and preserved both historical migration definitions. Fresh and upgrades from either integration head converged with zero drift. | R and trial tree, G/N | Continuation record, `evidence/continuation/existing-data-upgrade.txt` | PASS | Future PR28 runtime, security and release suites must run on its submission. |
| 27-T36 | Verify exact patch, dependency-aware bundle and manifest | Candidate can be reconstructed from the pinned prerequisite commits. The archive includes source identity, provenance and hashes. | R and delivery, A | `REPRODUCE.md`, `revision.json`, `SHA256SUMS` | PASS | The thin bundle requires the receipt’s pinned prerequisites. |

## Executed selections

| Selection | Result on R | Log |
| --- | --- | --- |
| Backend unit and source onboarding | 496 passed | `evidence/unit/unit.txt` |
| PostgreSQL, Redis and worker integration | 146 passed, including authenticated company MCP | `evidence/data/data-tests.txt` |
| Standalone MCP | 20 passed | `evidence/mcp/mcp.txt` |
| Frontend typecheck and production build | Exit 0 | `evidence/mock/build.txt` |
| Mocked browser contracts | 180 passed | `evidence/mock/mock.txt` |
| Native Core browser | 17 passed | `evidence/core/core-browser.txt` |
| Maintained company browser | 16 passed | `evidence/marketing/browser-company-selection.txt` |
| Native Marketing browser with worker | 1 passed | `evidence/marketing-live/browser-company-selection.txt` |
| Native Chromium Trends and restart | Separate fixture checks, exit 0 | `evidence/trend_browser/`, `evidence/restart/` |
| Windows launcher fixtures | 32 of 32 passed | `evidence/launcher.txt` |

The selected test runs finished with zero failures and zero skips. The targeted company MCP diagnostic is included in the 146-case suite and is not counted again. Earlier setup failures and the browser fixture corrections are recorded in `evidence/verification-notes.txt`. Each main run log includes the full command and exit code.

## Browser journeys

| Journey | Result |
| --- | --- |
| A — Core collection | Authorized controlled source, profile preview and validation, immutable approval, real HTML and CSV jobs, accepted records, capture lineage and CSV/JSON reconciliation. |
| B — Failure and recovery | Observed a failed job and a three-attempt partial job. The separate deferred-job case paused, resumed and cancelled in the browser and confirmed that completed records were unchanged. Stale attempts and lease recovery also ran in PostgreSQL tests. |
| C — Worldwide Trends | Inspected both Trends routes, showed a synthetic publisher failure and paused schedule, compared dated zero and missing observations, and followed a record link. RSS scheduling and deduplication used controlled service fixtures. |
| D — Harbourline research | Signed in, corrected a 30/90-day conflict, confirmed the proposal, waited for Ready, read the persisted findings and reopened the exact campaign. The separate mixed-receipt test exercised the direct, background and missing-evidence display. |
| E — Access and restart | Verified separate companies and operator access. Reopened company campaign and evidence after the disposable native service restart. |
| F — Responsive workflows | Captured desktop and mobile screenshots of collection, evidence and confirmed research. Maintained cases checked different viewport sizes, keyboard focus, overflow and navigation recovery. |

## Independent gates

| Gate | Disposition |
| --- | --- |
| A — Baseline and scope | PASS. Exact Core and Harbourline ancestry and preserved accepted PR28. |
| B — Product integration | PASS for the declared native environment and controlled schemas. |
| C — Workflow repair | PASS for the controlled Core and Harbourline journeys. Broader usability and commercial data remain open. |
| D — Security and compatibility | PASS for the scoped operator/company, criteria, REST, and MCP checks. |
| E — Regression | PASS for the recorded frozen selections. See test logs and prior-run corrections in the archive. |
| F — Release and hardware | Native startup/fresh/upgrade/restart evidence is separate. Full Compose is BLOCKED. Physical target is NOT EXECUTED. |
| G — PR28 continuation | PASS for the detached merge and migration trial. |

**Disposition.** Engineering, native integrated qualification and local draft submission readiness are evaluated within the recorded scope. Publication awaits independent review and authorization. Production release and full FYP acceptance remain open.
