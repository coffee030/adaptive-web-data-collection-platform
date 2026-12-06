# SPEC.md — Adaptive Scalable and Observable Web Data Collection Platform (`v2.2`)

## Problem Statement
1. **Paying advertisers (Hong Kong SMBs & brands)** want a clean, professional SaaS dashboard—not a scraper console. Starting from a Google Trends–style search across all 26+ industry categories and multi-platform choices, they want to pick one or multiple KOLs interactively, immediately see animated budget, reach, clicks, ROAS, and 30-day payback curves, inspect KOL deep-dive drawers (evidence, brand safety, AI rationale, actual quote entry), save & compare campaign plans, record post-campaign actuals vs predicted ROI, and export executive PDF/HTML & CSV reports—with **zero machine jargon** on primary screens.
2. **Collection operators & FYP evaluators** need an observable, dark-accented real-time telemetry console underneath: animated 5-stage scraping pipeline (`Redis Queue -> Proxy A/B -> Scrapling -> Validator/Quarantine -> SHA-256`), interactive charts, dark live execution log terminal, worker scaling / NFR01 benchmark visualization, proxy health controls, and an interactive **MCP Agent Tool Preview** proving scoped HTTP-only access without direct database coupling.
3. **External AI agents** consume the platform exclusively through 12 scoped MCP 2.x tools over authenticated HTTP.

## Solution (`v2.2` Complete Final Product)

### 1. Harbourline (Advertiser SaaS Dashboard — Linear / Stripe Inspired)
- **Fixed Left Sidebar Navigation:** `Discovery & Plan Builder`, `Saved Plans & ROI Tracking`, `Executive Report`.
- **Zero Machine Jargon:** Never surface `Track A/B`, `LLM_API_KEY`, `.env`, or raw UUIDs in primary advertiser screens. Subtle `Audit Details` popover reveals provenance metadata on demand.
- **Google Trends–Style Full Search:**
  - All **26+ Google Trends categories** (searchable dropdown with Cantonese/English labels & HK CPM benchmarks).
  - **Multi-platform selector** (`YouTube`, `Instagram`, `Threads`, `Xiaohongshu`, `HK Media`) using real public scraping (YouTube HK + HK Media RSS + cross-platform public mentions) and transparent cross-platform budget strategy labeling for login-gated platforms.
  - Budget (HK$), Campaign Goal (`Brand Awareness`, `Conversions`, `Store Visits`), and Language (`Cantonese` / `English`).
- **Interactive Single-KOL vs Multi-KOL Plan Builder:**
  - Every KOL card supports `+ Add to Plan / ✓ Selected` plus a `✨ Auto-Pick Best Mix` DP optimizer button.
  - Selecting/deselecting KOLs calls `POST /api/harbourline/simulate-plan` (pure deterministic Python) to recalculate spend, remaining budget bar, reach, clicks, conversions, ROAS, ROI, Conservative/Base/Optimistic Payback Days, and a **30-day cumulative payback curve** (`recharts` `AreaChart` with break-even reference line).
- **KOL Deep-Dive Slide-Over Drawer (`framer-motion`):**
  - Audience & engagement metrics, recent scraped content links, brand-safety risk rating, live Gemini 2.5 Flash Cantonese commercial rationale & cooperation angle, and 1-click **Enter Actual Quote** (upgrades estimate to verified firm quote in DB and recalculates deterministically).
- **Saved Campaign Plans & Post-Campaign ROI Tracking (`MKT-10`):**
  - `campaign_plans` table (Alembic `0006_v22_campaign_plans`, strictly isolated by `company_id`).
  - Save current KOL mix as a named plan, compare any 2 saved plans side-by-side, and log actual post-campaign spend/clicks/conversions/revenue to visualize **Predicted vs Actual ROI** variance.
- **Exports:** 1-click Printable PDF/HTML Executive Proposal + CSV export for any active or saved plan.

### 2. Collection Core (Operator / Admin Dark-Accented Telemetry Console)
- Hidden from advertiser accounts (`403` enforced).
- **Animated 5-Stage Pipeline:** `Redis Queue -> Proxy A/B -> Scrapling -> Validator / Quarantine -> SHA-256 Storage` with live stage status and counts.
- **Interactive Telemetry Charts (`recharts`):** Job throughput & success bar chart, Accepted vs Quarantined donut chart, and NFR01 multi-worker horizontal scaling chart (1x / 2x / 4x measured benchmarks).
- **Dark Live Event Terminal:** Streaming `execution_events` feed with stage badges and latency timings.
- **MCP Agent Interactive Preview Tab:** Lists all 12 scoped MCP tools, role permissions, HTTP endpoint mapping, and allows running safe live preview calls through the authenticated API.
- Retains full Slice 1–3 engineering capabilities (Source/Profile management, Live Scrapling preview, Quarantine inspector, Proxy A/B health & failover).

### 3. Invariants Preserved
- **Strict Company Isolation:** All `campaign_plans`, `commercial_evidence`, and `research_runs` scoped by `company_id`.
- **Deterministic Financial Math:** Zero LLM arithmetic; all DP optimization, ROAS/ROI, and 30-day payback curves are pure deterministic Python.
- **Honest Provenance & AI:** Every scraped record links `(job_id, raw_evidence_id, config_hash)` + SHA-256 digest. Real Gemini 2.5 Flash runs via `.env` (`x-goog-api-key` header, redacted on errors).
- **HTTP-Only MCP:** Zero DB imports in `backend/mcp_server/`.
