# SPEC.md — Adaptive Scalable and Observable Web Data Collection Platform (`v2`)

## Problem Statement
1. **Collection operators** struggle to maintain repeatable web scraping across changing sites: ad-hoc scripts lose extraction provenance, break silently on layout changes, fail to handle rate limits or worker crashes, and lack observability.
2. **Hong Kong campaign planners / advertisers** cannot turn raw scraped web content into defensible creator sponsorship decisions: public posts lack structured AI insights (audience fit, Cantonese tone, topic relevance, risks) and are easily mixed up with unverified commercial pricing or incompatible metrics.
3. **External AI agents** have no safe, company-scoped interface to discover creators, inspect AI-analyzed insights, or trigger governed data collection.

## Solution
A clean, two-workspace local-first web platform running via **Docker Compose** (Windows 11 / WSL 2, 8 GB RAM target) plus a **first-class MCP Server**:
- **Collection Core (Engineer Workspace):** Visual source setup & selector preview, versioned extraction profiles, Redis + Celery replicated workers using `Scrapling`, raw HTML/response capture storage with SHA-256 provenance, validation & quarantine with explicit error reasons, authorised proxy health/failover, worker crash recovery, and CSV/JSON/REST export.
- **AI Analysis Layer (Enrichment Pipeline):** Provider-agnostic LLM pipeline (defaulting to free-tier Gemini API via `.env`, swappable to OpenAI/OpenRouter) that turns accepted scraped content (`Track A`) into structured, citation-linked `ai_insights` (topic tags, Cantonese/HK audience fit, content summary, brand suitability, flags) without ever touching financial math.
- **Harbourline (Advertiser Workspace):** Intuitive SaaS interface where a company planner submits a natural-language campaign brief, confirms parsed criteria, explores real scraped + AI-analyzed creator insights, triggers at most one governed Hybrid Collection Core job when a discovery gap exists, imports/reviews authorised commercial evidence (`Track B`: audience, performance, firm quotes), runs a deterministic DP budget optimizer + ROAS/ROI scenario calculator, and exports reproducible campaign reports.
- **MCP Server:** Exposes company-scoped tools over stdio/HTTP so external AI agents (Claude Desktop, Cursor, OpenCode, etc.) can search creators, inspect AI insights & raw provenance, compare candidates, and trigger or monitor authorised research/collection runs.

## User Stories

### Collection Core (Operator & Admin)
1. As a collection operator, I want to log in with role-based access separate from marketing company accounts, so that operational controls stay isolated (`FR01`).
2. As a collection operator, I want to register an approved source, preview a live page, configure CSS/Scrapling selectors and pagination visually, and inspect sample output before saving, so that I can set up sources without writing Python (`FR02`, `NFR05`).
3. As a collection operator, I want every saved profile to be versioned with an immutable `config_hash`, so that historical jobs always retain the exact rules used (`FR03`).
4. As a collection operator, I want to start, schedule, pause, resume, and cancel collection jobs with durable state that survives restarts, so that I have reliable execution control (`FR04`).
5. As a collection operator, I want workers to discover pages within configured origin, depth, and page limits using `Scrapling` (static HTTP and bounded JS rendering when enabled), so that crawls stay bounded and accurate (`FR05`, `FR06`).
6. As a collection operator, I want shared per-origin rate limits, robots.txt handling, timeouts, and exponential backoff on 429/5xx errors, so that concurrent workers do not hammer target origins (`FR07`).
7. As an administrator, I want to register authorised proxy endpoints, view their health and latency, and automatically fail over when an active proxy becomes unavailable, so that collection stays resilient (`FR08`).
8. As a collection operator, I want extracted fields validated and normalised into consistent types, duplicates handled cleanly, and invalid items sent to Quarantine with exact field-level error reasons, so that downstream data stays trustworthy (`FR09`, `FR10`, `NFR02`, `NFR03`).
9. As an administrator, I want to scale Celery workers (1, 2, and 4 replicas) on a shared Redis queue and measure throughput speedup, so that collection scales horizontally (`FR11`, `NFR01`).
10. As a collection operator, I want a live monitoring view showing worker heartbeats, queue depth, job progress, retries, latency, and quarantine counts within 3 seconds of state commit, so that I can supervise runs in real time (`FR12`, `NFR06`).
11. As an administrator, I want a crashed worker's lease to expire and its eligible job to be reassigned without losing completed records or accepting stale worker commits, so that failures never corrupt output (`FR13`, `NFR04`).
12. As a collection operator, I want to search accepted records, export CSV/JSON or query via REST, and trace any record to its original URL, capture timestamp, profile version, worker attempt, and SHA-256 raw capture bytes, so that every value is auditable (`FR14`, `FR15`).

### AI Analysis Layer
13. As a campaign planner, I want newly accepted scraped publications to be automatically analyzed by an LLM into structured insights (topics, HK/Cantonese relevance, creator style, summary, risks) linked to the original capture, so that raw scraped text becomes actionable marketing intelligence.
14. As an administrator, I want the AI provider, model, and API key configurable via `.env` (defaulting to free-tier Gemini API, swappable to OpenAI-compatible endpoints), so that the team has zero vendor lock-in and $0 demo cost.

