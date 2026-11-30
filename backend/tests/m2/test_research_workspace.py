"""Company research workspace on the accepted native PostgreSQL fixture."""

from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, update
from test_agent_research import (
    AGENTS,
    COMPANY,
    CREDENTIALS,
    LEGACY,
    campaign_request,
    finish,
    launch,
    publish_rows,
    seed,
    submission,
)
from test_agent_research import workspace as workspace

from test_commercial_evidence import DINING, evidence_bundle
from test_company_research import advance
from test_confirmed_research import migrate

from backend.application.jobs import database_now

from backend.intelligence.agent_models import AgentRunRow
from backend.intelligence.hybrid_models import AcquisitionOperationRow
from backend.intelligence.research_models import ResearchRunRow
from backend.intelligence.research_runs import ResearchRuns
from backend.marketing.company_models import CompanySessionRow


WORKSPACE = COMPANY + "/research-workspace"


def path(run_id, mode="agent"):
    return f"{WORKSPACE}/{mode}/{run_id}"


def followup(client, parent, *, mode="standard", budget=None, request_key=None):
    prep = campaign_request()
    if budget is not None:
        prep["brief"]["campaign"]["budget_minor"] = budget
    response = client.post(
        parent + "/followups/prepare",
        json={
            "mode": mode,
            "preparation": prep,
            "request_key": request_key or str(uuid4()),
        },
    )
    assert response.status_code == 200, response.text
    preview = response.json()
    proposal = preview["proposal"]
    assert preview["review_token"], preview
    return preview, {
        "mode": mode,
        "review_token": preview["review_token"],
        "request": {
            **proposal["preparation"],
            "request_key": preview["request_key"],
            "confirmation": {
                "action": "confirm",
                "version": proposal["finalized"]["version"],
                "proposal_fingerprint": proposal["fingerprint"],
            },
        },
    }


def test_history_lineage_confirmation_and_replay(workspace, sessions, pg_engine):
    client, runs, _ = workspace
    parent = launch(client)
    parent_path = path(parent["id"])
    assert client.get(parent_path).json()["run"]["lifecycle"] == "queued"
    client.post(parent_path + "/cancel").raise_for_status()
    previous = client.get(parent_path).json()
    assert previous["run"]["lifecycle"] == "cancelled"
    preview, body = followup(client, parent_path, budget=1900000)
    assert {
        "field": "campaign.budget_minor",
        "previous": 2000000,
        "proposed": 1900000,
    } in preview["changes"]
    assert previous == client.get(parent_path).json()
    forged = {**body, "review_token": "1" * 64}
    assert client.post(parent_path + "/followups/start", json=forged).status_code == 409
    absent = deepcopy(body)
    del absent["request"]["confirmation"]
    assert client.post(parent_path + "/followups/start", json=absent).status_code == 422
    different_mode = {**body, "mode": "hybrid"}
    assert (
        client.post(parent_path + "/followups/start", json=different_mode).status_code
        == 409
    )
    invalid_parent = path(uuid4())
    assert (
        client.post(invalid_parent + "/followups/start", json=body).status_code == 404
    )
    assert client.get(path(parent["id"], "hybrid")).status_code == 404

    def start():
        response = client.post(parent_path + "/followups/start", json=body)
        assert response.status_code == 202, response.text
        return response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        children = list(pool.map(lambda _: start(), range(2)))
    assert children[0] == children[1]
    child = children[0]
    child_view = client.get(path(child["id"], "standard")).json()
    assert child_view["run"]["parent"] == {"mode": "agent", "id": parent["id"]}
    assert child_view["brief"]["campaign"]["budget_minor"] == 1900000
    assert child_view["agent"] is None
    after = client.get(parent_path).json()
    assert len(after["children"]) == 1
    assert after["brief"] == previous["brief"]
    assert after["confirmed_at"] == previous["confirmed_at"]
    _, conflict = followup(
        client, parent_path, budget=1800000, request_key=body["request"]["request_key"]
    )
    assert (
        client.post(parent_path + "/followups/start", json=conflict).status_code == 409
    )
    assert client.post(LEGACY, json=body["request"]).status_code == 409
    with sessions() as session:
        assert session.scalar(select(func.count()).select_from(ResearchRunRow)) == 1
        assert session.scalar(select(func.count()).select_from(AgentRunRow)) == 1

    history = client.get(WORKSPACE, params={"limit": 1})
    history.raise_for_status()
    assert history.headers["cache-control"] == "no-store"
    page = history.json()
    assert page["runs"][0]["id"] == child["id"]
    assert page["runs"][0]["title"] == "Standard research"
    cursor = page["next_cursor"]
    page = client.get(
        WORKSPACE,
        params={
            f"before_{key.removeprefix('created_')}": value
            for key, value in cursor.items()
        },
    ).json()
    assert page["runs"][0]["id"] == parent["id"]
    assert page["next_cursor"] is None
    assert client.get(WORKSPACE, params={"before_id": child["id"]}).status_code == 422
    with pytest.raises(RuntimeError, match="discard research lineage"):
        migrate(pg_engine, "pr29b_hybrid_research_01", downgrade=True)

    client.post(
        COMPANY + "/session",
        json={"username": "other-member", "password": CREDENTIALS["password"]},
    ).raise_for_status()
    assert client.get(WORKSPACE).json()["runs"] == []
    assert client.get(parent_path).status_code == 404
    assert client.post(parent_path + "/followups/start", json=body).status_code == 404
    assert (
        client.get(WORKSPACE, headers={"X-Harbourline-Company": "review"}).status_code
        == 409
    )


