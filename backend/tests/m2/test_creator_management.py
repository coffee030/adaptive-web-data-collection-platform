from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import timedelta

import pytest
from test_commercial_evidence import (
    DINING,
    assign_policy,
    dataset,
    evidence_bundle,
    pilot as pilot,
)
from test_company_workspaces import BASE, DATA
from test_intelligence import OP, WORKSPACE
from sqlalchemy import func, select

from backend.intelligence.research_models import ResearchRunRow
from backend.intelligence.research_preparation import prepare
from backend.intelligence.store import Config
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
    receipt = client.get(path + "b-profile", params=dest, headers=OP).json()
    assert client.delete(
        path + "b-profile",
        params=dest | {"expected_imported_at": receipt["imported_at"]},
        headers=OP,
    ).is_success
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
    receipt = store.status(scope, "usd-zero")
    store.withdraw(scope, "usd-zero", receipt.imported_at)
    refreshed = client.get(path).json()
    assert all(
        item["data"]["id"] != "usd-zero" for item in refreshed["commercial_quotes"]
    )
    assert client.get(DATA + "/partner/creators/unknown").status_code == 404


def test_reviewed_dataset_versions_are_required_by_direct_operator_routes(pilot):
    client, store, scope = pilot
    assert assign_policy(client).is_success
    path = DATA + "/operator/partner/datasets/a-profile"
    destination = {"company": scope.workspace}
    profile = evidence_bundle("a")["profile"]

    def put(name, **params):
        return client.put(
            path,
            headers=OP,
            params=destination | params,
            json=dataset(dict(profile, name=name)).model_dump(mode="json"),
        )

    first = put("Original")
    assert first.status_code == 200
    assert put("Original").json() == first.json()
    version = first.json()["imported_at"]
    missing = put("Correction", guarded=False)
    assert missing.status_code == 409
    assert missing.json()["error"]["code"] == "replacement_version_required"
    assert (
        put(
            "Correction", company="wrong-company", expected_imported_at=version
        ).status_code
        == 404
    )

    names = ("Correction A", "Correction B")
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(put, name, expected_imported_at=version) for name in names
        ]
        results = [future.result() for future in futures]
    assert sorted(result.status_code for result in results) == [200, 409]
    winner = next(index for index, result in enumerate(results) if result.is_success)
    accepted = results[winner].json()
    assert put(names[winner], expected_imported_at=version).json() == accepted
    stale = results[1 - winner]
    assert stale.json()["error"]["code"] == "replacement_conflict"

    def withdraw(**params):
        return client.delete(path, headers=OP, params=destination | params)

    missing = withdraw()
    assert missing.status_code == 409
    assert missing.json()["error"]["code"] == "withdrawal_version_required"
    assert withdraw(expected_imported_at=version).status_code == 409
    assert client.get(path, headers=OP, params=destination).json() == accepted

    # A stale deployment cannot replace data or bypass the durable withdrawal guard.
    active = client.app.state.intelligence
    original_config = active.config
    active.config = Config(workspace=WORKSPACE)
    policy_mismatch = put("Correction C", expected_imported_at=accepted["imported_at"])
    assert policy_mismatch.status_code == 409
    assert policy_mismatch.json()["error"]["code"] == "commercial_policy_unavailable"
    assert withdraw().status_code == 409
    assert withdraw(expected_imported_at=accepted["imported_at"]).status_code == 204
    active.config = original_config
    retired = put(names[winner])
    assert retired.status_code == 409
    assert retired.json()["error"]["code"] == "dataset_withdrawn"


@pytest.mark.parametrize("strict", [True, False])
def test_discovery_performance_labels_use_the_selected_measurement_basis(pilot, strict):
    client, store, scope = pilot
    if strict:
        assert assign_policy(client).is_success
    else:
        store.config = Config(workspace=WORKSPACE, controlled_fixtures=True)
        client.app.state.intelligence.config = store.config

    for key in ("a", "missing", "unavailable", "paid", "combined", "different"):
        bundle = evidence_bundle(key)
        performance = bundle["performance"]
        if key == "missing":
            del bundle["performance"]
        elif key == "unavailable":
            performance.update(views=None, likes=None, comments=None)
        elif key in ("paid", "combined"):
            performance["measurement"]["scope"] = key
        elif key == "different":
            performance["measurement"]["definition"] = "youtube-engaged-views-v1"
        if not strict and key in ("a", "unavailable"):
            performance.pop("measurement")
        for row in bundle.values():
            body = dataset(row) if strict else dataset(row, purposes=None)
            store.ingest(scope, row["id"], body)

    uri = DATA + "/partner/creators"
    response = client.get(uri, params={"platform": "youtube", "sort": "views"})
    assert response.is_success, response.text
    rows = response.json()["creators"]
    assert rows[0]["profile"]["data"]["creator_id"] == "a"
    observed = "verified_organic" if strict else "legacy_unverified"
    assert {
        row["profile"]["data"]["creator_id"]: row["performance_availability"]
        for row in rows
    } == {
        "a": observed,
        "missing": "unavailable",
        "unavailable": "non_comparable",
        "paid": "non_comparable",
        "combined": "non_comparable",
        "different": "non_comparable",
    }
    comparable = client.get(
        uri, params={"comparable": True, "platform": "youtube"}
    ).json()
    assert [row["performance_availability"] for row in comparable["creators"]] == [
        observed
    ]
    profile = client.get(uri + "/a").json()
    assert profile["performance_basis"]["youtube"]["availability"] == observed
    assert profile["historical"]["median_views"]["value"] == "0"
    excluded = client.get(uri + "/unavailable").json()
    assert excluded["performance_basis"]["youtube"]["availability"] == "non_comparable"
    assert excluded["historical"]["median_views"]["value"] is None
