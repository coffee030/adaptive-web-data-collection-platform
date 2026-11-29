# PR28A acceptance

Date 29 November 2026 HKT. Runtime baseline `cc4c8ce15d4a3346b44d19809c0a1a53ec3dc4fc`. PR28A changes are documentation and empty templates. Git receipt and sanitized logs are in the review package.

| Gate | Result | Evidence and boundary |
| --- | --- | --- |
| A · Feasibility review | **PASS** | Both briefs preserved. Existing capabilities, official YouTube and Meta requirements and material inaccessible pages are documented. The evidence/rights matrices and compared candidates support the PR28B decision. The full team handover was unavailable locally. The enhanced Initial Report, original proposal and transcribed handover evidence supplied the applicable brief and requirements context. |
| B · Technical acquisition | **BLOCKED** | No preapproved credential/scope combination or authorized direct source delivery was available. Zero target provider requests, returned records and new unique IDs. Controlled tests and documentation reads provide separate evidence. [Execution record](../research/PR28A-Live-Probe-Results.md) |
| C · Commercial eligibility | **CONDITIONAL** | The independent M2 path supports verified written rights for named fields, purposes and one company. Zero actual new grants, verified independent performance, survey observations or valid commercial quotes were obtained. Neither original case has eligible paid placement evidence. [Governance](../research/PR28A-Data-Governance.md) |
| D · Regression and scope integrity | **PASS** | Documentation-only diff and focused backend, native database, MCP and Chromium test selections passed. PR26 confirmed workflow and application/authorization paths were exercised with controlled inputs. Full Compose release gate and physical 8 GB qualification were **NOT EXECUTED** in PR28A. Existing integration dependencies remain open. |

## Executed checks

The successful runs used the PR28A worktree with Windows 11 Pro 10.0.26200, Python 3.12.16, pytest 9.2.0, disposable PostgreSQL 17.7 and Redis 7.4.8, Node 22.18.0, npm 10.9.3 and Chrome 158.0.8127.88. PostgreSQL and Redis used separate randomly assigned loopback ports. The Playwright selections used Vite and a real loopback FastAPI against another disposable database. Controlled partner, publisher and report cases keep the test evidence distinct from acquisition or authorization.

| Evidence file in review ZIP | Result |
| --- | --- |
| `verification/unit-tests.txt` | 484 passed, 0 skipped, exit 0. Existing backend unit/model and M22A/B fixture tests. |
| `verification/data-tests.txt` | 38 passed, 0 skipped, exit 0. M1 dispatch/lifecycle, M2 identity and origin rejection, expiry, payload/index withdrawal, refresh, isolation, duplicate/idempotent import, reports and export, public publication, confirmed runs and company MCP. |
| `verification/mcp-tests.txt` | 20 passed, 0 skipped, exit 0. Controlled HTTP and stdio tests. Company MCP over authenticated loopback/PostgreSQL also ran in the data suite. |
| `verification/browser-research.txt` and summary | 14 passed, 0 skipped, exit 0. Campaign research, preparation, confirmed receipt and browser navigation. |
| `verification/browser-company-selection.txt` and summary | 16 passed, 0 skipped, exit 0. Includes those 14 plus observed-window and market-source navigation checks. |
| `verification/migration-{upgrade,current,drift}.txt` | All exit 0. Fresh database at 0034, no new operations detected. |
| `verification/artifact-checks.txt` | Documentation links, CSV structure, blank template compatibility and Git whitespace. Outcome recorded in the archive. |

An initial reused harness retained a default working directory from the prior checkout. Those results are excluded. Its company MCP test also raised a Windows PowerShell script policy error. The final rerun explicitly set the PR28A working directory and import path and used process-local `RemoteSigned` for the trusted checkout scripts. It did not change global execution policy.

## Reproduce the focused checks

Start from the exact runtime base or the documentation-only PR28A commit. Use Python 3.12 and install `backend/requirements.txt` into an isolated backend environment. Install `mcp_access/requirements.txt` and pytest into its separate environment. For the data suite start isolated loopback PostgreSQL and Redis with no production credentials, set `M2_TEST_DATABASE_URL` to the disposable database, `M3_TEST_BROKER_URL` to its test Redis and `HARBOURLINE_MCP_TEST_PYTHON` to the MCP environment’s Python. Use the machine-approved policy for running trusted repository test scripts. Run from the repository root with each relevant interpreter active.

```text
python -m pytest -p scripts.require_pytest_pass -q -ra backend/tests --ignore=backend/tests/m2 backend/experiments/test_m22a_onboarding.py backend/experiments/test_m22b_suggestions.py
python -m pytest -p scripts.require_pytest_pass -v -ra backend/tests/m2/test_marketing_pipeline.py backend/tests/m2/test_intelligence.py backend/tests/m2/test_marketing_mcp.py backend/tests/m2/test_confirmed_research.py backend/tests/m2/test_company_research.py backend/tests/m2/test_public_directory.py backend/tests/m2/test_historical_works.py backend/tests/m2/test_market_publications.py backend/tests/m2/test_company_workspaces.py backend/tests/m2/test_company_plan_export.py backend/tests/m2/test_company_commit_visibility.py backend/tests/m2/test_campaign_tracking.py
python -m pytest -p scripts.require_pytest_pass -q -ra -o faulthandler_timeout=30 mcp_access/tests
```

Use a fresh browser test database with `DATABASE_URL`, `CELERY_BROKER_URL` and a disposable `EVIDENCE_ROOT`. Set `HARBOURLINE_INSTALLATION=pilot`, `HARBOURLINE_SELF_REGISTRATION=1`, a test-only `MARKETING_PARTNER_WORKSPACE`, and independent generated `MARKETING_PILOT_PASSWORD`, `MARKETING_CUSTOMER_TOKEN` and `MARKETING_OPERATOR_TOKEN`. Leave live publisher/YouTube opt-ins, external indexing and local profile approval disabled. Run `python -m alembic upgrade head`, `python -m alembic current --check-heads` and `python -m alembic check`. Start `python -m uvicorn backend.api.app:create_app --factory --host 127.0.0.1 --port <test-api-port>`. Verify `/api/v1/health` is reachable. Set `API_PROXY_TARGET=http://127.0.0.1:<test-api-port>`, `M4_FRONTEND_PORT` to a free local Vite port, `M4_REAL_API=1`, `HARBOURLINE_RESEARCH_TEST_PILOT=1` and `PLAYWRIGHT_CHANNEL=chrome`. Run both selections from `frontend`.

```text
npm ci --no-audit --no-fund
npm run test -- campaign-research.integration.ts research-preparation.integration.ts --workers=1 --reporter=line
npm run test -- campaign-research.integration.ts research-preparation.integration.ts first-party-window.integration.ts market-sources.integration.ts --workers=1 --reporter=line
```

The local runner does not qualify container networking or the physical target. Use the integrated branch and a supported Bash/Compose environment with access to the published loopback ports for the maintained release gate, and the existing [physical acceptance procedure](../evaluation/Physical-8GB-Acceptance-Procedure.md) for the hardware gate.