def test_local_hybrid_child_has_no_inherited_consent_or_activity(workspace):
    client, runs, _ = workspace
    parent = launch(client)
    finish(client, runs, parent)
    parent_path = path(parent["id"])
    view = client.get(parent_path).json()
    assert view["run"]["findings"] == "available"
    assert view["acquisition"] is None
    preview, body = followup(client, parent_path, mode="hybrid")
    assert {
        "field": "research_mode",
        "previous": "agent",
        "proposed": "hybrid",
    } in preview["changes"]
    created = client.post(parent_path + "/followups/start", json=body)
    assert created.status_code == 202, created.text
    run_id = created.json()["id"]
    finish(client, runs, {"id": run_id})
    child = client.get(path(run_id, "hybrid")).json()
    assert child["run"]["findings"] == "available"
    assert child["acquisition"] is None
    assert child["agent"]["evidence"]["acquired_research_leads"] == 0
    assert child["run"]["parent"]["id"] == parent["id"]
    assert client.get(AGENTS + "/" + run_id).json()["usage"]["external_requests"] == 0


def test_historical_standard_without_confirmation_is_readable(workspace):
    client, _, _ = workspace
    request = submission(client)
    created = client.post(
        LEGACY, json={"request_key": request["request_key"], "brief": request["brief"]}
    )
    created.raise_for_status()
    view = client.get(path(created.json()["id"], "standard")).json()
    assert view["run"]["mode"] == "standard"
    assert view["confirmed_at"] is None
    assert view["brief"]["product"] == request["brief"]["product"]
    assert view["run"]["parent"] is None


