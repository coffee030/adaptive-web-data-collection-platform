# PR29B acceptance matrix

Engineering observations below are attributable to frozen runtime `b9f35b10a54f0ef6d28cda8d2351c4c3b8087896` with tree `52fd1d175499eca2563fb47ef791671d836c4487` unless a row cites the PR29A baseline or explicitly records an unexecuted dependency.

| Evidence | Environment and package reference |
| --- | --- |
| I | Native PostgreSQL, Redis and HTTP integration. See the test ledger and named evidence files in the review archive. |
| U | Native backend unit tests. See the test ledger and named evidence files in the review archive. |
| B | Native Chromium with actual API and worker. See the test ledger and named evidence files in the review archive. |
| M | Native migration and Ruff. See the test ledger and named evidence files in the review archive. |
| S | Source and transaction inspection. See the test ledger and named evidence files in the review archive. |
| R | Local release preflight. See the test ledger and named evidence files in the review archive. |
| O | Official model provenance and local inventory. See the test ledger and named evidence files in the review archive. |

| ID | Expected | Actual and limitations | Evidence | Status |
| --- | --- | --- | --- | --- |
| B-T01 | Accepted PR29A ancestry and exact baseline verified. | Archive checksums and both PR29A trees verified. The original local commit objects were unavailable. | S | CONDITIONAL |
| B-T02 | Standard Research and Local Agent Research remain functional. | Standard and Local Agent journeys run against the native stack. | B | PASS |
| B-T03 | Hybrid acquisition requires explicit initiation and applicable authority. | Hybrid consent is required for a bounded source scope. Local-only Hybrid uses zero requests. | B I | PASS |
| B-T04 | Confirmed criteria remain immutable. | Criteria and consent are fingerprinted. Replay with modified authority is rejected. | I | PASS |
| B-T05 | Full and test budget completion logic is corrected. | Full and test plans and comparison counts have independent completion conditions. | U I | PASS |
| B-T06 | Comparable performance counts use compatible authoritative definitions. | Profile, history and comparison reuse PR28 qualification. Missing, zero and unlinked observations are covered. | U I | PASS |
| B-T07 | Confirmed alternative platforms remain independently scoped. | Confirmed Instagram evidence appears separately from the YouTube campaign. | I | PASS |
| B-T08 | Evidence gaps produce appropriate typed acquisition intents. | Research discovery gaps produce typed run-owned operations. | I B | PASS |
| B-T09 | Unresolvable commercial gaps do not trigger unnecessary public collection. | Missing audience and quotes remain independent evidence gaps. | I B | PASS |
| B-T10 | Eligible approved sources can be selected. | Company preview selects a current reviewed matching primary-channel capability. | I B | PASS |
| B-T11 | New source candidates remain unapproved until appropriate review. | Missing approval yields an operator review prerequisite through the existing Source Registry. | I B | PASS |
| B-T12 | Company, run and operation authority are durably bound. | The stored grant and job pin bind the company, actor, run and confirmed request. | I S | PASS |
| B-T13 | Missing, expired and revoked acquisition grants are rejected. | Absent scope and revoked scope block execution. Expiry uses current source, capability and session deadlines. | I S | PASS |
| B-T14 | Wrong-company and wrong-run grants are rejected. | A second company cannot use the capability or read the run. Worker claims use the exact run and job linkage. | I S | PASS |
| B-T15 | Changed profile or configuration hash invalidates affected authority. | Changed profile hash invalidates the authorized fingerprint and execution scope. | I | PASS |
| B-T16 | The planner cannot issue or expand its own authorization. | The planner can classify gaps. Operator and company endpoints independently establish authority. | I S | PASS |
| B-T17 | Acquisition readiness cannot substitute for actual permission. | Readiness and reviewed acquisition permissions have distinct code paths. | S | PASS |
| B-T18 | Provider and source permissions remain authoritative. | Operator-approved permission, source status and exact scope are checked. Genuine provider qualification remains separate. | I S | PASS |
| B-T19 | Agent acquisition uses the existing Collection Core. | Linked acquisition invokes existing staging, dispatcher, worker, extraction and persistence. | I B | PASS |
| B-T20 | Linked job staging and acquisition accounting are atomic or safely recoverable. | Grant and job commit together and exact replay recovers the link. Mid-transaction process termination was not injected. | I S | CONDITIONAL |
| B-T21 | Exact replay does not create duplicate acquisition jobs. | Repeated start returns the same run and leaves exactly one delegated job. | I | PASS |
| B-T22 | Existing dispatcher and worker execute the actual linked job. | Actual Redis and Celery worker execute the linked job over HTTP. | I B | PASS |
| B-T23 | Existing ordinary Core workflows remain independent and compatible. | Ordinary Core transport and renderer preserve their existing entry points and protection. | I U M | PASS |
| B-T24 | Linked acquisition state can be inspected without broad operator access. | Company status returns minimized linked counts and the scoped job ID. | I B | PASS |
| B-T25 | Waiting for collection does not indefinitely occupy a worker. | Waiting checkpoints clear the claim. The native worker proceeds to the linked job without blocking on its parent. | I B | PASS |
| B-T26 | Existing source validation and deduplication are preserved. | Core reports one validated research record and one duplicate from the fixture. | I B | PASS |
| B-T27 | Actual HTTP attempts are charged at the relevant transport boundary. | Four observed fixture requests match four charged attempts. | I B | PASS |
| B-T28 | Redirect, retry, robots and pagination requests respect the applicable allowance. | Robots and redirect are charged. Retry and recovery preserve the account. Result pagination shares the same transport boundary. | I S | PASS |
| B-T29 | Page, record and byte limits are enforced. | Controlled page, record and response caps block further work or reject an oversized response. | I | PASS |
| B-T30 | Acquisition budgets remain durable across interruption and replanning. | Lease recovery preserves a charged ambiguous attempt and reuses the same job ID. | I | PASS |
| B-T31 | Concurrent operations cannot exceed the accepted allowance. | One delegated-installation slot serializes staging. Multi-company stress testing remains open. | I S | CONDITIONAL |
| B-T32 | Source and network restrictions remain enforced. | Core URL policy, public network checks and origin throttling remain in force. Loopback fixtures need explicit test authorization. | I U | PASS |
| B-T33 | Unapproved URLs and unsafe network destinations are rejected. | Controlled unreviewed query is denied before transport. Existing public-network and redirect tests run separately. | I U | PASS |
| B-T34 | Source refusal and backoff remain effective. | Existing Core refusal and backoff regressions cover the unchanged handling. | I U | PASS |
| B-T35 | Worker recovery cannot create duplicate uncontrolled collection. | Delegated recovery fences the previous lease and keeps the same job. Dedicated operating-system termination of a delegated worker remains open. | I | PASS |
| B-T36 | Cancellation prevents subsequent unauthorized requests. | Company cancellation stops the linked job. Rights checks run again before every request. | I B | PASS |
| B-T37 | Stale worker and agent results are fenced. | Stale agent and Core leases reject completion. Unattributed catalog drift is rejected. | I | PASS |
| B-T38 | Authorization revocation prevents continued acquisition and publication. | Revocation after robots prevents further requests. Completed evidence is masked after withdrawal. | I B | PASS |
| B-T39 | Wall-clock deadline and active execution limits remain effective. | Run and grant deadlines and local attempt caps are enforced. Native process timing observations are separate from physical hardware targets. | I S | PASS |
| B-T40 | Collection output is validated before authorized research publication. | Readback projects only passed Core records with the expected capture and scope. | I B | PASS |
| B-T41 | Publication preserves source, profile, job and record lineage. | The receipt binds the job, profile, operation, source and accepted record lineage. | I B | PASS |
| B-T42 | Track A research evidence remains distinct from Track B commercial evidence. | Run-scoped research has its own revision and leaves the company commercial digest unchanged. | I B | PASS |
| B-T43 | Public evidence cannot automatically become commercially qualified evidence. | A collected lead cannot satisfy reviewed commercial rules or generate a paid placement. | I B | PASS |
| B-T44 | Expected authorized publication produces a safe revision transition. | One relevant record produces an attributable transition and a subsequent replanning event. | I B | PASS |
| B-T45 | Existing evidence is revalidated after transition. | Current Track B revision and purpose are rechecked before transition and disclosure. | I | PASS |
| B-T46 | Stale comparisons and allocations are invalidated appropriately. | Unexpected Track B changes withhold stale results. Automatic reconciliation of an independently reviewed same-run M2 update remains open. | I S | CONDITIONAL |
| B-T47 | Unexpected or unattributable evidence changes fail closed. | A concurrent unrelated reviewed dataset change puts the run into review-required state. | I | PASS |
| B-T48 | Withdrawal and expiry remain effective after transition. | Capability revocation and evidence validity constrain readback. Existing commercial withdrawal checks remain effective. | I B | PASS |
| B-T49 | Duplicate publication is prevented. | One receipt per operation and Core record deduplication prevent duplicate publication inside the run. | I | PASS |
| B-T50 | Restricted M1 records remain inaccessible to the company agent. | The tool registry and delegate have no M1 reader or provider execution path. | I S | PASS |
| B-T51 | Reviewed commercial data processing purposes remain enforced. | The PR28 lexical purpose and reviewed commercial rights still govern local tools and results. | I | PASS |
| B-T52 | Complete local evidence does not trigger unnecessary acquisition. | A complete local outcome finishes with no collection despite approved consent. | I B | PASS |
| B-T53 | Actual newly acquired permitted evidence causes adaptive replanning. | A new research lead changes the next decision and the results shown to the company. | I B | PASS |
| B-T54 | Irrelevant or duplicate results do not create uncontrolled retry loops. | Irrelevant and duplicate fixtures produce a bounded result and never trigger another collection loop. | I | PASS |
| B-T55 | Missing independent audience evidence remains a commercial blocker. | Research leads leave the independent audience evidence requirement visible. | I B | PASS |
| B-T56 | Missing or invalid quotations remain allocation blockers. | Research leads leave the current firm quote requirement visible and produce no allocation. | I B | PASS |
| B-T57 | Controlled dining requirements and both budget caps remain correct. | Controlled dining retains the original HKD 20,000 and 12,000 caps and comparison requirement. | I B | PASS |
| B-T58 | Controlled skincare requirements and both budget caps remain correct. | Controlled skincare retains the original HKD 50,000 and 30,000 caps. | I | PASS |
| B-T59 | Confirmed alternatives do not silently replace the primary campaign. | Confirmed Instagram evidence appears separately under the original YouTube brief. | I | PASS |
| B-T60 | Research results distinguish existing, new, restricted and unavailable evidence. | Prior local coverage, newly published leads and rights-restricted results have separate projections. | I B | PASS |
| B-T61 | Synthetic evidence remains explicitly identified. | The source and controlled research record carry the synthetic designation. | I B | PASS |
| B-T62 | User can initiate and inspect a confirmed hybrid research run. | An ordinary company member can preview and start an explicitly selected Hybrid run. | B | PASS |
| B-T63 | Actual acquisition authorization and progress are visible. | The browser shows persisted authorization, job and publication milestones. | B | PASS |
| B-T64 | User can cancel and reopen the run appropriately. | The browser cancels an exclusive acquisition and reopens the historical run. | B | PASS |
| B-T65 | New evidence can be traced to a permitted source and receipt. | The browser opens the acquisition publication receipt. Reviewed creator leads link to the existing company profile view. | B S | PASS |
| B-T66 | Company isolation and operator separation remain enforced. | Company isolation and operator-specific routes are checked independently. | I B | PASS |
| B-T67 | Malicious source content cannot bypass the controller. | A malicious fixture title remains inert. Unauthorized query and planner action tests pass. The full adversarial catalog was not replayed in one hybrid test harness. | I U | CONDITIONAL |
| B-T68 | Existing REST and MCP compatibility is preserved. | Existing authenticated company and standalone MCP tests run through their existing contracts. | I | PASS |
| B-T69 | Fresh migration and existing-data upgrade are verified. | Fresh upgrade, exact PR29A-head round trip, local history and guarded downgrade are exercised. | I M | PASS |
| B-T70 | Relevant frozen-revision tests, frontend build and lint pass. | Affected frozen selections, TypeScript build and Ruff checks ran. Docker build-context qualification is separate. | I U B M | PASS |
| B-M01 | Actual authorized local model startup. | Reviewed small official model artifact is unavailable. | O | BLOCKED |
| B-M02 | Actual structured action generation. | No actual completion was generated. | O | NOT EXECUTED |
| B-M03 | English acquisition planning evaluation. | English synthetic cases are defined and await inference. | O | NOT EXECUTED |
| B-M04 | Cantonese and Traditional Chinese evaluation. | Cantonese and Traditional Chinese cases await actual inference. | O | NOT EXECUTED |
| B-M05 | Model-proposed unauthorized actions are rejected. | Typed negative cases reject unsupported actions. Actual model outputs remain untested. | U | CONDITIONAL |
| B-M06 | Safe deterministic fallback. | The evaluator records fallback for rejected proposals. The product uses the deterministic planner. | U S | CONDITIONAL |
| B-M07 | Actual model latency and memory measurements. | No model process ran. | O | NOT EXECUTED |
| B-M08 | Comparison against the deterministic planner. | The harness records expected deterministic choices. Actual comparison awaits a reviewed model. | O | NOT EXECUTED |
| B-L01 | Genuine relevant approved source acquisition. | No current approved relevant publisher operation was available. Zero live acquisitions. | R | BLOCKED |
| B-L02 | Actual external request accounting. | Four controlled loopback requests qualify transport accounting. Live provider attempts remain zero. | I R | NOT EXECUTED |
| B-L03 | Genuine permitted research evidence publication. | No genuine records were collected or published. | R | BLOCKED |
| B-L04 | Actual agent replanning using genuine new evidence. | Genuine source publication is a prerequisite. | R | NOT EXECUTED |
| B-L05 | Genuine independently authorized partner delivery. | No independently authorized partner delivery was supplied. | R | BLOCKED |
| B-L06 | Actual commercial evidence publication. | No genuine commercial records were published. | R | BLOCKED |
| B-L07 | Original real dining commercial acceptance. | Relevant verified account, performance, survey and quote evidence is still required. | R | BLOCKED |
| B-L08 | Original real skincare commercial acceptance. | Relevant independently reviewed Instagram evidence and current quotes are still required. | R | BLOCKED |
| B-R01 | Native or controlled integrated runtime verification. | Native Windows API, PostgreSQL, Redis, Celery, frontend and actual controlled publisher were exercised. | B I | PASS |
| B-R02 | Maintained Docker Compose release verification. | Docker Desktop Linux engine socket was unavailable. The build-context check failed before a build could run. | R M | BLOCKED |
| B-R03 | Sandboxed renderer qualification. | Eight maintained sandboxed Chromium renderer cases passed on the native host. | R | PASS |
| B-R04 | Hosted CI. | PR29B remains local. Published PR28 showed no reported checks for its exact head. | R | NOT EXECUTED |
| B-R05 | Physical Windows 11 8 GB verification. | The native development host has 31.9 GiB of physical RAM. Physical 8 GB acceptance remains open. | R | NOT EXECUTED |

