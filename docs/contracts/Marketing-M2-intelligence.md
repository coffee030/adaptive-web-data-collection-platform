# Marketing M2 campaign intelligence

The Adaptive Scalable and Observable Web Data Collection Platform supplies the local runtime. Campaign intelligence uses a separate downstream schema and the existing PostgreSQL, Redis, dispatcher, and Celery worker. This is a local pilot backend and a synthetic demo. The M1 research endpoints retain their existing permission behavior. PR #15 is the base for this milestone while its teammate review is pending.

## Data and rights

Operators submit JSON with `grant` and `records` to one workspace. New partner datasets require the supported purpose review below and an independently authorized source. The declared origin controls the record type and the owner must match the creator reference. The demo workspace accepts only synthetic records with `academic_demo`. M1 retains separate identifiers, reads and retention.

| Import record | Evidence and behavior |
| --- | --- |
| `profile` | Creator ID, display name, optional bio and stable platform accounts. Set account `identity_review: "verified-v1"` only when the profile evidence verifies the creator and that account. |
| `content` | Stable post ID, creator account, publication time, creator-authored text, explicit languages and reviewed facts. Optional `format_review` attests the observed format as `standard-video-v1`, `short-video-v1` or `social-post-v1`, based on the row evidence. |
| `performance` | Reported end time and nullable views, likes and comments. The optional `measurement` object carries scope, definition, independent review, stable account and reported start. See the eligibility rules below. |
| `quote` | Platform, deliverable, currency, fee in minor units, firm or indicative status, issue and end timestamps, and terms. |
| `audience` | Independently run opt-in survey, country or market bucket, period, denominator, and share on a 0–1 scale. Only aggregate observations from 30 or more respondents provide a usable share. |

Each row contains `id`, `creator_id`, `evidence_ref` and `observed_at`. The grant contains `origin`, `owner_ref`, `authorization_ref`, `attribution`, `expires_at` and explicit uses. Restrict the operator token to staff who can verify the source and written grant. M1 API data, including `youtube_data_api` origin, is outside this contract. An independently authored record may refer to a platform account and still requires its own permission.

An identical import is idempotent. Replacing a dataset invalidates its active lease and reuses only permitted representations. A missing eligible profile or platform account keeps dependent content and observations outside the customer projection. Expiration removes the dataset from reads immediately. Withdrawal clears the application payload, lexical terms, vectors and leases and retains a dataset identifier that prevents reimport. The dispatcher clears expired payloads on its maintenance schedule. Operators account for inboxes, private proof, backups, downloads and recipient copies in their deletion procedure.

### Reviewed company purposes

New partner intake requires `reviewed_purposes.version: "commercial-lexical-v1"` and an exact `company_id` matching the registered company and operator destination. Set each of `lexical_index_and_retrieval`, `local_analytics`, `commercial_recommendation`, `customer_display` and `authenticated_mcp_disclosure` explicitly to true only after verifying the corresponding written permission. Supply `local_embeddings: false`. The existing `pilot_analytics` and `commercial_display` flags must also be true. `company_plan_export` remains separate and defaults to false.

The supported bundle uses only lexical indexing, text retrieval and local analytics. All its disclosure surfaces, including authenticated company MCP, require explicit permission at intake. A grant that permits customer display while excluding MCP is currently unsupported. A grant that seeks to enable embeddings through this version is also unsupported. Rejected intake leaves the last accepted dataset intact. Training and other external AI disclosures are outside the bundle. Staff review recipient handling separately before allowing a client to retain or forward company data.

The store checks the company, grant and expiry at admission, refresh and current reads. Vector claims, workers and search use only eligible legacy or demo representations outside strictly bound company scopes. Replacement clears a reviewed dataset's vectors and claim. Publication of an in-flight result checks the claim again. Grant authorization references stay in the restricted store. Use a public citation or omit the URL and keep only the opaque evidence reference. Clearly credential-bearing links are rejected on new writes and removed from historical projections. URL checks cannot establish the underlying access, privacy or permission.

Previously accepted grants retain their historical compatibility outside a bound commercial pilot. Old bodies may be exactly replayed. An unbound legacy dataset can refresh under its existing grant and revision. To use a legacy dataset in a strict decision, review the written terms and replace it through the operator import with the verified company purpose bundle and available evidence fields. A reviewed dataset cannot be replaced by a legacy body. No migration assigns rights or measurement metadata.

## Automatic partner refresh

