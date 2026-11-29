# PR28C acquisition runbook

## Prepare an isolated environment

Use a dedicated database, Redis broker, evidence store, environment file and unused loopback API and PostgreSQL ports. Keep private approval records, deliveries and environment files outside the repository. Disable unrelated publishers, demo and optional model features for the pilot. For Compose, confirm the owned Windows Linux engine, `docker compose version`, and available resources. Configure `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` and `API_PORT`. The supported native equivalents are `DATABASE_URL`, `CELERY_BROKER_URL` and `EVIDENCE_ROOT`.

Run from the PR28C checkout. Set the private file and project name for the dedicated environment. Use `config --quiet` to validate the configuration without displaying resolved settings.

```powershell
$pilotFile = 'C:\private\pr28c.env'
$project = 'harbourline-pr28c'
docker compose --env-file $pilotFile -p $project config --quiet
docker compose --env-file $pilotFile -p $project up -d --wait postgres redis
docker compose --env-file $pilotFile -p $project run --build --rm --no-deps api python -m alembic upgrade head
docker compose --env-file $pilotFile -p $project up -d --wait api worker dispatcher
docker compose --env-file $pilotFile -p $project ps
```

Check `/api/v1/health`, which verifies API/database access. The Windows launcher has existing dispatcher and Celery checks. Its standard demo and pilot modes keep YouTube disabled. Use the isolated Compose commands or an equivalent owned native deployment for approved M1 research. Use an existing secure local channel to provision values. Keep `YOUTUBE_API_KEY` on the worker and the distinct `MARKETING_OPERATOR_TOKEN` on the API. Never display the key, token, a resolved environment or private provider results in shared diagnostics.

## Operator preflight

Use the operator bearer against the loopback API. Populate the shell's `MARKETING_OPERATOR_TOKEN` through the local secret mechanism. A company session or customer token cannot authorize this endpoint.

```powershell
$marketing = 'http://127.0.0.1:18080/api/v1/marketing'
$operator = @{ Authorization = "Bearer $env:MARKETING_OPERATOR_TOKEN" }
$preflight = "$marketing/operator/acquisition-readiness"
Invoke-RestMethod -Uri "${preflight}?operation=m1-discovery" -Headers $operator
```

Operation values are `m1-discovery`, `m1-refresh`, `core-collection`, `m2-intake` and `m2-refresh`. Supply the selected `company` for M2 or the approved `source` and `profile` UUIDs for Core. Core readiness checks the current source and profile approvals. The approved profile and actual job still constrain scope. M2 intake is synchronous. M2 refresh uses the dispatcher and requires its private inbox. M1 and Core require Redis and a responding worker. An unresponsive worker leaves credential presence unknown. A running dispatcher signals recent database polling via an expiring local broker marker. A busy worker can miss a control reply. Check existing local service health or wait for the active job before repeating preflight.

`research_disabled` means the connector or discovery switch is off. `source_approval_missing` means the requested operation lacks its reviewed opt-in. `credentials_missing` means a responding worker lacks a key. A present key leaves access unverified. The preflight reports an existing provider block, cooldown or exhausted **local** quota from the M1 store. It cannot measure upstream project quotas or confirm provider permissions. Once the operator has independently reviewed current project access for this exact operation, pass `provider_access_reviewed=true` to record that review in the diagnostic response. This flag performs no network validation and grants no acquisition rights. Readiness means local prerequisites for the selected operation are satisfied. If the provider responds with a block, stop and review before using the existing resume control.

## Route A · bounded M1 dining pilot

