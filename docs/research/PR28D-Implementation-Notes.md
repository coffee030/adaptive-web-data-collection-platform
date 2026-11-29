# PR28D implementation change map

Baseline is the reviewed PR28C commit `0525dabd1589a13d5a1547e0f34e2c98586638fd`, tree `3e63686571d6200ed6f8e924c63db766950a3fcb`, at Alembic 0036. No accepted integrated successor was identified.

| Area | Current path and reuse | Product change and risk |
| --- | --- | --- |
| Discovery | M2 discovery, catalog, character TF-IDF and eligible Granite; ConnectedExplorer | Add scoped evidence filters and stable bounded pages; keep existing non-paged clients compatible. Guard against drifting pages after a rights change. |
| Profile and comparison | Catalog projection, historical analytics, IntelligenceEvidence, existing comparison and campaign shortlist | Add bounded content history, evidence context, comparable platform-specific metrics and commercial availability. Keep legacy and reviewed organic labels distinct. Preserve missing values and saved references. |
| Campaign readiness | PR26 frozen criteria, reviewed_catalog, recommend and qualification, PR28C policy binding | Explain current blockers using the owned confirmed run and existing decision service. No collection, allocation mutation or new run on read. |
| Operations | FirstPartyEvidence, IntelligenceDatasets, M2 import, PostgreSQL locking and receipt replay | Add scoped lookup and shared dry-run validation, guard reviewed corrections with the accepted version, and expose lifecycle status and conflict recovery. Preserve grants and stable links. |
| Service boundaries | Existing company session, operator token, dataset scope, MCP REST adapter and current rights | Keep M1, public research and restricted proof separate. No schema change is anticipated. Preserve the lexical-only bundle and separate export authorization. |
| Verification | PR26 through PR28C unit, PostgreSQL, Redis, MCP and Chromium suites | Exercise controlled positive and negative decisions, guided intake, rights changes, pagination, desktop and mobile journeys. Record independent real-world and release status. |

Inputs include the accepted PR26, PR28A, PR28B-1 and PR28C records, M1/M2/public-source contracts, PRODUCT.md, DESIGN.md, the enhanced Initial Report and the original teammate implementation brief. The complete standalone FYP team handover was unavailable. The Initial Report and accepted records supply the campaign requirements.