For an authorized partner delivering recurring JSON snapshots, first import the original dataset and verify its written grant in Data Operations. A private pilot may mount the delivery directory on the dispatcher using `compose.marketing-refresh.yaml` and `MARKETING_PARTNER_REFRESH_HOST_DIR`. The directory must be readable by the container user. Limit write access to the operator and the approved delivery process.

The dispatcher checks once per minute while running and resumes after restart. Publish a regular file atomically at `<directory>/<workspace>/<dataset_id>.json`. The following PowerShell example prepares a delivery from an approved import file. Replace the example timestamp with the precise `imported_at` for this dataset, available under **Refresh version** in Data Operations.

```powershell
$updatedDataset = Get-Content -Raw -Encoding UTF8 -LiteralPath 'updated-partner-data.json' | ConvertFrom-Json
$delivery = @{
    expected_imported_at = '2026-11-26T08:20:00.123456Z'
    dataset = $updatedDataset
}
$json = $delivery | ConvertTo-Json -Depth 20
[IO.File]::WriteAllText('delivery.tmp', $json, [Text.UTF8Encoding]::new($false))
```

Place the temporary file in the target directory before renaming it to the dataset filename. When updating an existing delivery, use the producer's atomic file-replacement operation on the same volume.

Each accepted update replaces that dataset under its existing grant. Use the new receipt for the next changed snapshot. The service ignores an identical replay and rejects a stale receipt or changed grant while retaining the last accepted dataset. An operator reviews changes to permitted uses or expiry through the normal import. Only active previously onboarded dataset IDs in this partner workspace are read. Withdrawal stops refresh and indexing and clears the stored dataset. The read-only delivery directory remains under the operator’s retention and deletion policy. Inspect the dataset in Data Operations for a rejected delivery reason and the precise refresh version. A successful update clears the error. Files are limited to 1 MiB each.

## Frontend routes

Discover supported workspaces with `GET /api/v1/marketing/capabilities`. The `permission_status` field describes YouTube. The `customer_intelligence` and `demo_intelligence` fields describe the independent workspaces. The M1 research intake remains separate.

The routes below use `/api/v1/marketing/intelligence/{mode}`. Demo reads require deployment opt-in. Company reads use the current member’s expiring HttpOnly session. Company membership determines the scope on each request. The legacy Basic or bearer credential reads only the configured earlier shared pilot until an operator claims it for a company. Core operations require the operator credential on the pilot. Health and capabilities remain public on loopback.

| Method and path | Contract |
| --- | --- |
| `GET /creators` | Discover profiles with optional `query`, `platform`, `language`, and `market` filters. Returns `available` or `empty`, the retrieval method, and the strongest scoped preview with its match basis. |
| `GET /brief-options` | Platform coverage counts eligible profiles, historical posts, posts with seven-day views and current firm HKD quotes. Supply a platform to list reviewed facts and quoted deliverables. |
| `GET /creators/{creator_id}` | Profile, up to 20 recent content items, seven-day history by platform, current firm quotes, and eligible survey evidence. A single-platform profile also includes its history in `historical`. Unavailable creators return `404 creator_unavailable`. |
| `POST /creators/compare` | Submit up to 12 `creator_ids`. Returns profiles in request order and `unavailable_ids` for missing or ineligible entries. |
| `POST /campaign-briefs` | Submit a natural-language description plus objective, budget, currency, platform, deliverable, optional market and language constraints, and reviewed fact requirements. Returns ranked candidates, cited posts, factor weights, limitations, current pricing, and a budget plan in one response. |
| `POST /scenarios` | Calculate clicks, conversions, attributed revenue, ROAS, and ROI from supplied assumptions. |
| `GET /processing` | Poll for `empty`, `preparing`, `ready`, or `fallback`. Lexical results remain usable while embeddings are preparing. |

The frontend owns the editable shortlist and category labels. Pass creator IDs as `shortlist` to restrict a new brief or budget recalculation. Pass edited labels as `category_labels`. Suggested labels are advisory. A plan is `optimal`, `infeasible`, or `search_limit`. Show ineligible candidates as alternatives with their blockers and keep them out of the allocation. Return `409 catalog_changed` to the frontend as a transient retry state. Disabled or unauthorized workspaces return `403 workspace_restricted`. Validation failures use the Core's `422 invalid_request` envelope.

A representative campaign request follows.

```json
{
  "description": "Find creators who cover affordable family dining.",
  "objective": "awareness",
  "platform": "youtube",
  "deliverable": "video_integration",
  "budget_minor": 400000,
  "currency": "HKD",
  "market": "HK",
  "minimum_market_share": "0.50",
  "language": "yue",
  "require_language": true,
  "required_facts": ["stroller_access"],
  "minimum_creators": 1,
  "maximum_creators": 3
}
```

