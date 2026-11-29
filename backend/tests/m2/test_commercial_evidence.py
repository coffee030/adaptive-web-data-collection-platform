import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text, update
from sqlalchemy.exc import DBAPIError
from test_company_research import advance
from test_company_workspaces import BASE, DATA, DRAFT
from test_confirmed_research import migrate
from test_intelligence import CUSTOMER_TOKEN, OP, OPERATOR_TOKEN, WORKSPACE

from backend.api.app import create_app
from backend.intelligence.catalog import Catalog
from backend.intelligence.contracts import ORIGINS, Campaign, ImportDataset
from backend.intelligence.indexing import Indexing
from backend.intelligence.models import DatasetRow
from backend.intelligence.recommend import recommend
from backend.intelligence.research_preparation import prepare
from backend.intelligence.research_runs import ResearchRuns, owned, start
from backend.intelligence.store import Config, Dataset, Scope, Snapshot
from backend.marketing.store import MarketingError
from backend.tests.test_research_preparation import confirmed_request, preparation

PURPOSES = {
    "version": "commercial-lexical-v1",
    "company_id": WORKSPACE,
    "lexical_index_and_retrieval": True,
    "local_analytics": True,
    "commercial_recommendation": True,
    "customer_display": True,
    "authenticated_mcp_disclosure": True,
    "local_embeddings": False,
}
DINING = {
    "description": "Affordable neighbourhood restaurant dining reviews",
    "objective": "awareness",
    "platform": "youtube",
    "deliverable": "dedicated_video",
    "currency": "HKD",
    "market": "HK",
    "language": "yue",
    "budget_minor": 2_000_000,
}
SKINCARE = {
    **DINING,
    "description": "Skincare and sunscreen reviews on Instagram",
    "platform": "instagram",
    "deliverable": "short_video",
    "budget_minor": 5_000_000,
}
NOW = datetime.now(UTC).replace(microsecond=123456)


def evidence_bundle(creator, campaign=DINING):
    platform, deliverable = campaign["platform"], campaign["deliverable"]
    is_dining = platform == "youtube"
    published = NOW - timedelta(days=12)
    observed = NOW - timedelta(days=1)
    fields = {
        "creator_id": creator,
        "evidence_ref": "controlled-" + creator,
        "observed_at": observed,
    }
    account = creator + "-account"
    post = creator + "-post"
    return {
        "profile": dict(
            fields,
            kind="profile",
            id=creator + "-profile",
            name="Fixture " + creator,
            accounts=[
                {
                    "platform": platform,
                    "account_id": account,
                    "identity_review": "verified-v1",
                }
            ],
        ),
        "content": dict(
            fields,
            kind="content",
            id=post,
            platform=platform,
            account_id=account,
            published_at=published,
            text=campaign["description"],
            languages=["yue"],
            reviewed_facts=[
                "affordable_neighbourhood_restaurant"
                if is_dining
                else "skincare_sunscreen_review"
            ],
            format_review="standard-video-v1" if is_dining else "short-video-v1",
        ),
        "performance": dict(
            fields,
            kind="performance",
            id=creator + "-organic",
            platform=platform,
            post_id=post,
            window_end=published + timedelta(days=7),
            views=0 if creator == "a" else 600,
            likes=0,
            comments=0,
            measurement={
                "scope": "organic",
                "account_id": account,
                "window_start": published,
                "definition": "youtube-video-views-v1"
                if is_dining
                else "instagram-reel-views-v1",
                "review": "independent-v1",
            },
        ),
        "quote": dict(
            fields,
            kind="quote",
            id=creator + "-quote",
            platform=platform,
            deliverable=deliverable,
            currency=campaign["currency"],
            amount_minor=900_000,
            quote_type="firm",
            valid_until=NOW + timedelta(days=5),
            terms="Controlled placement",
        ),
        "audience": dict(
            fields,
            kind="audience",
            id=creator + "-survey",
            platform=platform,
            market="HK",
            period_start=NOW - timedelta(days=40),
            period_end=NOW - timedelta(days=10),
            denominator=30,
            share="0",
            data_status="observed",
        ),
    }


