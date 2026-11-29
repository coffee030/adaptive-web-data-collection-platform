# PR28B-1 implementation change map

| Boundary | Planned change | Compatibility and verification |
| --- | --- | --- |
| M2 intake, refresh and index | Review a versioned purpose bundle before persistence. Keep the supported new path lexical only, require explicit authenticated MCP disclosure, and preserve separate export permission. Fence vector claims and reuse. | Preserve existing rows and same-grant refresh semantics. Test rejected new grants, reauthorization, replacement, expiry, withdrawal, scope and in-flight indexing. |
| Catalog and metrics | Carry typed scope and metric definition, verified account linkage and both window boundaries. Select the latest compatible observation and retain excluded measurements with reason codes. | Keep historical values for legacy-only reads. Exercise exact timestamps, definition mismatches and zero/null denominators. |
| Recommendation, research and export | Enforce a server-bound versioned policy before optimization. Share qualification across direct, full/test research, readback and export. Persist the research policy separately from confirmed-v1. | Verify positive and negative cohorts, independent dining comparison, exact PR26 retries, stale rights and non-HKD export. |
| API, browser and MCP | Surface the evidence basis, eligibility blockers and research leads through current response contracts and views. | Use native database and Chromium integration with isolated data, including maintained PR26 and MCP cases. |
| Persistence and handoff | Keep evidence/grant additions in existing dataset JSON. Use a nullable research policy binding if needed for durable execution identity. | Verify schema head and upgrade, and reproduce the final tree from the reviewed base. |