Amounts are integer minor units. Decimal measures and rates serialize as strings. An infeasible result has `state: "incomplete"`, an empty `plan.selected` list, and `plan.total_minor: null`. A missing rate looks like `{"status":"unavailable","value":null,"observations":0}`. Use the OpenAPI schema for complete response types.

## Ranking and calculations

Granite and lexical retrieval score distinct normalized posts. Search uses the creator name, description or a scoped historical post. Reviewed content facts and a bilingual topic vocabulary can support a related match. For a query outside that vocabulary, embedding-only matches must exceed both an absolute similarity floor and the catalog median by a margin. A query can return zero candidates. Suggested categories come from concepts present in the campaign description. A creator's weighted top-three evidence supports a relevance component. Ranking also uses comparable performance, consistency, quoted fee, independent market evidence, explicit content languages, and reviewed preferences when present. Weights are returned per result. Similarity and utility are relative ranking signals. A required market share, language, fact, relevant post, and eligible firm quote must pass before optimization. Mixed-language content must explicitly include the required language tag. A real zero quote can enter the plan. Prices are never inferred.

Legacy history uses the latest permitted observation per post at the same seven-day window. In a strictly bound company, choose the latest observation that passes the organic rules below. Interaction rate is total likes plus comments divided by total views over the same rows, requiring positive views and both interaction counts. Consistency uses median absolute deviation over at least five observations with a positive median. Quoted fee per thousand historical views or per historical interaction compares the current fee to an observed median. Survey shares describe the surveyed respondents. Scenarios label their basis `assumption_based`. Unspecified inputs propagate as unavailable, and ROAS is attributed revenue divided by explicitly supplied positive advertising spend. Contribution-based ROI requires an explicit contribution margin and positive total campaign cost. It subtracts total campaign cost from attributed revenue multiplied by margin, then divides by total campaign cost. The deprecated `spend_minor` remains a compatibility alias for campaign cost. Trained forecasting remains deferred.

### Verified organic comparison

For strict comparison the observation must have `measurement.scope: "organic"`, `measurement.review: "independent-v1"`, a compatible `measurement.definition`, the linked `measurement.account_id` and exact `measurement.window_start` at publication. `window_end` must be exactly seven elapsed days later. Compare the same creator, platform and post and preserve subsecond precision. Use only current reviewed content and observation evidence. The versioned definitions are `youtube-video-views-v1`, `instagram-reel-views-v1`, `tiktok-video-views-v1` and `facebook-video-views-v1`. Each describes post views and the linked likes and comments for its named platform and observation window. Views are event counts and can include repeat views. The private review must establish the definition and common cohort. YouTube engaged views have a distinct definition and are excluded from the YouTube video-view comparison.

Paid, combined, unknown, incompatible and legacy-basis rows remain separately available for display under their current rights with machine-readable exclusion reasons. Each post response includes up to ten recent excluded observations. An excluded row cannot displace a comparable row. The latest comparable observation controls per-post counts, even if a different historical record has a larger figure. Null counts remain unavailable. A measured zero remains a valid count, and zero views cannot serve as an interaction-rate denominator. Platform comparisons remain separate.

### Company allocation policy

Configure `MARKETING_COMMERCIAL_POLICIES` consistently on the API, dispatcher and worker as a comma-separated list such as `company-id=dining-v1`. The operator assigns a version to the registered company and verifies the criteria with its decision owner. The campaign, research and MCP request bodies cannot choose a less restrictive policy.

| Version | Binding |
| --- | --- |
| `dining-v1` | Hong Kong, Cantonese, YouTube, affordable neighbourhood restaurant content `affordable_neighbourhood_restaurant`, dedicated video and awareness. Use the past 90 elapsed days. Full HKD 20,000 and test HKD 12,000. At least two evidence-qualified creators whose firm quotes fit the full per-creator cap must be available for comparison. Placement count is evaluated separately at each cap. |
| `skincare-v1` | Hong Kong, Cantonese, Instagram, skincare and sunscreen review content `skincare_sunscreen_review`, short video and awareness. Use the past 90 elapsed days. Full HKD 50,000 and test HKD 30,000. Use the confirmed placement count. |
| `commercial-v1` | Subsequent reviewed pilot using explicit campaign market, platform, deliverable, requested language and required facts, with a maximum 90-day content age. Company research can confirm a narrower window. The operator confirms that this policy fits the intended pilot before binding it. |

