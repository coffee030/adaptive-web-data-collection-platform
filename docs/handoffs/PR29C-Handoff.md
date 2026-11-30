# PR29C handoff

Campaign Advisor now provides one company research workspace for Standard, Local Agent and Hybrid Research. A company can define and confirm its brief, name the intended mode, follow actual progress, review findings and commercial dispositions, inspect evidence, compare creators, reopen past work and confirm a related run with updated criteria or current evidence. The review archive contains the exact source revisions, verification logs and actual browser captures.

## Implementation

| Area | Change and reused capability |
| --- | --- |
| Workspace | Versioned FastAPI history, readback, inspection, comparison and impact routes over existing PR26 and PR27 Standard records and PR29A Agent checkpoints. |
| Continuation | A company-scoped parent ID and mode, a session-bound review token, a new PR26 confirmation, a separate request key and fresh applicable Hybrid consent. Exact concurrent retry returned one child. The previous brief and pinned Agent catalog revision remain in the parent's records. |
| Evidence and decisions | Company, actor, session, policy, current catalog and applicable source or profile are checked before disclosure. Existing PR28 qualification and commercial optimization supply the full and test decisions. Track A leads remain research data. Missing measures, observed zero, incompatible measures and current quotes retain distinct meanings. |
| Hybrid impact | The existing publication transaction records one bounded before-state and references the receipt. The current result supplies the after-state. The controlled run charged four HTTP attempts, accepted one synthetic research lead and one duplicate, and left Track B unchanged. Historical receipts without a trusted before-state show comparison unavailable. |
| Application | One Campaign Advisor route and history, business activity, evidence and creator comparison, accessible inspection and confirmed child preparation. Shared Harbourline theme tokens support Light and Dark on this route. |
| MCP | Local company-session stdio supports history, status, findings, evidence, comparison and impact. Cancellation uses the existing workspace-write opt-in and current REST authority. Linked confirmation and start remain in the company UI. |

The migration `pr29c_workspace_01` follows `pr29b_hybrid_research_01`. It adds nullable parent links to both run tables and a versioned impact record to the operation table. A downgrade with retained lineage or impact is rejected. Existing source approvals, deterministic planner, commercial decision engine, Core job ownership and acquisition limits remain in use.

The main implementation paths are `backend/intelligence/workspace*.py`, the existing lifecycle modules, `backend/migrations/versions/pr29c_workspace_01.py`, `frontend/src/features/marketing/` and `mcp_access/harbourline.py`. The archive inventory lists every path. [Architecture](../architecture/PR29C-Unified-Intelligence-Workspace.md) · [Workspace contract](../contracts/PR29C-Workspace-Contracts.md) · [Lineage contract](../contracts/PR29C-Research-Lineage-and-Followup.md) · [MCP contract](../contracts/PR29C-MCP-Lifecycle.md) · [Runbook](../operations/PR29C-Workspace-Runbook.md)

## Engineering verification

| Check | Observed result |
| --- | --- |
| Native backend integration | 87 passed, including scoped lineage and downgrade, changed market consent, Hybrid HTTP and impact, current-rights readback, and live workspace MCP over stdio. |
| Backend unit selection | 511 passed and 2 deselected. |
| Maintained native renderer selection | 8 passed. |
| Separate MCP selection | 20 passed. |
| Native Chromium journeys | 23 passed on the production frontend build with the controlled publisher, PostgreSQL, Redis, Celery dispatcher and worker and FastAPI. |
| Mocked frontend regression | 180 passed. |
| Schema and static checks | Single migration head, accepted baseline upgrade, empty downgrade and re-upgrade, no metadata drift, clean Ruff and successful production build. |
| Release qualification | Compose release and build-context export blocked at the unavailable Docker Desktop Linux daemon. Hosted CI and physical Windows 11 8 GB checks were not executed. |

The suite ledger reports commands, environments, repetitions and revisions. Counts apply to their suites and are not added across overlapping selections. The scenario matrix separates controlled engineering results from the original advertisers' genuine acceptance. [Acceptance matrix](../verification/PR29C-Acceptance.md) · [Requirement traceability](../verification/PR29C-Requirement-Traceability.md) · [Residual register](../verification/PR29C-Residual-Register.md)

## Decisions and review boundary

The company history intentionally uses safe mode-based labels and requests a current disclosure check when opening the result. Historical impact is displayed only when a verified before-state exists. Continuations with restricted parents require a new brief. New MCP research writes are limited to opt-in cancellation because the existing transport supplies current identity and lacks an independent confirmation channel for the exact linked brief and consent. The numbered standalone PC decisions were unavailable. Runtime scope came from the accepted contracts and repository.

Review the reconstruction, migration and current-rights projections, followed by linked replay, role separation and the bounded Hybrid publication. The accepted residuals for broader interruption and multi-company pressure, malicious content, independent commercial evidence, qualified models and physical deployment remain open where listed. Genuine external approval and original dining and skincare commercial acceptance are blocked. Same-run reviewed M2 reconciliation, source onboarding expansion and model qualification belong to separate reviews.

The branch is ready for independent review of the bounded workspace. Main integration, hosted validation, release and publication depend on the corresponding separate approvals and evidence. The exact runtime and final delivery Git identities are in the archive's `revision.json` and the external revision receipt below the packaged handoff.
