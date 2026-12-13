# Adaptive Scalable and Observable Web Data Collection Platform

> **FYP Platform (`v8.0`)** — **Harbourline Creator ROI Studio** + **Collection Core** + **AI Analysis Layer** + **Scoped MCP 2.x Server**

An observable web data collection and creator budget allocation platform built with FastAPI, Celery/`Scrapling`, PostgreSQL, Redis, and React.

---

## Architecture

```mermaid
flowchart LR
  UI["Web UI (React 19 + TypeScript)<br/>Harbourline Studio · Collection Core · AI Agent"]
  API["FastAPI Backend (:8000)<br/>RBAC & company_id Isolation"]
  Worker["Celery + Embedded Beat Workers<br/>Scrapling Parser · Dynamic 1x–8x Pool"]
  Proxy["Proxy Routing Pool<br/>Direct · proxy_a · proxy_b Failover"]
  DB[("PostgreSQL 16 + Redis 7<br/>Alembic 0001–0010 · Provenance · Cache")]
  LLM["Provider-Agnostic AI Layer<br/>OpenRouter (sk-or) · Gemini · OpenAI-compatible"]
  MCP["Scoped MCP 2.x Server<br/>13 HTTP-only Tools"]

  UI --> API
  API --> DB
  API --> Worker
  Worker --> Proxy
  Worker --> LLM
  Worker --> DB
  MCP -->|"Scoped Auth Token + HTTP API"| API
```

---

## Workspaces (`v8.0`)

### 1. Harbourline — Creator ROI Studio
- **5-Tab Bilingual Studio (`EN` / `繁中`):** **Find Creators**, **Budget & ROI**, **Outreach Tracker**, **Saved Plans**, and **Client Proposal** (with dedicated creator profiles and 3-creator comparison).
- **Brief Composer & Discovery:** Natural-language brief parser and structured HK industry/platform brief controls feeding multi-wave public YouTube HK + HK News RSS capture (without bypassing login walls or CAPTCHAs).
- **Market Intelligence & Watchlists:** Cohort CPM benchmarks, ad-saturation/momentum signals, and scheduled market watchlists (`0010_v80_keys_watch`) with optional webhook alerts.
- **Deterministic Financial Engine:** Pure-Python 0/1 knapsack DP budget optimizer (`Track B` verified quotes only), scenario sensitivity, 30-day payback curves, saved plan actuals tracking, and HTML/CSV exports.

### 2. Collection Core
- **Extract Data:** **No-CSS Table Extractor**, **Markdown / Batch Markdown**, and **Site Map** discovery alongside CSS selector, JS browser (`Playwright`), and keyword-search modes with CSV/Markdown/JSONL/JSON export.
- **Monitors & API:** Recurring Celery Beat schedules (`60s` tick), HMAC-SHA256 signed **Webhooks**, scoped **`X-API-Key`** credentials, per-source rate limits, and domain AI prompts.
- **Admin Console:** Live Celery prefork concurrency (`1x–8x`), `proxy_a`/`proxy_b` health & failover testing, job drift detection & saved-HTML replay, stale-lease recovery, and SHA-256 capture provenance inspection.

### 3. In-App & External AI Agent (`HTTP-Only MCP 2.x`)
- **AI Copilot & Command Palette (`⌘K` / `Ctrl+K`):** Conversational assistant invoking scoped MCP tools with visible tool-call payloads.
- **Zero-DB MCP Server:** `backend/mcp_server/server.py` exposes 13 HTTP-only tools inheriting caller RBAC (`company_id` vs `core` operator/admin).

---

## Tech Stack (8-Container Docker Compose)

- **Frontend (`:3000`):** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts (`nginx` proxy in Docker)
- **Backend API (`:8000`):** Python `3.12` (Docker) / `>=3.11`, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic (`0001`–`0010`), `Scrapling`, Playwright Chromium
- **Workers & Broker:** Celery worker with embedded Beat (`-B`), Redis 7 (`:6379`)
- **Database:** PostgreSQL 16 (`:5432`)
- **Fixtures (`include_fixtures=false` in primary UI):** `proxy_a`, `proxy_b`, `benchmark_site` (`:8090`)

---

## Quick Start (Windows 11 + Docker Desktop)

1. **Configure Environment:**
   Copy `.env.example` to `.env`. For live AI analysis, set `LLM_API_KEY` to an OpenRouter key (`sk-or-...`), Gemini key, or OpenAI-compatible key (`LLM_BASE_URL`).
2. **Boot the 8-Container Stack:**
   ```powershell
   docker compose up -d --build
   ```
3. **Open the App:**
   Visit **http://localhost:3000** (`EN` by default; toggle `繁中` in the header).
   - **Advertisers (`Harbourline`):** `planner_dining` / `planner123` · `planner_skincare` / `planner123`
   - **Operators & Admins (`Collection Core`):** `operator` / `operator123` · `admin` / `admin123`
4. **Run Full Verification Gate:**
   ```powershell
   .\verify.ps1
   ```
5. **Run the `NFR01` Worker Scaling Benchmark:**
   ```powershell
   backend\.venv\Scripts\python.exe scripts\benchmark_scaling.py --jobs 12
   ```
6. **Connect an External MCP Client:**
   See [`mcp_config.example.json`](./mcp_config.example.json) (`python -m mcp_server.server`).

---

Engineering invariants & guardrails: [`AGENTS.md`](./AGENTS.md)
