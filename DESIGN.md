# DESIGN.md

## Visual Direction
Clean, high-trust B2B SaaS & Data Operations interface inspired by Linear and Vercel.
Every screen must be understandable within 5 seconds—zero cryptic jargon, zero cluttered diagnostic walls on primary advertiser screens.

## Workspace Architecture
Top-level workspace switcher with two clear modes:
1. **Harbourline (Advertiser Workspace):** Campaign brief input, real scraped + AI-analyzed creator insight cards, evidence provenance drawer, side-by-side comparison, deterministic budget plan, and report export.
2. **Collection Core (Engineer Workspace):** Visual source setup & selector preview, live job & worker monitor, accepted vs. quarantined records table, raw capture inspector (HTML + SHA-256), proxy health/failover status, and worker scaling metrics.

## Color System (Light-First with Clean Dark Support)
- **Canvas:** `#FAFAFA` (light) / `#09090B` (dark)
- **Surface / Cards:** `#FFFFFF` (light) / `#111113` (dark) with `1px solid` hairline borders (`#E4E4E7` / `#27272A`)
- **Primary Text:** `#09090B` / `#FAFAFA`
- **Muted Text:** `#71717A` / `#A1A1AA`
- **Primary Accent (Harbourline):** Deep Slate / Cobalt (`#2563EB`)
- **Operational Accent (Collection Core):** Emerald (`#059669`) for healthy/accepted, Amber (`#D97706`) for quarantined/warning/AI-inferred, Rose (`#E11D48`) for failed/revoked

## Typography & Data Display
- **UI Sans:** `Inter`, system-ui, sans-serif (clean hierarchy, tight tracking on headings)
- **Monospace:** `JetBrains Mono`, ui-monospace (URLs, SHA-256 hashes, job IDs, CSS selectors, MCP tool calls)
- **Numbers:** Always use `tabular-nums` (`font-variant-numeric: tabular-nums`) for views, budgets (HK$), ROAS, latency, and throughput metrics.

## Component & Interaction Standards
- Use `shadcn/ui` primitives + Tailwind CSS (referencing `21st.dev` patterns where helpful).
- Follow `.agents/skills/emil-design-eng/SKILL.md` for tactile micro-interactions, snappy transitions (`150–200ms`, `ease-out`), zero layout shift, and clean loading/empty/error states.
- **Evidence Badges:** Clearly distinguish `Observed (Track A)`, `AI Insight`, and `Commercial (Track B)` with subtle, scannable pills—never visually blend them.
- **Explicit Missing Data:** Render missing metrics as `—` with a tooltip explaining why (never `0` when data is unavailable).
