# PR29A Agent Research Mode

Agent Research Mode runs from Campaign Advisor against the signed-in company’s authorized local catalog. The user previews the brief through PR26, selects **Agent Research Mode**, then confirms the frozen proposal. **Standard research** remains the default and follows its own existing workflow. The agent has zero external provider requests, zero model requests and no Collection Core, M1 or campaign mutation adapters.

## Implementation change map

| Area | Implementation and reuse |
| --- | --- |
| Entry and history | `agent_api.py` adds company-authenticated start, recent runs, read and cancel. The request uses the PR26 preview and confirmation envelope with `mode=agent`. Campaign Advisor keeps saved legacy runs and places agent receipts in the same recent-research sidebar. |
| Run and authorization | `agent_models.py` and `agent_runs.py` keep the confirmed snapshot, actor session reference, version, policy, catalog digest, budget, lease, normalized evidence, audit events and reason in `company_agent_runs`. The v1 migration is additive over the PR27–PR28 convergence. |
| Planner and tool contracts | `agent_contracts.py` defines action, evidence and status schemas. `agent_planner.py` selects one action from accepted evidence. `agent_tools.py` registers the read adapters and validates each selected candidate and query. |
| Catalog and qualification | `IntelligenceStore` supplies a bounded lexical snapshot and a current revision check. PR28 `reviewed_catalog`, `discover`, `history`, `recommend`, firm-quote checks and the optimizer retain responsibility for retrieval and qualification. |
| Runtime | The existing dispatcher, Redis broker, PostgreSQL and Celery prefork worker run one bounded step per task. The worker uses its existing configuration and no new service, broker, database, model, credential or queue. |
| Product | `ResearchBriefForm`, `useResearchPreparation`, `ResearchCampaign` and `AgentResearch` reuse the existing brief, confirmation review, signed-in context, panels and styling. The agent detail shows persisted steps, budgets, findings, recommendations and gap reasons. |

## Entry, identity and continued authority

Start at `POST /api/v1/marketing/companies/agent-research-runs`. The server validates the PR26 proposal fingerprint, the linked campaign’s company and the authenticated account. The durable identity binds the PR26 request fingerprint, mode, deterministic planner version and registry version. Company-row serialization prevents either endpoint from taking a request key already used by the other mode. Exact retries by the initiating actor return the same receipt. Different criteria, actor or material mode under the same request key conflict. A new owner-approved brief needs a new request key.

The run stores the initiating username, the existing one-way company session digest as a lookup reference, and that session’s original expiry. It stores no raw session token or reusable credential. Both administrator and member can launch, view and cancel runs owned by their company, consistent with legacy research. Within each worker action the controller rechecks active company membership, the exact session reference and original expiry, the installation switch and the durable company policy. Starting another login in the same browser that replaces the session, logging out, deleting the member, allowing the session to expire, disabling Agent Research Mode, or changing the policy can end current execution and findings access. The original session is capped by the established 12-hour authentication limit. Membership and authorization are revalidated again before current findings are returned. Another company member needs their own valid session; original authority remains relevant. A cancelled, expired or revoked run keeps an attributable history entry and cannot resume.

Company policy is obtained from the existing durable assignment and current process configuration. A mismatch fails closed. An unbound company can use the agent for relevant leads and gaps. A bound commercial policy is required for paid recommendations in Agent Research Mode. The decision is scoped to the primary confirmed platform. Alternative channels and any wider public discovery stay on the existing workflow and outside the agent’s local allocation scope. Required language, dates, scope exclusions, mandatory facts and shortlist restrictions remain associated with the approved brief.

## Tool registry and processing purpose

The v1 allowlist permits lexical retrieval, local analytics, commercial recommendation and current company display under the same applicable PR28 reviewed purpose checks used by the company catalog. Each identifier below is versioned by `local-tools-v1`. A tool receives an internal company context, a frozen brief and a strict typed action. No action accepts a company, URL, request headers, credentials or arbitrary instructions. The worker opens a bounded read-only catalog transaction. Source descriptions and content can affect lexical relevance. They cannot supply an action, change policy or be interpreted as planner instructions. The planner consumes typed availability and bounded identifiers. Customer-facing findings use record references and checked derived evidence. Logs contain tool identifiers, evidence category codes, attempt numbers, reasons and timing. They omit raw input, creator content, private proof, credentials and prompts.

| Identifier | Typed input | Permitted contribution and limit |
| --- | --- | --- |
| `search_creators` | Confirmed query index 0–2 | Selects a server-derived lexical term under the confirmed meaning. Returns a bounded union of up to 20 relevant authorized leads on the primary platform. Brief-level constraints still apply to evidence and allocation. Missing audience does not discard a relevant lead. |
| `inspect_creator` | 1–8 discovered company creator IDs | Summarizes linked identity, direct posts, measurement basis, target-market audience and applicable firm-quote availability. Stores no raw content. |
| `read_content_history` | One previously inspected creator ID | Inspects up to 10 relevant posts and returns evidence references and a comparable count. This runs for a local measurement gap when capacity remains. |
| `compare_creators` | 2–4 previously inspected IDs | Compares observed organic measurements linked to verified platform accounts using the same platform measurement definition. Reports missing values separately from measured zero. |
| `evaluate_campaign` | 1–20 previously inspected IDs | Computes full and confirmed-share test recommendations from the scoped candidates through `recommend` and the existing optimizer. Keeps all original constraints. Returns qualifying evidence references and quote basis. Excludes export receipts. |
| `inspect_catalog_coverage` | No arguments | Reports aggregate company catalog, platform and directly relevant coverage counts after an unsuccessful bounded search. |

