# PR27 product workflow runbook

Start with the [Windows setup guide](../setup/Windows-One-Click-Setup.md) and the launcher matching the installation. Use `Setup-Platform.bat`, then `Start-Platform.bat` for local Core operation. Use `Start-Harbourline.bat` or the named pilot launcher for the company installation and its separate Operations credential. Use `Start-Harbourline-Demo.bat` for the isolated synthetic company demo and `Start-FYP-Demo.bat` for the FYP demonstration. Keep launcher settings, ports, project volumes and evidence storage associated with their installation. Use `Stop-Platform.bat` or `Stop-Harbourline.bat` as appropriate. Keep credentials out of shell output and diagnostics. Windows deployment requires Docker Desktop in Linux mode and WSL 2.

## Data Operations

1. Open **Operations → Sources**. Register an eligible source with its authorization reference and allowed paths or datasets. Review and authorize only the permitted scope.
2. Open the source, create or select an extraction profile, and use **Preview** and **Validate sample**. Review failure details before approving a new immutable version. Existing jobs retain their original version and hash.
3. Use **New Collection** for a topic and approved bindings or follow **Single-source collection and CSV import** for a direct job. For regional schedules use **Worldwide trends → Google Trending Now**. Wikimedia schedules start from an approved source and a saved article series.
4. Follow the job through its live status, worker observations, attempt events and error details. Use **Pause job**, **Resume job**, or **Cancel job** and its confirmation when the job supports the action. A previously authorized active attempt may finish while pausing. Cancellation is terminal.
5. Open the accepted record or quarantine row and inspect its evidence, source and pinned configuration. Export permitted records as CSV or JSON. Use the separate operator publication views to review Harbourline inputs and current authorization.

## Harbourline Marketing

1. Sign in with the company account and open **Campaign Advisor**. Choose standalone research, a new campaign or an existing campaign.
2. Enter the brief, audience and applicable budget. Preview the criteria, inspect the explicit and inferred values, and resolve material ambiguity before confirming.
3. Follow the persisted research run. A delayed job can recover through the supported retry or resume path. Findings distinguish direct observations, background and missing evidence. Scenarios stay separate from measured results.
4. Open the linked saved campaign after a finished campaign-bound run. Reopen it through **Campaigns** when returning later. Use **Performance reports** to inspect recorded authorized periods, and export within the current workspace and rights.

The [system overview](../architecture/System-Overview.md) describes the API, scheduler and source contracts. [Windows MCP access](../setup/Windows-MCP-Access.md) documents the separate Core and company clients. Use the [physical 8 GB procedure](../evaluation/Physical-8GB-Acceptance-Procedure.md) and maintained `scripts/release-compose.sh` for the release gates.
