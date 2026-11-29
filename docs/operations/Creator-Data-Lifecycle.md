# Creator evidence lifecycle

## Withdrawal record

The company data owner records the company and dataset references, authorization revision, effective time, reason, affected decisions, affected copy categories and responsible operators in the restricted lifecycle register. Use opaque identifiers. Assign a verification date and record unresolved exceptions. Keep the register and its own recovery procedure separate from application backups.

Data Operations inspects and withdraws the affected dataset. The application drops the published payload and local index data and keeps a retired dataset identifier. Review grant expiry and dependent datasets, refresh sources, queued index claims and current visibility. Reopen affected search, creator profiles, comparisons, research findings, allocations, plan exports and authenticated MCP reads under the original company. Verify that an old receipt cannot authorize renewed use. Keep necessary campaign request identities and criteria according to their existing retention rules. The application result covers its current services and stored projections.

## Copies outside application control

Use the shorter applicable grant or approved retention period. The authorized owner records the actual schedule, legal hold if applicable, and evidence of each action. Escalate unknown retention or rights to the data owner before processing.

| Copy | Responsible owner and retention basis | Procedure and verification | Residual limit |
| --- | --- | --- | --- |
| Private partner inbox | Intake owner. Retain only as required by the grant and delivery process. | Quarantine superseded or revoked deliveries, disable relevant refresh, then remove files through the approved storage process. Check the inbox and the next dispatcher cycle. | Partner systems retain their own copies. |
| Temporary ingestion files and local caches | Workstation or service owner. Remove staging copies after receipt and authorized troubleshooting. | Inspect working directories, sync staging, import downloads and app caches. Use the owner's authorized deletion and cache controls. Verify the directories and retry paths. | Browser, OS and synced replicas have separate lifecycle controls. |
| Restricted proof store | Proof custodian. Follow the grant, access list, retention decision and applicable hold. | Revoke access, restrict retained proof or delete it through the custodian. Confirm opaque reference status and audit trail. | A legal or evidence hold can require restricted retention. |
| Logs | Service and security owners. Retain minimal operational and audit metadata on the approved schedule. | Check app, worker, Vite/proxy, export and backup logs for accidental payloads or sensitive links. Restrict and remediate under the approved incident process. Verify future logs and expiry policy. | Immutable audit copies may be controlled by another owner. |
| Database and infrastructure backups | Backup custodian. Use the agreed backup retention schedule, access controls and grant constraints. | Mark impacted backups, protect encryption and access, expire media through the approved schedule, and reconcile every restored copy as described below. Record backup IDs and verification. | An immutable backup can contain an older state until its approved expiry. |
| Downloaded reports and local exports | Exporting user or company data owner. Retain within the approved export authorization and business retention schedule. | Identify internal downloads and shared copies, revoke shared links, remove or restrict copies as authorized, and obtain confirmation from owners. Verify access paths. | Device backups or offline copies may require follow-up. |
| Recipient-held exports | Recipient and company relationship owner. Apply agreed onward-use and retention requirements. | The company owner requests revocation or deletion through the approved channel and records confirmation or unresolved status. | Application controls cannot verify deletion on a recipient device. |
| External MCP transcripts and client copies | Client administrator and company data owner. Apply the client's approved retention policy before disclosure. | Revoke affected sessions where appropriate, locate transcripts, histories, indexes and synchronized copies, then apply the client's authorized removal or restriction controls. Record the outcome. | Third-party retention, backups and client caches need independent confirmation. |

## Restore reconciliation

1. Restore only into a restricted disposable or maintenance environment. Keep Marketing and MCP routes, external network access, workers, dispatcher and inbox mounts closed while the restored data is under review. Identify the backup's creation time, revision and affected company scopes.
2. Obtain the current authorization and withdrawal register from outside the restored backup. Confirm the current company policy for every company and reconcile with the process configuration. Treat missing records, inconsistent policy, missing register coverage and unverifiable rights as unresolved.
3. Apply post-backup withdrawals through the authorized dataset endpoint in the isolated environment. Inspect each restored receipt and use its current `imported_at` for the guarded withdrawal after reconciling the dataset identity with the external register. Recheck grant and quote expiry against the current service clock. Reconcile separately approved public sources, M1 retention, refresh deliveries and index eligibility. Remove revoked inbox deliveries before reconnecting any mount.
4. Verify the restored revision, schema and the original affected identifiers against application and authenticated MCP reads from the isolated environment. Check current recommendations, a representative export rejection and search after withdrawal. Confirm the expected unavailable states. Obtain owner sign-off before allowing ordinary access.
5. Preserve the signed reconciliation summary. Dispose of temporary copies through the backup custodian and approved procedure.

The controlled PR28D exercise restores a disposable pre-withdrawal PostgreSQL backup, detects a previously present dataset, reconciles the recorded withdrawal, and checks the current grant clock before access. Production backup schedules, external deletion evidence and recipient-held copies remain operational obligations.
