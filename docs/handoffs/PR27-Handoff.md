# PR27 product integration handoff

A separate PR27 baseline is available locally on `codex/pr27-product-integration`. Its integration merge has PR26 and the reviewed Core qualification tip as parents. This delivery preserves the original PR19–26 commits and the accepted PR28A–E branches. It can be reviewed as one increment against `main`. All new delivery commits are authored and committed as `coffee030`. The existing integration and dependency commits retain their original attribution.

The frozen runtime is `302953a9e68c4b4cc726845364df32632b7f4790`, tree `befb2c1f25925730c8dc17088d4fe9d4afe0377d`. The final documentation commit and exact parents are in the archive’s revision receipt. See the [pinned PR19–26 inputs and change map](../architecture/PR27-Integration-Baseline.md), the [acceptance matrix](../verification/PR27-Acceptance.md), and the [workflow runbook](../operations/PR27-Product-Workflow-Runbook.md).

## What changed

PR27 reused the existing dependency-aware merge and the PR28E decisions that also apply before PR28. The resulting API registers the Core trend routers under the existing operator gate, the runtime keeps both Core and Marketing task ownership, and the dispatcher schedules Core collection and Harbourline work in one process. The pre-PR28 Alembic head joins `0034` and the three Core tails. The preserved regression suites exercise the original Core and Marketing workflows.

No loss of an existing capability was observed in the exercised Core, Harbourline, REST or MCP paths. The changes retain English UI text and existing Cantonese and Chinese research-content handling.

Operations now shows the correct current section in the mobile menu when viewing trends, request history, records or evidence. The mobile Data Explorer link retains the context of capture and article detail pages. A finished campaign-bound research run now opens its exact saved campaign. The topic-driven, source-driven and CSV collection paths remain available. The earlier branch supplied the desktop and mobile Worldwide Trends entry and preserved the Market Sources routes.

PR28A governance and feasibility, PR28B-1 commercial qualification, PR28C acquisition readiness and company commercial policy, PR28D Creator Intelligence, PR28E guarded revisions and PR29 capability definitions stay outside PR27’s review scope. This historical baseline supports controlled product review. It carries forward neither live commercial acceptance nor permission to introduce new private or commercial data.

## Verification and release limits

The archive includes the native test commands, migration and restart readback, controlled browser screenshots, and a separate release and hardware disposition. Fresh PostgreSQL and representative upgrades from `0015`, PR26 `0034` and the combined Core heads were exercised against the integrated schema. The acceptance matrix describes the observed routes and limits of the fixture-based evidence. The independent Core and company workflows retain their authorization boundaries.

The frozen selections passed 496 backend unit cases, 146 PostgreSQL and Redis integration cases, 20 standalone MCP cases, 180 mocked browser cases and 34 native browser cases. The native case count includes 17 Core cases, 16 maintained company cases and one live worker journey. Chromium also verified controlled Trends comparison and reopening a company campaign and Core evidence after restarting the application and its data services. The launcher fixture suite passed 32 cases. The typecheck, frontend build, Ruff and Alembic drift checks passed.

Docker Desktop’s Linux engine pipe was unavailable and WSL reported the Docker Desktop distribution stopped. Offline configuration and the mocked Windows launcher suite are recorded separately from Compose startup. A physical Windows 11 computer with 8 GB was unavailable. Independent usability, extraction quality and the original commercial dining and skincare cases remain open. The exact `FYP_Team_Handover.md` was unavailable, so the project’s teammate implementation brief and latest Initial Report supplied the accessible handover context.

The [PR28 continuation record](../architecture/PR27-PR28-Continuation.md) documents the isolated merge trial and successful two-head Alembic convergence. The proposed PR28 submission will keep PR27 workflow repairs, accepted PR28E behavior and original revision identities. The trial created neither a PR28 submission branch nor a GitHub pull request.

## Draft pull request after authorization

**Proposed title** — Integrate Collection Core and Harbourline product workflows

**Proposed description** — Establishes the pre-PR28 integration baseline from the reviewed PR19–26 dependency chains. Shares the Core and Harbourline runtime, reconciles Alembic, repairs Operations mobile context and adds a direct link from confirmed research to the saved campaign. The review package contains the exact ancestry, data-upgrade results, native regression and browser evidence, and the PR28 migration convergence path. Full Compose and physical 8 GB remain release gates.

PR27 is engineering-complete and qualified for local draft review within the declared native environment. The exact branch to publish after independent review and authorization is `codex/pr27-product-integration`, targeting `main`. PR19–26 remain the original open dependencies with their current GitHub targets. PR28 continuation is ready for a separate submission exercise. Full Compose, the packaged renderer, and physical 8 GB acceptance remain open for release.
