# Unified intelligence workspace architecture

The workspace is a versioned company read model over the existing Standard Research and Agent Research records. Local Agent and Hybrid share the Agent lifecycle. Campaign Advisor and Harbourline MCP use the same company REST authority. PostgreSQL remains the durable owner of the brief, run lifecycle, linked grant and Core job.

```mermaid
flowchart LR
  Advisor["Campaign Advisor"] --> Workspace["Company workspace API"]
  MCP["Harbourline company MCP"] --> Workspace
  Workspace --> Standard["PR26 and PR27 Standard lifecycle"]
  Workspace --> Agent["PR29A Agent lifecycle"]
  Workspace --> Catalog["PR28 evidence and qualification"]
  Agent --> Hybrid["PR29B grant and publication"]
  Hybrid --> Core["Collection Core dispatcher and worker"]
  Hybrid --> Impact["Run-owned research impact"]
```

## Responsibilities

| Area | Owner and integration |
| --- | --- |
| Identity and scope | Company member session, expected company header, policy binding and catalog grants. Agent reads also check the original run authority and applicable evidence deadline. |
| Workspace history | One company-scoped union query with created-time, ID and mode ordering. History uses safe audit labels and asks the user to open each result for current disclosure. |
| Confirmed criteria | PR26 preparation and confirmation. Each continuation supplies its own scoped review, confirmation and request key. |
| Campaign decisions | Standard report and Agent recommendation reuse the PR28 catalog, qualification, measurement compatibility and allocation. |
| Delegation | PR29B continues to own the exact capability, operation grant, job identity, limits, publication and transition. |
| Evidence and impact | Workspace selectors address only previously disclosed run findings. Impact references the single current publication and a bounded pre-publication record. |
| Presentation | Campaign Advisor retains the existing brief form and Standard report, with one result route, status, history, Evidence, Compare and Activity. |

History and relationships are metadata. The workspace reads each detail under current rights before presenting company-entered criteria, commercial data, source details, activity or publication. With a revoked source or changed catalog it returns the supported safe lifecycle actions without evidence-derived titles, counts or references. Existing routes retain their established compatibility contracts.

## Storage and processing

`pr29c_workspace_01` follows `pr29b_hybrid_research_01` and the accepted PR27 and PR28 convergence. It adds nullable parent ID and mode to both run tables, filtered lineage indexes and one nullable impact JSON field to the existing operation table. Original records keep their accepted version. An empty downgrade is reversible. A populated lineage or impact audit prevents automatic downgrade.

There is no second research queue, planner, catalog, optimizer, vector store or model dependency. Follow-up preview and workspace evidence operations use FastAPI and PostgreSQL. Evidence comparison uses the existing bounded lexical snapshot. History reads at most 21 records and never loads complete evidence or agent checkpoints. The main browser view polls pending work, with focus and periodic rights refresh on result views. Current agent execution and acquisition budgets stay unchanged.

See the [workspace contract](../contracts/PR29C-Workspace-Contracts.md), [lineage contract](../contracts/PR29C-Research-Lineage-and-Followup.md) and [MCP contract](../contracts/PR29C-MCP-Lifecycle.md).
