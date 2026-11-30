# PR29A acceptance and residual issues

Verification ran on frozen runtime `5f55b26ffa5ce257491482ba94a045e86539518e`, tree `d1b875715a39804b8a68897cadfd00cee1f25776`. A separate, clean worktree at the published PR28 baseline confirmed the pre-existing renderer failures. The review ZIP includes command outputs, migration and browser evidence, and the exact source patch. The scope remains a controlled engineering evaluation. [Frozen planner evaluation](../research/PR29A-Planner-Evaluation.md)

## Executed selections

| Selection | Frozen result |
| --- | --- |
| Agent PostgreSQL and actual application services | 38 passed. Separate pure planner and schema tests are in the unit count. |
| PostgreSQL, Redis, authenticated API and company MCP regression | 165 passed. Agent tests, full Compose-specific release tests and the separate sandboxed Core renderer selection are excluded from this count. |
| Backend unit and onboarding | 502 passed. Two full renderer cases are in the separate renderer selection. |
| Standalone MCP | 20 passed. |
| Mocked frontend Chromium | 170 passed in the full run. All 10 failed cases passed when rerun with an isolated Playwright output directory after overlapping artifact writes and load. 180 distinct passing cases across the two runs. |
| Actual browser on the isolated Compose stack | Five agent tests passed across journeys A–F. Fourteen maintained company browser tests passed after enabling the pilot read fixture. Six screenshots show the agent and legacy journeys. |
| Core renderer, exact baseline replay | The final and accepted PR28 checks each returned five failures and three passes with the same failed test IDs. Browser startup reported a missing usable Chromium sandbox. The secure renderer settings remained in force. |
| Static, migration and deployment smoke | Ruff lint and format, TypeScript, Vite build, Docker build contexts, fresh PostgreSQL migration, PR28 upgrade, metadata drift and the controlled Compose endpoints passed. |

## Acceptance matrix

| ID | Verification | Status |
| --- | --- | --- |
| A-T01 | Agent radio is opt-in after PR26 preview. Default standard path exercised in browser. | PASS |
| A-T02 | Immutable proposal replayed with the live resolver disabled after confirmation. | PASS |
| A-T03 | Exact start retry returns existing receipt. | PASS |
| A-T04 | Changed fingerprint, planner, mode and cross-mode request key rejected. | PASS |
| A-T05 | Same dining brief produced complete, partial, incompatible and empty action paths. | PASS |
| A-T06 | Qualified results used live company catalog and qualification services. | PASS |
| A-T07 | Agent launch and execution did not call legacy collection or public lookup. | PASS |
| A-T08 | Controlled catalog traces show evidence-directed decisions. | PASS |
| A-T09 | Missing evidence triggered a bounded local read or search expansion. | PASS |
| A-T10 | Cantonese expansion kept platform, reviewed scope, shortlist and qualification constraints. | PASS |
| A-T11 | Equivalent reordered IDs and repeated accepted search are fenced. | PASS |
| A-T12 | Injected invalid structured proposals could not dispatch a tool. | PASS |
| A-T13 | Model timeout or model fallback path. The optional inference adapter is absent. | NOT EXECUTED |
| A-T14 | Receipts show deterministic planning and zero model requests. | PASS |
| A-T15 | Malicious source text had no instruction authority. | PASS |
| A-T16 | Exact registry whitelist and reviewed company read purposes. | PASS |
| A-T17 | Invalid or extra action arguments rejected by typed schema and controller. | PASS |
| A-T18 | Foreign run, campaign and tool creator references withheld. | PASS |
| A-T19 | Operator actions absent from registry. Existing operator regression covered separately. | PASS |
| A-T20 | No M1 store/route in agent adapters. Existing M1 and MCP isolation exercised. | PASS |
| A-T21 | Reviewed lexical data used no embeddings or generative processing. | PASS |
| A-T22 | Typed adapters run against a read-only catalog transaction and grant no write API. | PASS |
| A-T23 | External provider budget is zero. Acquisition and public lookup triggers were instrumented in controlled runs. | PASS |
| A-T24 | Membership removal, logout and expiry fenced a previously reserved result. | PASS |
| A-T25 | Pre-execution charge persisted through retries and recovery. | PASS |
| A-T26 | Disallowed proposals consume one decision under the authoritative cap. | PASS |
| A-T27 | Action schemas, record and checkpoint bounds enforced. Boundary-scale production load remains unmeasured. | PASS |
| A-T28 | Database clock deadline enforced across queueing and publication. | PASS |
| A-T29 | Company and installation claim checks plus execution lock held across cancellation. | PASS |
| A-T30 | Expired lease recovery did not restore consumed budget. | PASS |
| A-T31 | Duplicate delivery of a claim did not start uncontrolled work. | PASS |
| A-T32 | Old worker claim and attempt pruned before late accept. | PASS |
| A-T33 | Worker checkpoint and browser cancellation preserved terminal state and withheld late findings. | PASS |
| A-T34 | Terminal work was ineligible for redispatch. | PASS |
| A-T35 | Verified organic, non-comparable and unavailable measurements remained distinct. | PASS |
| A-T36 | Observed zero remained an observed value. Null measurements stayed missing. | PASS |
| A-T37 | Missing audience blocked both strict paid recommendations. | PASS |
| A-T38 | Missing, indicative and expired quotes blocked both paid allocations. | PASS |
| A-T39 | Dining used original platform, language, recency, deliverable and caps. Test budget selected one placement with two qualified for comparison. | PASS |
| A-T40 | Skincare used original Instagram short-video scope and caps with no new comparison-count minimum. | PASS |
| A-T41 | Candidate analysis and plans relied on the authoritative PR28 qualification service. | PASS |
| A-T42 | UI and receipt disclose bounded creator inspection. | PASS |
| A-T43 | New catalog revision fenced active work and withheld stale current findings. | PASS |
| A-T44 | Durable company policy change ended affected execution. | PASS |
| A-T45 | Withdrawal and expiry checks guarded late work and current findings. | PASS |
| A-T46 | Browser progress and counts matched persisted events. | PASS |
| A-T47 | User initiated, read, cancelled and reopened actual runs. | PASS |
| A-T48 | Browser shows completion and gaps. API exercises budget and deadline terminations. | PASS |
| A-T49 | PR26 confirmation, exact replay and historical format retained in the tested paths. | PASS |
| A-T50 | Core and Harbourline regressions exercised. Baseline and final sandboxed Core rendering have the same environmental failures. | CONDITIONAL |
| A-T51 | PR28 qualification, Creator Intelligence and permission regressions exercised. | PASS |
| A-T52 | Existing REST, standalone and authenticated company MCP retained in tested paths. | PASS |
| A-T53 | Fresh/schema checks, exact PR28 upgrade and original history preservation exercised. Agent history blocks destructive downgrade. | PASS |
| A-T54 | Type check, build, Ruff, Docker build context and Alembic drift checks run. | PASS |
| A-T55 | Synthetic origin visible in findings. Both real advertiser cases remain open. | PASS |