Before optimization the strict policy requires reviewed account identity, relevant dated content on that account in the reviewed format, decision-appropriate organic evidence, an observed applicable opt-in survey and a current matching firm quote in the requested currency and budget. Both original briefs require observed views, likes and comments from one compatible cohort. For subsequent pilots, awareness needs observed views and engagement needs a usable same-cohort interaction rate. A Hong Kong survey requires the existing survey basis, period and denominator, with a minimum share only when explicitly requested. The optimizer retains integer minor units. Ranked leads may remain in the shortlist when blocked from payment. Company findings and direct decisions expose a policy identifier, candidate limitations and decision blockers. For strict plans the response supplies an export receipt only for an allocatable result whose applicable grants allow export. CSV uses the evaluation and quote currencies and preserves existing amounts.

A newly submitted research run stores its decision policy separately from the PR26 confirmed-v1 envelope. Exact retries keep the original binding and receipt. A policy change calls for a new run. A previously saved readiness or allocation record remains historical. Current results use the bound policy and revalidate the catalog. Export recomputes current eligibility, confirms ownership and checks the allocation receipt again.

## Local setup and verification

Apply all migrations with `alembic upgrade head`. Enable `MARKETING_DEMO_ENABLED=1` for the demo. To serve authorized partner data, configure a private `MARKETING_PARTNER_WORKSPACE` and a `MARKETING_CUSTOMER_TOKEN` of at least 24 characters. Use a separate `MARKETING_OPERATOR_TOKEN` for `PUT`, `GET`, and `DELETE` on `/api/v1/marketing/intelligence/operator/{mode}/datasets/{dataset_id}`. The demo seed command produces the existing fictional research fixture as an operator import. The demo is independent of the Core's regular launcher data.

```text
python -m backend.experiments.marketing_m2.demo_dataset
python -m backend.intelligence.fetch_model .local/marketing-granite
```

Granite Embedding 97M Multilingual R2 uses IBM's Apache-2.0 ONNX INT8 CPU artifact at revision `835ad14087e140460703cf0fae09f97d469d65c2`. The download command checks the pinned sizes and SHA-256 digests before publishing the graph and tokenizer. Inference is local and requires no network. In a native deployment install `backend/requirements-marketing-onnx.txt` and set `MARKETING_MODEL_DIR` for the API, worker and dispatcher. For Compose set `MARKETING_ONNX=1` and `MARKETING_MODEL_HOST_DIR`, then include `compose.marketing-onnx.yaml` alongside `compose.yaml`. The model mount is read-only. The regular deployment uses character TF-IDF with no extra dependencies. [Pinned IBM model and license](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/tree/835ad14087e140460703cf0fae09f97d469d65c2)

The lexical index is prepared during import. The dispatcher advances pending embeddings with durable lease claims, one active indexing job, bounded batches, and retry backoff. API and worker each load the graph on demand and reuse it within their process. Each grant covers up to 128 records. A company can hold 2,048 active grants and 10,000 records. Ingestion counts eligible records in PostgreSQL and checks incoming account and post identities under the company lock. The engine uses the fictional multilingual fixture for engineering verification. Recommendation quality on partner data and physical acceptance on an 8 GB machine remain unverified.

## Company accounts and campaign records

Start Harbourline on loopback. An employee can create a separate company through local registration or sign in to their existing company. The initial account administers only the newly created company. Operators can also provision a company and explicitly assign a previously unclaimed pilot. Each account belongs to one company. Administrators can create and remove members in that company. Removing membership deletes its sessions. Passwords use salted PBKDF2-HMAC-SHA256 with 600,000 iterations. Random session identifiers are stored as SHA-256 digests and expire after twelve hours. Core and dataset operations retain separate operator permissions.

Under `/api/v1/marketing/companies`, operators use `GET/POST /registry`, account holders use `POST/GET/DELETE /session`, and administrators use `GET/POST /members` and `DELETE /members/{username}`. Company campaigns use `GET /campaigns`, `PUT /campaigns/{id}` with the previously read version (zero for a new campaign), and `GET /campaigns/{id}/export?version=…`. A stale write or stale export returns 409. CSV contains customer-authored campaign data and assumptions. Catalog evidence is fetched again under the current grant. A source owner may expressly authorize a company to export a derived plan, creator names, confirmed fees, attribution and evidence references. The operator records this in each applicable dataset grant as `company_plan_export: true`. Existing grants default to workspace display. If the evaluated sources allow it, the result supplies an allocation receipt. Passing it as `allocation` with the saved revision exports the plan after recalculation and a current rights check. An obsolete receipt requires a fresh review. Company exports omit raw post text and individual audience records.

