# PR28B-1 acceptance

Verified on 29 November 2026 HKT in a disposable Windows 11 Pro 10.0.26200 environment. The tested runtime commit is `e035c4abc2e040e104a7c8264f3d8ae159804c1f`, tree `f968a281f03c8491031650395a21fea6805a70fb`. The final delivery adds documentation and blank partner templates on top of that revision.

## Gate outcomes

| Gate | Status | Result |
| --- | --- | --- |
| 1 Performance integrity | **PASS** | Strict comparison uses verified organic observations with compatible platform definitions and exact published-to-seven-day windows. It preserves zero, unavailable values, cohort denominators and machine-readable exclusions. |
| 2 Commercial eligibility | **PASS** | The two original case shapes allocate within their respective caps on controlled evidence. Missing mandatory evidence blocks payment and leaves useful research leads. The dining comparison requirement operates independently of the placement count. |
| 3 Governance | **PASS** | Supported company-purpose grants take the lexical-only path. Unsupported purpose sets fail before storage. Current rights govern disclosure and exports. Legacy grants need re-review for strict commercial use. Granular permission enforcement is deferred. |
| 4 Compatibility and regression | **PASS** | Maintained PR26, M1/M2, API, PostgreSQL, Redis, MCP and Chromium selections passed. Existing confirmed-v1 envelopes and historical digests were preserved. The product release environment has a separate gate. |
| 5 Real-data and release status | **BLOCKED** | See the independent statuses below. |

| External or deployment check | Status | Evidence |
| --- | --- | --- |
| Real external acquisition | **NOT EXECUTED** | Zero live provider operations and zero actual creator or publication records acquired in this increment. |
| Actual partner authorization | **BLOCKED** | PR28A's external approval dependency remains. This increment obtained zero rights or actual partner evidence. |
| Original commercial case acceptance | **BLOCKED** | The controlled cases establish the policy behavior. The original cases need real qualifying evidence, quotes and authorizations. |
| Full Compose verification | **BLOCKED** | Docker could not connect to the Windows Linux-engine named pipe. Offline Compose configuration and shell syntax passed. Container-served release tests were not executed. |
| Physical 8 GB deployment | **NOT EXECUTED** | The existing hardware procedure remains a release dependency. |

## Mandatory verification matrix

| ID | Status | Controlled verification |
| --- | --- | --- |
| T01 | **PASS** | A reviewed, first-seven-day organic observation participates on both platforms. The browser records and reads an exact fractional cutoff. |
| T02 | **PASS** | Newer paid and combined observations are excluded. Counts and reasons remain visible where authorized. |
| T03 | **PASS** | Missing legacy scope and explicitly unknown scope fail strict comparison. Maintained unbound tests preserve historical window behavior. |
| T04 | **PASS** | Wrong definition, account, start time and end time are rejected independently. A microsecond mismatch fails. The comparable row keeps its original counts even when incompatible observations are newer. |
| T05 | **PASS** | Measured zero views and zero interactions remain known. Zero or absent views leave the interaction rate unavailable. The browser verifies an observed rate from a single coherent cohort. |
| T06 | **PASS** | Relevant candidates with current quotes and absent or incomplete required organic evidence are ineligible. The controlled catalog preserves their relevance and visible blockers. |
| T07 | **PASS** | Missing applicable surveys block a paid plan and leave a research lead. A valid observed zero survey share remains usable when no minimum was confirmed. |
| T08 | **PASS** | Both controlled case shapes qualify under both caps. Dining compares two qualifying creators and can allocate only one under HKD 12,000. Skincare qualifies with one creator. |
| T09 | **PASS** | New legacy-only, wrong-company, synthetic-origin partner and unsupported purpose grants are rejected before storage. The fixture checks a credential-bearing URL rejection and preserves the last accepted grant on invalid refresh. |
| T10 | **PASS** | Reviewed rows never enter the vector queue. A forged stale stored vector is inaccessible. A pre-existing queued claim and a running legacy inference cannot publish after reauthorization. |
| T11 | **PASS** | A viable plan lacks an export receipt when a source denies export. The company can export after all applicable rights are reviewed. Company ownership and current evidence remain enforced. |
| T12 | **PASS** | Expiring a required survey and withdrawing linked organic evidence invalidate current plans and prior research findings. A stale allocation receipt cannot disclose the plan. |
| T13 | **PASS** | Scope mismatch, wrong company intake and cross-company MCP/API reads are denied. Workspace, expiry and withdrawal checks continue to run. |
| T14 | **PASS** | HKD and USD CSV checks assert the actual spend and quote currency labels and unchanged amounts. Obsolete receipts continue to fail. |
| T15 | **PASS** | Legacy report identity, frozen PR26 snapshots, request fingerprints, exact retry and confirmation checks pass. A new policy binding remains outside the PR26 envelope. |
| T16 | **PASS** | Direct recommendation, full/test reports, expiry readback, browser intake/evidence/Advisor/plan/findings and authenticated loopback MCP use the same current rules. An old campaign request cannot select a different policy. |
| T17 | **PASS** | Fresh Alembic install reached 0035 with no drift. A 0034 upgrade preserves existing snapshots. The guarded downgrade rejects a database retaining policy-bound runs. Maintained 0033-to-head replay also passes. |
| T18 | **PASS** | Algorithm fixtures explicitly carry synthetic origin. Production partner intake rejects that origin. Integration records use controlled, isolated fixtures with no real permission or acquisition evidence. |