def test_evidence_comparison_and_withdrawal_are_run_scoped(workspace, sessions):
    client, runs, scope = workspace
    seed(runs.store, scope, {"a": DINING}, "complete")
    seed(runs.store, scope, {"b": DINING}, "non_comparable")
    parent = launch(client)
    finish(client, runs, parent)
    target = path(parent["id"])

    def create_counts(session):
        return tuple(
            session.scalar(select(func.count()).select_from(table))
            for table in (ResearchRunRow, AgentRunRow, AcquisitionOperationRow)
        )

    with sessions() as session:
        before = create_counts(session)
    evidence = client.post(target + "/evidence", json={"kind": "creator", "id": "a"})
    assert evidence.status_code == 200, evidence.text
    data = evidence.json()
    assert data["verified_linkage"] is True and data["qualification"] == "qualified"
    assert all("source_url" not in citation for citation in data["citations"])
    compared = client.post(target + "/compare", json={"creator_ids": ["a", "b"]})
    assert compared.status_code == 200, compared.text
    assert compared.json()["unavailable"] == {"b": "incompatible"}
    assert (
        compared.json()["comparison"]["creators"][1]["historical"]["median_views"][
            "value"
        ]
        is None
    )
    assert (
        client.post(target + "/compare", json={"creator_ids": ["a", "a"]}).status_code
        == 422
    )
    assert (
        client.post(
            target + "/evidence", json={"kind": "creator", "id": "other"}
        ).status_code
        == 404
    )
    with sessions() as session:
        assert before == create_counts(session)

    dataset_id = next(
        item["dataset_id"]
        for item in data["citations"]
        if item["category"] == "creator_content"
    )
    runs.store.withdraw(
        scope, dataset_id, runs.store.status(scope, dataset_id).imported_at
    )
    denied = client.get(target).json()
    assert denied["run"]["findings"] == "restricted"
    assert denied["brief"] is denied["agent"] is None
    assert (
        client.post(
            target + "/evidence", json={"kind": "creator", "id": "a"}
        ).status_code
        == 409
    )
    assert (
        client.post(target + "/compare", json={"creator_ids": ["a", "b"]}).status_code
        == 409
    )
    preview, _ = followup(client, target)
    assert preview["changes"] is None


def test_independent_catalog_update_requires_child_and_current_session(
    workspace, sessions
):
    client, runs, scope = workspace
    parent = launch(client)
    finish(client, runs, parent)
    target = path(parent["id"])
    initial = client.get(target).json()
    assert initial["agent"] is not None
    seed(runs.store, scope, {"a": DINING, "b": DINING}, "complete")
    restricted = client.get(target).json()
    assert restricted["run"]["findings"] == "restricted"
    assert restricted["catalog_revision"] is restricted["agent"] is None
    _, body = followup(client, target, mode="agent")
    response = client.post(target + "/followups/start", json=body)
    assert response.status_code == 202, response.text
    child = response.json()
    finish(client, runs, child)
    result = client.get(path(child["id"])).json()
    assert result["agent"]["evidence"]["recommendation"]["full"]["status"] == "optimal"
    assert result["catalog_revision"] != initial["catalog_revision"]
    with sessions.begin() as session:
        previous = session.get(AgentRunRow, UUID(parent["id"]))
        assert previous.revision == initial["catalog_revision"]
        session.execute(
            update(CompanySessionRow)
            .where(CompanySessionRow.digest == previous.session_reference)
            .values(expires_at=database_now(session) - timedelta(seconds=1))
        )
    assert client.get(WORKSPACE).status_code == 401
    assert client.get(path(child["id"])).status_code == 401


def test_standard_report_and_corrupted_confirmed_receipts(workspace, sessions):
    client, runs, _ = workspace
    payload = submission(client)
    payload.pop("mode")
    response = client.post(LEGACY, json=payload)
    response.raise_for_status()
    run_id = UUID(response.json()["id"])
    standard = ResearchRuns(runs.sessions, runs.store.config)
    for _ in range(3):
        advance(standard)
    target = path(run_id, "standard")
    view = client.get(target).json()
    assert view["run"]["findings"] == "available", view
    assert view["standard"]["product"] == payload["brief"]["product"]
    with sessions.begin() as session:
        row = session.get(ResearchRunRow, run_id)
        row.brief = {**row.brief, "product": "Unverified replacement"}
    view = client.get(target).json()
    assert view["standard"] is view["brief"] is None
    assert view["run"]["findings"] == "restricted"