### Harbourline (Campaign Planner & Partner Intake)
15. As a campaign planner, I want a clean, jargon-free Marketing workspace isolated to my `company_id`, so that I can plan campaigns without touching scraping selectors or workers (`MKT-01`, `NFR08`).
16. As a campaign planner, I want to enter a natural-language campaign brief (product, objective, HK market, audience, language, platform, deliverable, date window, budget) and confirm the parsed constraints before execution, so that research reflects my exact intent (`MKT-02`).
17. As a campaign planner, I want to run Standard, Local Agent, or Hybrid Research, where Hybrid can ask my explicit consent to trigger at most one bounded Collection Core job to fill a discovery gap, so that fresh leads can be gathered safely (`MKT-03`).
18. As a campaign planner, I want to search, filter, sort, and compare creators with clearly separated `Observed (Track A)`, `AI Insight`, and `Commercial (Track B)` badges, with missing values shown explicitly as `—`, so that I never confuse scraped leads or AI inferences with verified quotes (`MKT-04`, `MKT-05`, `MKT-06`, `NFR11`).
19. As a designated evidence operator, I want to import or withdraw authorised Track B commercial datasets (audience demographics, comparable performance, firm quotes with expiry dates) via JSON/CSV intake, so that paid allocations rely strictly on valid commercial evidence (`MKT-08`, `NFR09`).
20. As a campaign planner, I want a deterministic DP budget optimizer (Full & Test budget plans) and reproducible ROAS/ROI scenario calculator that excludes ineligible/unpriced creators while keeping them as research leads, so that spend recommendations are mathematically defensible (`MKT-07`, `MKT-08`, `MKT-09`).
21. As a campaign planner, I want all campaigns, briefs, shortlists, research runs, and actual performance periods persisted under my company account and exportable as structured reports, so that I can reopen and audit past decisions (`MKT-10`, `MKT-11`, `MKT-12`).

### External Agents (MCP)
22. As an authorised external AI agent (via MCP), I want scoped tools to search creators, read AI insights with capture provenance, compare candidates, inspect campaign plans/evidence gaps, and trigger/monitor authorised research or collection jobs, so that external agents can operate the platform safely (`MKT-11`).

## Implementation Decisions
- **Monorepo Layout (`v2`):**
  - `backend/` — FastAPI app, SQLAlchemy 2.x models, Alembic migrations, Celery worker + dispatcher, `Scrapling` extraction engine, AI analysis pipeline, deterministic DP optimizer, MCP server (`mcp_server/`).
  - `frontend/` — React + TypeScript + Vite + Tailwind CSS + `shadcn/ui` (clean top-level switcher between **Harbourline** and **Collection Core**).
  - `benchmark_site/` — Lightweight local controlled website container used strictly for repeatable NFR01 (1/2/4 worker scaling), NFR02 (95% precision/recall ground truth), FR07 (rate limits/robots/429), and FR08 (proxy failover) verification.
  - `compose.yaml` — PostgreSQL 16, Redis 7, FastAPI API, Celery Worker (scalable via `--scale worker=N`), Nginx/React Frontend, 2 lightweight HTTP proxy containers (`proxy-a`, `proxy-b`) for FR08 failover demo, and `benchmark_site`.
- **Real Data Sources (Track A):**
  - Real public HK / Cantonese creator & dining/skincare sources (e.g., public YouTube channel RSS/metadata feeds + real public HK editorial/blog listings verified live during Slice 2) scraped via `Scrapling`, plus `benchmark_site` clearly labeled as the NFR evaluation target.
- **Database Integrity (PostgreSQL):**
  - Enforce `company_id` isolation via composite foreign keys.
  - Enforce provenance via composite foreign key `(job_id, raw_evidence_id)` on both `accepted_records` and `quarantined_records`.
  - Keep `ai_insights` in its own table referencing `accepted_records.id` and `model_version`, strictly separate from `commercial_evidence` (`Track B`).
  - Use explicit state machines for `collection_jobs` (`queued -> running -> completed | partial | failed | paused | cancelled`) with lease expiry (`lease_expires_at`) and `execution_attempt` fencing to reject stale worker commits.
- **LLM Provider Abstraction:**
  - Single adapter interface configured by `LLM_PROVIDER` (`gemini` default, or `openai_compatible`), `LLM_API_KEY`, and `LLM_MODEL` in `.env`, returning validated Pydantic schemas. When no API key is configured, return explicit `ai_status = "unconfigured"` rather than faking AI output.
- **Zero-Cost Public Access (Optional):**
  - Local Docker Compose is primary (`NFR07`). Optional free Cloudflare Tunnel (`cloudflared`) documented for ad-hoc public URL sharing.

## Testing Decisions
- **Testing Philosophy (Poteto + Matt Pocock TDD):**
  - Test external observable behavior at the highest realistic seam (FastAPI HTTP endpoints against real PostgreSQL/Redis, real Celery task execution, real `Scrapling` extraction, real MCP tool calls, and real Chromium Playwright journeys). Never rely on mocked-away internals to claim a feature works.
- **Static Guardrails:**
  - `ruff check` + `pyright` on `backend/`, `tsc --noEmit` + `eslint` on `frontend/`, Alembic upgrade/downgrade check.
- **Empirical Verification Per Slice:**
  - Every slice in `FEATURE_MAP.md` must pass automated tests + an independent Reviewer Subagent audit + live Browser Subagent verification before being marked done.

## Out of Scope
- Direct ad purchasing / live payment execution on YouTube, Instagram, or ad networks.
- Paid cloud hosting or paid third-party proxy subscriptions ($0 budget).
- Legacy code migration from `main` or `codex/*` branches.
- Bypassing private logins, paywalls, or CAPTCHAs on external platforms.
