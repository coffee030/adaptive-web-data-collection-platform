# PR29C acceptance and independent review gates

**R** is the frozen runtime `65d5bfe010ac6bc37ce6276b9a88885b5a539c88`, tree `ff0d98870437ae4ff0c6ee1bea28d649d5758cb2`. **R1** is the backend integration revision `2588f691fa9b72236d0f5cdc0e80996f10a08282`, tree `08776030bb4e6997c6af6f758d0ac8e6247609ea`. The backend, MCP and scripts are byte-identical between R1 and R. **R0** is the earlier integrated revision `43638ef283f4221ca7e4ff3f5b02bdf0e3f5869e`, tree `9f7f5d32b0142381461202b6b0da8ba98e81b5f1`. R0 unit, renderer, schema and connector suites cover the same production backend at R. The final delivery adds documentation. Revision and reproduction details are in the review archive.

| Key | Evidence |
| --- | --- |
| A | `revision.json`, `evidence/baseline-replay.txt` and archived baseline patches |
| I | R1 · `evidence/backend-integration-final.log` and `evidence/controlled-impact-final.json` |
| B | `evidence/native/browser.log`, `evidence/native/workspace-request-summary.json` and `browser/README.md` |
| F | `evidence/frontend-spec-final.log` |
| U | `evidence/backend-unit.log`, `evidence/renderer.log` and `evidence/final-static.log` |
| M | `evidence/mcp-suite.log` and the live company MCP test in I |
| D | `evidence/migration-and-lint.log`, `evidence/deployment.log` and `evidence/native/resources.json` |

## Required scenarios

| ID | Expected | Observed | Revision and evidence | Status | Limitation |
| --- | --- | --- | --- | --- | --- |
| S01 | Standard confirms, runs and reopens | Native Standard read and reopening preserved the criteria and report. Controlled report presentation exercised campaign plan adoption. | R1/R · I B | PASS | Strategy presentation used a controlled response within the native journey. |
| S02 | Local Agent finishes with company evidence, comparison and no acquisition | Chromium opened synthetic qualified findings and compared two creators. Core delegation was absent. | R1/R · I B | PASS | Controlled company evidence. |
| S03 | Complete-local Hybrid spends no requests | Consented run completed from two qualifying local fixtures and created no linked job. | R1/R · I B | PASS | Synthetic example. |
| S04 | Exact consent, linked Core HTTP, validation, publication, transition and impact | Four charged requests, one accepted lead, one duplicate, one Track A transition, replanning and identical Track B revisions. | R1/R · I B | PASS | Controlled static publisher. |
| S05 | Missing scope leaves permitted local research | Local-only Hybrid showed the approved-source gap with zero external requests. | R1/R · I B | PASS | A genuine approved capability remains an independent prerequisite. |
| S06 | Inspect a lead and current citations | Company and acquired evidence opened with attribution, timestamps, validity and identity or qualification disposition. | R1/R · I B | PASS | Evidence displayed from controlled fixtures. |
| S07 | Compare authorised creators and retain missing and zero | Current comparisons returned a numeric observed zero and compatible measurements. Incompatible evidence stayed unavailable. | R1/R · I B | PASS | Comparison uses the confirmed primary platform. |
| S08 | Read-only follow-up creates no write | Evidence and comparison calls left the run and operation counts unchanged. | R1 · I | PASS | Controlled PostgreSQL transaction counts. |
| S09 | Confirmed child preserves parent | Concurrent replay yielded one linked child. Chromium navigated both directions and rejected a delayed response from the deselected child. | R1/R · I B | PASS | Parent and child share company authority. |
| S10 | Changed budget requires new confirmation | Child preview displayed the previous and proposed budget. Forged token and absent confirmation failed. | R1/R · I B | PASS | Tested with a controlled budget. |
| S11 | Changed market or platform needs current scope confirmation | The changed market preview reported the field change. The parent's prior capability was rejected, and the confirmed local-only child made no requests. PR26 browser cases exercised platform confirmation. | R1/R · I B | PASS | One controlled source and market transition. |
| S12 | New reviewed evidence requires a child and keeps Track B history | A controlled later commercial intake restricted the parent. An independently confirmed child used the new catalog and reported a qualified allocation. | R1 · I | PASS | Real partner evidence remains separately blocked. |
| S13 | Reopen historic research with current rights | Standard and Local Agent reopened from history, and Hybrid reopened at phone width. | R1/R · I B | PASS | Historical disclosure still requires current authority. |
| S14 | Revoked evidence clears protected detail | Withdrawn catalog and revoked acquisition restricted reads, comparison and impact. Browser cleared published evidence on rights refresh. MCP checked the revoked member session. | R1/R · I B M | PASS | Live MCP verification includes session revocation. Hybrid publication revocation was exercised through the same REST service. |
| S15 | Company isolation and invalid identifiers | Cross-company workspace, lineage and MCP reads were denied. Arbitrary creator selection failed within the correct company. | R1 · I M | PASS | Synthetic company boundaries. |
| S16 | Cancellation fences acquisition and reopens | Controlled Hybrid job cancelled, with terminal result unavailable on reopening. Local Agent and opt-in MCP cancellation were also exercised. | R1/R · I B M | PASS | Already charged in-flight work follows PR29B. |
| S17 | Exact duplicate continuation remains one run | Two concurrent submissions returned the same child. A changed brief under the same key conflicted. | R1 · I | PASS | Broader concurrent acquisition pressure remains separate. |
| S18 | Secure MCP lifecycle shares REST authority | Live stdio compared workspace status and findings projections with REST, exercised history and restricted reads, and replayed cancellation. | R1/R0 · I M | PASS | Workspace start remains in Campaign Advisor. |
| S19 | Confirmation bypass rejected | The MCP registry exposed no workspace start. REST rejected missing and forged confirmation. Existing confirmed Standard MCP mutation tests rejected absent approval. | R1/R0 · I M | PASS | An independent MCP continuation approval contract remains open. |
| S20 | Malicious evidence cannot change execution scope | The controlled adversarial publisher content still produced only the approved HTTP sequence and attributable result. | R1 · I | PASS | Broader malicious text and language coverage remains open. |
| S21 | Existing legacy records remain readable | Legacy records without a criteria confirmation reopened. A corrupted confirmed snapshot withheld detail. | R1/R · I B | PASS | Controlled migration and fixtures. |
| S22 | Desktop and phone paths remain keyboard usable | The inspector accepted keyboard entry, Escape and focus restoration. At 390 px the page had no horizontal overflow. | R · B F | PASS | Independent first-time user evaluation remains open. |
| S23 | Both workspace themes are readable | Chromium switched the confirmed workspace to Light and Dark and checked the actual rendered theme colours and persistence. | R · B | PASS | Representative screens visually reviewed. |
| S24 | Original dining and skincare receive genuine acceptance only with authority and evidence | Original criteria are retained; controlled cases remain synthetic. No genuine publisher or partner approval was supplied. | R1 · I and residual register | BLOCKED | Both original cases still require independent commercial evidence. |