Record an approved YouTube Data API project, restriction on the key/environment, existing project quota, exact operation and query, allowed local viewers and processing, retention/deletion owner, and request/record limits. Compare actual project limits to local limits of 10 search calls and 250 standard units per Pacific day. The lower allowance applies. Google's default quota has separate search and standard buckets. Search, channel and video methods continue to fit the existing calls. Review the operation's scope and live terms before running. [Search](https://developers.google.com/youtube/data/reference/rest/v3/search/list) · [Channels](https://developers.google.com/youtube/data/reference/rest/v3/channels/list) · [Videos](https://developers.google.com/youtube/data/reference/rest/v3/videos/list) · [Quota](https://developers.google.com/youtube/data/determine_quota_cost) · [Developer policies](https://developers.google.com/youtube/terms/developer-policies) · [Derived metrics and storage](https://developers.google.com/youtube/terms/derived-metrics-policy)

Set `MARKETING_YOUTUBE_RESEARCH=1` for the API, dispatcher and worker only after approval. Enable `MARKETING_YOUTUBE_DISCOVERY=1` if discovery is approved. Set `MARKETING_YOUTUBE_APPROVED_OPERATIONS` to the approved subset of `discovery,refresh` on all three processes. Restart all three when settings change. Recheck readiness for each operation. For this first batch, apply the accepted two-search and two-watch bound independently of higher application ceilings.

1. Submit `POST /research/discoveries` with `{"query":"香港平民美食"}`. Retain the response in memory. Poll `GET /research/runs/{id}`, then `GET /research/discoveries/{id}`. Review leads in provider order. Use `香港茶餐廳探店` as the single additional query only if separately approved and the first results are insufficient.
2. After private relevance review, create at most two initial watches with `PUT /research/accounts/{channel_id}` and `{"refresh_hours":24}`. A new watch is due immediately. Poll its existing account and run endpoints for disposition, counters and truncation. The manual refresh endpoint reuses recent work for 15 minutes. Let the dispatcher perform the subsequent scheduled refresh. Record its origin and actual timing separately.
3. Stop for refusal, throttling, repeating transport errors or unreviewed scope. Keep a record-free receipt with revision and environment, UTC and Hong Kong timestamps, safe parameters/error codes, actual charges, permitted aggregate counts, present or unavailable field types, truncation, reviewer limits and cleanup disposition. Keep raw provider data inside M1 and any private review within the approved viewer scope. M1 data stays outside company search, M2, AI, MCP, commercial exports and Core capture.
4. Withdraw pilot watches through the existing DELETE endpoint. Disable discovery and research, clear the approval setting and run dispatcher maintenance to purge applicable data. Check the reads after withdrawal. Safely retire only the dedicated environment and its records, including approved test copies, according to the recorded retention plan. Keep only the approved redacted receipt.

The [accepted M1 probe procedure](../research/PR28A-Live-Probe-Results.md#run-the-first-bounded-m1-batch-after-approval) has sample calls and polling details. Preserve the 28-day snapshot and one-day lead ceilings and apply any stricter approved deletion deadline.

## Route B · independently approved Core source

Require written source-specific authorization for endpoints, requested fields, attribution, retention, audience and subsequent use. Confirm the source can tolerate Core's existing immutable raw evidence retention before any preview or collection. Public availability and robots directives are insufficient for commercial authorization. Register the Source, documented use, allowed origin/path and rate. Use existing Operations assisted suggestions when approved discovery can access the allowed sample. Validate the Profile and approve the specific report and config hash. Run a bounded ordinary Job. Verify accepted/quarantined/duplicate counts, Record and Evidence lineage and receipt before any approved publication. Use the existing Core scheduling and relevant publication service. If a future concrete approved source needs a new mapping or projection, establish that capability separately against its actual grant. The present candidate sources have no approval.

## Route C · reviewed partner delivery

Register the approved company in the existing pilot. Configure `MARKETING_PILOT_PASSWORD`, `MARKETING_CUSTOMER_TOKEN`, `MARKETING_OPERATOR_TOKEN` and `MARKETING_PARTNER_WORKSPACE` on the API as required by the existing pilot. Apply the selected company/version pair on the API, worker and dispatcher using `MARKETING_COMMERCIAL_POLICIES` (comma-separated `company-id=dining-v1` entries without internal spaces). Available strict versions are `dining-v1`, `skincare-v1` and `commercial-v1`. The environment is a process agreement check. It cannot write the assignment. Keep the approved company, selected policy, change rationale, authorizer, date and recovery procedure in the private operations record.

Inspect the durable policy using operator `GET /companies/registry/{company_id}/commercial-policy`. Submit `PUT` on that route with `{"expected":null,"policy":"dining-v1"}` for a first binding, `"review-required"` as the expected state for a flagged 0035 company, or the current named version for an explicitly authorized policy change. A repeated request for the same policy is idempotent. Requests targeting legacy/null policy are invalid. If settings disagree, keep commercial operations paused. Restore the approved company/version in all three processes, restart them and recheck preflight. For an authorized policy change, plan this coordinated cutover and start a new run under the new policy. Older receipts keep their original confirmed criteria. Their current findings require current rights and a compatible run policy.

1. Use the [reviewed partner templates](../research/pr28a-partner/README.md), verify the written company scope, known origin, expiration and opaque evidence references. Review creator/account identity, publication format, permission and provenance independently. Preserve available performance definitions and exact elapsed windows, valid aggregate survey scope and current firm quotes. Never infer review from a handle, organic performance from a public counter or survey from platform analytics.
2. Use Data Operations partner intake or `PUT /intelligence/operator/partner/datasets/{dataset_id}?company={company_id}`. Use the full reviewed `commercial-lexical-v1` grant with all required purposes and `local_embeddings:false`. Plan-export permission is separate. Defer unsupported narrower grants. Record the safe import receipt, version, counts and expiry. Check authenticated creator/detail search and company research, including what's missing before paid allocation.
3. For recurring delivery, use `compose.marketing-refresh.yaml` and `MARKETING_PARTNER_REFRESH_HOST_DIR`, or native `MARKETING_PARTNER_REFRESH_DIR` on the dispatcher. Apply the overlay to Compose commands when used. Put the file at the existing workspace location using an atomic rename and exact `expected_imported_at` with the unchanged grant. Use a reviewed operator replacement for changes to rights. The existing once-per-minute dispatcher applies approved updates. An identical replay keeps the same receipt. Inspect `GET` on the dataset route for the new receipt or safe refresh error.
4. When rights end, inspect the current dataset and use its full `imported_at` as `expected_imported_at` on the dataset DELETE endpoint. Reinspect and review if the version has changed. Verify current search, research and export no longer use the evidence. Clean up eligible application and off-system copies in line with the private lifecycle plan. Keep only the references the plan allows.

Follow the [M2 intake contract](../contracts/Marketing-M2-intelligence.md) for payloads and refresh file format. Use actual company evidence for real acceptance. Keep test fixtures inside disposable company/test environments.
