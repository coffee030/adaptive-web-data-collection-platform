# Research workspace contracts

All endpoints use `/api/v1/marketing/companies/research-workspace`, the existing company session and `Cache-Control: no-store` on successful reads. The workspace contract version is `workspace-v1`. The accepted Standard and Agent REST routes and receipt shapes continue to serve existing integrations.

| Route | Result |
| --- | --- |
| `GET /` | At most 20 safe lifecycle entries. Supply all three cursor fields from a prior page. `check_required` means the stored run can be opened for a live disclosure check. |
| `GET /{mode}/{id}` | Unified lifecycle and brief, confirmed criteria, relationships, actions, mode-specific findings and applicable acquisition detail. |
| `GET /{id}` | Company-scoped compatibility for old Agent links with no mode parameter. |
| `POST /{mode}/{id}/evidence` | Current bounded citations for a run-linked creator, public finding, alternative lead or collected lead. |
| `POST /{mode}/{id}/compare` | Current comparison for two to four distinct creators found by the run in its primary campaign scope. |
| `GET /{mode}/{id}/impact` | Attributable Hybrid publication comparison or an explicit applicability and current-rights disposition. |
| `POST /{mode}/{id}/cancel` | Existing cancellation and child-job fencing through the mode lifecycle. |
| `POST /standard/{id}/refresh` | Existing Standard refresh under current company policy for a run without continuations. |
| `POST /{mode}/{id}/followups/prepare` and `/followups/start` | PR26 preparation and confirmation with the workspace continuation binding. |

The mode tags are `standard`, `agent` and `hybrid`. `standard` carries the established report sections and its opaque checked result revision. The other modes carry accepted Agent results, independent full and test plans, comparison and alternative channels where supported. The Agent catalog revision is distinct from a Hybrid Track A revision. Standard may legitimately have no comparable result or legacy confirmation. Local Agent uses zero external requests. Hybrid can complete locally with no acquisition details.

## Evidence disclosure

Safe history metadata includes company-owned run references, generic labels, timestamps, mode, lifecycle and lineage. Restricted detail omits old brief titles, result counts, briefs, source details, citations and publication data. Acquiring a new valid session does not restore the original Agent authority. The viewer and original run are checked independently. Standard results use the existing current report, policy and revision checks. Hybrid disclosure checks the exact current capability, source and profile, catalog, linked job, publication lineage and validity. The company still needs current access when it opens any related run.

An evidence request verifies the identifier against the authorised run before looking up an eligible creator or publication read. Citations use bounded observation metadata and company-approved attribution. Track A collected items carry capture and publication times, a validity boundary and the synthetic indicator. Track B uses existing reviewed account, content, measure, audience and firm quote evidence. Missing measurements are nullable. Measured zero remains numeric. Incompatible data is labelled separately. Expired and withdrawn material is unavailable to current reads. Synthetic records carry their fixture basis where it is known. Raw captures, quarantine, private commercial terms and source destinations stay outside the workspace projection. Public Standard source and licence links are kept only for reviewed HTTPS hosts and are checked for private credentials.

## Acquisition impact

The controller writes `workspace-impact-v1` alongside the existing publication. It records the receipt ID, local lead count and acquisition-eligible gap at that checkpoint. Current impact checks both the publication and the result incorporating it. It uses the receipt's prior and resulting Track A revisions, the same pinned Track B revision, accepted new leads, duplicates and irrelevant dispositions, timestamps and charged requests. The current terminal evidence state supplies the after count and remaining gaps. The eligible gap is marked resolved when the controller no longer reports it and the publication added relevant evidence. A larger lead count alone has no commercial significance. Earlier receipts without the trusted record report `historical_baseline_unavailable`.