## Independent gates

| Gate | Status | Disposition |
| --- | --- | --- |
| A · Adaptive agent behavior | PASS | Qualified, partial, empty, expanded and changed-rights cases exercised with actual application services. |
| B · Model strategy | CONDITIONAL | Deterministic planner passed. Optional local model adapter, inference and resource qualification were not executed. |
| C · Authorization and security | PASS | Company, actor, rights, purpose, immutable constraints, injection and prohibited actions exercised under controlled data. |
| D · Resource and execution integrity | PASS | Durable bounds, installation serialization, retry, fencing, cancellation and late publication checks exercised. |
| E · Evidence and business correctness | PASS | Original controlled advertiser constraints and decision policy reused. Both real advertiser cases remain blocked. |
| F · Product integration and regression | CONDITIONAL | Agent and legacy UI verified in Chromium. The inherited sandboxed Core renderer requires a supported runner. |
| G · Real world and deployment | CONDITIONAL | Controlled Compose runtime with the review overlay exercised. Unmodified release, hosted CI, real commercial evidence and physical target remain open. |
| H · PR29B readiness | PASS | Lifecycle, local evidence, authorization and accounting interfaces documented for independent review. Future operation authority still needs approval. |

## External gates and residual issue register

| Item | State | Remaining evidence or boundary |
| --- | --- | --- |
| Genuine creator acquisition and partner authorization | BLOCKED | Appropriate source, field, endpoint, provider and partner permissions plus genuine evidence. No agent provider request or real import in this review. |
| Original real dining and skincare commercial acceptance | BLOCKED | Genuine Cantonese YouTube and Instagram cohorts under their original budgets and evidence requirements. |
| Hosted CI and release | NOT EXECUTED | PR28's head had no visible workflows, check runs or status entries. PR29A is local and has no hosted checks. |
| Controlled Compose runtime | PASS | Review build and deployed Chromium use a disposable local stack and four explicitly synthetic workspaces. See the run logs for the temporary certificate, health probe and offline fixture overlays. |
| Maintained full release and default Compose path | BLOCKED | Docker build needs the host certificate in this environment. The unmodified frontend health probe used the host’s injected HTTP proxy and returned 403. The review overlay checks loopback with proxying disabled. The renderer also needs a working Chromium sandbox. No full default-release validation is claimed. |
| Physical Windows 11 on 8 GB | NOT EXECUTED | The Linux execution environment is not the target Windows and WSL 2 installation. |
| Optional local generation | NOT EXECUTED | Explicit processing approval and a separate model and physical-resource evaluation required. |
| Wider catalog and concurrency | CONDITIONAL | Tool caps and fencing verified at controlled size. Allocation and timing refer to bounded inspected candidates. No maximum-catalog throughput result. |
| Historical current findings | CONDITIONAL | Findings are conservatively restricted on original session replacement or expiry and catalog/time-bound changes. A visible browser result is refreshed on focus and every 15 seconds. |
| Historical source materials | BLOCKED | The standalone Initial Report, original FYP handover and PR27–28 submission handoff were unavailable in this checkout. Their accepted PR26–28 repository records supplied the traceability used here. |

The existing FR01–FR15, MKT-01–MKT-12, NFR01–NFR11 and WP01–WP09 obligations carry forward. PR29A advances MKT-03 and MKT-07 through bounded research and evidence-driven campaign evaluation. Earlier unresolved project, extraction, deployment and evidence acceptance gates remain governed by their existing records. [PR28 final requirements coverage](PR28-Final-Requirements-Coverage.md)
