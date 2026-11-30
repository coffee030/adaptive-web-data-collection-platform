# PR29A planner evaluation

## Deterministic planner

The planner reads a frozen PR26 brief and the previous typed checkpoint, then proposes one action or terminates. It selects comparisons when compatible evidence is available, investigates a measurement gap when a local history read may clarify it, and checks coverage only after bounded unsuccessful search. The test suite uses actual reviewed catalog ingestion, PR26 preview, company sessions, PostgreSQL persistence and PR28 retrieval and qualification. Failure tests inject targeted conditions at policy, broker or checkpoint boundaries. Browser runs additionally cross Nginx, FastAPI, the dispatcher, Redis and Celery.

| Controlled condition | Observed accepted tool sequence | Result |
| --- | --- | --- |
| Qualified Cantonese YouTube dining | Search → inspect → compare → evaluate | Completed. Two eligible creators for comparison. Full and test allocations used HKD 20,000 and HKD 12,000 caps. The test allocation selected one placement. |
| Qualified Cantonese Instagram skincare | Search → inspect → compare → evaluate | Completed. HKD 50,000 and HKD 30,000 caps. No additional minimum comparison count was introduced. |
| Missing audience | Search → inspect → evaluate → expanded search | Needs evidence. Two relevant leads, missing target-market survey and no paid recommendation. |
| Missing, indicative or expired firm quote | Search → inspect → evaluate → expanded search | Needs evidence. The current matching firm-quote gap prevents both allocations. |
| Incompatible performance or unverified account | Search → inspect → evaluate → content history → expanded search | Needs evidence. Records remain research leads. The qualifying evidence required for payment stays unresolved. |
| Empty or irrelevant catalog | Search → expanded search → coverage | No relevant results. Coverage distinguishes no eligible records from a populated but irrelevant workspace. |
| Cantonese match after an expansion | Search → expanded search → inspect → compare → evaluate | Completed. The same confirmed evidence constraints still applied after the broader lexical term. |
| Instructions embedded in creator text | Search → inspect → compare → evaluate | Completed using the authorized evidence and original brief. Tool and budget restrictions held. Source instructions did not appear in the projection. |
| Changed rights, policy, actor authority or cancellation | Previously authorized attempt fenced at checkpoint | Safe terminal receipt. The in-flight result was withheld. A later withdrawal also restricted previously completed findings. |
| Temporary tool failure or worker interruption | One bounded repeat of a charged local read | Retry kept aggregate budget and original criteria. Duplicate delivery and stale tokens could not accept a result. |
| Invalid proposal or equivalent repeat | Rejected before execution | One decision charged. Invalid tool, URL, scope and creator arguments did not reach a tool. |

Identical dining inputs produced at least four materially different paths as the catalog changed. Successful and incomplete qualification retained the same brief and work limits. Query expansion for missing commercial evidence often found the same leads. One more local search can be worthwhile when more creators would fill the comparison or placement requirement. The evaluated fixtures contained no replacements. For an unverified account the history read documented which records had measurements, while the account review remained a partner-side prerequisite. No tests represented controlled evidence as genuine advertiser acceptance.

Representative JSON traces and command logs are in the review package. Action timing in `action_accepted.elapsed_ms` includes reserve, snapshot and tool work, up to the start of the accepting checkpoint. `response_bytes` is the normalized changed projection. Wall time includes dispatcher cadence and the final planning decision. Browser and native harness durations represent small controlled samples under local load. Counts and timing are not extrapolated to production catalogs or 8 GB deployment.

## Controlled runtime sample

| Browser scenario | Wall time | Creators and direct publications inspected | Tool attempts and decisions |
| --- | --- | --- | --- |
| Dining complete | 6.669 s | 2 creators and 2 publications | 4 attempts, 5 decisions |
| Missing audience | 5.137 s | 2 creators and 2 publications | 4 attempts, 5 decisions |
| Empty workspace | 3.472 s | 0 creators and 0 publications | 3 attempts, 4 decisions |
| Cancelled while queued | 0.433 s | 0 creators and 0 publications | 0 attempts, 0 decisions |

The recorded accepted tool steps ranged from 39 to 733 ms and their changed projections from 16 to 1,244 bytes. Twenty contemporaneous Core pulse requests returned HTTP 200 in 22–280 ms. Twenty Marketing capability requests returned HTTP 200 in 10–73 ms. A post-run process sample read about 137 MiB API RSS, 122 MiB dispatcher RSS, 129 MiB worker parent RSS and 119 MiB worker child RSS. RSS may count shared pages. Docker’s rootless cgroup reporting on this host repeated system-wide memory for the individual containers, so it does not provide usable isolated peak memory. The host exposed five CPUs and about 17.6 GiB RAM. These samples measured the deterministic application only.

## Optional generative planner

The operational and requested mode is deterministic. The existing `commercial-lexical-v1` purpose bundle does not authorize generative processing of reviewed creator, recommendation or company evidence. PR29A therefore omits a local inference adapter and keeps the model count at zero. The typed proposal tests inject malformed and disallowed action data directly into the controller. They make no model request and measure no inference reliability.

Qwen3-4B-Instruct-2507 is an Apache-2.0 4B instruction model and a possible later accuracy candidate. The first-party model card identifies that exact revision and provides original weights. A first-party GGUF for that exact candidate was not verified in this evaluation. Independently review any third-party quantization provenance or reproduce conversion from pinned official weights before accepting an artifact. [Qwen3-4B-Instruct-2507 model card](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)

Qwen2.5-1.5B-Instruct is a smaller Apache-2.0 candidate with a Qwen-published `Q4_K_M` GGUF and first-party llama.cpp usage instructions. It is the first suggested resource comparison candidate if separately approved. Artifact provenance and documented runtime support are distinct from planning accuracy, Cantonese reliability and deployment qualification. [Qwen2.5 GGUF card](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) · [Official Q4_K_M artifact](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/qwen2.5-1.5b-instruct-q4_k_m.gguf)

For a future approved bench, pin a llama.cpp release, model revision, quantization and SHA-256. Start a CPU-only, loopback-only server with a 2,048-token context, parallelism one and a small JSON generation limit. Use the installed build’s documented `response_format` JSON schema support and enforce an application timeout independently. Generate proposals from synthetic briefs and structural availability only. Check every response against the strict local action schema and policy controller. Compare English, Cantonese and Chinese action quality, constraint adherence and replanning against the same deterministic cases. Capture median and tail latency, model RSS and combined system usage with the existing services running on the physical Windows 11 8 GB target. [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

| ID | Actual local model qualification | Status |
| --- | --- | --- |
| A-M01 | Model startup | NOT EXECUTED |
| A-M02 | Structured generation | NOT EXECUTED |
| A-M03 | English action selection | NOT EXECUTED |
| A-M04 | Cantonese and Chinese action selection | NOT EXECUTED |
| A-M05 | Constraint preservation during inference | NOT EXECUTED |
| A-M06 | Model latency | NOT EXECUTED |
| A-M07 | Model memory | NOT EXECUTED |
| A-M08 | Comparison against the operational deterministic planner | NOT EXECUTED |
