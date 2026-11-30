# Research workspace runbook

## Company workflow

1. Sign in to Campaign Advisor and choose the campaign destination or the research library. Enter the objective, audience, campaign scope and budget.
2. Preview the brief. Resolve blocking criteria, then select Standard, Local Agent or Hybrid Research. Hybrid supports a clearly selected local-only path. To collect, choose the exact reviewed scope presented in the acquisition section.
3. Confirm and start. The overview shows the confirmed brief and current business stage. Activity shows the authorised linked job, counted requests and publication receipt where applicable.
4. Open Evidence for Track A leads and reviewed Track B evidence. Use the inspector for current citations and selection explanations. Open Compare to select creators with compatible measures or review the effect of a completed acquisition.
5. Reopen a run from Research history. For a new brief or updated data, select Continue research. Review the parent reference, proposed changes, current criteria and any new acquisition authority before confirming.
6. If rights or catalog evidence changes, the current view restricts prior details. Use a newly entered brief where the original cannot be reused. An approved source or a commercial evidence prerequisite must be addressed through its existing operator workflow.

## Operator and reviewer workflow

Use the accepted Source Registry and [Hybrid Research runbook](PR29B-Hybrid-Research-Runbook.md) to validate profiles, approve or revoke the bounded capability and inspect the linked operation. A company cancellation uses the existing job fence. A previously charged request may already be in flight.

Review new Track B material through the existing [evidence management runbook](Creator-Evidence-Management-Runbook.md). Migrate the application before starting new backend and worker processes. Keep the company and MCP installation within the existing account and transport configuration. [Windows MCP access](../setup/Windows-MCP-Access.md)

Apply `python -m alembic upgrade head`, verify `python -m alembic current --check-heads` and run `python -m alembic check`. Use an isolated PostgreSQL database, Redis database, capture directory and record fixture environment for verification. The review archive supplies the native harness, environment details and exact reproduction steps. Keep fixture credentials, raw captures and arbitrary external destinations out of the review output.
