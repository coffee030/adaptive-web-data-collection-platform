# Voluntary creator and agency data intake

These blanks support preparation and operator review. An empty or completed template alone is neither proof of permission nor a completed legal agreement. Obtain, verify and retain a separate written agreement or equivalent evidence of permissions before using any data. The team may send the outreach draft manually after review. No invitation was sent in PR28A.

- [Participant information and permissions](participant-information.md) covers the explanation and review record.
- [Field review](field-review.csv) is an empty private worksheet for supporting facts that the M2 JSON does not encode. Make a local, access-controlled copy and retain only needed information.
- [M2 JSON templates](m2-dataset-templates.json) contains five distinct empty dataset bodies, updated for PR28B-1. The enclosing array is a workbook convention. The API takes one object per request. Null required fields and false purpose flags intentionally fail validation or grant checks until completed and reviewed.
- [Manual outreach draft](outreach.md) is available for an operator to adapt.

## Field mapping and upload

| Template | Minimum preparation |
| --- | --- |
| `creator_profile` | Select an internal creator key and stable account IDs. Confirm account control or representative mandate before marking `identity_review: "verified-v1"`. Cross-reference the supporting proof privately. |
| `creator_authored` | Use a stable platform post `id` and account ID. Give Cantonese the explicit `yue` tag when supported. Populate approved text and reviewed fact tokens. Record the supported format in `format_review` and retain its proof privately. |
| `creator_first_party_performance` | Link the post and matching account. Preserve actual dates with seconds and fractional seconds, the independent scope and the versioned definition. Strict comparison uses independently verified organic scope and the exact interval from publication to seven elapsed days later. Unknown counts remain null. Use zero only if observed. |
| `creator_opt_in_survey` | Use an aggregate respondent denominator and share for `HK`, an explicit period and the independent opt-in method. Use `data_status: "observed"` only with at least 30 respondents. For a suppressed small cohort use `"suppressed"` and null for share and denominator. Retain no respondent-level data. |
| `creator_quote` | Map issue date to `observed_at`. Use `dedicated_video` for dining or `short_video` for skincare, `HKD` and integer cents. Preserve expiry, terms and authorization. Use `firm` only for an authorized valid offer and `indicative` for guidance. Keep full terms/mandate privately and use the bounded `terms` text plus the proof reference. |

All dates need an offset. Use opaque IDs of up to 64 characters matching the contract. Supply public links or keep proof private with an opaque reference. Keep M1 and other restricted platform payloads outside this intake. Names, evidence references, terms and links can appear to permitted company readers and authenticated MCP clients. Use separate grants per creator and origin with consistent `owner_ref = creator_id`, a verified private `authorization_ref`, attribution and future expiry. Select the company and record the independent purposes in the lexical-only bundle. Defer intake when any required permission is absent. Approve `company_plan_export` only when expressly covered.

Select the registered company in Data Operations and supply the same ID in `reviewed_purposes.company_id`. The operator must first bind the company's decision policy. Alternatively, submit one reviewed object per request via `PUT /api/v1/marketing/intelligence/operator/partner/datasets/{dataset_id}?company={company_id}` with a private operator credential. Review the receipt and confirm the company boundary. Optional repeat delivery uses the unchanged grant and exact `expected_imported_at`. Stop application access via `DELETE` when permission is withdrawn and track deletion of source and delivery copies separately. [M2 contract](../../contracts/Marketing-M2-intelligence.md) · [Governance](../PR28A-Data-Governance.md)
