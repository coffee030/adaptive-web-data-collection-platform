---
name: unslop
description: >-
  Remove AI-sounding filler, vague superlatives, decorative clutter, and
  unverified metric claims from documentation, PR descriptions, reports, and
  UI copy. Use when invoked via /unslop.
---

# Unslop

Rewrite target text so it reads like a direct, empirical engineer wrote it.

## Strip These Tells
- **Filler vocabulary:** *delve, crucial, landscape, pivotal, underscore, leverage, seamless, robust, comprehensive, elevate, game-changer*.
- **Formulaic phrasing:** *"not just X, but Y"*, forced rule-of-three lists, hollow openers (*"Great question!"*, *"In today's fast-paced..."*), trailing `"-ing"` summary clauses, and excessive em dashes (`—`) used as rhetorical pauses.
- **Unverified numbers:** Any claim of speedup, accuracy, or ROI without stating the exact command, inputs, and sample scope that measured it (**Explain the Number**).
- **UI/Report clutter:** Decorative emojis or generic marketing hype inside product screens (`AGENTS.md` requires `—` for missing metrics and forbids fabricated numbers).

## Output
- Return the cleaned text directly (or edit the specified files) and keep every surviving claim strictly grounded in observed facts.