## Executed checks

The final selections used Python 3.12.16, pytest 9.2.0, PostgreSQL 17.7 and Redis 7.4.8. Node 22.18.0, npm 10.9.3 and Chrome 158.0.8127.88 served the frontend and browser tests. Database and browser runs used separate local PostgreSQL clusters, Redis ports and evidence directories. The browser test ran against Vite, FastAPI and the real Celery worker and dispatcher. Unit and integration guard settings failed a pytest run with skips. The browser result receipts record actual coverage with zero skips.

| Check | Result | Evidence in the package |
| --- | --- | --- |
| Backend unit and local protocol tests | 484 passed, 0 skipped, exit 0 | `verification/unit-tests.txt` |
| Focused PostgreSQL and Redis integration | 47 passed, 0 skipped, exit 0 | `verification/data-tests.txt` |
| MCP unit and controlled stdio | 20 passed, 0 skipped, exit 0 | `verification/mcp-tests.txt`. The PostgreSQL selection also includes the company MCP client over real loopback HTTP. |
| PR26 browser research and preparation | 14 passed, 0 skipped, exit 0 | `verification/browser-research.txt` and summary |
| Company Chromium selection including source cutoff and strict decision flow | 16 passed, 0 skipped, exit 0 | `verification/browser-company-selection.txt` and summary. This selection includes the 14 research tests above. |
| Frontend build and type check | Exit 0 | `verification/frontend-build.txt` |
| Fresh migration, current head and drift | 0035, no operations detected, all exit 0 | `verification/migration-upgrade.txt`, `migration-current.txt`, `migration-drift.txt` |
| Release script syntax and Compose configuration | Exit 0 across both checks | `verification/release-script-syntax.txt` and `compose-config.txt` |

## Reproduce and interpret the evidence

Commands, working directory and exit status are in the sanitized logs. Reuse the isolated setup in the [PR28A acceptance instructions](PR28A-Acceptance.md#reproduce-the-focused-checks). For the company browser selection, bind the isolated shared workspace ID to `commercial-v1` using `MARKETING_COMMERCIAL_POLICIES` in the API, worker and dispatcher environments. Start both asynchronous services alongside the otherwise unchanged local API and browser setup. The fractional-window test creates a fresh company by claiming that controlled workspace ID. Other browser cases keep separate companies. Keep live providers and optional model integrations disabled for this selection. Execute with the actual zero-skip and coverage checks.

An initial data run expected the wrong cross-company status and used an outdated local dispatch test helper signature. The supported company-header mismatch uses 409. The corrected test asserts the denial and uses the maintained helper. An intermediate browser run opened the public creator catalog instead of the company evidence path. The rerun exercised the intended company route and the worker-backed report. The final results above use the declared runtime revision.
