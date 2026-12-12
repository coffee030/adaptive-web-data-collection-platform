# FEATURE_MAP.md

Living verification map for empirical checks ("Prove It Works").
Use **Global Verification** before every commit and **User-POV Walkthroughs** when verifying changes on the running Docker stack (`http://localhost:3000`).

## Global Verification Commands
- **One-command full gate (Windows):** `.\verify.ps1`
  - Runs `ruff check`, `pytest -v` (all slice + property/invariant tests), Alembic `upgrade head -> downgrade base -> upgrade head`, `npm run typecheck`, `npm run build`, and `docker compose config -q`.
- **Full stack boot:** `docker compose up -d --build`
- **NFR01 scaling benchmark:** `backend\.venv\Scripts\python.exe scripts\benchmark_scaling.py --jobs 12`
- **NFR02/NFR03 quality benchmark:** `backend\.venv\Scripts\python.exe scripts\benchmark_nfr02_quality.py --api-url http://localhost:8000 --run-inline --format markdown`
- **NFR06 observability benchmark:** `docker compose exec -T -e PYTHONPATH=/app api python /tmp/benchmark_nfr06_observability.py --api-url http://localhost:8000 --trials 20 --format markdown` (or `backend\.venv\Scripts\python.exe scripts\benchmark_nfr06_observability.py --local --trials 20`)

---

## Live User-POV Verification & Gotchas Map

| Flow | Account & Entry Point (User POV) | Observable Proof (Pass Criteria) | Known Gotchas (Do Not Break) |
| :--- | :--- | :--- | :--- |
| **1. Auth, RBAC & Isolation** (`FR01`, `MKT-01`, `NFR08`) | Sign in at `http://localhost:3000` as `planner_dining` / `planner123`, `planner_skincare` / `planner123`, or `operator` / `operator123` | `planner_*` lands on Harbourline only; `GET /api/core/sources` with a planner token returns `403`. Switching `EN` ↔ `繁中` updates UI + persists across reload. | Never relax `require_core_user` or mix `company_id` queries in `harbourline/router.py` (`plans`, `evidence`, `research_runs`). |
| **2. Harbourline Brief, Discovery & Sensitivity** (`MKT-02`–`MKT-12`, `NFR11`) | `planner_dining` -> Harbourline **Discover & Build** -> 1-sentence NL brief (`parse-brief`) -> confirm -> launch -> adjust Sensitivity Lab (`LTV 2.0x`), import Track B CSV (`import-csv`), copy DM (`粵/EN`), open **CreatorProfileView** | `Best Fit & Budget` ranks under-budget matching-tier creators first; Unit-Economics Diagnostic Callout suggests concrete LTV/AOV levers; Sensitivity Lab updates ROAS/payback live in deterministic Python; Track B CSV validates strict firm quotes; `CreatorProfileView` renders single Outreach Kit + unclipped `Avg` chart + `Fresh/Aging/Stale` badges. | Never feed Track A into `optimize_budget_dp`; always keep LTV/ROAS/DP math pure Python; match `col` / `empty` export params cleanly with active shortlist state. |
| **3. Collection Core Standalone Platform** (`FR02`–`FR10`, `FR13`–`FR15`, `NFR02`–`NFR04`) | `operator` -> Collection Core -> **Studio** (pick 1-Click Starter Recipe e.g. `books.toscrape.com` or enter URL + **Auto-Detect Selectors**, `Proxy A`, `Static HTTP`/`JS Render`, `max_depth`) -> **Jobs & Inspector** | Returns candidate selector recipes cleanly; runs with `Proxy A` alias without HTTP 400; displays **Structured Data Table** (with extra columns + dynamic CSV export), **Changes (Diff)** tab (`NEW`/`CHANGED`/`REMOVED`), **Copy API (`curl`/Python)**, and **Reclaim Stale Leases** (`FR13`). | `include_fixtures` defaults to `false`. Stop cleanly on `login_walled` or `captcha_blocked` (never bypass). `create_schedule` preserves raw `proxy_mode` string while execution resolves aliases. |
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
| **v5.0 Product & NFR Completion** | `discovery` (`recency_window`, Channel RSS 5–15 recent videos, DDG + expanded About social discovery without wall bypass, optional `YOUTUBE_API_KEY`); `harbourline` (`MKT-02` NL `parse-brief` Dual-Mode, `MKT-03` canonical dedup + freshness + `refresh-stale`, clickable social links & multi-video chart); `core-nfr` (Docker Playwright Chromium + `NFR02`/`NFR06` benchmark scripts) | Done | `verify.ps1` (`63 passed`) + Docker live E2E (`28` fresh creators, `0` multi-year leaks, Playwright `/creators-js` 3/3 + HN JS 30 accepted) + `NFR02` `100.00%` P/R (`0.0000%` dup) + `NFR06` live median `9.814 ms` (`p95 10.676 ms`) |
| **v6.0 Commercial Product & Reusable Core** | `core-v6` (`auto-detect` no-code recipes, 4 cross-domain starter templates, `/diff` run-to-run change detection, Structured Data Table, dynamic CSV columns, `max_depth` links, Copy API, `Reclaim Stale`, proxy/schedule/toast fixes); `harbourline-v6` (`Best Fit & Budget` default sort, Diagnostic Callout, 5-slider Sensitivity Lab w/ LTV, 1-click Outreach DM/Email, `/evidence/import-csv`, single Outreach Kit + unclipped chart + audit fixes) | Done | `verify.ps1` (`72 passed in 109.17s`) + Docker live E2E (`books.toscrape.com` table & diff, `Proxy A`, NL brief + LTV 2.0x live sim, Track B CSV import, unclipped `Avg` label) |
