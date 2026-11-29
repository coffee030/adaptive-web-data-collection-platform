# PR28C implementation notes

## Change map

| Area | Existing services reused | Change and risk addressed | Affected verification |
| --- | --- | --- | --- |
| Local source readiness | Operator bearer, PostgreSQL provider state, Redis, Celery control transport, Core Source and Profile | Operator preflight reports local infrastructure, source approval, credential presence, quota/cooldown and selected company binding. It receives corroborating worker and dispatcher state. No provider request is issued. | M1 API and live-process fixtures, Core approvals, partner API |
| Approved M1 operations | YouTube Data API client, operator discovery and watch endpoints, dispatcher, Celery worker and retention | A deployment opt-in for each approved operation guards enqueue, scheduling, dispatch, claim and charging. A worker without approval cannot contact the provider for a queued run. Existing views, cooldowns, quota buckets and retention carry forward. | Provider replay, schedule, restart, transient failure, refusal, quota, expiry and withdrawal |
| Company policy | Company registry, versioned qualification policies, PR26 confirmed research and ordinary plan export | Revision 0036 persists an explicit strict binding. Protected historic activity requires operator review. Each commercial process compares its local setting with the database. The registry permits authorized changes between named strict versions and rejects stale intent or downgrade. | Fresh and upgraded database, wrong scope, replay, worker/dispatcher conflict, legacy compatibility and current export |
| M2 eligibility and refresh | Company intake, purpose checks, lexical retrieval, private inbox, existing catalog and campaign analysis | Intake and current disclosure check the durable binding. Indexed legacy claims cannot publish after binding. Operator receipts report stored counts by kind and retain the version, expiry and refresh error. Customer visibility and allocation still depend on evidence and rights. | Exact replay, changed snapshot, stale or incompatible updates, search, partial leads, reauthorization and withdrawal |
| Product and handoff | Data Operations, company Marketing workspace, public capabilities, authenticated company MCP | The existing UI remains the entry point for review and readback. An operator API preflight and policy registry calls cover the new deployment steps. The Chromium suite uses the new policy assignment before company intake. | Browser, API, MCP, build, release configuration and launcher checks |

The company registry stores one current policy per company. The API, dispatcher and worker compare their own settings with that binding. Valid peers can still read or service unrelated scopes. Scoped current decisions hold a shared company lock while resolving policy and reading the applicable datasets. Report and export paths revalidate policy with the current catalog before releasing results. Dispatcher and worker check policy before an eligible run proceeds, and the worker checks again before publishing research state. A misconfigured process returns a safe error for affected operations. A confirmed request's exact replay and historical receipt still use the original request identity and snapshot. The results endpoint applies current rights and policy before returning findings.

The migration sets a review-required state for registered companies with retained strict runs or reviewed partner datasets. It preserves their old rows and makes no policy or rights assignment. Companies known to have used policy through PR28B-1 environment configuration alone must be reviewed during rollout even if no retained activity is visible. A former setting with no durable trace cannot be reconstructed. The migration refuses downgrade while a protected company state remains. Keep application and schema changes coordinated across all consumers.

## Boundaries available for PR29

| Capability | Current boundary |
| --- | --- |
| Advertised product modes | Public `GET /api/v1/marketing/capabilities` advertises product modes without data or credentials. |
| Local acquisition readiness | Operator `GET /api/v1/marketing/operator/acquisition-readiness` for a specific M1, Core or M2 operation. The detailed checks are operational metadata for the selected scope. |
| Start and observe approved work | The M1 operator API owns discovery, account watches and run status. Core Source, Profile and Job APIs own approved public acquisition. The M2 operator importer and private inbox own company delivery and refresh. |
| Read published evidence | Company intelligence search, creator reads and research findings use current dataset permissions and company identity. Public Core-derived catalogs expose only their separately enabled and approved projections. |
| Detect failure or incomplete evidence | Use M1 run errors and quota, Core job and validation receipts, M2 dataset version and refresh errors, and current company research blockers. Use the receipt's own destination and operation. |
| Authenticated company MCP | The existing company tools can read only company-authorized evidence and use current restrictions. Provider status and records stay behind the separate operator credential. |

## Residual issues and dependencies

| Status | Dependency and completion evidence |
| --- | --- |
| BLOCKED | YT-M1 requires an approved project, restricted worker key, documented operation and viewers, reviewer and deletion owner. Run the bounded dining pilot and record its anonymized receipt. |
| BLOCKED | WEB-FOOD, DIR-CC and AGENCY-SHE have no approved ingestion or equivalent grant. PARTNER has no independently authorized delivery for a named company. The Instagram case retains its original platform and partner route. |
| BLOCKED | An accepted integrated PR27 or equivalent baseline remains to be identified. Reapply the focused checks on the agreed integrated revision. |
| CONDITIONAL | Scope M1 deletion, M2 private proof and inbox copies, backups, recipient exports and MCP transcripts with the relevant owner before real use. Existing provider and grant controls govern application copies. |
| NOT EXECUTED | Full Compose release verification and physical Windows 11 8 GB acceptance require separate runs. |
| CONDITIONAL | PR28D can start its isolated engineering work after PR28C review. Creator management acceptance still depends on real, authorized evidence and current lifecycle decisions. |

The selected repository baseline and Initial Report preserve FR01–FR15, MKT-01–MKT-12, NFR01–NFR11 and WP01–WP09. PR28C reuses the accepted source dispositions, case criteria, reviewed purpose bundle, and PR26 request confirmation. The original team handover was unavailable as a standalone artifact. The latest accessible report and the handover case extract remain the source for its reported outcomes.
