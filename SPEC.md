# SPEC.md — Adaptive Scalable and Observable Web Data Collection Platform (`v2.1`)

## Problem Statement
1. **Paying advertisers (Hong Kong SMBs & brands)** do not want to enter URLs, CSS selectors, or manage scrapers. They want a Google Trends–style starting point: pick a sector, enter a product/keyword, set a budget and goal, and receive a clear, defensible marketing decision report telling them **which KOLs to pick and why, which social media platform to advertise on, how to split budget, expected clicks/conversions/ROAS/ROI, and how long it takes to break even (Payback Period)**.
2. **Collection operators & FYP evaluators** still require a real, observable, scalable scraping core underneath: `Scrapling` extraction, replicated Celery workers (1/2/4 scaling), SHA-256 raw capture provenance, validation/quarantine, and authorised proxy failover—completely hidden from ordinary advertisers.
3. **External AI agents** need scoped MCP tools to run the exact same advertiser intelligence workflow or inspect Collection Core provenance without direct database access.

## Solution
A clean, two-role local-first platform running via **Docker Compose** (Windows 11 / WSL 2, 8 GB RAM target) + **MCP 2.x Server**:

### 1. Harbourline (Advertiser Workspace — Zero Technical Jargon)
- **Google Trends–Style Search Entry:** Sector selector (`Dining`, `Skincare`, `Tech`, `Fashion`, `Fitness`, `Travel`), Product/Keyword input, Budget (HK$), Campaign Goal (`Brand Awareness`, `Conversions`, `Store Visits`), and Market/Language (`Hong Kong · Cantonese / English`). Zero URLs or scraper controls ever shown.
- **Automatic Background Live Scraping (5–12s + Short-Term Cache):** Submitting a search automatically triggers a governed Collection Core Celery job using `Scrapling` to scrape **real YouTube public search results** (channels, video titles, view counts, publish recency, URLs) + **real public Hong Kong editorial/news RSS/HTML feeds** for that keyword, showing a clean 4-step business progress bar (`1. Discovering KOLs -> 2. Collecting Public Data -> 3. AI Insight Analysis -> 4. Computing Budget & Payback`). Identical queries within the cache window return instantaneously.
- **Comprehensive Paid-Grade Decision Report:**
  1. **Executive KPI Strip:** Top recommended platform, optimal spend (HK$), expected impressions/clicks/conversions, projected ROAS & Contribution ROI, and **Estimated Payback Period (Days / Weeks to Break Even)**.
  2. **Sector Trend & Topic Heat:** Recent publication momentum, recurring Cantonese/HK themes, and winning content angles derived from the scraped cohort.
  3. **Platform Strategy Matrix (YouTube vs Instagram vs Threads/Xiaohongshu):** Comparative CPM, CTR, conversion efficiency, and suitability score tailored to sector, goal, and budget.
  4. **Top KOL Recommendations:** Real scraped observations (`Observed · Track A`), AI rationale (`AI Insight`: why pick, suggested content format/hook, brand-safety/risk flags — or honest `AI Unconfigured` banner when `LLM_API_KEY` is not set in `.env`), and transparent pricing:
     - **Dual-Track Pricing:** KOLs with authorised partner quotes display `Verified Firm Quote (Track B)`. Newly scraped KOLs without a firm quote automatically receive a transparent HK market CPM estimate badged `Market Estimate` so every keyword immediately produces a full budget, ROI, and payback plan—and advertisers can click **"Enter Actual Quote"** on any KOL card to upgrade it into Track B.
  5. **Deterministic Full & Test Budget Plans:** Pure Python 0/1 Knapsack DP optimizer (zero LLM math) cleanly distinguishing `Verified Track B` vs `Market Estimate` allocations.
  6. **Sensitivity Scenarios (Conservative / Base / Optimistic) & Payback Curve:** Interactive sliders for CTR, CVR, Value/Conversion, and Margin recalculating clicks, conversions, revenue, ROAS, Contribution ROI, and **Payback Days** deterministically.
  7. **Phased Launch Timeline (Weeks 1–4: Test -> Measure -> Scale)** & **1-Click Executive Proposal Export** (clean printable HTML + reproducible JSON) with a subtle **Evidence Provenance ID** footer for supervisor auditability.

### 2. Collection Core (Operator / Admin Workspace — Technical Grading Engine)
- Hidden from advertiser accounts (`403` enforced). Accessible to `operator` / `admin` accounts.
- Retains full Slice 1–3 engineering capabilities: approved sources & profile versioning, live Scrapling preview, replicated Celery workers (`NFR01` 1/2/4 scaling), raw HTML capture storage with SHA-256 provenance (`FR15`), Quarantine with field-level errors (`FR10`), authorised Proxy A/B health & failover (`FR08`), CSV/JSON export, and `benchmark_site` controlled NFR fixture.

### 3. First-Class MCP Server (`backend/mcp_server/server.py`)
- Strict HTTP-only client (zero direct DB imports, enforced by AST guardrail test).
- Exposes `harbourline_analyze_campaign` (end-to-end Google Trends–style search + decision report) alongside existing Harbourline and Collection Core scoped tools.

## Implementation Plan (v2.1 Upgrade on Top of Existing Slices 1–5)
- **Upgrade A (Backend Live Keyword Scraper + Decision Engine):**
  - `backend/app/core/live_discovery.py`: Real `Scrapling` scraper for public YouTube search pages (`ytInitialData` JSON inside public HTML — zero API key, zero login) + real public HK RSS/editorial feeds (e.g. HK01 / Google News HK RSS), storing real `RawEvidence` (HTML + SHA-256) and `AcceptedRecord` rows linked to a real `CollectionJob`.
  - `backend/app/harbourline/advisor.py`: Full deterministic Decision Report builder (Executive KPIs, Sector Trend Heat, Platform Strategy Matrix, Dual-Track KOL ranking + HK CPM Market Estimate + Track B override, DP Full/Test allocation, Conservative/Base/Optimistic Sensitivity + Payback Period days/weeks, Week 1–4 Phased Timeline, and printable HTML/JSON export).
  - New Harbourline endpoints: `POST /api/harbourline/analyze` (triggers/caches real scrape + builds full report), `GET /api/harbourline/analyze/{run_id}` (polls progress / fetches report), `POST /api/harbourline/analyze/{run_id}/quote` (upgrades a KOL from Market Estimate to Track B Firm Quote and recomputes), `GET /api/harbourline/analyze/{run_id}/export?format=html|json`.
- **Upgrade B (Harbourline Advertiser UI Redesign):**
  - Replace the admin-like Harbourline tabs with the **Google Trends–style Search Hero** + **4-Step Live Progress Bar** + **Full Executive Decision Report Dashboard** (KPI strip, Platform Matrix, KOL Recommendation Cards with 1-click Quote Upgrade, Sensitivity & Payback Calculator, Week 1–4 Timeline, Printable Report Export, and subtle Evidence Provenance ID footer).
- **Upgrade C (MCP + Tests + Live Docker E2E Verification):**
  - Add `harbourline_analyze_campaign` MCP tool, comprehensive pytest coverage (including real YouTube HTML parser & payback math tests), independent Code Reviewer audit, and live Chromium E2E verification on `http://localhost:3000`.

## Out of Scope
- Direct ad purchasing / live payment execution on social platforms.
- Bypassing logins, paywalls, or CAPTCHAs.
- Fake/heuristic text pretending to be LLM AI output when `LLM_API_KEY` is unconfigured.
