# SPEC.md — Adaptive Scalable and Observable Web Data Collection Platform (`v6.0` Handover Blueprint)

> Living system specification and teammate handover guide synced to `v6.0` on `main`. See [`FEATURE_MAP.md`](./FEATURE_MAP.md) for how to test every flow and [`AGENTS.md`](./AGENTS.md) for invariants.

## 1. System Architecture (`8-Container Docker Compose`)

```mermaid
flowchart LR
  User["Browser UI (:3000)<br/>React 19 + Nginx"] --> API["FastAPI (:8000)<br/>RBAC + company_id"]
  API --> PG[("PostgreSQL 16 (:5432)<br/>Alembic 0001–0008")]
  API --> Redis[("Redis 7 (:6379)<br/>Broker & State")]
  Redis --> Worker["Celery + Beat (-B) + Scrapling<br/>Dynamic 1x–8x Prefork Pool"]
  Worker --> PG
  Worker --> Storage["/app/capture_data<br/>SHA-256 Raw HTML"]
  Worker --> Proxies["proxy_a & proxy_b<br/>HTTP Proxy Pool + Failover"]
  Worker --> Bench["benchmark_site (:8090)<br/>Controlled NFR Fixtures"]
  Worker --> LLM["OpenRouter (sk-or) / Gemini<br/>via .env"]
  MCP["Scoped MCP 2.x (13 HTTP Tools)<br/>backend/mcp_server/server.py"] -->|"Authenticated HTTP Only (Zero DB Imports)"| API
```

### Key Codebase Map (Where to Work)
| Area | Responsibility | Key Files |
| :--- | :--- | :--- |
| **Auth & Security** | Role boundary (`planner` vs `operator`/`admin`), `company_id` isolation, SSRF URL check | `backend/app/security.py`, `backend/app/main.py`, `backend/app/models.py` |
| **Harbourline Studio** | Advertiser briefs, HK discovery enrichment, Track A/B gate, deterministic DP & 30-day payback, sensitivity lab, CSV quote import, saved plans & exports | `backend/app/harbourline/router.py`, `backend/app/harbourline/advisor.py`, `backend/app/harbourline/optimizer.py`, `frontend/src/lib/harbourlineV6Api.ts` |
| **Collection Core** | Source profiles, no-code auto-detect, depth/JS scrape, quarantine, run-to-run diff, SHA-256 captures, schedules, proxy health | `backend/app/core/router.py`, `backend/app/core/scraper.py`, `backend/app/core/proxies.py`, `backend/app/core/live_discovery.py`, `frontend/src/lib/coreV6Api.ts` |
| **AI & MCP** | Provider-agnostic LLM analyzer (`sk-or-` auto-detect + Gemini), in-app copilot, 13-tool HTTP-only MCP server | `backend/app/ai/analyzer.py`, `backend/app/ai/copilot.py`, `backend/app/ai/router.py`, `backend/mcp_server/server.py` |
| **Migrations & Tests** | Schema `0001`–`0008`, slice E2E suites, invariant/property fuzzing (`test_invariants_property.py`) | `backend/migrations/versions/`, `backend/tests/` |
| **Frontend UI** | Dual studio UI, bilingual i18n (`EN` / `繁中`), `AI Agent` drawer, `⌘K` palette, toasts | `frontend/src/components/`, `frontend/src/lib/api.ts`, `frontend/src/lib/i18n.tsx` |

---

## 2. Two Workspaces + Scoped AI Agent (`v6.0`)

### A. Harbourline (Brand Advertiser Workspace — Editorial Studio + Bento Craft)
- **Top Floating Pill Navigation:** `Discover & Build`, `Saved Plans & Actuals`, `Executive Report`, plus bilingual `EN / 繁中` toggle and `AI Agent` drawer (`⌘K` / `Ctrl+K`). Zero machine jargon or operator controls exposed (`403` on `/api/core/*`).
- **Dual-Mode Brief Composer (`MKT-02`):** Starts with a 1-sentence Natural-Language Brief box (`POST /api/harbourline/parse-brief`, deterministic Cantonese/English parser + guarded LLM polish) separating `mandatory_constraints` vs `preferences` for confirmation, with 1-click switch to the structured studio form (`26+` Google Trends categories + custom industry, budget, product price/AOV, flexible goal, audience, format, tier, `recency_window`).
- **Smart Default Ranking, Diagnostics & Sensitivity Lab:** Default-sorts by **Best Fit & Budget** (prioritizing matching tier & under-budget ROI), displays a **Unit-Economics Diagnostic Callout** when first-order Net Profit is negative with concrete break-even levers, and includes an interactive **Sensitivity Lab** (AOV, LTV multiplier `1.0x–4.0x`, Margin %, CTR %, CVR %) computed purely in deterministic Python via `/simulate-plan`.
- **Fresh Multi-Platform Discovery & Execution Kit (`MKT-03`):** YouTube HK search (`sp=` recency + post-parse filter), bounded parallel official YouTube Channel RSS (`5–15` recent videos), expanded YouTube About links + DuckDuckGo public fallback (stopping cleanly at `login_walled`), optional `YOUTUBE_API_KEY`, canonical creator dedup on `/discovery` (`is_fixture=false`), `Fresh / Aging / Stale` badges + `POST /api/harbourline/refresh-stale`, **1-Click Copy Outreach DM/Email** (Cantonese/English), **Track B Bulk Quote CSV Import** (`POST /api/harbourline/evidence/import-csv`), `CreatorProfileView` chart, and 3-creator **PK Compare**.
- **Deterministic Optimization & Tracking (`MKT-08`–`MKT-10`):** Pure Python 0/1 knapsack DP (`optimize_budget_dp`), Track A vs Track B qualification (`qualify_commercial_evidence`), **Enter Actual Quote**, 30-day payback curve, saved `campaign_plans` + post-campaign actuals vs predicted ROAS, and HTML/CSV exports.