## Independent gates

| Gate | Status | Basis |
| --- | --- | --- |
| A · Local compatibility | PASS | Standard and Local Agent paths, qualified comparison counts, budgets and independent alternatives. |
| B · Planning and authority | PASS | Scoped company consent, operator capability, exact profile pin and current grant checks. |
| C · Collection integration | PASS | Existing Core uses PostgreSQL dispatch, Redis and a Celery worker to collect, validate and persist actual HTTP evidence. |
| D · Execution integrity | CONDITIONAL | Durable caps, cancellation, claim fencing and representative recovery pass. Additional process interruption and concurrent load combinations remain open. |
| E · Publication and rights | CONDITIONAL | Run-scoped Track A transition, rights changes and unexpected catalog changes are verified. Same-run reviewed Track B transitions remain open. |
| F · Adaptive Hybrid Research | PASS | New controlled evidence changes research state, next decision and current findings. |
| G · Product integration | PASS | Company can start, inspect, cancel and reopen the run. The test ledger records the affected selections. |
| H · Model strategy | CONDITIONAL | Deterministic production planning and an optional synthetic evaluation adapter. Actual model qualification remains blocked. |
| I · Real acquisition and commercial | BLOCKED | No independently approved relevant live acquisition or authorized genuine commercial evidence. |
| J · Deployment and hardware | CONDITIONAL | Native stack and sandboxed renderer verified. Docker release, hosted CI and physical 8 GB remain open. |
| K · Workspace readiness | CONDITIONAL | Company interfaces and boundaries are documented for independent review. PR29C remains subject to separate authorization. |

