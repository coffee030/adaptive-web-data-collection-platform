# FEATURE_MAP.md

Living verification map for empirical checks ("Prove It Works").
Update this file as each vertical slice is implemented.

## Global Verification Commands
- One-command full local check (Windows): `.\verify.ps1`
- Backend lint: `ruff check backend/app backend/tests backend/migrations`
- Backend tests: `pytest backend/tests`
- Frontend typecheck & build: `npm --prefix frontend run typecheck && npm --prefix frontend run build`
- Full stack boot: `docker compose up -d --build`

## Slice & Release Verification Gates

| Version / Slice | Scope & FYP Requirements | Status | Empirical Verification Gate |
| :--- | :--- | :--- | :--- |
| **Slice 0** | Clean `v2` repo, 3-layer `.agents/` setup, `SPEC.md` lock | Done | Files committed & pushed on `v2`; `SPEC.md` approved |
| **Slice 1** | Docker Compose skeleton (Postgres, Redis, FastAPI, Celery, React), auth & company isolation (`FR01`, `MKT-01`, `NFR07`, `NFR08`) | Done | `ruff` + 8 `pytest` + Alembic upgrade/downgrade/upgrade + `tsc`/`vite build` + independent code review + live Chromium E2E verified |
| **Slice 2** | Collection Core: source profiles, visual preview, `Scrapling` worker, raw capture SHA-256, validation & quarantine, CSV/JSON export (`FR02`–`FR15`, `NFR02`–`NFR04`, `NFR06`) | Done | `verify.ps1` (12 pytest + Alembic `0001`/`0002`) + 6-container Docker stack + live Chromium E2E verified |
| **Slice 3** | AI Analysis Layer + Proxy Health/Failover (`FR08`, `MKT-09`) | Done | `verify.ps1` (15 pytest + Alembic `0001`–`0003`) + 8-container Docker stack (`proxy_a`/`proxy_b`) + live proxy failover + live Chromium E2E verified |
| **Slice 4** | Harbourline Advertiser Workspace: brief confirmation, discovery, Track A/B separation, Hybrid Research, deterministic DP budget optimizer & export (`MKT-02`–`MKT-10`, `MKT-12`, `NFR11`) | Done | `verify.ps1` (19 pytest + Alembic `0001`–`0004`) + live Chromium E2E verified |
| **Slice 5** | First-Class MCP Server + NFR Scaling Benchmarks (1/2/4 workers) (`MKT-11`, `NFR01`, `NFR05`) | Done | `verify.ps1` (23 pytest incl. MCP scope & zero-DB-import guardrail) + live Docker `NFR01`: 1w=3.67 jobs/s (1.00x), 2w=6.81 jobs/s (1.85x), 4w=7.98 jobs/s (2.17x) |
| **v2.1 – v2.3** | Live YouTube HK & HK News discovery, execution events, saved campaign plans + actuals (`MKT-10`), Active Scrape Launcher, Job Inspector, Advertiser Money Report (Views, Orders, Net Profit, Payback, printable HTML/CSV), Custom Industry | Done | `verify.ps1` + live Chromium E2E verified across Harbourline & Collection Core (`5eea197`) |
| **v3.0** | OpenRouter `sk-or-` auto-detect + bounded parallel top-cohort AI + async Celery backfill, in-app Copilot MCP sidebar, 2-level industry tree, Creator Profile View + PK Compare, `0007_v30_core` schedules/prompts & embedded Beat, live worker concurrency `1x–8x` | Done | `verify.ps1` (41 pytest) + live Chromium verified (`7edef0d`): `深水埗點心` 29 HK creators + OpenRouter Cantonese AI + PK Compare + worker concurrency `1x–8x` + A→B failover |
| **v4.0** | English default + `繁中` i18n toggle, Editorial Studio + Bento Craft Harbourline (floating pill nav, flexible custom goal, product price/audience/format/tier brief, Money-First gallery), Apple Light Ceramic Bento Collection Core (zero fixtures by default, toasts & spinners, enriched schedules `0008_v40_sched` + `Inspect Last Job`), bounded public social enrichment (YouTube About + public OG without login-wall bypass), `AI Agent` naming & hygiene | Done | `verify.ps1` (with `test_v40_upgrades.py` + Alembic `0008_v40_sched`) + live 8-container Docker Chromium verification |