Select the destination company in Data Operations for private intake. Its identifier is also the inbox subdirectory under `.local-pilot/partner-refresh` for versioned deliveries. Operators create the private subdirectory before arranging delivery. To assign the earlier pilot to one company and disable its shared credentials, select **Assign the earlier shared pilot to this company** when creating that company. Verify the existing grant covers these participants. Existing browser drafts are never automatically copied into a company.

## Creator Intelligence and Management

Marketing's **Company evidence** catalog uses the same eligible M2 projection as recommendations. A creator or publication lead can be researched with current evidence. Commercial eligibility depends on the confirmed criteria and policy.

| Interface | PR28D addition |
| --- | --- |
| `GET /{mode}/creators` | Optional `limit` from 1 to 50, `offset`, `page_revision`, reviewed `topic`, `recent_days`, `verified`, `comparable`, `audience`, `firm_quote` and comma-delimited `shortlist`. Sort by relevance, name, recent publication, matching post count, firm quote, or median comparable views on a selected platform. Filters run before paging. A page returns `total` and the next offset when available. Supply the same filters, limit and revision to continue. A mismatch returns 409. Requests without a limit retain the original bounded-catalog compatibility response. |
| `GET /{mode}/creators/{id}` | Adds account metadata when supplied, per-platform performance basis, up to 50 quotation records available under current grants and limited stale survey period references with no historical share disclosure. The existing `quotes` field still holds current firm quotes with known amounts. The existing `posts` field remains a recent selection. |
| `GET /{mode}/creators/{id}/content` | Chronological pages of up to 30 posts, with platform and inclusive Hong Kong calendar date filters. Supply the page revision and offset to continue. Each page includes applicable measurements and excluded observations under their current grants. |
| `POST /{mode}/creators/compare` | Keeps the limit of 12 IDs with previous request behavior. An optional platform narrows posts, historic performance, surveys and quote details. A scoped unavailable list retains only requested identifiers. |
| `POST /api/v1/marketing/companies/research-runs/{id}/creator-readiness` | Owned confirmed criteria only. Reuses the current catalog, confirmed research evidence scope and recommendation rules. Returns creator-level blockers and campaign-level blockers for the confirmed full allocation case. The evaluation does not mutate the run, amend its shortlist, start collection or issue an allocation receipt. |
| `GET /operator/partner/creator-lookup` | An operator selects a named company and finds up to 20 current profiles by name or stable ID. An exact lookup includes accounts and a limited publication and quote selection with revision metadata. |
| `POST /operator/partner/receipts` | Guided one-record intake uses the same versioned grant and stable dataset ID. `preview=true` runs shared intake validation without writes or index work. `guided=true` checks current creator, platform, account and publication linkage. Replacement uses the inspected `expected_imported_at` and dataset identifier. A replay of current content stays idempotent. |
| `PUT/DELETE /operator/{mode}/datasets/{id}` | An operator selects the owning company, reads the dataset receipt, and sends the full `imported_at` timestamp as `expected_imported_at` for a material change to an existing strict-company dataset or its withdrawal. The server enforces this even if `guarded` is omitted. Creation and authorized exact replay need no prior timestamp. Stale requests return 409. Under policy configuration drift, replacement stays blocked and a current-version withdrawal can still revoke rights. Demo and unbound legacy administration retain their versionless behavior within their existing scope. `guarded=true` still opts direct callers into guarded replacement. |

Account metadata uses optional `handle`, `canonical_url`, `reviewed_at` and `review_ref`. Existing reviewed records without optional details remain readable. A review date and reference do not create a verification decision. Correcting a publication preserves creator, platform, publication and account keys, while strict measurement qualification rechecks exact time and definition. Conflicts require operator review.

Comparison labels describe the selected platform and each value's measurement basis. An absent compatible observation remains unavailable. Views are historical counters. Audience shares describe opt-in respondent cohorts and remain subject to the existing denominator and suppression checks. Expired, indicative, unmatched or missing quotes do not provide a firm allocation input. Currency and integer minor units retain the existing semantics.

Company MCP search now uses the same server-side page selection and returns an optional page revision. Existing offsets, tool names and scope remain supported. Inspection and comparison reuse current profile projections. The REST content and confirmed-readiness paths are available to authorized company callers. M1, operator intake, policy changes and restricted proof remain outside the company intelligence tools. No new acquisition, scheduling or autonomous workflow is exposed.
