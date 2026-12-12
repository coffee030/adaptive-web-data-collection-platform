---
name: correct
description: >-
  Escalate a recurring bug, regression, or workflow mistake into the highest
  deterministic guardrail (types, constraints, lints, or property tests) instead
  of adding comments or prose rules. Use when invoked via /correct or after a
  mistake happens twice.
---

# Correct at the Highest Layer

Prose rules get ignored; deterministic checks fail loudly forever.

## Escalation Ladder (Pick Highest Possible)
1. **Architecture & Types:** Make the invalid state unrepresentable in Pydantic schemas, TypeScript types, or PostgreSQL constraints (`CheckConstraint`, `ForeignKey`, enum/literal).
2. **Static Analysis:** Add or tighten a Ruff / ESLint / TypeScript rule whose error message names the exact replacement function or file.
3. **Property & Regression Tests:** Add a targeted test (or a seeded fuzz invariant in `backend/tests/test_invariants_property.py`) named after the exact bug class so it fails before any commit.
4. **Prose (Last Resort Only):** Keep a single concise line in `AGENTS.md` only if layers 1–3 truly cannot express the rule.

## Output
- Implement the guardrail directly, run `.\verify.ps1`, and remove any redundant prose/comments the new guardrail replaces.
