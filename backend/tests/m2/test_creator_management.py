from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import timedelta

from test_commercial_evidence import (
    DINING,
    assign_policy,
    dataset,
    evidence_bundle,
    pilot as pilot,
)
from test_company_workspaces import BASE, DATA
from test_intelligence import OP
from sqlalchemy import func, select

from backend.intelligence.research_models import ResearchRunRow
from backend.intelligence.research_preparation import prepare
from backend.tests.test_research_preparation import confirmed_request, preparation


def test_guided_receipt_preview_identity_conflict_and_versioned_correction(pilot):
    client, store, scope = pilot
    assert assign_policy(client).is_success
    route = DATA + "/operator/partner/receipts"
    options = {"company": scope.workspace, "guided": "true"}
    row = evidence_bundle("a")["profile"]
    account = row["accounts"][0]
    account.update(
        handle="@initial",
        canonical_url="https://example.invalid/initial",
        reviewed_at=row["observed_at"],
        review_ref="controlled-profile-proof",
    )
    body = dataset(row).model_dump(mode="json")

    def submit(value, **options_update):
        return client.post(
            route, params=options | options_update, headers=OP, json=value
        )

    assert client.post(route, params=options, json=body).status_code == 403
    assert submit(body, preview=True).json() == {"valid": True}
    assert store.dataset_ids(scope, None) == []
    snapshot = store.snapshot(scope)
    assert not snapshot.datasets
    approved = submit(body).json()
    assert approved["record_counts"] == {"profile": 1}
    assert submit(body).json() == approved
    assert store.snapshot(scope).datasets[0].vectors == {}
    conflict = evidence_bundle("b")["profile"]
    conflict["accounts"] = [account]
    response = submit(dataset(conflict).model_dump(mode="json"), preview=True)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "account_identity_conflict"

    lookup = DATA + "/operator/partner/creator-lookup"
    assert client.get(lookup, params={"company": scope.workspace}).status_code == 403
    current = client.get(
        lookup, params={"company": scope.workspace, "creator_id": "a"}, headers=OP
    ).json()[0]
    assert current["profile_dataset"] == approved["dataset_id"]
    assert current["imported_at"] == approved["imported_at"]
    changed = deepcopy(body)
    changed["records"][0]["accounts"][0]["handle"] = "@corrected"
    revision = {
        "expected_imported_at": approved["imported_at"],
        "dataset_id": approved["dataset_id"],
    }
    assert submit(changed, **revision, preview=True).json() == {"valid": True}
    assert store.status(scope, approved["dataset_id"]).imported_at.isoformat() != ""
    assert (
        client.get(DATA + "/partner/creators/a").json()["profile"]["data"]["accounts"][
            0
        ]["handle"]
        == "@initial"
    )
    response = submit(changed, **revision)
    assert response.is_success, response.text
    assert submit(changed, **revision).json() == response.json()
    other = deepcopy(changed)
    other["records"][0]["accounts"][0]["handle"] = "@newer"
    alternative = deepcopy(changed)
    alternative["records"][0]["accounts"][0]["handle"] = "@concurrent"
    latest = revision | {"expected_imported_at": response.json()["imported_at"]}
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(submit, value, **latest) for value in (other, alternative)
        ]
        assert sorted(result.result().status_code for result in futures) == [200, 409]
    assert (
        submit(other, **revision).status_code == 409
        or submit(alternative, **revision).status_code == 409
    )
    record = client.get(DATA + "/partner/creators/a").json()["profile"]["data"]
    assert record["creator_id"] == "a"
    assert record["accounts"][0]["account_id"] == account["account_id"]
    assert record["accounts"][0]["review_ref"] == "controlled-profile-proof"


