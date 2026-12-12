# FEATURE_MAP.md

Living verification map for empirical checks ("Prove It Works").
Use **Global Verification** before every commit and **User-POV Walkthroughs** when verifying changes on the running Docker stack (`http://localhost:3000`).

## Global Verification Commands
- **One-command full gate (Windows):** `.\verify.ps1`
  - Runs `ruff check`, `pytest -v` (all slice + property/invariant tests), Alembic `upgrade head -> downgrade base -> upgrade head`, `npm run typecheck`, `npm run build`, and `docker compose config -q`.
- **Full stack boot:** `docker compose up -d --build`
- **NFR01 scaling benchmark:** `backend\.venv\Scripts\python.exe scripts\benchmark_scaling.py --jobs 12`

---

## Live User-POV Verification & Gotchas Map

| Flow | Account & Entry Point (User POV) | Observable Proof (Pass Criteria) | Known Gotchas (Do Not Break) |
| :--- | :--- | :--- | :--- |
| **1. Auth, RBAC & Isolation** (`FR01`, `MKT-01`, `NFR08`) | Sign in at `http://localhost:3000` as `planner_dining` / `planner123`, `planner_skincare` / `planner123`, or `operator` / `operator123` | `planner_*` lands on Harbourline only; `GET /api/core/sources` with a planner token returns `403`. Switching `EN` ↔ `繁中` updates UI + persists across reload. | Never relax `require_core_user` or mix `company_id` queries in `harbourline/router.py` (`plans`, `evidence`, `research_runs`). |
| **2. Harbourline Brief, Discovery & DP Math** (`MKT-02`–`MKT-12`, `NFR11`) | `planner_dining` -> Harbourline **Discover & Build** -> enter budget (`HK$20,000`), product price (`HK$180`), goal, audience -> run analysis | Gallery cards show `—` for missing metrics (never fake `0`), Track A public notes stay separate from Track B firm quotes, **Enter Actual Quote** upgrades a creator, **Auto-Pick Best Mix** optimizes within budget, and **Plans / Report** save, compare actuals, and export HTML/CSV. | Never feed unverified Track A estimates into `optimize_budget_dp`. Keep all ROAS/ROI/payback math in deterministic Python (`optimizer.py`). |
| **3. Collection Core Jobs & Provenance** (`FR02`–`FR10`, `FR13`–`FR15`, `NFR02`–`NFR04`) | `operator` -> Collection Core -> **Active Scrape Launcher** (Keyword or Custom URL with `Static HTTP` / `JS Render`), **Schedules**, or `POST /api/core/jobs/reclaim-stale` -> click job row -> **Job Inspector** | Accepted & quarantined items trace to `(job_id, raw_evidence_id, config_hash)` + SHA-256 HTML file under `/app/capture_data`. Concurrent workers share Redis origin rate limits; expired worker leases auto-requeue via Beat (`recovery` event). | `include_fixtures` defaults to `false`. `render_mode="js"` requires optional `.[browser]` Chromium install. Scraper respects `robots.txt`, blocks cross-origin redirects, and stops cleanly at login/CAPTCHA gates. |
| **4. Proxy Failover & Worker Scaling** (`FR08`, `FR11`–`FR12`, `NFR01`) | `operator` -> Collection Core -> **Proxy Pool** (`Check All` / `Failover Demo`) & **Worker Concurrency** (`1x`–`8x`) | Disabling `proxy_a` automatically fails over to `proxy_b`. Live concurrency selector updates Celery pool and reflects in status cards. `benchmark_scaling.py` measures 1w/2w/4w throughput against `:8090`. | `proxy_a` / `proxy_b` and `benchmark_site` are internal Docker service hostnames; `allow_fixture=True` applies strictly to explicit fixture/benchmark targets. |
| **5. Scoped MCP AI Agent (13 Tools)** (`MKT-11`, `NFR08`) | Click **AI Agent** button or press `⌘K` / `Ctrl+K`; or run `backend/mcp_server/server.py` | Displays scoped tool-call inspection cards matching the signed-in role (`harbourline_*` for planners; `core_*` + `harbourline_*` for operators/admins). | `backend/mcp_server/` must contain **zero DB imports** (`sqlalchemy`, `app.db`, `app.models`, `psycopg`). Verified automatically by AST check in `pytest`. |

---

## Release & Slice Ledger

| Version / Slice | Scope & FYP Requirements | Status | Empirical Verification Gate |
| :--- | :--- | :--- | :--- |
| **Slice 0** | Clean foundation, workflow skills, initial spec | Done | Committed & archived; evolved into `v4.0` on `main` |
| **Slice 1** | Docker Compose stack, auth & company isolation (`FR01`, `MKT-01`, `NFR07`, `NFR08`) | Done | `ruff` + 8 `pytest` + Alembic upgrade/downgrade + `tsc`/`vite build` + Chromium E2E |
| **Slice 2** | Collection Core: profiles, preview, `Scrapling` parser, SHA-256 capture, quarantine, export (`FR02`–`FR15`, `NFR02`–`NFR04`, `NFR06`) | Done | `verify.ps1` + 6-container Docker stack + live Chromium E2E |
| **Slice 3** | AI Analysis Layer + Proxy Health/Failover (`FR08`, `MKT-09`) | Done | `verify.ps1` + 8-container Docker (`proxy_a`/`proxy_b`) + live failover + Chromium E2E |
| **Slice 4** | Harbourline Workspace: criteria, discovery, Track A/B, DP optimizer & export (`MKT-02`–`MKT-12`, `NFR11`) | Done | `verify.ps1` + live Chromium E2E |
| **Slice 5** | Scoped HTTP-only MCP Server + NFR01 scaling (`MKT-11`, `NFR01`, `NFR05`) | Done | `verify.ps1` (incl. MCP zero-DB guardrail) + Docker `NFR01`: 1w=3.67, 2w=6.81 (1.85x), 4w=7.98 jobs/s (2.17x) |
| **v2.1 – v2.3** | Live YouTube HK & HK News discovery, execution events, saved plans + actuals (`MKT-10`), Active Scrape Launcher, Job Inspector, HTML/CSV reports | Done | `verify.ps1` + live Chromium E2E (`5eea197`) |
| **v3.0** | OpenRouter `sk-or-` auto-detect, bounded parallel AI, in-app AI Agent sidebar, 2-level industry tree, Creator Profile + PK Compare, schedules + `1x–8x` pool (`0007`) | Done | `verify.ps1` + live Chromium verified (`7edef0d`) |
| **v4.0** | `EN` default + `繁中` toggle, Editorial Bento Harbourline + Ceramic Bento Collection Core, `include_fixtures=false`, bounded public social enrichment, enriched schedules (`0008`) + `Inspect Last Job` | Done | `verify.ps1` + live 8-container Docker Chromium verification |
| **Core Hardening (Gap Slice 1)** | Shared Redis per-origin rate limiter + ETag cache (`FR07`), automatic Celery Beat stale-lease reaper + `/api/core/jobs/reclaim-stale` (`FR13`/`NFR04`), `render_mode: "http" \| "js"` preview/execution + `/creators-js` benchmark (`FR06`) | Done | `verify.ps1` (`test_core_hardening_fr06_fr07_fr13.py` + property invariants) |
