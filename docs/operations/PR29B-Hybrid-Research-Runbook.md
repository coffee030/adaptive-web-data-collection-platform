# Hybrid Research runbook

## Review and run

1. Review publisher permission, field scope, Core evidence retention and the company research purpose using the existing [acquisition runbook](PR28C-Acquisition-Runbook.md). Obtain the required permission before collecting.
2. Use the existing Source Registry and M22 workflow to validate and approve a static keyword profile. Pin an allowed publication origin and non-root path scope. The version 1 `research_lead` schema requires the five string fields documented in the [architecture](../architecture/PR29B-Hybrid-Research.md).
3. In Data Operations, open Intelligence datasets, select the company and expand Hybrid Research acquisition. Record the reviewed permission reference, source ID, profile version, keyword, primary platform, market, language and expiry. Use an earlier expiry where the publisher requires it.
4. In Campaign Advisor, preview the brief and review confirmed criteria. Select Hybrid Research and the exact bounded acquisition scope. Select local-only Hybrid Research if no approved source is suitable. Confirm and start.
5. Open Research progress for the accepted decisions, actual linked job state and transport counters. Open the publication receipt on resulting research leads. Company Creator Explorer resolves the existing commercial creator profiles under current rights.
6. Revoke the scope in Data Operations when authority ends. Inspect linked jobs and publication status. The originating company can cancel a live run from Campaign Advisor. If a policy, rights or catalog change requires review, prepare a newly confirmed run against the current evidence.

Ordinary collection jobs use their existing routes. Company REST exposes confirmed start, capability preview, status, history and cancellation. Data Operations routes cover scope approval, listing, revocation and limited operational inspection. The agent's company lifecycle is never proxied through the existing MCP connector. API consumers should respect `Cache-Control: no-store`.

## Controlled verification

Use a disposable database, broker database, evidence directory and publisher. Test a fresh upgrade and schema drift with `python -m alembic upgrade head`, `python -m alembic current --check-heads` and `python -m alembic check`. Supply the repository's pinned backend packages and the separate MCP packages. Keep synthetic fixture data and authority confined to the test installation.

The controlled fixture under `backend/tests/m2` exercises actual requests, Core evidence, worker execution and publication. Set `M2_TEST_DATABASE_URL` and `M3_TEST_BROKER_URL` to the isolated services. Set `CELERY_BROKER_URL` to the same disposable broker for the worker. Run the zero-skip pytest plugin against `test_hybrid_research.py` and the accepted PR29A and related selections. `PR29B_CONTROLLED_TRACE` can point to a sanitized fixture trace output file.

The native browser harness in the review archive applies the synthetic overlay only to isolated processes. It turns off unrelated public trend polling, seeds controlled companies, builds the frontend, starts an actual API, dispatcher, Redis worker and fixture publisher, then runs Chromium. The production renderer remains sandboxed. Qualify maintained Compose and the physical Windows 11 8 GB target separately.
