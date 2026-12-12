# Adaptive Scalable and Observable Web Data Collection Platform

> **FYP Platform (`v7.0`)** — **Firecrawl-Grade Collection Core Playground** + **AI Analysis Layer** + **Harbourline Commercial Creator Studio (AQS + CRM + ROI)** + **Scoped MCP AI Agent**

An adaptive, observable web data collection and commercial decision-making platform built for Hong Kong brands and data engineering teams. It combines a horizontal Celery/`Scrapling` scraping engine (with SHA-256 capture provenance and proxy failover) with **Harbourline**, an editorial bento studio that turns public creator signals and verified commercial quotes into deterministic ROI & budget allocation plans.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["Web UI (React + TypeScript + Framer Motion)<br/>Harbourline Studio · Collection Core · AI Agent"]
  API["FastAPI Backend (:8000)<br/>RBAC & company_id Isolation"]
  Worker["Celery + Embedded Beat Workers<br/>Scrapling Parser · Dynamic 1x–8x Pool"]
  Proxy["Proxy Routing Pool<br/>Direct · proxy_a · proxy_b Failover"]
  DB[("PostgreSQL 16 + Redis 7<br/>Alembic · Provenance · Cache")]
  LLM["Provider-Agnostic AI Layer<br/>OpenRouter (sk-or) · Gemini · OpenAI-compatible"]
  MCP["Scoped MCP 2.x Server<br/>13 HTTP-only Tools (Zero DB Imports)"]

  UI --> API
  API --> DB
  API --> Worker
  Worker --> Proxy
  Worker --> LLM
  Worker --> DB
  MCP -->|"Scoped Auth Token + HTTP API"| API
