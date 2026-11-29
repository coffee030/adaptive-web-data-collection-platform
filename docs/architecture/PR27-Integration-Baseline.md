# PR27 product integration baseline

PR27 combines the reviewed Collection Core and Harbourline chains. It establishes the application baseline for independent product review and later PR28 publication. Its evidence contributes to WP01 and WP02, and to integrated checks for WP03, WP04 and WP06. The original FR01–FR15, MKT-01–MKT-12, NFR01–NFR11, WP01–WP09 and D1–D9 remain the project’s requirements and deliverables.

## Git ancestry

| Input | Reviewed commit | GitHub target when checked |
| --- | --- | --- |
| main | `75e3ac71e3b607e0c7b5465d37d2f21076cd5366` | Shared base |
| [PR19](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/19) | `7cdeea8fe2cd749b8a3e79aaeb87707b66659223` | main |
| [PR20](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/20) | `11cf613ba4b474fb4920b6d58658d6b61b12d57b` | main |
| [PR21](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/21) | `743d58f3e16d047eaba7522e2ea44c7619889fbb` | PR20 |
| [PR22](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/22) | `78a5b6870a0855daba4083fb9d9dca86cb6550a9` | PR20 |
| [PR23](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/23) | `b0fb0b1abe0b7f56872111d2eb731afa93ee2906` | PR20 |
| [PR24](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/24) | `3dcfc934c8746eec0020565c981b16f23bfb18da` | PR20 |
| [PR25](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/25) | `6da4b422426a6567eab50cbf02e1ef53ce151e45` | PR23 |
| [PR26](https://github.com/coffee030/adaptive-web-data-collection-platform/pull/26) | `cc4c8ce15d4a3346b44d19809c0a1a53ec3dc4fc` | PR19 |

Read-only Git and GitHub checks confirmed these refs on 30 November 2026 (Hong Kong). PR19–25 were open drafts, PR26 was open, and GitHub had no PR27 head ref or metadata. The repository already contained a separate local PR27 merge, `1c775d36389ed923e70aa0bc4a0f29c9829635e5`, in `PR27-PR28-Submission-0dc11ea8/repo`. The delivery advances that branch in an isolated worktree.

The Core line starts from PR21, which contains PR20. It merges PR22 in `490be1c4b13613c454e3e4a2a7d2ae4a4c246c56`, PR25 (already containing PR23) in `afdb4a388224384c879f9c3a7d4ee5cc2350c9d3`, and PR24 in `09bd2a9978692cf7c7221633658fa92a82bfd84f`. PR27 merges that tip into PR26, which descends from PR19. Shared main is an ancestor of both lines. Existing commit authors and the PR28 acceptance worktrees are preserved. The PR26 author checkout held uncommitted source and verification files, which were left with their owner.

## Integration change map

| Area | Outcome and provenance |
| --- | --- |
| API and proxy | PR27 keeps Harbourline company, research and operator routes and registers both Core Trends routers once. Trends use the existing Core operator dependency in a pilot. Vite and Nginx retain the local request boundary. |
| Celery and dispatch | The shared app keeps one collection worker lifecycle and heartbeat. The dispatcher retains the watchdog, Core due work, Wikimedia and RSS polling, and Harbourline indexing, refresh, publication and confirmed research. Job leases keep attempt identity. Marketing research keeps its own state and execution receipts. |
| Core execution | The prior Core reconciliation combines PR22 live observation with PR23 recovery and PR25 controls, then integrates PR24 publication checks and separate derived DOM evidence. Scope and approval checks stay in the runtime. |
| CI and deployment | The merge carries forward PR24 renderer provisioning, PR26 verification guards and build-context checks. Existing Compose services and Windows entry points are reused. |
| Operations workflow | The inherited merge exposes Worldwide Trends on desktop and mobile. PR27 repairs mobile active-section feedback for requests, Trends, records and evidence, and keeps Data Explorer current on capture and article details. New Collection still links to the single-source and CSV workflow. |
| Marketing workflow | PR26 continues to own criteria preparation and confirmation. A finished campaign-bound run now links directly to the saved campaign ID. Standalone runs keep their standalone flow and saved historical criteria retain their original interpretation. |
| Regression | The Core browser tests accept a controlled, disposable loopback fixture origin and retain the Compose default. The integrated job-list assertion checks the accessible job ledger and requires a visible row. Added browser coverage exercises mobile navigation, cancellation, completed results, confirmed findings and campaign isolation. |

The reused cross-product resolutions are visible in the first-parent diff of `1c775d3` and the accepted PR28E integration merge `cf94e108802cafda07cf00a2bbf5f1449f3f8e64`. The Core qualification commits are exact shared ancestors. Reviewers can compare the two integrations with `git show --cc 1c775d3` and `git show --cc cf94e10`.

## Migrations and release scope

Both lines share Alembic `0015`. Harbourline continues through `0016` and `0030`–`0034`. Core branches from `core_trends_01` into `core_trends_02`, `core_render_01`, and `core_worker_presence_01` followed by `core_job_control_01`. The single PR27 head `pr27_integration_01` merges `0034`, `core_job_control_01`, `core_render_01` and `core_trends_02` without DDL or data mutation.

Back up PostgreSQL and capture storage before a team-approved installation upgrade. Record the existing Alembic refs and stop the previous application before switching versions. The merge revision has no data rollback. The existing guards prevent removal of confirmed criteria and recorded job controls when the old schema cannot represent them. Use a verified restore when returning to a previous application and schema, then reconcile current authorizations and withdrawals before reopening access.

PR27 retains historical Core and Harbourline functionality under the existing permission model. The accepted PR28 source governance, commercial cohort and purpose-grant qualification, reviewed acquisition controls, company policy binding, enhanced Creator Intelligence, reviewed dataset mutation and PR29 capability work remain on the PR28 line. This baseline is for controlled product review. Keep private or newly acquired commercial data outside this acceptance environment. Qualification of the original dining and skincare cases requires genuine, scoped evidence.

The dining case remains a Cantonese Hong Kong YouTube awareness campaign for affordable neighbourhood restaurants, requiring a dedicated video within the 90-day evidence window, an HKD 20,000 full cap, an HKD 12,000 test cap, and at least two eligible creators for comparison. The skincare case remains a Cantonese Hong Kong Instagram awareness campaign for skincare and sunscreen, requiring a short video within the 90-day evidence window with an HKD 50,000 full cap and an HKD 30,000 test cap. Both cases remain open for genuine source and commercial qualification.

## Source material

Reviewed the 29 November enhanced Initial Report, the original proposal, the teammate implementation brief, PRODUCT and DESIGN, System Overview, Windows setup and release documentation, the PR26 A–D handoffs and closeout, PR26 acceptance and research contracts, and the PR28 A–E handoffs, coverage, acceptance and PR29 boundaries. The exact filename `FYP_Team_Handover.md` was unavailable in the inspected workspace. The teammate implementation brief and the Initial Report’s handover requirements provide the accessible equivalent. The PR28E ZIP, revision receipt, thin bundle and exact delivery patch were present.
