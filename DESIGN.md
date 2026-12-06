# DESIGN.md

## Visual Direction (`v2.2`)
Two distinct, purpose-built visual modes unified by crisp typography, `tabular-nums`, and tactile `framer-motion` micro-interactions:
1. **Harbourline (Advertiser Workspace — Clean Modern SaaS):** Inspired by Linear, Stripe, and Vercel. Bright light canvas (`#F8FAFC` / `#FAFAFA`), crisp white cards (`#FFFFFF`) with `1px solid #E4E4E7` hairlines, subtle elevation, fixed left sidebar (`240px`), cobalt/indigo accents (`#2563EB`), interactive `recharts` visualizations, and smooth `framer-motion` slide-over drawers. **Zero machine jargon** on primary advertiser views.
2. **Collection Core (Operator Workspace — Dark-Accented Telemetry Console):** High-contrast operational aesthetic with deep slate/zinc telemetry panels (`#0B1120` / `#0F172A`), animated 5-stage pipeline flow with emerald/cyan live pulses, dark monospace live event terminal, and `recharts` operational metrics (Throughput, Quarantine Donut, NFR01 Scaling Benchmark).

## Color System
- **Harbourline Light Canvas:** `#F8FAFC` background, `#FFFFFF` surface, `#E2E8F0` hairline border, `#0F172A` primary text, `#64748B` muted text, `#2563EB` primary accent, `#059669` positive ROI/break-even, `#D97706` estimate/caution, `#E11D48` risk/over-budget.
- **Collection Core Telemetry Panels:** `#0B1120` panel canvas, `#111827` surface, `#1E293B` border, `#F8FAFC` text, `#10B981` healthy/accepted, `#38BDF8` active pipeline stage, `#F59E0B` quarantined/warning, `#F43F5E` error/offline.

## Typography & Data Display
- **UI Sans:** `Inter`, system-ui, sans-serif (`tracking-tight` on headings, clear 12px/14px/16px/24px scale).
- **Monospace:** `JetBrains Mono`, ui-monospace (Collection Core terminal logs, SHA-256 digests, CSS selectors, MCP tool signatures).
- **Numbers:** Always apply `tabular-nums` (`font-variant-numeric: tabular-nums`) for HK$ budgets, views, CTR/CVR, ROAS, payback days, and latency.

## Interaction & Animation Standards (`.agents/skills/emil-design-eng/SKILL.md`)
- Use `framer-motion` for snappy, physics-grounded transitions (`180–240ms`, `ease-out`): card selection states, animated budget utilization progress bar, KOL Deep-Dive Slide-Over Drawer, and tab/panel transitions.
- Use `recharts` (`ResponsiveContainer`, custom clean tooltips) for the 30-day Cumulative Payback Curve, Predicted vs Actual ROI comparison, Pipeline Throughput, Quarantine Donut, and NFR01 Worker Scaling charts.
- **Advertiser-Friendly Badges:** Display `Verified Quote` vs `Market Estimate` cleanly without exposing internal `Track A/B` jargon to advertisers; preserve full provenance inside a subtle `Audit Details` popover.
- **Explicit Missing Data:** Always render unavailable numbers as `—` (never fake `0`).
