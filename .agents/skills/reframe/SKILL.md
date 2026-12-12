---
name: reframe
description: >-
  Elevate an ambiguous engineering or UX prompt by surfacing 8-12 precise
  domain/systems/UX terms and neighboring-field analogies before proposing a
  solution. Use when invoked via /reframe.
---

# Reframe the Problem

You can only ask for what you can name. Sharper vocabulary unlocks better architecture and UI.

## Steps
1. **Spot the vocabulary gap:** Identify what the user is trying to achieve (reliability, scraping resilience, UI feel, financial correctness, observability, etc.).
2. **Surface 8–10 high-leverage terms** tailored to the task—for example:
   - *UI feel:* `optimistic UI`, `progressive disclosure`, `information scent`, `graceful degradation`, `perceived latency`, `tabular-nums`, `coyote time`.
   - *Systems reliability:* `idempotency key`, `fencing token`, `lease expiry`, `backpressure`, `circuit breaker`, `canonical entity upsert`, `staleness TTL`.
   - *Verification:* `property-based fuzzing`, `vacuously true`, `fault injection`, `seam test`.
3. **Borrow 2 analogies** from adjacent fields (explicitly noting where each analogy breaks down).
4. **Rewrite the sharpened prompt** in 3–5 concrete sentences with a falsifiable done check, and confirm before coding.