@pytest.mark.parametrize("mode", ["standard", "agent", "hybrid"])
def test_inspector_links_the_decision_from_each_research_mode(
    workspace, sessions, mode
):
    client, runs, scope = workspace
    rows = evidence_bundle("a")
    rows["quote"]["amount_minor"] = 1_300_000
    other = evidence_bundle("b")
    other["quote"]["amount_minor"] = 700_000
    publish_rows(runs.store, scope, [*rows.values(), *other.values()])
    content = rows["content"]
    additional = [
        dict(
            content,
            id=f"newer-context-{index}",
            text=f"{content['text']} venue {index}",
            published_at=content["published_at"] + timedelta(hours=index + 1),
        )
        for index in range(20)
    ]
    wrong = dict(rows["quote"], id="wrong-currency", currency="USD")
    inactive = dict(
        rows["audience"],
        id="stale-survey",
        period_start=rows["audience"]["period_start"] - timedelta(days=400),
        period_end=rows["audience"]["period_end"] - timedelta(days=400),
    )
    unusable = dict(rows["quote"], id="wrong-format", deliverable="video_integration")
    bad_window = dict(
        rows["performance"],
        id="wrong-window",
        post_id=additional[-1]["id"],
        window_end=additional[-1]["published_at"] + timedelta(days=7, hours=1),
        measurement={
            **rows["performance"]["measurement"],
            "window_start": additional[-1]["published_at"],
        },
    )
    paid = dict(
        rows["performance"],
        id="paid-observation",
        post_id=additional[-2]["id"],
        window_end=additional[-2]["published_at"] + timedelta(days=7),
        measurement={
            **rows["performance"]["measurement"],
            "scope": "paid",
            "window_start": additional[-2]["published_at"],
        },
    )
    publish_rows(
        runs.store, scope, [*additional, wrong, unusable, inactive, bad_window, paid]
    )
    body = submission(client)
    if mode == "standard":
        body.pop("mode")
        started = client.post(LEGACY, json=body)
        started.raise_for_status()
        run_id = started.json()["id"]
        standard = ResearchRuns(runs.sessions, runs.store.config)
        for _ in range(3):
            if client.get(f"{LEGACY}/{run_id}").json()["state"] == "ready":
                break
            advance(standard)
    else:
        started = launch(client, {**body, "mode": mode})
        run_id = started["id"]
        if mode == "hybrid":
            assert finish(client, runs, started)["usage"]["external_requests"] == 0
        else:
            finish(client, runs, started)
    target = path(run_id, mode)
    selection = {"kind": "creator", "id": "a"}
    response = client.post(target + "/evidence", json=selection)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    report = response.json()
    assert report["provenance"] == "linked"
    assert report["more_citations"]
    full, test = report["strategies"]
    assert full["eligible"] is full["selected"] is True and full["placements"] == 2
    assert test["eligible"] is test["selected"] is False and test["placements"] == 1
    assert "quote_exceeds_budget" in test["limitations"]
    cites = {item["id"]: item for item in report["citations"]}
    assert cites["a-post"]["evidence_role"] == "decision_basis"
    assert cites["a-organic"]["observation"]["views"] == 0
    assert cites["a-organic"]["measurement_availability"] == "observed"
    assert cites["a-organic"]["measurement_compatibility"] == "comparable"
    assert cites["a-organic"]["campaign_applicability"] == "applicable"
    assert cites["a-organic"]["synthetic"] is True
    assert {
        "strategy": "full",
        "role": "allocation_quote",
        "requirement": None,
    } in cites["a-quote"]["decision_uses"]
    assert {
        "strategy": "test",
        "role": "quotation_checked",
        "requirement": None,
    } in cites["a-quote"]["decision_uses"]
    assert cites["a-survey"]["evidence_role"] == "decision_basis"
    assert cites["wrong-window"]["measurement_compatibility"] == "incompatible"
    assert "measurement_window_end_mismatch" in cites["wrong-window"]["limitations"]
    assert cites["paid-observation"]["measurement_compatibility"] == "incompatible"
    assert "measurement_scope_paid" in cites["paid-observation"]["limitations"]
    assert all(
        cites[key]["campaign_applicability"] == "not_applicable"
        for key in ("wrong-format", "wrong-currency")
    )
    assert all(
        not cites[key]["decision_uses"] for key in ("wrong-format", "wrong-currency")
    )
    assert any(
        item["measurement_availability"] == "missing" for item in report["citations"]
    )
    assert any(
        item["evidence_role"] == "additional_evidence" for item in report["citations"]
    )
    assert "stale-survey" not in cites
    assert all(
        "source_url" not in item and "terms" not in item for item in report["citations"]
    )
    if mode != "standard":
        with sessions.begin() as session:
            row = session.get(AgentRunRow, UUID(run_id))
            checkpoint = deepcopy(row.evidence)
            del checkpoint["recommendation"]["decisions"]
            row.evidence = checkpoint
        historical = client.post(target + "/evidence", json=selection).json()
        assert historical["provenance"] == "limited"
        assert not historical["strategies"]
        assert all(
            use["strategy"] == "comparison"
            for item in historical["citations"]
            for use in item["decision_uses"]
        )
    quote = runs.store.status(scope, "a-quote")
    runs.store.withdraw(scope, "a-quote", quote.imported_at)
    assert client.post(target + "/evidence", json=selection).status_code == 409
    assert client.get(target).json()["brief"] is None
    if mode == "standard":
        restricted = client.get(f"{LEGACY}/{run_id}").json()
        assert restricted["brief"] is restricted["last_review"] is None
        assert restricted["findings"] == "restricted"
        assert client.get(f"{LEGACY}/{run_id}/results").status_code == 409
        assert (
            client.post(
                f"{LEGACY}/{run_id}/creator-readiness", json={"creator_ids": ["a", "b"]}
            ).status_code
            == 409
        )
        assert client.get(LEGACY).json()[0]["brief"] is None
    else:
        restricted = client.get(f"{AGENTS}/{run_id}").json()
        assert restricted["proposal"] is restricted["result"] is None
        assert restricted["publication"] is restricted["catalog_revision"] is None
        assert "Controlled campaign review" not in client.get(AGENTS).text