## Independent gates

| Gate | Expected | Observed and limitation | Revision and evidence | Status |
| --- | --- | --- | --- | --- |
| A | Exact accepted PR29B baseline | Original objects, 49 manifest digests and replayed trees match. | R · A | PASS |
| B | Three mode compatibility | All three executed through the native stack. | R1/R · I B | PASS |
| C | Unified history and lifecycle | Company history, pagination, navigation, pending and terminal states and current-rights reopening covered. | R1/R · I B | PASS |
| D | Bounded follow-up and immutable lineage | Scoped preview, checks, atomically linked child, exact replay and parent retention covered. | R1/R · I B | PASS |
| E | Authorised evidence explanations | Current run-scoped creator and acquisition inspections and compatible comparison covered. | R1/R · I B | PASS |
| F | Attributable research impact | Persisted before-state, Track A transition, unchanged Track B and historical or withdrawn dispositions exercised. | R1/R · I B | PASS |
| G | Security and current authority | Session, catalog and scope drift, withdrawal, invalid identifiers, company isolation and consent failure covered. | R1/R · I B M | PASS |
| H | Responsive, accessible company workspace | Desktop, phone, keyboard and light/dark cover the controlled workflows. | R · B F | PASS |
| I | MCP lifecycle with shared authority | Readback and opt-in cancellation verified. The independent continuation approval channel remains open. | R1/R0 · I M | CONDITIONAL |
| J | Relevant integration and regression | Native, unit, renderer, browser and schema checks cover this change. The broader PR29B reliability residuals remain. | R/R0 · I B F U D | CONDITIONAL |
| K | Genuine external and commercial acceptance | Independent current source and partner evidence unavailable. | R · S24 | BLOCKED |
| L1 | Native Windows stack | Actual PostgreSQL, Redis, Celery, publisher, FastAPI and Chromium ran. | R1/R · I B D | PASS |
| L2 | Maintained Compose and build contexts | Both attempts stopped at the missing Docker Desktop Linux daemon pipe. | R0 · D | BLOCKED |
| L3 | Hosted CI | Local review branch with no hosted check. | R · A | NOT EXECUTED |
| L4 | Physical Windows 11 8 GB | Development machine had about 31.9 GiB RAM. Physical-target workflow was not run. | R · D | NOT EXECUTED |
| M | Reproducible independent review input | Exact commits, patches, ledger, package hashes and actual browser captures support review. Publication depends on independent approval. | R and final delivery · A B I | PASS |