def dataset(row, *, synthetic=False, purposes=PURPOSES, export=True):
    return ImportDataset.model_validate(
        {
            "grant": {
                "origin": "synthetic" if synthetic else ORIGINS[row["kind"]],
                "authorization_ref": "controlled-review",
                "owner_ref": row["creator_id"],
                "attribution": "Controlled synthetic evidence",
                "expires_at": NOW + timedelta(days=30),
                "pilot_analytics": True,
                "commercial_display": True,
                "company_plan_export": export,
                "reviewed_purposes": purposes,
            },
            "records": [row],
        }
    )


@pytest.mark.parametrize(
    ("policy", "fields", "test_cap"),
    [
        ("dining-v1", DINING, 1_200_000),
        ("skincare-v1", SKINCARE, 3_000_000),
    ],
)
def test_commercial_evidence_cohorts(policy, fields, test_cap):
    from backend.intelligence.semantic import character_grams, content_key

    rows = []
    for creator in ("a", "b", "no-metrics", "partial", "no-survey", "unverified"):
        if creator == "b" and policy == "skincare-v1":
            continue
        bundle = evidence_bundle(creator, fields)
        if creator == "no-metrics":
            bundle["performance"]["views"] = None
        if creator == "partial":
            bundle["performance"]["likes"] = None
        if creator == "no-survey":
            del bundle["audience"]
        if creator == "unverified":
            del bundle["profile"]["accounts"][0]["identity_review"]
            del bundle["content"]["format_review"]
        rows.extend(bundle.values())
    organic = evidence_bundle("a", fields)["performance"]
    exclusions = {
        "paid": ("measurement_scope_paid", {"scope": "paid"}),
        "combined": ("measurement_scope_combined", {"scope": "combined"}),
        "unknown": ("measurement_scope_unknown", {"scope": "unknown"}),
        "definition": (
            "incompatible_metric_definition",
            {"definition": "youtube-engaged-views-v1"},
        ),
        "start": (
            "measurement_window_start_mismatch",
            {
                "window_start": organic["measurement"]["window_start"]
                + timedelta(microseconds=1)
            },
        ),
        "account": ("measurement_account_mismatch", {"account_id": "other-account"}),
        "window": ("measurement_window_end_mismatch", {}),
        "legacy": ("legacy_measurement_basis", None),
        "null": ("measurement_counts_unavailable", {}),
    }
    for key, (_, changes) in exclusions.items():
        row = dict(organic, id="excluded-" + key, observed_at=NOW, views=10_000)
        row["measurement"] = (
            None if changes is None else {**organic["measurement"], **changes}
        )
        if key == "window":
            row["window_end"] += timedelta(microseconds=1)
        if key == "null":
            row.update(views=None, likes=None, comments=None)
        rows.append(row)
    sources = [
        Dataset(
            row["id"],
            dataset(
                row,
                synthetic=True,
                purposes=None if row["id"] == "excluded-legacy" else PURPOSES,
            ),
            {content_key(row["text"]): character_grams(row["text"])}
            if row["kind"] == "content"
            else {},
            {},
            "ready",
        )
        for row in rows
    ]
    catalog = Catalog(Snapshot(NOW, sources, "fixture", policy))
    post = catalog.creators["a"].posts[0]
    assert post.performance.data.id == "a-organic"
    by_id = {item.observation.data.id: item.reasons for item in post.non_comparable}
    for key, (reason, _) in exclusions.items():
        assert reason in by_id["excluded-" + key]
    history = catalog.creators["a"].history(fields["platform"])
    assert history.median_views.value == 0
    assert history.median_interactions.value == 0
    assert history.interaction_rate.value is None
    assert (
        catalog.creators["no-metrics"].history(fields["platform"]).median_views.value
        is None
    )
    assert post.performance.evidence.origin == "synthetic"
    assert catalog.creators["a"].record.evidence.origin == "synthetic"

    for cap, expected in [
        (fields["budget_minor"], ["a", "b"] if policy == "dining-v1" else ["a"]),
        (test_cap, ["b"] if policy == "dining-v1" else ["a"]),
    ]:
        campaign = Campaign.model_validate({**fields, "budget_minor": cap})
        result = recommend(catalog, campaign, "partner", None, expected_cap=cap)
        candidates = {row.creator_id: row for row in result.recommendations}
        assert result.plan.selected == expected
        assert result.plan.total_minor <= cap
        assert candidates["no-metrics"].utility > 0
        assert candidates["no-metrics"].quote
        assert (
            "comparable_organic_performance_required"
            in candidates["no-metrics"].limitations
        )
        assert "observed_market_survey_required" in candidates["no-survey"].limitations
        assert (
            "comparable_organic_performance_required"
            in candidates["partial"].limitations
        )
        assert (
            "verified_creator_account_required" in candidates["unverified"].limitations
        )
        assert not any(
            candidates[key].eligible
            for key in ("no-metrics", "partial", "no-survey", "unverified")
        )
        assert result.comparison_required_creators == (
            2 if policy == "dining-v1" else None
        )
        if policy == "dining-v1":
            assert result.comparison_eligible_creators == 2
            single = recommend(
                catalog,
                campaign.model_copy(update={"shortlist": ["b"]}),
                "partner",
                None,
            )
            assert single.plan.selected == []
            assert single.decision_blockers == ["eligible_comparison_creators_required"]