def test_child_transaction_rollback_and_exact_retry(workspace, sessions, monkeypatch):
    from backend.intelligence import workspace as lifecycle

    client, _, _ = workspace
    parent_id = launch(client)["id"]
    target = path(parent_id)
    client.post(target + "/cancel").raise_for_status()
    parent_before = client.get(target).json()
    _, body = followup(client, target, budget=1_900_000)
    original = lifecycle.start

    def interrupted(*args, **kwargs):
        original(*args, **kwargs)
        raise RuntimeError("controlled fault after child flush")

    with monkeypatch.context() as patch:
        patch.setattr(lifecycle, "start", interrupted)
        with pytest.raises(RuntimeError, match="controlled fault after child flush"):
            client.post(target + "/followups/start", json=body)
    with sessions() as session:
        assert session.scalar(select(func.count()).select_from(ResearchRunRow)) == 0
    assert client.get(target).json() == parent_before
    _, changed = followup(
        client, target, budget=1_800_000, request_key=body["request"]["request_key"]
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(client.post, target + "/followups/start", json=body)
        second = pool.submit(client.post, target + "/followups/start", json=changed)
        accepted = [first.result(), second.result()]
    assert sorted(response.status_code for response in accepted) == [202, 409]
    winner = next(
        index for index, item in enumerate(accepted) if item.status_code == 202
    )
    winner_body = (body, changed)[winner]
    original = accepted[winner].json()
    assert client.post(target + "/followups/start", json=winner_body).json() == original
    assert len(client.get(target).json()["children"]) == 1
    client.post(COMPANY + "/session", json=CREDENTIALS).raise_for_status()
    stale = client.post(target + "/followups/start", json=winner_body)
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "research_confirmation_stale"
    assert len(client.get(target).json()["children"]) == 1