### B. Collection Core (Standalone Reusable Operations — Apple Light Ceramic Bento)
- **No-Code Reusable Scraping (`FR02`, `FR05`, `FR06`):** Independent of Harbourline. Supports **Keyword Discovery**, **4 Domain-Agnostic 1-Click Starter Recipes** (*Tech News*, *E-Commerce Price Monitor*, *Public Quotes*, *Dynamic JS Demo*), **No-Code Auto-Detect Selector** (`POST /api/core/scrape/auto-detect`), **Depth-Bounded Link Following** (`max_depth: 1..3` + `link_selector`, strictly same-origin & `max_pages` bounded), and `Static HTTP` / `JS Render (Browser)` backed by Playwright Chromium.
- **Structured Workbench, Run-to-Run Diff & API Snippets (`FR14`–`FR15`):** Job Inspector features a 5-stage visual pipeline indicator, **Structured Sortable/Searchable Data Table** (rendering custom `extra_fields` + dynamic CSV export columns), **Run-to-Run Change Detection** (`GET /api/core/jobs/{job_id}/diff`: `NEW` / `CHANGED` / `REMOVED`), **1-Click Copy API (`curl` & Python)** drawer, AI insights tab, and Quarantine raw payload inspection.
- **NFR Evaluation Harnesses:** `scripts/benchmark_scaling.py` (`NFR01`), `scripts/benchmark_nfr02_quality.py` (`NFR02`/`NFR03`), and `scripts/benchmark_nfr06_observability.py` (`NFR06`).
- **Shared Rate Limiting & Crash Recovery (`FR07`, `FR13`, `NFR04`):** Concurrent Celery workers coordinate per-origin spacing via atomic Redis rate slots (`backend/app/core/rate_limit.py`), enforce `lease_expires_at` stale-claim fencing, and run automatic `60s` Beat stale-lease reclamation (`reclaim_stale_jobs` + `POST /api/core/jobs/reclaim-stale`).
- **Live Controls & Schedules:** Scale Celery concurrency (`1x–8x`), tune per-source rate limits (`req/min`), edit domain AI prompts, toggle/failover `proxy_a` ↔ `proxy_b`, inspect SHA-256 evidence & quarantine reasons, export CSV/JSON, and manage Celery Beat schedules (`0008_v40_schedule_config` + `Inspect Last Job`).
- **Fixture Policy:** Synthetic benchmark targets (`benchmark_site:8090`) are isolated via `include_fixtures=false` in primary views.

### C. Scoped MCP Server (`backend/mcp_server/server.py`)
- Exposes **13 scoped MCP HTTP tools** (`platform_whoami`, 6 `harbourline_*`, 6 `core_*`). Enforces caller token & role; zero direct database imports.

---

## 3. Teammate Handover & Local Workflow

1. **Boot Everything:** Copy `.env.example` → `.env` (optional `LLM_API_KEY` for OpenRouter `sk-or-...` or Gemini), then run:
   ```powershell
   docker compose up -d --build
   ```
2. **Verify Before Every Commit:** Always run `.\verify.ps1` from the repo root. Do not push if Ruff, pytest (including `test_invariants_property.py`), Alembic upgrade/downgrade, `tsc`, `vite build`, or `docker compose config` fails.
3. **Safe Extension Rules for New Features:**
   - **Adding a backend column?** Add an Alembic migration in `backend/migrations/versions/` (`down_revision` chained cleanly) and verify downgrade/upgrade via `.\verify.ps1`.
   - **Changing budget/ROI logic?** Keep all math in `backend/app/harbourline/optimizer.py` (or deterministic Python helpers) and run `pytest tests/test_invariants_property.py`.
   - **Changing scraper targets?** Pass through `validate_target_url` and `fetch_with_validated_redirects` (`robots.txt` + origin check enforced).
   - **Adding an MCP tool?** Only call documented REST endpoints via `httpx` inside `backend/mcp_server/server.py`; never import `sqlalchemy`, `app.db`, or `app.models`.