@pytest.fixture
def pilot(pg_engine, sessions, monkeypatch, tmp_path):
    for key, value in {
        "MARKETING_PILOT_PASSWORD": "controlled-browser-password",
        "MARKETING_PARTNER_WORKSPACE": WORKSPACE,
        "MARKETING_CUSTOMER_TOKEN": CUSTOMER_TOKEN,
        "MARKETING_OPERATOR_TOKEN": OPERATOR_TOKEN,
        "MARKETING_COMMERCIAL_POLICIES": f"{WORKSPACE}=dining-v1",
    }.items():
        monkeypatch.setenv(key, value)
    app = create_app(engine=pg_engine, evidence_root=tmp_path)
    credentials = {"username": "pilot-member", "password": "controlled-member-password"}
    with TestClient(app, base_url="http://localhost") as client:
        created = client.post(
            BASE + "/registry",
            headers=OP,
            json={
                **credentials,
                "name": "Controlled commercial pilot",
                "claim_existing_pilot": True,
            },
        )
        assert created.status_code == 201, created.text
        assert created.json()["id"] == WORKSPACE
        assert client.post(BASE + "/session", json=credentials).status_code == 200
        yield (
            client,
            Indexing(sessions, app.state.intelligence.config),
            Scope("partner", WORKSPACE),
        )


def test_strict_api_research_export_withdrawal_and_company_boundary(pilot, sessions):
    client, store, scope = pilot
    sources = DATA + "/operator/partner/datasets/"
    destination = {"company": scope.workspace}
    for creator in ("a", "b", "lead"):
        for kind, row in evidence_bundle(creator).items():
            if creator == "lead" and kind == "audience":
                continue
            body = dataset(row, export=creator != "lead")
            result = client.put(
                sources + row["id"],
                params=destination,
                headers=OP,
                json=body.model_dump(mode="json"),
            )
            assert result.status_code == 200, result.text
    direct = DATA + "/partner/campaign-briefs"
    report = client.post(direct, json=DINING)
    assert report.status_code == 200
    assert report.json()["plan"]["selected"] == ["a", "b"]
    assert report.json()["allocation_export_receipt"] is None
    assert (
        client.post(direct, json={**DINING, "decision_policy": "legacy"}).status_code
        == 422
    )
    assert (
        client.post(
            direct, json={k: v for k, v in DINING.items() if k != "language"}
        ).json()["plan"]["selected"]
        == []
    )
    assert (
        client.post(
            direct, json=DINING, headers={"X-Harbourline-Company": "other-company"}
        ).status_code
        == 409
    )
    uri = BASE + "/campaigns/" + str(uuid4())
    assert (
        client.put(
            uri, json={"version": 0, "draft": {**DRAFT, "evaluation": DINING}}
        ).status_code
        == 200
    )
    response = client.get(
        uri + "/export", params={"version": 1, "allocation": "0" * 64}
    )
    assert response.status_code == 403
    for kind, row in evidence_bundle("lead").items():
        if kind != "audience":
            assert (
                client.put(
                    sources + row["id"],
                    params=destination,
                    headers=OP,
                    json=dataset(row).model_dump(mode="json"),
                ).status_code
                == 200
            )
    receipt = client.post(direct, json=DINING).json()["allocation_export_receipt"]
    exported = client.get(uri + "/export", params={"version": 1, "allocation": receipt})
    assert (
        exported.status_code == 200 and "Confirmed creator spend (HKD)" in exported.text
    )

    runs = BASE + "/research-runs"
    body = {
        "request_key": str(uuid4()),
        "brief": {
            "campaign": DINING,
            "product": "Hong Kong affordable neighbourhood restaurant",
            "audience": "Hong Kong Cantonese viewers",
            "max_evidence_age_days": 90,
        },
    }
    initial = client.post(runs, json=body)
    assert initial.status_code == 200, initial.text
    run_id = initial.json()["id"]
    assert client.post(runs, json=body).json() == initial.json()
    runner = ResearchRuns(sessions, store.config)
    for _ in range(3):
        advance(runner)
    result_url = runs + "/" + run_id + "/results"
    result = client.get(result_url)
    assert result.status_code == 200, result.text
    full, test = result.json()["strategies"]
    assert full["selected"] == ["a", "b"]
    assert test["selected"] == ["b"]
    assert test["comparison_eligible_creators"] == 2
    assert result.json()["decision_policy"] == "dining-v1"
    unbound = ResearchRuns(sessions, Config())
    with sessions() as session, pytest.raises(MarketingError) as changed:
        unbound.results(session, scope.workspace, run_id)
    assert changed.value.code == "research_policy_changed"
    with sessions.begin() as session:
        session.execute(
            update(DatasetRow)
            .where(DatasetRow.dataset_id == "b-survey")
            .values(expires_at=NOW - timedelta(days=1))
        )
    assert client.post(direct, json=DINING).json()["plan"]["selected"] == []
    assert (
        client.delete(sources + "a-organic", params=destination, headers=OP).status_code
        == 204
    )
    assert client.get(result_url).json()["error"]["code"] == "research_evidence_changed"
    assert client.post(direct, json=DINING).json()["plan"]["selected"] == []
    assert (
        client.get(
            uri + "/export", params={"version": 1, "allocation": receipt}
        ).status_code
        == 403
    )