Source collection, discovery of new external sources, watches, refresh, datasets, approvals, identity edits, saved campaign edits, reporting, export, tracking, payments and private proof remain outside this tool surface. The existing MCP routes and permissions continue independently. The agent lifecycle is REST only in PR29A.

## Execution and recovery

The dispatcher claims due PostgreSQL rows using `FOR UPDATE SKIP LOCKED` and an installation-wide claim guard. It publishes only run ID and a random claim token. Broker publication failures release a still-unstarted matching claim for retry. A worker validates the claim and its deadline, verifies current policy and evidence revision, and charges the decision and any tool attempt before the read. The worker commits only after a fresh row, attempt, authorization, policy, revision and deadline check. A cancelled or superseded worker cannot publish a result. The dispatcher recovers one safely repeatable interrupted read under its original budget. The attempt already charged remains charged. The worker stops after a second failed read. Repeated equivalent accepted actions, including reordered candidate IDs, are rejected before execution.

| Bound | Default |
| --- | --- |
| Planner decisions | 8, including proposals rejected by policy and terminal decisions |
| Tool attempts | 12, charged before execution. Ordinary selections are additionally bounded by the decision allowance. |
| Expansions | 2, charged for first selection of an expanded query. An interrupted retry keeps its original query and uses another tool attempt. |
| Concurrency | One active run per company and one live agent claim per installation database. A PostgreSQL execution lock also serializes in-flight reads across cancellation and worker overlap. The existing worker serves the shared queue with prefetch one. |
| Elapsed deadline | 180 seconds from acceptance by the server. Queueing, retries and recovery count. |
| Worker claim and tool | A 35-second claim renewed on durable action charge. A 10-second soft and 13-second hard limit on the Celery step. Agent execution SQL statements are limited to four seconds. |
| Catalog and projection | Up to 5,000 authorized records and a 24 MiB payload/index preflight. One accepted tool delta is limited to 48 KiB and a stored checkpoint to 192 KiB. PostgreSQL reports stored index size in the preflight. Raw creator datasets are not duplicated. |
| Audit | Up to 48 dated events with sanitized stop and rejection codes. |

The agent starts with a topical local search. It expands only if that can help, inspects relevant leads, compares compatible observations where available, and asks the existing service to qualify the bounded campaign. Incomplete qualification can lead to a targeted measurement read or expansion for more leads. With no leads, the catalog coverage check explains the empty result. An unavailable firm quote, unverified identity, incomplete audience evidence or incompatible measurement stays visible as a gap. A useful gap can propose obtaining more authorized evidence. It cannot initiate that operation.

The first guarded worker step pins one eligible catalog revision. A changed revision ends processing for review. Dataset grant expiry, quote validity, survey freshness and publication-age boundaries can also invalidate a projection without a dataset revision change. Findings are returned with `Cache-Control: no-store` and are checked against current rights at read time. An older completed receipt still shows that research took place when current findings are restricted. The browser rechecks completed findings on focus, reopen and every 15 seconds while the detail is open. Previously displayed information can remain visible until that refresh.

## Runbook

1. Upgrade PostgreSQL with `python -m alembic upgrade head` before deploying the API, dispatcher and worker together. Confirm `python -m alembic current --check-heads`. The new head is `pr29a_agent_research_01`. The downgrade refuses to remove recorded agent history.
2. Apply the same `MARKETING_COMMERCIAL_POLICIES` and durable policy binding to the existing API, dispatcher and worker. `MARKETING_AGENT_RESEARCH=0` on all three disables launch, execution and current findings. The default is `1` for existing authenticated company installations.
3. In Campaign Advisor prepare a brief, select a destination, preview the criteria, choose Agent Research Mode and confirm. Reopen a run from Recent research. Use **Cancel agent research** to end active work. Start and confirm a fresh brief after an authorization, evidence or version change.
4. If a run stays queued, check the existing worker heartbeat, Redis and the dispatcher log. A delayed broker attempt uses the same run and deadline. Check persisted counters and sanitized events before attempting a fresh run. A deadline can end an overdue queued receipt even when a worker never executes it.
5. For a future model qualification use a separate, explicitly authorized evaluation and follow the model evaluation notes. The current application needs no inference configuration or model binaries.

GitHub documents the predecessor contracts for PR26 confirmation, M1, M2 and PR29 tool permissions. The hosted PR28 ref was checked read-only. [PR29 permissions](../contracts/PR29-Capability-Boundaries.md) · [M2 intelligence](../contracts/Marketing-M2-intelligence.md) · [PR26 persistence handoff](../handoffs/PR26B-Handoff.md)
