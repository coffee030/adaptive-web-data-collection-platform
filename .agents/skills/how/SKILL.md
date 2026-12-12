---
name: how
description: >-
  Explain how a subsystem, endpoint flow, worker pipeline, or frontend workspace
  works at senior-engineer level using only directly verified files. Use when
  invoked via /how.
---

# How It Works

Produce an honest, code-grounded architectural walkthrough for the requested subsystem.

## Rules
- Read the actual implementation files before explaining anything—never fill gaps from memory or filenames alone.
- Link every cited file with clickable `[basename](file:///...)` paths.

## Output Structure
1. **Overview (2–3 sentences):** What this subsystem owns and its strict boundary.
2. **Flow / Mechanics:** Step-by-step trace from trigger/request → processing → persistence/response.
3. **Where Things Live:** Concise table of files, key symbols, and responsibilities.
4. **Known Gotchas & Invariants:** Security checks, Track A/B rules, caching/TTL limits, or missing features observed in the code.
