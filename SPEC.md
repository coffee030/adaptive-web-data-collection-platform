# SPEC.md — Adaptive Scalable and Observable Web Data Collection Platform (`v5.0` Handover Blueprint)

> Living system specification and teammate handover guide synced to `v5.0` on `main`. See [`FEATURE_MAP.md`](./FEATURE_MAP.md) for how to test every flow and [`AGENTS.md`](./AGENTS.md) for invariants.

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
| **Collection Core** | Source profiles, static/custom scrape, quarantine, SHA-256 captures, schedules, proxy health | `backend/app/core/router.py`, `backend/app/core/scraper.py`, `backend/app/core/proxies.py`, `backend/app/core/live_discovery.py` |
| **Harbourline Studio** | Advertiser briefs, HK discovery enrichment, Track A/B gate, deterministic DP & 30-day payback, saved plans & exports | `backend/app/harbourline/router.py`, `backend/app/harbourline/advisor.py`, `backend/app/harbourline/optimizer.py` |
| **AI & MCP** | Provider-agnostic LLM analyzer (`sk-or-` auto-detect + Gemini), in-app copilot, 13-tool HTTP-only MCP server | `backend/app/ai/analyzer.py`, `backend/app/ai/copilot.py`, `backend/app/ai/router.py`, `backend/mcp_server/server.py` |
| **Migrations & Tests** | Schema `0001`–`0008`, slice E2E suites, invariant/property fuzzing (`test_invariants_property.py`) | `backend/migrations/versions/`, `backend/tests/` |
| **Frontend UI** | Dual studio UI, bilingual i18n (`EN` / `繁中`), `AI Agent` drawer, `⌘K` palette, toasts | `frontend/src/components/`, `frontend/src/lib/api.ts`, `frontend/src/lib/i18n.tsx` |

---

## 2. Two Workspaces + Scoped AI Agent (`v4.0`)

### A. Harbourline (Brand Advertiser Workspace — Editorial Studio + Bento Craft)
- **Top Floating Pill Navigation:** `Discover & Build`, `Saved Plans & Actuals`, `Executive Report`, plus bilingual `EN / 繁中` toggle and `AI Agent` drawer (`⌘K` / `Ctrl+K`). Zero machine jargon or operator controls exposed (`403` on `/api/core/*`).
- **Dual-Mode Brief Composer (`MKT-02`):** Starts with a 1-sentence Natural-Language Brief box (`POST /api/harbourline/parse-brief`, deterministic Cantonese/English parser + optional LLM polish) separating `mandatory_constraints` vs `preferences` for user confirmation, with 1-click switch to the structured studio form (`26+` Google Trends categories + custom industry, budget, product price/AOV, flexible goal, audience, format, tier, `recency_window`).
- **Fresh Multi-Platform Discovery & Profiles (`MKT-03`):** YouTube HK search (`sp=` recency filter + post-parse age filtering, zero multi-year leaks by default), bounded parallel official YouTube Channel RSS (`5–15` recent videos + median views per creator), expanded YouTube About social link extraction (top 25 channels / 10 OG probes) + DuckDuckGo public index fallback (strictly stopping at `login_walled`), optional `YOUTUBE_API_KEY`, canonical creator deduplication on `GET /api/harbourline/discovery` (excluding fixtures), `Fresh (<24h) / Aging (1–7d) / Stale (>7d)` badges + `POST /api/harbourline/refresh-stale`, clickable IG/Threads/X links, `CreatorProfileView` multi-video chart, and 3-creator **PK Compare**.
- **Deterministic Optimization & Tracking (`MKT-08`–`MKT-10`):** Pure Python 0/1 knapsack DP (`optimize_budget_dp`), Track A vs Track B qualification (`qualify_commercial_evidence`), **Enter Actual Quote** upgrade, 30-day cumulative payback curve, saved `campaign_plans` + post-campaign actuals vs predicted ROAS, and printable HTML/CSV exports.

### B. Collection Core (Operator / Admin Workspace — Apple Light Ceramic Bento)
- **Active Scrape Launcher:** Toggle between **Keyword Discovery** and **Custom URL CSS Scraper** (extra fields, required fields, depth, proxy mode, `Static HTTP` / `JS Render (Browser)` backed by Playwright Chromium `FR06`, optional auto-AI).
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
