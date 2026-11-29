# PR28A live acquisition record

**Technical acquisition gate · BLOCKED.** Preflight on 29 November 2026, 17:58–18:03 HKT at `cc4c8ce15d4a3346b44d19809c0a1a53ec3dc4fc`, Windows 11 Pro (10.0.26200), local worktree. Only variable names and non-empty setting presence were checked. No configured YouTube key or research opt-in appeared in the process or inspected environment files for the selected checkout and relevant local baselines. No signed research-purpose record specific to this environment, Meta app/professional account token or authorized partner delivery was available. Docker’s Linux server endpoint also did not answer at preflight. Native controlled tests used isolated PostgreSQL and Redis.

| Source | Intended operation, sanitized | Disposition | Requests / returned records / unique creator and publication IDs | Provider status, timing, quota and coverage |
| --- | --- | --- | --- | --- |
| YT-M1 | Existing API `POST /api/v1/marketing/research/discoveries`, first query `香港平民美食`, then selected watches only on eligible return | BLOCKED_CREDENTIALS and research approval unverified. | 0 / 0 / 0 and 0 | No provider response, latency, observed fields or truncation. No quota called or charged. |
| IG-DISC / IG-OWNER | One approved professional username test, or own-media Insights using one consenting owner asset | BLOCKED_CREDENTIALS. Current terms and app approvals also need review. | 0 / 0 / 0 and 0 | No provider response, latency, observed fields or coverage. No quota called or charged. |
| Partner or creator site | One volunteered delivery or approved first-party source, after scope and access check | AUTHORIZATION_REQUIRED. | 0 / 0 / 0 and 0 | No delivery, probe timing or measured coverage. |
| Existing public sources | No probe selected. Their approved fields do not answer either brief directly. | NOT EXECUTED | 0 / 0 / 0 and 0 | No new evidence measured. |

Official documentation and source-page review are research references. Test traffic used controlled fixtures. No new provider records, commercial evidence, or provider payload copies were acquired. The provisional pilot sizing is independent of these counts.

## Run the first bounded M1 batch after approval

1. Have the operator confirm the project, exact queries, intended local viewers, processing exclusions and retention/deletion schedule. Use an already authorized project with YouTube Data API enabled. Restrict the key to the Data API and to the approved environment as applicable. Confirm Console quota and existing traffic/cooldown. Obtain credentials through the team's existing secure channel.
2. Create a dedicated untracked Compose environment file outside the repo. Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, an unused local `POSTGRES_PORT` and `API_PORT`. Set `MARKETING_YOUTUBE_RESEARCH=1` and `MARKETING_YOUTUBE_DISCOVERY=1`, a random `MARKETING_OPERATOR_TOKEN` of at least 24 characters, and worker-only `YOUTUBE_API_KEY`. Leave partner, public-directory, demo and optional model settings unset/disabled. Assign a unique Compose project, database and volumes. Keep the API on loopback. Before start ensure operator requests reach it via the maintained loopback boundary.
3. From the worktree run the commands below with the dedicated file. Use an approved running Docker Linux engine. Wait for the migration and health checks. Never print resolved Compose configuration containing secrets.

```powershell
$researchFile = 'C:\path\to\private\pr28a-research.env'
docker compose --env-file $researchFile -p pr28a-research up -d --wait postgres redis
docker compose --env-file $researchFile -p pr28a-research run --build --rm --no-deps api python -m alembic upgrade head
docker compose --env-file $researchFile -p pr28a-research up -d --wait worker dispatcher api
docker compose --env-file $researchFile -p pr28a-research ps
```

4. Set the separate operator token in the current PowerShell process via the local secret mechanism. Run against the dedicated API port below. Use a terminal that does not transcribe responses, and keep provider records in memory only for the test review. The following calls assign responses to variables. Do not display the lead/account payloads or include them in the review ZIP.

```powershell
$base = 'http://127.0.0.1:18080/api/v1/marketing'
$headers = @{Authorization = "Bearer $env:MARKETING_OPERATOR_TOKEN"}
$body = @{query = '香港平民美食'} | ConvertTo-Json -Compress
$job = Invoke-RestMethod -Method Post -Uri "$base/research/discoveries" -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body
$run = Invoke-RestMethod -Uri "$base/research/runs/$($job.id)" -Headers $headers
$results = Invoke-RestMethod -Uri "$base/research/discoveries/$($job.id)" -Headers $headers
```

Set `API_PORT=18080` for the example or update the base URL. Poll the run at two-second intervals for up to one minute, stopping on `succeeded` or `failed` and honoring provider cooldowns. Check result status before selecting at most two relevant channel IDs. A `PUT /research/accounts/{channel_id}` with `{"refresh_hours":24}` makes a selected watch due immediately. Poll `GET /research/accounts/{channel_id}` for `last_run` and use the run endpoint to read its final counters. The refresh endpoint reuses active or recent work, so do the initial watch refresh once. Verify the endpoint field names against the [M1 contract](../contracts/Marketing-M1-youtube-research.md) and [API models](../../backend/marketing/contracts.py).

5. Budget one discovery and up to four standard calls per first watch in a clean store (one channel, up to two playlist pages and one video batch). One extra relevant query such as `香港茶餐廳探店` is permitted only if approved and the first search is insufficient. Start with a maximum of two searches and two first watches. Apply the lower applicable source/project/local allowance and allow for actual charged attempts/retries. Stop on access blocks, repeating transport faults or throttles. A subsequent scheduled refresh with prior retained IDs can take an extra video batch. Do not use project rotation or ad hoc API requests.
6. Record HKT/UTC, revision, source, sanitized operation and parameters, run timings, status/safe error, actual `search_calls`/`standard_units`, output counts, deduplicated creator/publication IDs **as counts only**, fields present/absent, any `scan_truncated` events, date/topic/format coverage and reviewer limitations. A raw HTTP status may not be exposed by M1. Use the safe run error in that case. Never report observed data where a request failed.
7. Withdraw the selected watches via `DELETE /research/accounts/{channel_id}`. Disable discovery/research and allow M1 maintenance to purge leads/payloads. Verify operator reads no longer return those records, then dispose of the dedicated test environment and its data volumes under the approved retention procedure. Remove temporary in-memory objects and any authorized temporary copies. Save only an approved redacted execution summary. A creator or org can be described in commercial M2 only by separately authorized evidence with independently documented origin.

## Later Meta check

Once the team has a cleared test account and reviewed terms, use the Meta approved app development/test flow with an owned or explicitly consenting professional account and the scopes and pinned version in [feasibility](PR28A-Source-Feasibility.md#instagram). Execute only the approved current documented endpoint, one known username or one own-media Insights result. Keep raw output private, map definitions and privacy limits in a metadata-only receipt and expire/delete as the terms require. An API response and OAuth consent have separate implications from onward use.
