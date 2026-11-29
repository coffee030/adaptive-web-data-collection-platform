# PR28B-1 implementation change map

| Boundary | Planned change | Compatibility and verification |
| --- | --- | --- |
| M2 intake, refresh and index | Review a versioned purpose bundle before persistence. Keep the supported new path lexical only, require explicit authenticated MCP disclosure, and preserve separate export permission. Fence vector claims and reuse. | Preserve existing rows and same-grant refresh semantics. Test rejected new grants, reauthorization, replacement, expiry, withdrawal, scope and in-flight indexing. |
| Catalog and metrics | Carry typed scope and metric definition, verified account linkage and both window boundaries. Select the latest compatible observation and retain excluded measurements with reason codes. | Keep historical values for legacy-only reads. Exercise exact timestamps, definition mismatches and zero/null denominators. |
| Recommendation, research and export | Enforce a server-bound versioned policy before optimization. Share qualification across direct, full/test research, readback and export. Persist the research policy separately from confirmed-v1. | Verify positive and negative cohorts, independent dining comparison, exact PR26 retries, stale rights and non-HKD export. |
| API, browser and MCP | Surface the evidence basis, eligibility blockers and research leads through current response contracts and views. | Use native database and Chromium integration with isolated data, including maintained PR26 and MCP cases. |
| Persistence and handoff | Keep evidence and grant additions in existing dataset JSON. Revision 0035 adds a nullable run policy binding independently of confirmed-v1. | Verify schema head and upgrade, and reproduce the final tree from the reviewed base. |

## Baseline and implementation decisions

- Verified the clean local PR28A branch at `fc3bb30873acd7c3d85aba766a8915f402059409` and tree `e0afa766564d35a859e7d50bbd8cdc4abed1147d`. Its verified runtime ancestor is `cc4c8ce15d4a3346b44d19809c0a1a53ec3dc4fc`, immediately above `7cdeea8fe2cd749b8a3e79aaeb87707b66659223` on the inspected Harbourline production branch. The reviewed PR28A branch stays at its recorded commit. Local and remote branch checks and the remote PR27 refs yielded no accepted integrated PR27 candidate. The delivery is based on the reviewed PR28A checkout.
- The accessible report body and handover transcription agree with the PR28A acceptance briefs and recorded evidence gaps. A standalone full team handover was unavailable. The prior feasibility decisions, source matrix, probe results and historical acceptance files retain their original role.
- The server binds policy versions by registered company. Approved new commercial evidence uses a single lexical-only bundle, including independent MCP permission. This keeps the existing browser and MCP authentication model and avoids a channel-specific authorization engine. The existing local model remains available in authorized legacy and demo scopes. Data Operations gained the minimum fields to submit the same new contract through its current form.
- The original case versions fix subject, market, language, platform, format, objective, lookback and research caps. At a direct evaluation, a case may use a lower cap within its fixed full cap. For dining, the evidence comparison counts qualifying creators against the full per-creator quote cap independently of placements. A shortlist applies to the evaluated comparison pool.
- Private evidence is an operator obligation under the original written grant. Typed review markers attest identity, format and measurement basis on linked rows. They rely on that private review. Publication format and rights must come from reviewed evidence. The contract does not infer eligibility from a platform label or profile handle.
- A later compatible co-observation replaces the earlier one for that post. Per-post values remain coherent. Other observations are excluded with reason codes and up to ten recent rows can be displayed. Historical legacy reads retain their prior comparison, while strict decisions require new purpose and measurement reviews.
- A reauthorization can reuse a stable dataset ID after review. Same-body retries retain the existing receipt. A background refresh cannot change a grant. A successful operator replacement invalidates prior index work. An already-running legacy inference may finish computing in process, but the prior result cannot publish after a replacement or withdrawal. A newly reviewed grant cannot enqueue or consume vector work.

## PR28B-2 input contract

| Boundary | Required inputs and disposition |
| --- | --- |
| Approved lead collection | Record source owner, approved use, credential scope, endpoint, record cap, retention and deletion owner before a run. Existing M1 lead discovery can use a bounded run after explicit approval. Store permitted temporary observations only in M1, with its expiry, isolation and purge. Keep any operator notes in the approved private workspace. |
| Source receipt | Keep a sanitized run receipt with revision, timing, endpoint class, permitted fields, counts, distinct IDs as counts, review coverage and blockers. Use synthetic placeholders in shared artifacts. |
| Independent submission | A creator or authorized representative may later supply a profile/account, public citation and opaque proof reference, exact publication time, reviewed language and format, independent measurement definition and time boundaries, aggregate opt-in survey or current firm quote. Keep submissions and permission documents in the agreed private location until B3 approves purpose, company, origin and fields. Only reviewed objects go into company-scoped M2. |
| Stop conditions | A missing approval, incompatible metric, uncertain definition or unavailable grant blocks the affected use. Restricted M1 material stays outside M2, Marketing AI, customer disclosure and immutable Core evidence. |

## Residual issue register

| Increment | Status | Dependency and completion evidence |
| --- | --- | --- |
| PR28B-2 live acquisition | **BLOCKED** | User review of this increment and separately approved source, credential and purpose. Run the existing bounded PR28A protocol and record observed results. |
| PR28B-3 independently authorized intake | **BLOCKED** | Current written terms from a creator or representative, verified provenance and purpose-by-purpose review for the named company. Use the versioned bundle or defer unsupported narrower uses. |
| PR28B-4 acquisition acceptance | **CONDITIONAL** | B2 and B3 receipts with actual observed coverage, deduplicated publications, attributable retained fields and demonstrated authorization and lifecycle handling. |
| PR28C identity and content verification | **CONDITIONAL** | Establish repeatable review, evidence durability, account changes and format verification. B1 only supplies bounded record attestations. |
| PR28D lifecycle and intake usability | **CONDITIONAL** | Account for private inbox copies, proof, logs where applicable, backups/restores, downloads, MCP client transcripts and recipient deletion. Define retention, deletion responsibilities and proof of completion. Decide whether narrower purpose bundles need independent disclosure and index handling. |
| PR28E creator presentation | **CONDITIONAL** | Review actual approved evidence, explain missing measurements and account provenance and use source-credited presentation. |
| PR28F real-data acceptance | **BLOCKED** | Evaluate both original cases on approved real evidence and confirm release Compose, deployment operations and the physical 8 GB procedure on an accepted integrated baseline. |
