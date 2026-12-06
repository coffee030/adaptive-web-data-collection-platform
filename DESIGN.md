# DESIGN.md

## Visual Direction (`v4.0`)
Two distinct, purpose-built visual workspaces inspired by Refero studio aesthetics, unified by `Instrument Serif`, `Inter`, `JetBrains Mono`, `tabular-nums`, and tactile `framer-motion` micro-interactions:

1. **Harbourline (Editorial Studio + Bento Craft):**
   - Warm alabaster paper canvas (`#FAF9F5`) with translucent top floating pill navigation (no standard left SaaS sidebar).
   - Display serif headings (`Instrument Serif`, `.font-editorial`) paired with asymmetric crisp white Bento cards (`#FFFFFF`, `border-radius: 24px`, `1px solid #E7E5E0`, subtle warm drop shadows).
   - **Money-First Creator Gallery:** Spots **Est. Spend vs Est. Revenue / Net Profit (HK$)** directly on each creator card, alongside verified cross-platform links (`YouTube`, `Instagram`, `Threads`, `X`), tier badges (`Nano`/`Micro`/`Mid`/`Macro`), and AI fit score.
   - **Zero Unsolicited Clutter:** No uppercase eyebrow prefixes, no defensive prose boxes; provenance details live unobtrusively behind a subtle toggle pill.

2. **Collection Core (Apple Light Ceramic Bento Craft):**
   - Smooth `#F5F5F7` Apple ceramic canvas with frosted glass Bento tiles (`rounded-[28px]`, `backdrop-blur-xl`, subtle borders) and high-contrast `#111113` obsidian primary pills.
   - **Hero Active Scrape Launcher (`lg:col-span-7`):** Keyword discovery + custom public URL CSS scraper with custom extra fields, depth, proxy routing, and auto-AI enrichment.
   - **Operational Bento Stack (`lg:col-span-5`):** Tactile segmented Worker Concurrency control (`1x–8x` with inline spinners), Proxy Pool + 1-click A→B failover simulator, AI batch queue, and enriched **Recurring Crawl Schedules** (`Inspect Last Job` direct jump).
   - **Zero Fixtures in Primary UI:** Fixture sources and benchmark jobs are hidden by default (`include_fixtures=false`).

## Bilingual i18n & AI Agent Identity
- **English Default + Traditional Chinese (`繁中`) Toggle:** Persisted via `LocaleProvider` (`localStorage["platform_locale"]`), accessible directly from the top bar and Sign-In screen.
- **Scoped AI Agent:** Consistently named `AI Agent` across header, command palette (`⌘K`/`Ctrl+K`), and slide-over agent drawer, displaying live MCP tool-call cards without raw DB access.

## Motion & Toast Feedback (`.agents/skills/emil-design-eng/SKILL.md`)
- Floating bottom-right `framer-motion` toast notifications (`ToastProvider`) confirm every async mutation (worker scaling, prompt save, proxy failover, schedule creation/trigger, shortlist edits, plan saves).
- All async controls show inline `Loader2` spinners and subtle tactile press scaling (`active:scale-[0.98]`).
- Missing metrics render strictly as `—` (never fabricated `0`).
