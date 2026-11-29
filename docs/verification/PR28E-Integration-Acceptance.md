# PR28E integration and release verification

## Pinned baseline and dependency graph

GitHub branch refs were checked with `git ls-remote`. The PR metadata confirmed each target and open state. PR19–25 were open drafts and PR26 was open. The PR27 metadata request returned 404 and the PR27 Git ref was absent. The branch inventory and commit ancestry showed separate Harbourline and Core chains. This local candidate requires independent review before it can become the shared baseline.

| Input | Pinned commit | Dependency |
| --- | --- | --- |
| Shared main | `75e3ac71e3b607e0c7b5465d37d2f21076cd5366` | Common ancestor |
| PR19 Harbourline | `7cdeea8fe2cd749b8a3e79aaeb87707b66659223` | Main |
| PR20 Worldwide Core | `11cf613ba4b474fb4920b6d58658d6b61b12d57b` | Main |
| PR21 Google RSS schedules | `743d58f3e16d047eaba7522e2ea44c7619889fbb` | PR20 |
| PR22 monitoring | `78a5b6870a0855daba4083fb9d9dca86cb6550a9` | PR20 |
| PR23 worker recovery | `b0fb0b1abe0b7f56872111d2eb731afa93ee2906` | PR20 |
| PR24 controlled rendering | `3dcfc934c8746eec0020565c981b16f23bfb18da` | PR20 |
| PR25 job controls | `6da4b422426a6567eab50cbf02e1ef53ce151e45` | PR23 ancestor |
| PR26 confirmation | `cc4c8ce15d4a3346b44d19809c0a1a53ec3dc4fc` | PR19 ancestor |
| PR28A feasibility | `fc3bb30873acd7c3d85aba766a8915f402059409` | PR26 ancestor |
| PR28B-1 commercial | `1401c2b41b7f76fbf0ede1457675257a9c63a083` | PR28A ancestor |
| PR28C acquisition and policy | `0525dabd1589a13d5a1547e0f34e2c98586638fd` | PR28B-1 ancestor |
| PR28D Creator Intelligence | `ba10ebebb912ad0139df759d5ec9f8eb262f5d25` | PR28C ancestor |

The PR28D checkout and neighbouring branches were preserved. The accepted PR28D tree is `b64e1e3f990554b569b22f5fcfd8865e58998438`. The B-1 and C trees agree with their accepted receipts. The review package records the isolated branches and final tested and delivery revisions.

The isolated Core branch starts from PR21, which already contains PR20. It merges PR22, PR25 (including PR23), then PR24. Both the live-monitoring and job-control styles and tests survived their adjacent conflicts. The integration branch merges this Core tip into PR28D, keeping the Harbourline navigation and Marketing routes and adding operator-gated Worldwide Trends and its mobile route. Celery retains worker liveness and the local acquisition status response. The dispatcher retains Core watchdog, Wikimedia and RSS scheduling alongside market publication, research, acquisition readiness, M1, M2 refresh and indexing. Existing scoped Core routes and Marketing authentication remain in place. CI retains the pinned actions, PR26 coverage rules and PR24's sandboxed renderer provisioning. The standalone closeout branch contains the isolated Harbourline corrections. The reviewed integration branch contains both lines.

## Migration graph and existing data

The published branches share `0015`. Harbourline continues through `0016`, `0030`–`0036`. Core continues through `core_trends_01`, then splits into `core_trends_02`, `core_render_01` and `core_worker_presence_01` → `core_job_control_01`. Distinct branches affect shared job storage through different objects. The Harbourline observation indexes and the Core job lease index and check constraints coexist. The integration revision `pr28e_integration_01` joins all four heads and issues no schema or data operations of its own.

The disposable migration exercise uses the preserved revision files to construct each starting schema before upgrading. It checks fresh install, `0015`, `0036` and the three combined Core heads. The fixture checks preserve job and capture lineage, record payloads, dataset versions and creator references, company policy, frozen research data, and Core watch and rendered evidence state as applicable. It verifies a single current head and checks metadata drift. Controlled downgrade verifies that recorded job controls prevent going back to a schema that cannot retain them. Existing Harbourline tests exercise the protected policy downgrade and pre-0036 historical cases. See the matrix for the exact execution evidence.

Back up the database and evidence store before an authorized release upgrade. Confirm the actual baseline and heads, quiesce the prior services and verify current rights after restore. The merge revision has no data rollback. Reverting integrated application code while leaving the migrated schema and job states in place is unsupported. Use a tested restore for the intended prior product and reconcile withdrawals and authorizations before restoring ordinary access.

## Release runbook and environment

Use the maintained `scripts/release-compose.sh` from the tested source in an isolated Linux/Bash environment that can reach Compose-published loopback ports. It creates uniquely scoped projects and asserts they are vacant before it builds, migrates, launches, checks, stops and cleans them up. Install the pinned Python requirements, Node packages and browser first. The Windows launcher suite exercises local launcher behavior through controlled dependencies. For physical verification use `scripts/windows/Test-ReleaseAcceptance.ps1 -Physical8GB` and [the physical-target procedure](../evaluation/Physical-8GB-Acceptance-Procedure.md) on the actual physical target. Record installed memory, WSL allocation, cold startup and peak memory under representative Core and Harbourline loads, restart, persistence and any manual checks.

The development host was Windows 11 build 26200 with 34,241,220,608 bytes of installed memory reported by CIM. Docker client 29.9.3 and Compose 5.7.0 were available. The Linux pipe was missing. WSL listed only `docker-desktop`, version 2, stopped. Native checks used isolated loopback databases, brokers and test fixtures. Full Compose startup, image build, container-served journeys and restart were blocked. Physical 8 GB checks were not executed. PR24's renderer was qualified only with the controlled local origin and provisioned sandboxed Chromium. Packaged renderer deployment has its own qualification dependency. Production configuration and private storage require an authorized owner and separate release sign-off.

## Real data and lifecycle

The local operator readiness probe checked database, broker, dispatcher, worker, credential presence and the five acquisition operations. M1 was disabled, worker credentials were absent and provider access was unverified. Core had no independently approved relevant source/profile. M2 had no authorized named company delivery or approved refresh inbox available for live use. Local quota counters do not measure provider permissions or upstream quotas.

The API-project owner must verify the project, key provisioning, approved operations, and available quota. The operator and retention owner must approve the exact source, scope, viewer set and retention. The company data owner and partner must supply a named-company reviewed grant and actual qualifying payload. Follow [the acquisition runbook](../operations/PR28C-Acquisition-Runbook.md) and [the lifecycle procedure](../operations/Creator-Data-Lifecycle.md). Zero actual provider requests, genuine partner deliveries and real commercial publications were recorded. Neither original advertiser case passed with genuine evidence.

Restore testing covers a synthetic database before withdrawal. The rights register, private inbox and staging files belong to the intake and workstation owners. Proof and backups belong to their custodians. Service and security owners retain minimal logs. Company, recipient and MCP client owners retain responsibility for downloads, recipient copies and transcripts. Each owner records action, verification and unresolved exceptions. Copies outside application control require separate evidence.