```

---

## Key Capabilities (`v4.0`)

### 1. Harbourline — Creator ROI Studio (`Editorial Studio + Bento Craft`)
- **Bilingual UI (`EN` Default / `繁中` Toggle):** Instant language switch persisted locally across all views.
- **Advertiser Brief Composer:** 2-level Hong Kong industry taxonomy + custom industry, topic keyword, campaign budget (`HK$`), **Product Price / AOV (`HK$`)**, **Flexible Marketing Objective** (presets or custom text), target audience profile, preferred format, creator tier filter (`Nano / Micro / Mid / Macro`), and platforms (`YouTube`, `Instagram`, `Threads`, `X`, `HK Media`).
- **Real Public Discovery & Enrichment:** Multi-wave YouTube HK + HK News RSS capture with bounded public cross-platform link & OpenGraph metadata parsing (never bypasses login walls or CAPTCHAs).
- **Money-First Creator Gallery & Dedicated Profiles:** Spots **Est. Spend vs Est. Revenue / Net Profit**, AI commercial fit notes, captured video performance charts, individual deterministic payback forecasts, and 3-creator side-by-side **PK Comparison**.
- **Deterministic Financial Engine (`MKT-02`–`MKT-12`):** Pure Python 0/1 knapsack DP budget optimizer, Conservative / Base / Optimistic scenario sensitivity, 30-day cumulative payback curves, printable HTML & CSV exports, and saved campaign actuals vs predicted ROAS tracking (`MKT-10`).

### 2. Collection Core — Adaptive Operations (`Apple Light Ceramic Bento Craft`)
- **Active Scrape Launcher:** Toggle between **Keyword Discovery** and **Custom URL CSS Scraper** (with custom extra fields, required field validation, depth, proxy route, and optional auto-AI enrichment).
- **Live Worker & Anti-Flag Controls:** Scale Celery prefork concurrency live (`1x–8x`), configure per-source rate limits (`req/min`), customize domain AI analysis prompts, and handle `429 Retry-After` checkpoints (`next_url`).
- **Proxy Routing & 1-Click Failover:** Monitor `proxy_a` / `proxy_b` latency and trigger live A→B failover simulations.
- **Clickable Job Inspector & Provenance:** Inspect accepted records, quarantined validation errors, execution logs, raw HTML captures, and SHA-256 digests (`(job_id, raw_evidence_id, config_hash)`), plus CSV/JSON exports.
- **Recurring Crawl Schedules:** Celery Beat (`60s` tick) with keyword override, proxy route, max items cap, relative countdowns, `Run Now`, and direct `Inspect Last Job` jump.

### 3. In-App & External AI Agent (`HTTP-Only MCP 2.x`)
- **AI Agent Drawer + Command Palette (`⌘K` / `Ctrl+K`):** Conversational Cantonese/English assistant executing scoped MCP tools with visible tool-call inspection cards.
- **Strict Isolation (`NFR07`–`NFR08`):** External MCP agents (`backend/mcp_server/server.py`) hold zero direct database imports and inherit the exact caller RBAC (`company_id` vs `core` operator/admin).

---

## Engineering Invariants (`AGENTS.md`)

1. **Track A vs Track B Separation:** Public scraped leads and LLM insights (`Track A`) are strictly isolated from verified commercial quotes eligible for DP budget allocation (`Track B`).
2. **Deterministic Financial Math:** Budget optimization, CPM/CPC/ROAS/ROI, and 30-day payback math run purely in deterministic Python — never via LLM arithmetic.
3. **SHA-256 Capture Provenance:** Every accepted and quarantined record links back to `(job_id, raw_evidence_id, config_hash)` and its SHA-256 raw capture digest.
4. **No Fabricated Data or Gate Bypassing:** Missing metrics display strictly as `—`; login-walled or gated targets are reported transparently without bypassing auth or CAPTCHAs.

---

## Tech Stack (8-Container Docker Compose)

- **Frontend (`:3000`):** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons (`nginx` proxy in Docker)
- **Backend API (`:8000`):** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic (`0001`–`0008`), `Scrapling`
- **Workers & Broker:** Celery worker with embedded Beat (`-B`), Redis 7 (`:6379`)
- **Database:** PostgreSQL 16 (`:5432`)
- **Simulation & Routing Fixtures:** `proxy_a`, `proxy_b`, `benchmark_site` (`:8090`, internal NFR repeatability only; excluded from primary UI via `include_fixtures=false`)

---

## Quick Start (Windows 11 + Docker Desktop)

1. **Configure Environment:**
   Copy `.env.example` to `.env`. For live AI analysis (especially in Hong Kong), set `LLM_API_KEY` to a free OpenRouter key (`sk-or-...` — auto-detected with free-model fallback) or an OpenAI-compatible / Gemini key.
2. **Boot the Full 8-Container Stack:**
   ```powershell
   docker compose up -d --build
   ```
3. **Open the App:**
   Visit **http://localhost:3000** (`EN` by default; toggle `繁中` anytime from the header).
   - **Advertisers (`Harbourline`):** `planner_dining` / `planner123` · `planner_skincare` / `planner123`
   - **Operators & Admins (`Collection Core`):** `operator` / `operator123` · `admin` / `admin123`
4. **Run Full Verification Gate (Lint, Pytest & Property Invariants, Alembic Upgrade/Downgrade, Typecheck, Build):**
   ```powershell
   .\verify.ps1
   ```
5. **Run the Repeatable `NFR01` Worker Scaling Benchmark:**
   ```powershell
   backend\.venv\Scripts\python.exe scripts\benchmark_scaling.py --jobs 12
   ```
6. **Connect an External MCP Client:**
   See [`mcp_config.example.json`](./mcp_config.example.json) (`python -m mcp_server.server`).

---

## Repository Structure & Branching

- **`main`:** Clean `v4.0` production trunk (default branch on both fork and upstream).
- **`archive/v1-legacy`:** Preserved snapshot of legacy `v1` history for reference.
- Workflow specs & design docs: [`AGENTS.md`](./AGENTS.md), [`DESIGN.md`](./DESIGN.md), [`FEATURE_MAP.md`](./FEATURE_MAP.md), [`SPEC.md`](./SPEC.md).
