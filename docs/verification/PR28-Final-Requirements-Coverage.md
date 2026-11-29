# PR28 contribution to final-year project requirements

The enhanced Initial Report dated 29 November 2026 supplies the requirement IDs and final evaluation criteria. Its Word SHA-256 is `e2ae756fb0003afc68584892b79850c962ff6547bb140f7366c281615bc07e08`. The local teammate implementation instructions provide the original Core architecture and project constraints. The standalone 27 November team handover was unavailable. The report's handover-derived acceptance cases and requirements, together with accepted PR26 and PR28 records, provide the traceable requirements used here.

The E-T references point to controlled verification in the [consolidated acceptance matrix](PR28E-Acceptance.md). Treat any partial or blocked verification there as open. PR28E exercised synthetic fixtures and internal loopback acquisition for tests. Real advertiser acceptance and live acquisition are separately blocked in E-L01–E-L06. Previous source studies retain their own revisions, workloads and authority.

| Requirement | Existing implementation and PR28 contribution | Controlled reference | Remaining dependency and disposition |
| --- | --- | --- | --- |
| FR01 role boundaries | Company access, operator-gated Core, PR28 reviewed dataset scope | E-T09, E-T22 | Controlled role checks. Deployment access review open. |
| FR02 visual source configuration | Existing editor, preview and assisted suggestions | E-T11, E-T29 | Independent in-page selection and timed user acceptance open. |
| FR03 source profile versions | Versioned profiles, approvals and retained job pins | E-T08–E-T11 | Governed workflow retained. Deployment upgrade review open. |
| FR04 job lifecycle | PR21 RSS schedules and PR25 pause, resume and cancellation, combined in PR28E | E-T09–E-T11 | Native evidence. Combined Compose restart open. |
| FR05 bounded page discovery | Core origins, path, depth and pagination controls | E-T09–E-T11 | Controlled scope. Broader source qualification open. |
| FR06 static and rendered capture | Core HTTP plus PR24 sandboxed local rendered workflow | E-T11 | Controlled renderer only. Packaged renderer and broader support open. |
| FR07 request controls | Existing policy, backoff, robots, limits and failure handling | E-T09–E-T11 | Integrated functional regression. Workload and permitted source checks open. |
| FR08 authorized proxy | Original proxy registration, health and failover obligation | — | Outside PR28, open. |
| FR09 configurable extraction | Existing typed extraction and normalization | E-T11 | Independent labelled extraction quality remains open. |
| FR10 validation and deduplication | Core rule and record validation. PR28 identity and duplicate evidence protections | E-T09, E-T13, E-T16 | Representative fixtures. Independent duplicate-rate study open. |
| FR11 replicated workers | Celery and Redis queue, pinned native integration | E-T09, E-T10, E-T33 | Fixed workload with one, two and four workers remains open. |
| FR12 monitoring | PR22 live updates, PR23 worker liveness and linked records | E-T10, E-T29 | Timing study on combined runtime remains open. |
| FR13 recovery | PR23 leases and PR25 persistent controls with stale-result fencing | E-T10, E-T33 | Native recovery evidence. Formal workload and Compose verification open. |
| FR14 result access | Core read and CSV/JSON export, Marketing scoped reports | E-T09, E-T20, E-T25, E-T28 | Maintain exact lineage and same-scope parity in release run. |
| FR15 provenance | Profile pin, attempts, raw captures, rendered DOM metadata | E-T08, E-T11 | Controlled lineage. Source-specific rights remain open. |
| MKT-01 company workspace | PR19 sign-in and operator separation, PR28C durable policy and PR28D guided workflow | E-T16, E-T22, E-T29 | Controlled. Real company deployment open. |
| MKT-02 confirmed brief | PR26 typed criteria, review and exact retry. PR28 preserves language, format and budgeting rules. | E-T27, E-T29 | Controlled. Ordinary real brief acceptance open. |
| MKT-03 durable research | Durable execution, confirmed snapshots, source states and gaps. PR28 preserves authorized acquisition scope. | E-T23, E-T27, E-T29 | Live acquisition and policy-approved source refresh blocked. PR29 controlled automation remains separate. |
| MKT-04 discovery | PR28D bounded search, combinations, sort and revision paging. PR28E performance availability. | E-T06, E-T12, E-T31 | Controlled larger catalog. Actual coverage unresolved. |
| MKT-05 evidence and shortlist | Stable identity, content, metrics, survey basis, quotes and comparison under current rights | E-T13–E-T16, E-T25 | Controlled. Real participation and quotes blocked. |
| MKT-06 comparable measures | Platform-specific windows and definitions, clear verified and legacy result labels | E-T06, E-T14 | Controlled. Real measurement comparability unverified. |
| MKT-07 ranking and eligibility | Local lexical retrieval, mandatory decision requirements and cited gaps | E-T17–E-T19, E-T24, E-T31 | Independent relevance labels and representative data open. |
| MKT-08 recommendation | PR28B-1 strict dining and skincare evidence, exact current quote and scoped allocation | E-T17–E-T20, E-T25 | Controlled. Both paid business cases blocked in real use. |
| MKT-09 historical and assumed outcomes | Historical measures, actual zeros, explicit assumptions and currency | E-T06, E-T14, E-T20, E-T27 | Independent outcome data, accuracy and forecast evaluation open. |
| MKT-10 saved company work | Versioned campaigns, tracks, shortlists, accepted run and receipts | E-T15, E-T25, E-T27, E-T33 | Real outcome tracking and cross-release restore open. |
| MKT-11 reports and authenticated MCP | Current grant and allocation receipt validation, distinct report and export scopes | E-T20, E-T24, E-T25, E-T28 | Real recipient lifecycle and production export review open. |
| MKT-12 journey and responsive layout | Creator and Operations paths, error and partial states, desktop and phone-width browser flows | E-T12, E-T15, E-T16, E-T29 | Independent first-time user studies open. |
| NFR01 throughput | Existing scaling studies and integrated queue | E-T09, E-T31 | Same controlled website 1.5× two-worker target evaluation open. |
| NFR02 extraction quality | Supported static and local rendered extraction | E-T11 | Independent precision and recall at the 95% targets open. |
| NFR03 duplicate rate | Unique records, repeat delivery, exact replay | E-T05, E-T09, E-T12 | Independently measure under 1% using canonical output denominator. |
| NFR04 worker recovery | Lease and watchdog recovery with preserved results | E-T10, E-T33 | Formal workload and measured recovery open. |
| NFR05 timed usability | Existing profile editor and controlled preview | E-T11, E-T29 | Ten-minute independent operator study open. |
| NFR06 observability | Jobs, queue, liveness and live delivery views | E-T10, E-T29 | Three-second committed-state-to-screen study open. |
| NFR07 Windows deployment | Maintained Windows and Compose launch procedures, single integration head | E-T07, E-T08, E-T32–E-T34 | Complete Compose and physical 8 GB acceptance open. |
| NFR08 access and scope | Operator gates, company separation, version protection and scoped source policy | E-T02–E-T05, E-T21–E-T24 | Production credentials and retention ownership open. |
| NFR09 rights and freshness | Approved purposes, source provenance, expiry, withdrawal and restore | E-T24–E-T26 | Live rights register reconciliation and external copies open. |
| NFR10 maintainability | Versioned profile, contracts and dependency-aware migration | E-T01, E-T07, E-T08, E-T36 | Independent integration and release review open. |
| NFR11 research integrity | Frozen inputs, decision gates, known zero, explicit missing values and currency | E-T06, E-T17–E-T20, E-T25, E-T27 | Controlled. Independent live cases open. |

| Work package | PR28 disposition |
| --- | --- |
| WP01 | Baseline and requirement mapping advanced. Full independent evidence catalogue remains open. |
| WP02 | Combined source candidate and native migration/release evidence. Teammate review and Compose qualification remain open. |
| WP03 | Existing profile workflow preserved. Visual selector and timed usability study remain open. |
| WP04 | Core integration and controlled recovery, jobs, scheduling and rendering. Proxy and representative workload studies remain open. |
| WP05 | Feasibility, readiness, reviewed intake and current display available. Live approved sources and genuine company evidence remain blocked. |
| WP06 | PR26 confirmation and PR28 creator workflow tested under controlled conditions. Live source readiness and future research automation remain open. |
| WP07 | Controlled comparison, strict allocation and budgeting. Representative relevance, qualifying live input and real campaign data remain open. |
| WP08 | Integrated native regression, catalog benchmark and isolated migration checks contribute. Formal timing, accuracy, human and physical studies remain open. |
| WP09 | Consolidated PR28 handoff and archive prepared for independent review. Final FYP delivery remains open. |