def test_intake_refresh_and_index_permissions(pilot, sessions, monkeypatch):
    client, store, scope = pilot
    content = evidence_bundle("a")["content"]
    path = DATA + "/operator/partner/datasets/content"
    destination = {"company": scope.workspace}
    for purpose in (
        "authenticated_mcp_disclosure",
        "commercial_recommendation",
        "customer_display",
        "lexical_index_and_retrieval",
        "local_analytics",
        "local_embeddings",
        "company_id",
    ):
        bad = {**PURPOSES, purpose: not PURPOSES[purpose]}
        if purpose == "company_id":
            bad[purpose] = "different"
        response = client.put(
            path,
            headers=OP,
            params=destination,
            json=dataset(content, purposes=bad).model_dump(mode="json"),
        )
        assert response.status_code == 403, purpose
    response = client.put(
        path,
        headers=OP,
        params=destination,
        json=dataset(content, purposes=None).model_dump(mode="json"),
    )
    assert response.json()["error"]["code"] == "purpose_review_required"
    response = client.put(
        path,
        headers=OP,
        params=destination,
        json=dataset(content, synthetic=True).model_dump(mode="json"),
    )
    assert response.status_code == 403
    assert store.dataset_ids(scope, None) == []
    unsafe = dict(
        content, source_url="https://example.invalid/proof?access_token=fixture-only"
    )
    with pytest.raises(MarketingError, match="opaque reference"):
        store.ingest(scope, "content", dataset(unsafe))
    seed = Indexing(
        sessions,
        Config(
            workspace=WORKSPACE, model_dir=Path("fixture"), controlled_fixtures=True
        ),
    )
    old = seed.ingest(scope, "content", dataset(content, purposes=None))
    tickets = []
    assert seed.dispatch(lambda *args: tickets.append(args))
    new = store.ingest(scope, "content", dataset(content))
    assert new.state == "ready"
    with pytest.raises(MarketingError, match="review"):
        store.ingest(scope, "content", dataset(content, purposes=None))
    with pytest.raises(MarketingError, match="review"):
        store.ingest(
            scope,
            "content",
            dataset(content, export=False),
            expected_imported_at=old.imported_at,
        )
    assert store.status(scope, "content").imported_at == new.imported_at

    def unauthorized(*args):
        pytest.fail("The indexing path attempted unauthorized embedding")

    monkeypatch.setattr("backend.intelligence.indexing.embed", unauthorized)
    monkeypatch.setattr("backend.intelligence.retrieval.embed", unauthorized)
    seed.execute(*tickets[0])
    assert not seed.dispatch(unauthorized)
    with sessions.begin() as session:
        row = session.scalar(select(DatasetRow))
        assert row.vectors == {} and row.claim is None
        # Spoof a stale representation left by a previous index version or deployment.
        from backend.intelligence.semantic import INDEX_VERSION, content_key

        row.vectors = {content_key(content["text"]): [1.0]}
        row.model_version = INDEX_VERSION
    with_model = Indexing(
        sessions,
        Config(
            model_dir=Path("fixture"), commercial_policies=((WORKSPACE, "dining-v1"),)
        ),
    )
    snapshot = with_model.snapshot(scope)
    assert snapshot.datasets[0].vectors == {}
    assert snapshot.datasets[0].body.grant.company_plan_export
    assert seed.snapshot(scope).datasets == []
    assert not with_model.dispatch(unauthorized)
    with sessions.begin() as session:
        session.execute(update(DatasetRow).values(expires_at=NOW - timedelta(days=2)))
    assert not with_model.snapshot(scope).datasets
    assert not client.post(DATA + "/partner/campaign-briefs", json=DINING).json()[
        "plan"
    ]["selected"]


