# FEATURE_MAP.md

Living verification map for empirical checks ("Prove It Works").
Update this file as each vertical slice is implemented.

## Global Verification Commands
- One-command full local check (Windows): `.\verify.ps1`
- Backend lint: `ruff check backend/app backend/tests backend/migrations`
- Backend tests: `pytest backend/tests`
- Frontend typecheck & build: `npm --prefix frontend run typecheck && npm --prefix frontend run build`
- Full stack boot: `docker compose up -d --build`

## Slice Roadmap & Empirical Verification Gates

| Slice | Scope & FYP Requirements | Status | Empirical Verification Gate |
| :--- | :--- | :--- | :--- |
| **Slice 0** | Clean `v2` repo, 3-layer `.agents/` setup, `SPEC.md` lock | Done | Files committed & pushed on `v2`; `SPEC.md` approved |
| **Slice 1** | Docker Compose skeleton (Postgres, Redis, FastAPI, Celery, React), auth & company isolation (`FR01`, `MKT-01`, `NFR07`, `NFR08`) | Done | `ruff` + 8 `pytest` + Alembic upgrade/downgrade/upgrade + `tsc`/`vite build` + independent code review + live Chromium E2E verified (`compose.yaml` ready for Docker Desktop) |
| **Slice 2** | Collection Core: source profiles, visual preview, `Scrapling` worker, raw capture SHA-256, validation & quarantine, CSV/JSON export (`FR02`–`FR15`, `NFR02`–`NFR04`, `NFR06`) | Done | `verify.ps1` (12 pytest + Alembic `0001`/`0002` + `tsc`/`vite build`) + full Docker Compose (`postgres`, `redis`, `api`, `worker`, `web`, `benchmark_site`) + independent review blockers fixed + live Chromium E2E verified on `http://localhost:3000` |
| **Slice 3** | AI Analysis Layer + Proxy Health/Failover (`FR08`, `MKT-09`) | Done | `verify.ps1` (15 pytest + Alembic `0001`–`0003` + `tsc`/`vite build`) + 8-container Docker stack (`proxy_a`/`proxy_b`) + live proxy fault-injection failover + live Chromium E2E verified on `http://localhost:3000` |
| **Slice 4** | Harbourline Advertiser Workspace: brief confirmation, discovery, Track A/B separation, Hybrid Research trigger, deterministic DP budget optimizer & report export (`MKT-02`–`MKT-10`, `MKT-12`, `NFR11`) | Done | `verify.ps1` (19 pytest + Alembic `0001`–`0004` + `tsc`/`vite build`) + live Docker stack + independent review + live Chromium E2E verified on `http://localhost:3000` |
| **Slice 5** | First-Class MCP Server + NFR Scaling Benchmarks (1/2/4 workers) (`MKT-11`, `NFR01`, `NFR05`) | Done | `verify.ps1` (23 pytest incl. MCP scope & zero-DB-import guardrail) + live Docker `NFR01` scaling benchmark: 1w=3.67 jobs/s (1.00x), 2w=6.81 jobs/s (1.85x >= 1.5x target), 4w=7.98 jobs/s (2.17x) |
