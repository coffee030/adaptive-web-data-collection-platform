# AGENTS.md

## Project Identity
**Adaptive Scalable and Observable Web Data Collection Platform** (`Collection Core` + `Harbourline` + `Scoped MCP`).
Current production trunk: **`v7.0` on `main`** (legacy `v1` is archived on `archive/v1-legacy`—never port legacy code).

## Stack Overview
- **Frontend (`:3000`):** React 19, TypeScript, Tailwind CSS v4, Framer Motion, Recharts, bilingual i18n (`EN` default + `繁中`), `DESIGN.md`.
- **Backend (`:8000`):** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic (`0001`–`0009`), Celery + embedded Beat (`-B`), `Scrapling`, Playwright Chromium (`FR06`), OpenRouter/Gemini AI layer, HTTP-only MCP (`backend/mcp_server/`).
- **Infra:** 8-container Docker Compose (Windows 11 / WSL 2, 8 GB RAM target): `web`, `api`, `redis`, `worker`, `postgres`, `proxy_a`, `proxy_b`, `benchmark_site`.

## Non-Negotiable FYP Invariants
1. **Track A vs Track B:** Public scraped leads and LLM insights (`Track A`) must never enter commercial budget allocation (`Track B`: verified linkage, `quote_type == "firm"`, positive valid quote, comparable metrics, non-expired/unwithdrawn).
2. **Deterministic Financial Math:** Budget allocation (`optimize_budget_dp`), CPM/CPC/ROAS/ROI, and 30-day payback curves must remain pure deterministic Python—never use an LLM for financial math.
3. **Capture Provenance:** Every accepted or quarantined scraped record must link `(job_id, raw_evidence_id, config_hash)` and its SHA-256 raw HTML digest.
4. **Company Isolation & HTTP-Only MCP:** Brand accounts are strictly scoped by `company_id` and blocked (`403`) from Collection Core. `backend/mcp_server/` must have zero DB imports and act solely through authenticated HTTP.
5. **Real Data & Honest Gaps:** Never fabricate metrics to fake a passing flow. Missing values render as `—`. Always stop cleanly at login or CAPTCHA walls. Exclude benchmark fixtures from primary UI by default (`include_fixtures=false`).

## Engineering Hierarchy (Deterministic First)
Push correctness into code before writing rules:
1. **Types & Shapes:** Express valid states in Pydantic schemas, TypeScript types, and DB constraints so invalid states cannot pass.
2. **Static Analysis:** Keep `ruff` and `tsc` at zero errors.
3. **Automated & Property Tests:** Encode invariants in `backend/tests/test_invariants_property.py` and slice tests so regressions fail loudly.
4. **Runtime Assertions & Telemetry:** Surface job/worker/evidence states in `execution_events` and capture digests.
5. **One-Command Verify Gate:** Run `.\verify.ps1` before every commit/push.
6. **Concise Docs Only:** Keep `AGENTS.md`, `SPEC.md`, `FEATURE_MAP.md`, and `DESIGN.md` short and synced to code; delete stale notes instead of piling up `.md` files.

## Mandatory Rules for Contributors & AI Coding Assistants
- **Restate Before Large Edits:** Before modifying multiple files, state the goal, target files, and how you will verify "done" in 2–3 lines.
- **No Band-Aids or Duplicated Prose:** If a bug recurs, add a Ruff/TypeScript check, DB constraint, or regression/property test naming the exact fix—not just a comment or prose rule.
- **Never Ship Unverified:** Always run `.\verify.ps1` (lint, pytest + invariant fuzzing, Alembic upgrade/downgrade/upgrade, `tsc`, `vite build`, `docker compose config`) and verify changed user flows live via `FEATURE_MAP.md`.
- **Explain Every Number:** Whenever reporting benchmark throughput, extraction accuracy, or campaign ROI, state the exact inputs/command used to measure it.