def test_running_legacy_embedding_cannot_commit_after_reauthorization(
    pilot, sessions, monkeypatch
):
    _, reviewed, scope = pilot
    legacy = Indexing(
        sessions,
        Config(
            workspace=WORKSPACE,
            model_dir=Path("fixture"),
            controlled_fixtures=True,
        ),
    )
    content = evidence_bundle("a")["content"]
    legacy.ingest(scope, "content", dataset(content, purposes=None))
    tickets = []
    assert legacy.dispatch(lambda *args: tickets.append(args))

    def replace_during_inference(_, texts):
        reviewed.ingest(scope, "content", dataset(content))
        assert texts == [content["text"]]
        return [[1.0]]

    monkeypatch.setattr("backend.intelligence.indexing.embed", replace_during_inference)
    legacy.execute(*tickets[0])
    with sessions() as session:
        row = session.scalar(select(DatasetRow))
        assert row.claim is None and row.model_version is None and row.vectors == {}
    assert reviewed.snapshot(scope).datasets[0].body.grant.reviewed_purposes is not None


@pytest.mark.parametrize("pg_engine", ["0034"], indirect=True)
def test_0034_upgrade_preserves_frozen_payload_and_persists_new_policy(
    pg_engine, sessions
):
    request = confirmed_request(prepare("one", preparation()))
    old_id = uuid4()
    frozen = {"reviewed": "opaque prior snapshot for migration byte preservation"}
    with pg_engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO marketing_companies (id, name) VALUES ('one', 'Controlled upgrade')"
            )
        )
        connection.execute(
            text("""
            INSERT INTO company_research_runs
                (id, company_id, request_key, brief, state, created_at, updated_at,
                 due_at, attempts, sources, criteria_version, confirmed_criteria, revision)
            VALUES (:id, 'one', :key, CAST(:brief AS jsonb), 'ready', now(), now(),
                    now(), 0, '[]', 'research-criteria-v1', CAST(:frozen AS jsonb), :revision)
            """),
            {
                "id": old_id,
                "key": uuid4(),
                "brief": request.brief.model_dump_json(),
                "frozen": json.dumps(frozen),
                "revision": "a" * 64,
            },
        )
    migrate(pg_engine, "head")
    with sessions.begin() as session:
        old = owned(session, "one", old_id)
        assert old.decision_policy is None and old.confirmed_criteria == frozen
        assert old.revision == "a" * 64
        bound = start(session, "one", request, decision_policy="dining-v1")
        assert bound["decision_policy"] == "dining-v1"
        persisted = owned(session, "one", bound["id"])
        assert persisted.decision_policy == "dining-v1"
        assert "decision_policy" not in persisted.confirmed_criteria
        assert start(session, "one", request, decision_policy="skincare-v1") == bound
    with pytest.raises(DBAPIError, match="policy-bound runs"):
        migrate(pg_engine, "0034", downgrade=True)
