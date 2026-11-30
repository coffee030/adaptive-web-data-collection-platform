# PR29C MCP lifecycle

The Harbourline MCP connector runs over local stdio. Company mode requires the signed-in member's current Harbourline session cookie and expected company ID. The connector sends those to the existing REST API. FastAPI resolves the actor and company from the session, rejects expired or revoked sessions and checks the company header. Public, demo and Core operator transports have separate tool registries and authority.

The workspace read tools use the same versioned routes, typed identifiers, bounds and current-rights checks as Campaign Advisor. Reviewed commercial datasets already require the applicable authenticated MCP disclosure purpose. Current Hybrid readback uses the same company-authorised projection and checks the exact capability, receipt, source, profile and evidence validity. The connector uses its existing 2 MiB response boundary and does not follow redirects.

| Tool | Contract |
| --- | --- |
| `list_workspace_research` | Safe company history with the REST cursor and bounded page. |
| `get_workspace_research_status` | Lifecycle, permitted actions, acquisition summary and related run metadata under current rights. |
| `get_workspace_research_findings` | Current Standard or agent findings and minimal scoped acquisition projection. |
| `inspect_workspace_research_evidence` | Typed selector for a run-linked citation lookup. |
| `compare_workspace_research_creators` | Two to four distinct, authorised creator identifiers. |
| `get_workspace_research_impact` | Attributable before/after comparison or the REST disposition. |
| `cancel_workspace_research` | Explicit request and existing workspace-write opt-in. Uses the same idempotent REST cancellation and child-job fence. |

Linked preparation and confirmation stay in Campaign Advisor. The connector's member session establishes identity and permission to visit the workspace. It supplies no independent approval of a continuation's exact criteria and acquisition choice. Existing Standard campaign tools retain their original contracts. The connector has no workspace start, grant or operator approval tool. The company REST start requires a current-session continuation review token, the exact PR26 confirmation and separate applicable Hybrid consent. MCP readback uses deterministic application findings.

