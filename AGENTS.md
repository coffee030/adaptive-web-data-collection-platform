# AGENTS.md

## Project Identity
**Adaptive Scalable and Observable Web Data Collection Platform** (Collection Core + Harbourline + MCP).
Clean `v2` rebuild. Never port legacy code from `main` or `codex/*` branches.

## Three-Layer Stack
1. **Workflow Layer:** Poteto Pyramid (Architecture -> Static Analysis -> Empirical Verification) + `.agents/skills/` (`to-spec`, `implement-spec`, `tdd`, `code-review`).
2. **Frontend Layer:** React, TypeScript, Tailwind CSS, `shadcn/ui`, `21st.dev`, `DESIGN.md`, `.agents/skills/emil-design-eng`.
3. **Runtime Layer:** Python, FastAPI, PostgreSQL (SQLAlchemy + Alembic), Redis, Celery, `Scrapling`, LLM AI Analysis Layer (provider-agnostic via `.env`), MCP Server, Docker Compose (Windows 11 / WSL 2, 8 GB RAM target).

## Non-Negotiable FYP Invariants
- **Track A vs Track B:** Public scraped leads (`Track A`) and LLM-generated `ai_insights` are strictly separated from commercial budget eligibility (`Track B`: verified linkage, comparable metrics, valid quotes).
- **Deterministic Math:** Budget allocation (DP optimizer) and ROAS/ROI scenario math must be pure deterministic Python. Never use an LLM for financial calculations.
- **Capture Provenance:** Every accepted or quarantined scraped record must reference its `(job_id, raw_evidence_id, config_hash)` and SHA-256 raw capture digest.
- **Scoped Access & MCP:** Company data is strictly isolated by `company_id`. External agents access the platform exclusively through scoped MCP tools, never direct DB access.
- **Real Product, Real Data:** Never fabricate fake results to fake a passing flow. Clearly label fixtures/benchmarks used solely for NFR repeatability.

## Engineering Rules (Poteto Principles)
- **No Unstructured Clutter:** Do not add obvious comments or redundant docstrings. Make intent clear through naming, types, and schemas.
- **Encode Mistakes as Guardrails:** When a bug or mistake recurs, add a linter rule, type/DB constraint, or regression test—never just a comment or prose rule.
- **Fix Root Causes:** Never ship bandaid workarounds that future agents will copy.
- **Prove Empirically:** A task is never complete on build/typecheck alone. Run the real service/worker/UI and verify observable behavior against `FEATURE_MAP.md`.
- **Independent Verification:** Separate coding from verification. After implementing a slice, run an independent reviewer/tester (fresh context) + live browser check before declaring done.
- **Periodic Gardening:** Every 1–2 slices, prune dead code, tighten types/lints, and keep the repo deterministic, verifiable, and token-efficient.