def test_discovery_page_filters_content_correction_and_current_rights(pilot):
    client, _, scope = pilot
    assert assign_policy(client).is_success
    dest = {"company": scope.workspace}
    path = DATA + "/operator/partner/datasets/"
    directory = DATA + "/partner/creators"
    for key in ("a", "b", "lead"):
        bundle = evidence_bundle(key)
        if key == "lead":
            bundle["profile"]["accounts"][0].pop("identity_review")
            bundle.pop("performance")
        for row in bundle.values():
            result = client.put(
                path + row["id"],
                params=dest,
                headers=OP,
                json=dataset(row).model_dump(mode="json"),
            )
            assert result.is_success, result.text
    search = dict(
        query="dining",
        platform="youtube",
        language="yue",
        market="HK",
        topic="affordable_neighbourhood_restaurant",
        recent_days=90,
        verified=True,
        comparable=True,
        audience=True,
        firm_quote=True,
        sort="name",
        limit=1,
    )
    first = client.get(directory, params=search).json()
    assert first["total"] == 2
    assert first["creators"][0]["profile"]["data"]["creator_id"] == "a"
    next_page = search | {
        "offset": first["next_offset"],
        "page_revision": first["page_revision"],
    }
    second = client.get(directory, params=next_page).json()
    assert second["creators"][0]["profile"]["data"]["creator_id"] == "b"
    assert "next_offset" not in second
    comparison = directory + "/compare"
    rows = client.post(
        comparison, json={"platform": "youtube", "creator_ids": ["a", "lead"]}
    ).json()["creators"]
    assert rows[0]["performance_basis"]["youtube"]["scope"] == "organic"
    assert rows[0]["historical"]["median_views"]["value"] == "0"
    assert rows[1]["historical"]["median_views"]["value"] is None
    assert rows[0]["audiences"][0]["data"]["basis"] == "opt_in_survey_respondents"
    assert rows[0]["audiences"][0]["data"]["denominator"] == 30
    profile = client.get(directory + "/a/content").json()
    assert (
        profile["posts"][0]["content"]["data"]["format_review"] == "standard-video-v1"
    )
    current = client.get(path + "a-post", params=dest, headers=OP).json()
    row = evidence_bundle("a")["content"]
    row["published_at"] += timedelta(microseconds=1)
    corrected = dataset(row).model_dump(mode="json")
    replace = dest | {"expected_imported_at": current["imported_at"]}
    assert client.put(
        path + "a-post", params=replace, headers=OP, json=corrected
    ).is_success
    row["account_id"] = "b-account"
    updated = client.get(path + "a-post", params=dest, headers=OP).json()
    rejected = client.put(
        path + "a-post",
        params=dest | {"expected_imported_at": updated["imported_at"]},
        headers=OP,
        json=dataset(row).model_dump(mode="json"),
    )
    assert rejected.status_code == 409
    assert (
        client.get(
            directory + "/a/content", params={"page_revision": profile["page_revision"]}
        ).status_code
        == 409
    )
    post = client.get(directory + "/a/content").json()["posts"][0]
    assert post["performance"] is None
    assert "measurement_window_start_mismatch" in post["non_comparable"][0]["reasons"]
    assert client.get(directory, params=next_page).status_code == 409
    assert client.delete(path + "b-profile", params=dest, headers=OP).is_success
    assert client.get(directory + "/b").status_code == 404
    assert client.post(comparison, json={"creator_ids": ["a", "b"]}).json()[
        "unavailable_ids"
    ] == ["b"]


def test_confirmed_creator_readiness_is_contextual_read_only_and_rechecks_policy(pilot):
    client, store, scope = pilot
    assert assign_policy(client).is_success
    for key in ("a", "b"):
        for row in evidence_bundle(key).values():
            store.ingest(scope, row["id"], dataset(row))
    research = BASE + "/research-runs"
    raw = preparation().model_dump(mode="json")
    raw["brief"].update(
        campaign=DINING,
        product="Hong Kong dining",
        test_share=60,
        max_evidence_age_days=90,
    )
    from backend.intelligence.research_preparation_contracts import ResearchPreparation

    def confirm():
        proposal = prepare(scope.workspace, ResearchPreparation.model_validate(raw))
        response = client.post(
            research, json=confirmed_request(proposal).model_dump(mode="json")
        )
        assert response.is_success, response.text
        return response.json()

    full = confirm()
    raw["brief"]["campaign"] = DINING | {"required_facts": ["unavailable_fact"]}
    missing = confirm()
    for run, state in ((full, "eligible"), (missing, "blocked")):
        path = research + "/" + run["id"] + "/creator-readiness"
        response = client.post(path, json={"creator_ids": ["a", "unknown"]})
        assert response.is_success, response.text
        result = response.json()
        assert result["creators"][0]["state"] == state, result
        assert result["creators"][1]["state"] == "unavailable"
        assert client.get(research + "/" + run["id"]).json() == run
    with store.sessions() as session:
        assert session.scalar(select(func.count()).select_from(ResearchRunRow)) == 2


def test_quote_and_survey_history_distinguishes_unavailable_from_zero(pilot):
    client, store, scope = pilot
    assert assign_policy(client).is_success
    bundle = evidence_bundle("a")
    for row in bundle.values():
        store.ingest(scope, row["id"], dataset(row))
    quote = bundle["quote"]
    for row in (
        dict(quote, id="usd-zero", currency="USD", amount_minor=0),
        dict(quote, id="indicative", quote_type="indicative", amount_minor=None),
        dict(
            quote,
            id="expired",
            observed_at=quote["observed_at"] - timedelta(days=3),
            valid_until=quote["observed_at"],
        ),
        dict(
            bundle["audience"],
            id="past-survey",
            market="GB",
            period_start=quote["observed_at"] - timedelta(days=150),
            period_end=quote["observed_at"] - timedelta(days=100),
        ),
    ):
        store.ingest(scope, row["id"], dataset(row))
    path = DATA + "/partner/creators/a"
    profile = client.get(path).json()
    assert {item["data"]["id"] for item in profile["quotes"]} == {"a-quote", "usd-zero"}
    terms = {item["data"]["id"]: item["data"] for item in profile["commercial_quotes"]}
    assert (
        terms["usd-zero"]["currency"] == "USD"
        and terms["usd-zero"]["amount_minor"] == 0
    )
    assert terms["indicative"]["quote_type"] == "indicative"
    assert terms["indicative"]["amount_minor"] is None
    assert set(terms) == {"a-quote", "usd-zero", "indicative", "expired"}
    assert profile["past_audiences"][0]["market"] == "GB"
    assert "share" not in profile["past_audiences"][0]
    store.withdraw(scope, "usd-zero")
    refreshed = client.get(path).json()
    assert all(
        item["data"]["id"] != "usd-zero" for item in refreshed["commercial_quotes"]
    )
    assert client.get(DATA + "/partner/creators/unknown").status_code == 404
