# AGENTS.md

Irreducible engineering judgments for this repo (`.\verify.ps1` runs ruff, pytest + guardrails, alembic, tsc, vite build):

1. **Track A vs Track B:** Never feed public scraped leads or LLM insights into commercial budget allocation or `optimize_budget_dp` (`Track B` requires verified linkage, `quote_type == "firm"`, positive quote, non-expired/unwithdrawn).
2. **Deterministic Math:** Keep budget optimization, ROI/ROAS, and payback in pure deterministic Python (`optimizer.py`).
3. **Auth & Provenance:** Scope advertiser endpoints by `user.company_id` (`403`/`404` on cross-company), keep `backend/mcp_server/` HTTP-only, and link scraped records to SHA-256 provenance.
4. **Honest Gaps:** Render missing metrics as `—`; never bypass login walls or CAPTCHAs. Cite exact command/inputs for any reported number.