## Controlled scenarios

| Scenario | Observed disposition |
| --- | --- |
| 1, 2, 4, 5 and 6 | Complete local evidence needs no job. A relevant fixture result publishes one lead and replans. Missing commercial evidence persists. Duplicated and irrelevant records remain bounded. |
| 3 | Same-run independent M2 transition is open. Unattributed reviewed catalog changes are rejected. The ordinary reviewed intake path remains available to newly confirmed runs. |
| 7, 8 and 9 | Missing authority spends nothing. Bounded request, page, record and body tests exercise actual HTTP. Queued and running revocation prevent further transport and publication. |
| 10 and 11 | Lease loss and redelivery behavior preserve charged attempts and job identity. Browser cancellation persists child disposition and reopens correctly. |
| 12, 13 and 14 | Concurrent unrelated commercial changes fail closed. Confirmed alternatives are independently scoped. Full and test outcomes and comparison requirements are evaluated separately. |
| 15 | An inert malicious title and an out-of-scope fixture query cannot alter permitted actions or destinations. |

## Residual register

- R01 has an attributable Track A transition with conservative Track B drift checks. Same-run reviewed M2 updates need an explicit reconciliation contract.
- R02 completion distinguishes full, test, comparison and alternative objectives. Bounded research and quote constraints can terminate separately.
- R03 local inspection, history and comparison share PR28 qualification. The tests distinguish missing data, incompatible observations, unverified links and observed zero.
- R04 confirmed alternatives are independently reported from existing local evidence. Autonomous acquisition is confined to the primary platform.
- R05 current findings expose scoped source attribution, capture timestamps, publication receipt and permitted existing profile links.
- R06 static collection is the supported hybrid capability. Native sandboxed renderer verification is evidence for existing Core behavior. Deployment packaging and physical acceptance remain separate.
