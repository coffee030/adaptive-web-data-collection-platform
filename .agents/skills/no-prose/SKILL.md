---
name: no-prose
description: >-
  Audit markdown docs, skills, and comments to delete duplicate, stale, or
  mechanically-enforceable prose so AGENTS.md stays lean and high-signal. Use
  when invoked via /no-prose or during periodic repo gardening.
---

# No Prose Audit

Every stale or redundant sentence in repo markdown competes with real code for context.

## Steps
1. **Inventory:** List all `.md` files (excluding `node_modules/`, `.venv/`, `dist/`) with byte sizes.
2. **Classify every claim** into one of three buckets:
   - **Duplicates code/types/schemas:** Delete it—code is the source of truth.
   - **Mechanically enforceable:** Move it into a Ruff/TS check, DB constraint, or `pytest` test, then delete the prose.
   - **Irreducible judgment/architecture:** Keep, tightened to 1–2 crisp lines.
3. **Prune & verify:** Delete stale branch/version notes (`v1`/`v2`/old counts), ensure no new unnecessary `.md` files were created, and run `.\verify.ps1`.
