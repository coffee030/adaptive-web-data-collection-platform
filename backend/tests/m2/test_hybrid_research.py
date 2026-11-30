"""Exercise actual delegation, transport, collection lineage and adaptive continuation."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from time import monotonic, sleep
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from hybrid_fixture import KEYWORD, OPERATOR, approved_profile, publisher
from sqlalchemy import select
from test_agent_research import (
    AGENTS,
    COMPANY,
    CREDENTIALS,
    DINING,
    current,
    finish,
    launch,
    seed,
    submission,
    workspace as workspace,
)
from test_confirmed_research import migrate
from test_m3_broker import broker_url as broker_url, worker
from test_process_restart import child_environment

from backend.application.execution import JobExecutor
from backend.application.jobs import Jobs, database_now
from backend.core.evidence import LocalEvidenceStore
from backend.intelligence.agent_models import AgentRunRow
from backend.intelligence.hybrid_models import (
    AcquisitionCapabilityRow,
    AcquisitionOperationRow,
)
from backend.persistence.models import JobRow
from backend.queue import tasks
from backend.queue.dispatcher import Dispatcher

OPERATOR_API = "/api/v1/marketing/operator/agent-acquisition/capabilities"
HEADERS = {"Authorization": f"Bearer {OPERATOR}"}


def approve(client, source_id, profile_id, *, company="review", **overrides):
    body = {
        "company_id": company,
        "source_id": str(source_id),
        "profile_id": str(profile_id),
        "permission_reference": "synthetic-controlled-review",
        "keyword": KEYWORD,
        "platform": "youtube",
        "market": "HK",
        "language": "yue",
        "expires_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
        "retention": "approved_core_storage",
        "synthetic": True,
        **overrides,
    }
    response = client.post(OPERATOR_API, json=body, headers=HEADERS)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def select_scope(client, capability_id):
    request = submission(client, focus=KEYWORD)
    confirmed = {key: value for key, value in request.items() if key != "mode"}
    options = client.post(AGENTS + "/acquisition-capabilities", json=confirmed)
    assert options.status_code == 200, options.text
    choices = [cap for cap in options.json() if cap["id"] == capability_id]
    assert len(choices) == 1, options.json()
    return {
        **request,
        "mode": "hybrid",
        "acquisition": {
            "capability_id": capability_id,
            "fingerprint": choices[0]["fingerprint"],
        },
    }


def advance(runs, sessions, run_id):
    # Drive the normal dispatcher and claim protocol without sleeping for each due check.
    with sessions.begin() as session:
        row = session.get(AgentRunRow, UUID(run_id), with_for_update=True)
        if row.phase == "queued":
            row.due_at = database_now(session)
    messages = []
    assert runs.dispatch(lambda *message: messages.append(message))
    runs.execute(*messages[0])


def until(client, runs, sessions, created, predicate):
    for _ in range(18):
        result = current(client, created)
        if predicate(result):
            return result
        assert result["phase"] != "terminal", result
        advance(runs, sessions, created["id"])
    pytest.fail("Hybrid Research did not reach the expected checkpoint")


@pytest.fixture
def hybrid(workspace, sessions, tmp_path, monkeypatch, broker_url):
    client, runs, scope = workspace
    monkeypatch.setenv("MARKETING_HYBRID_TEST_FIXTURES", "1")
    monkeypatch.setenv("MARKETING_OPERATOR_TOKEN", OPERATOR)
    monkeypatch.setenv("CELERY_BROKER_URL", broker_url)
    evidence = LocalEvidenceStore(tmp_path / "captures")
    executor = JobExecutor(sessions, evidence, delegation=runs.hybrid.for_job)
    return client, runs, scope, evidence, executor


@pytest.mark.parametrize(
    "outcome",
    ["useful", "irrelevant", "request_cap", "revoke", "cancel", "unrelated_revision"],
)
def test_actual_static_hybrid_lifecycle(
    hybrid, sessions, pg_url, pg_schema, tmp_path, outcome
):
    client, runs, scope, evidence, executor = hybrid
    with publisher(
        irrelevant=outcome == "irrelevant",
        redirect=outcome in {"useful", "request_cap"},
        adversarial=outcome == "useful",
    ) as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(
            client,
            source_id,
            profile_id,
            **({"limits": {"requests": 2}} if outcome == "request_cap" else {}),
        )
        requests.clear()
        payload = select_scope(client, capability)
        started = monotonic()
        created = launch(client, payload)
        assert launch(client, payload)["id"] == created["id"]
        ready = until(
            client, runs, sessions, created, lambda run: run["acquisition"] is not None
        )
        job_id = UUID(ready["acquisition"]["job_id"])
        assert ready["acquisition"]["state"] == "collection_queued" and requests == []
        if outcome == "revoke":
            assert (
                client.post(
                    f"{OPERATOR_API}/{capability}/revoke", headers=HEADERS
                ).status_code
                == 200
            )
        elif outcome == "cancel":
            cancelled = client.post(f"{AGENTS}/{created['id']}/cancel")
            assert cancelled.json()["acquisition"]["job_state"] == "cancelled"
            assert (
                current(client, created)["stop_reason"] == "cancelled"
                and requests == []
            )
            return

        if outcome == "useful":
            env = child_environment(pg_url, pg_schema, evidence.root)
            with worker(env, tmp_path / "hybrid-worker.log", name="hybrid-test"):
                dispatcher = Dispatcher(sessions)
                assert dispatcher.dispatch_one()
                wait_until = monotonic() + 18
                while executor.jobs.get(job_id).status not in {
                    "succeeded",
                    "partial",
                    "failed",
                }:
                    assert monotonic() < wait_until, (
                        "The Redis worker did not complete the linked Core job"
                    )
                    sleep(0.10)
            assert executor.jobs.events(job_id)[2].execution_origin == "worker"
        else:
            published = []
            dispatcher = Dispatcher(sessions, published.append)
            assert dispatcher.dispatch_one()
            assert published == [job_id]
            executor.execute(job_id)
        if outcome == "unrelated_revision":
            seed(runs.store, scope, {"unrelated": DINING}, "complete")

        result = until(
            client, runs, sessions, created, lambda run: run["phase"] == "terminal"
        )
        counters = result["acquisition"]
        if outcome in {"revoke", "unrelated_revision"}:
            assert result["current_findings"] == "restricted"
            assert counters is None and result["proposal"] is None
            with sessions() as session:
                op = session.get(AcquisitionOperationRow, UUID(created["id"]))
                job = session.get(JobRow, op.job_id)
                assert op.requests == len(requests)
                assert op.bytes_received <= op.bytes_reserved
                counters = runs.hybrid.status(op, job).model_dump()
        assert counters["requests"] == len(requests)
        if result["current_findings"] != "restricted":
            assert result["usage"]["external_requests"] == counters["requests"]
        assert (
            counters["bytes_received"]
            <= counters["bytes_reserved"]
            <= counters["limits"]["bytes"]
        )
        assert (
            result["result"] is None
            or result["result"]["evidence"]["recommendation"] is None
        )
        if outcome == "useful":
            assert counters["requests"] == 4 and counters["pages"] == 2
            assert counters["robots"] == counters["redirects"] == 1
            assert (
                counters["duplicate_records"] == 1 and counters["accepted_records"] == 1
            )
            publication = result["publication"]
            assert (
                publication["commercial_revision"]
                == ready["catalog_revision"]
                == result["catalog_revision"]
            )
            assert publication["previous_revision"] != publication["revision"]
            assert publication["job_id"] == str(job_id)
            assert publication["records"][0]["synthetic"]
            assert result["result"]["evidence"]["acquired_research_leads"] == 1
            assert result["stop_reason"] == "needs_evidence"
            kinds = [event["kind"] for event in result["events"]]
            assert (
                kinds.index("revision_transition")
                < kinds.index("replanned")
                < kinds.index("stopped")
            )
            assert [gap["code"] for gap in result["result"]["gaps"]] == [
                "independent_commercial_review_required"
            ]
            workspace_path = f"{COMPANY}/research-workspace/hybrid/{created['id']}"
            impact = client.get(workspace_path + "/impact").json()
            assert impact["disposition"] == "available", impact
            assert impact["prior_track_a"] != impact["resulting_track_a"]
            assert (
                impact["prior_track_b"]
                == impact["resulting_track_b"]
                == ready["catalog_revision"]
            )
            assert impact["prior_local_leads"] == impact["resulting_local_leads"] == 0
            assert impact["charged_requests"] == 4 and impact["duplicates"] == 1
            assert impact["resolved_research_gap"] == "relevant_research_leads"
            record = impact["new_research_leads"][0]
            assert "source_url" not in record and record["synthetic"]
            selector = {"kind": "acquired_lead", "id": record["id"]}
            inspector = client.post(workspace_path + "/evidence", json=selector)
            assert inspector.status_code == 200, inspector.text
            assert inspector.json()["qualification"] == "research_lead"
            assert inspector.json()["citations"][0]["captured_at"]
            with sessions.begin() as session:
                op = session.get(AcquisitionOperationRow, UUID(created["id"]))
                op.workspace_impact = None
            assert (
                client.get(workspace_path + "/impact").json()["disposition"]
                == "historical_baseline_unavailable"
            )
            if output := os.environ.get("PR29C_CONTROLLED_TRACE"):
                Path(output).write_text(
                    json.dumps(
                        {"impact": impact, "inspection": inspector.json()},
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )
            if output := os.environ.get("PR29B_CONTROLLED_TRACE"):
                compact = {
                    "scenario": "controlled synthetic dining publisher",
                    "elapsed_seconds": round(monotonic() - started, 3),
                    "run": result["id"],
                    "stop_reason": result["stop_reason"],
                    "scope": payload["acquisition"],
                    "initial": ready["acquisition"],
                    "acquisition": counters,
                    "publication": publication,
                    "events": result["events"],
                    "gaps": result["result"]["gaps"],
                    "http_paths": requests,
                }
                Path(output).write_text(
                    json.dumps(compact, ensure_ascii=False, indent=2), encoding="utf-8"
                )
            with TestClient(client.app, base_url="http://localhost") as other:
                other.post(
                    COMPANY + "/session",
                    json={**CREDENTIALS, "username": "other-member"},
                )
                assert other.get(f"{AGENTS}/{created['id']}").status_code == 404
                assert other.get(f"{OPERATOR_API}?company_id=review").status_code == 403
            assert (
                client.post(
                    f"{OPERATOR_API}/{capability}/revoke", headers=HEADERS
                ).status_code
                == 200
            )
            restricted = current(client, created)
            assert restricted["current_findings"] == "restricted"
            assert restricted["publication"] is None and restricted["result"] is None
            denied = client.get(workspace_path).json()
            assert denied["run"]["findings"] == "restricted", denied
            assert denied["brief"] is denied["acquisition"] is None
            assert not denied["acquired_leads"] and not denied["activity"]
            denied_impact = client.get(workspace_path + "/impact").json()
            assert denied_impact["disposition"] == "restricted"
            assert denied_impact["charged_requests"] is None
            assert (
                client.post(workspace_path + "/evidence", json=selector).status_code
                == 409
            )
        elif outcome == "irrelevant":
            assert result["publication"]["records"] == []
            assert (
                result["publication"]["previous_revision"]
                == result["publication"]["revision"]
            )
            assert result["stop_reason"] == "no_relevant_results"
        elif outcome == "request_cap":
            assert (
                len(requests) == 2
                and counters["error_code"] == "acquisition_request_limit"
            )
            assert result["publication"] is None
        else:
            assert (
                result["stop_reason"] == "review_required"
                and result["publication"] is None
            )
            if outcome == "revoke":
                assert requests == []
        with sessions() as session:
            assert len(session.scalars(select(JobRow)).all()) == 1
            assert len(session.scalars(select(AcquisitionOperationRow)).all()) == 1


@pytest.mark.parametrize("complete", [True, False])
def test_hybrid_local_only_and_precise_missing_scope(hybrid, sessions, complete):
    client, runs, scope, _, _ = hybrid
    if complete:
        seed(runs.store, scope, {"a": DINING, "b": DINING}, "complete")
    created = launch(client, {**submission(client), "mode": "hybrid"})
    result = finish(client, runs, created)
    assert result["stop_reason"] == ("completed" if complete else "no_relevant_results")
    assert result["acquisition"] is None and result["usage"]["external_requests"] == 0
    if not complete:
        assert any(
            gap["code"] == "approved_source_required"
            for gap in result["result"]["gaps"]
        )
    with sessions() as session:
        assert session.scalars(select(JobRow)).first() is None


def test_workspace_child_revalidates_changed_market_and_consent(hybrid, sessions):
    client, runs, _, evidence, _ = hybrid
    with publisher() as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        choice = select_scope(client, approve(client, source_id, profile_id))
        requests.clear()
        parent = launch(client, choice)
        target = f"{COMPANY}/research-workspace/hybrid/{parent['id']}"
        client.post(target + "/cancel").raise_for_status()
        preparation = {
            key: value
            for key, value in choice.items()
            if key
            not in {
                "request_key",
                "confirmation",
                "mode",
                "acquisition",
            }
        }
        preparation["brief"]["campaign"]["market"] = "TW"
        request_key = str(uuid4())
        preview = client.post(
            target + "/followups/prepare",
            json={
                "mode": "hybrid",
                "request_key": request_key,
                "preparation": preparation,
            },
        )
        assert preview.status_code == 200, preview.text
        preview = preview.json()
        assert {
            "field": "campaign.market",
            "previous": "HK",
            "proposed": "TW",
        } in preview["changes"]
        proposal = preview["proposal"]
        child = {
            "mode": "hybrid",
            "review_token": preview["review_token"],
            "request": {
                **proposal["preparation"],
                "request_key": request_key,
                "confirmation": {
                    "action": "confirm",
                    "version": proposal["finalized"]["version"],
                    "proposal_fingerprint": proposal["fingerprint"],
                },
            },
        }
        stale = client.post(
            target + "/followups/start",
            json={**child, "acquisition": choice["acquisition"]},
        )
        assert (
            stale.status_code == 409
            and stale.json()["error"]["code"] == "acquisition_authority_changed"
        )
        assert client.get(target).json()["children"] == []
        started = client.post(target + "/followups/start", json=child)
        assert started.status_code == 202, started.text
        run = finish(client, runs, started.json())
        assert run["usage"]["external_requests"] == 0 and requests == []
        with sessions() as session:
            assert (
                session.get(AcquisitionOperationRow, UUID(started.json()["id"])) is None
            )


def test_recovery_preserves_spent_transport_and_recovers_same_job(hybrid, sessions):
    client, runs, _, evidence, executor = hybrid
    with publisher() as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id, limits={"requests": 3})
        requests.clear()
        created = launch(client, select_scope(client, capability))
        queued = until(
            client, runs, sessions, created, lambda run: run["acquisition"] is not None
        )
        job_id = UUID(queued["acquisition"]["job_id"])
        # Lose a worker after an attempt was charged, before delivery is known.
        job, _ = Jobs(sessions).claim(job_id)
        guard = executor.delegation(job)
        assert (
            guard.allowance.reserve(f"{origin}/robots.txt", robots=True, new_page=False)
            > 0
        )
        with sessions.begin() as session:
            row = session.get(JobRow, job_id, with_for_update=True)
            row.lease_expires_at = database_now(session) - timedelta(seconds=6)
        assert Dispatcher(sessions).recover_one()
        with pytest.raises(ValueError, match="scope is unavailable"):
            guard.allowance.reserve(f"{origin}/robots.txt", robots=True, new_page=False)
        assert executor.execute(job_id).error.code == "acquisition_request_limit"
        result = until(
            client, runs, sessions, created, lambda run: run["phase"] == "terminal"
        )
        assert result["acquisition"]["requests"] == 3 and len(requests) == 2
        assert (
            result["acquisition"]["job_attempt"] == 2 and result["publication"] is None
        )


def test_discovery_requires_exact_consent_and_current_profile(hybrid, sessions):
    client, _, _, evidence, _ = hybrid
    with publisher() as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id)
        payload = select_scope(client, capability)
        requests.clear()
        assert client.post(AGENTS, json={**payload, "mode": "agent"}).status_code == 422
        assert (
            client.post(
                AGENTS,
                json={
                    **payload,
                    "acquisition": {**payload["acquisition"], "fingerprint": "0" * 64},
                },
            ).status_code
            == 409
        )
        with TestClient(client.app, base_url="http://localhost") as other:
            other.post(
                COMPANY + "/session", json={**CREDENTIALS, "username": "other-member"}
            )
            foreign = submission(other, focus=KEYWORD)
            assert (
                other.post(
                    AGENTS,
                    json={
                        **foreign,
                        "mode": "hybrid",
                        "acquisition": payload["acquisition"],
                    },
                ).status_code
                == 409
            )
        with sessions.begin() as session:
            session.get(AcquisitionCapabilityRow, UUID(capability)).profile_hash = (
                "0" * 64
            )
        assert client.post(AGENTS, json=payload).status_code == 409 and requests == []


@pytest.mark.parametrize(
    ("limits", "query", "code", "outbound"),
    [
        ({"pages": 1}, "", "acquisition_page_limit", 2),
        ({"records": 1}, "", "row_limit", 3),
        ({"bytes": 500}, "", "input_too_large", 3),
        ({}, "?unreviewed=1", "acquisition_query_denied", 2),
    ],
)
def test_transport_and_record_limits(hybrid, sessions, limits, query, code, outbound):
    client, runs, _, evidence, executor = hybrid
    with publisher(detail_query=query) as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id, limits=limits)
        requests.clear()
        created = launch(client, select_scope(client, capability))
        ready = until(
            client, runs, sessions, created, lambda run: run["acquisition"] is not None
        )
        linked = executor.execute(UUID(ready["acquisition"]["job_id"]))
        assert linked.status == "failed" and linked.error.code == code
        result = until(
            client, runs, sessions, created, lambda run: run["phase"] == "terminal"
        )
        assert result["acquisition"]["requests"] == len(requests) == outbound
        assert (
            result["acquisition"]["bytes_reserved"]
            <= result["acquisition"]["limits"]["bytes"]
        )
        assert result["publication"] is None


def test_revocation_after_robots_prevents_following_request(hybrid, sessions):
    client, runs, _, evidence, executor = hybrid
    revoked = []
    capability = None

    def revoke(path):
        if capability and path == "/robots.txt":
            revoked.append(
                client.post(
                    f"{OPERATOR_API}/{capability}/revoke", headers=HEADERS
                ).status_code
            )

    with publisher(after_request=revoke) as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id)
        requests.clear()
        created = launch(client, select_scope(client, capability))
        ready = until(
            client, runs, sessions, created, lambda run: run["acquisition"] is not None
        )
        linked = executor.execute(UUID(ready["acquisition"]["job_id"]))
        assert (
            linked.status == "failed"
            and linked.error.code == "acquisition_authority_changed"
        )
        result = until(
            client, runs, sessions, created, lambda run: run["phase"] == "terminal"
        )
        assert revoked == [200] and requests == ["/robots.txt"]
        assert result["publication"] is None


def test_confirmed_alternative_evidence_is_reported_separately(hybrid):
    from test_agent_research import LEGACY, campaign_request, publish_rows
    from test_commercial_evidence import SKINCARE, evidence_bundle

    client, runs, scope, _, _ = hybrid
    seed(runs.store, scope, {"primary-a": DINING, "primary-b": DINING}, "complete")
    rows = evidence_bundle("alternative", SKINCARE)
    rows["content"].update(
        text="Cantonese review of affordable neighbourhood restaurants",
        reviewed_facts=["affordable_neighbourhood_restaurant"],
    )
    publish_rows(runs.store, scope, rows.values())
    body = campaign_request(focus=KEYWORD)
    body["brief"]["alternative_platforms"] = ["instagram"]
    body["provenance"] = {"platform": "explicit", "alternative_platforms": "explicit"}
    response = client.post(LEGACY + "/preview", json=body)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["execution"]["status"] == "ready", preview["execution"]
    payload = submission(client, focus=KEYWORD)
    run = launch(
        client,
        {
            **payload,
            **preview["preparation"],
            "mode": "hybrid",
            "confirmation": {
                "action": "confirm",
                "version": preview["finalized"]["version"],
                "proposal_fingerprint": preview["fingerprint"],
            },
        },
    )
    result = finish(client, runs, run)
    assert result["proposal"]["effective_brief"]["campaign"]["platform"] == "youtube"
    reports = result["result"]["evidence"]["alternatives"]
    assert [item["platform"] for item in reports] == ["instagram"]
    assert [lead["id"] for lead in reports[0]["leads"]] == ["alternative"]
    assert (
        "alternative"
        not in result["result"]["evidence"]["recommendation"]["full"]["selected"]
    )
    assert result["acquisition"] is None


def test_exact_pr29a_upgrade_preserves_local_run(hybrid, pg_engine):
    client, runs, scope, _, _ = hybrid
    seed(runs.store, scope, {"a": DINING, "b": DINING}, "complete")
    payload = submission(client)
    original = launch(client, payload)
    result = finish(client, runs, original)
    migrate(pg_engine, "pr29a_agent_research_01", downgrade=True)
    migrate(pg_engine, "head")
    replay = launch(client, payload)
    assert replay["id"] == original["id"] and replay["mode"] == "agent"
    reopened = current(client, original)
    assert reopened["acquisition"] is None
    assert reopened["result"] == result["result"]


def test_hybrid_audit_history_blocks_unsafe_downgrade(hybrid, pg_engine):
    client, _, _, _, _ = hybrid
    launch(client, {**submission(client), "mode": "hybrid"})
    with pytest.raises(RuntimeError, match="audit data prevents"):
        migrate(pg_engine, "pr29a_agent_research_01", downgrade=True)


@pytest.mark.parametrize("interruption", ["transaction", "revoke", "cancel"])
def test_publication_boundary_and_duplicate_delivery(
    hybrid, sessions, monkeypatch, interruption
):
    client, runs, _, evidence, executor = hybrid
    with publisher() as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id)
        requests.clear()
        created = launch(client, select_scope(client, capability))
        run_id = UUID(created["id"])
        target = f"{COMPANY}/research-workspace/hybrid/{run_id}/impact"
        ready = until(
            client,
            runs,
            sessions,
            created,
            lambda value: value["acquisition"] is not None,
        )
        job_id = UUID(ready["acquisition"]["job_id"])
        assert executor.execute(job_id).status == "succeeded"
        monkeypatch.setattr(tasks, "worker_executor", lambda: executor)
        monkeypatch.setattr(tasks, "worker_instance_id", uuid4)
        tasks.execute_job.run(str(job_id))
        assert len(requests) == 3
        advance(runs, sessions, created["id"])

        with sessions() as session:
            op = session.get(AcquisitionOperationRow, run_id)
            assert op.state == "publication_pending"
            assert op.publication is op.workspace_impact is None
        assert client.get(target).json()["disposition"] == "unavailable"
        if interruption == "revoke":
            client.post(
                f"{OPERATOR_API}/{capability}/revoke", headers=HEADERS
            ).raise_for_status()
        elif interruption == "cancel":
            client.post(f"{AGENTS}/{run_id}/cancel").raise_for_status()
        else:
            original = runs.advance_acquisition

            def interrupted(session, row, state, now):
                original(session, row, state, now)
                session.flush()
                op = session.get(AcquisitionOperationRow, run_id)
                assert op.publication and op.workspace_impact
                raise RuntimeError(
                    "controlled fault after publication and impact flush"
                )

            with monkeypatch.context() as patch:
                patch.setattr(runs, "advance_acquisition", interrupted)
                with pytest.raises(
                    RuntimeError, match="controlled fault after publication"
                ):
                    advance(runs, sessions, created["id"])
            with sessions.begin() as session:
                op = session.get(AcquisitionOperationRow, run_id)
                row = session.get(AgentRunRow, run_id)
                assert op.publication is op.workspace_impact is None
                assert op.state == "publication_pending"
                assert not any(
                    item["kind"] == "revision_transition" for item in row.events
                )
                stale = row.claim
                row.due_at = database_now(session) - timedelta(seconds=1)
            runs.execute(run_id, stale)
            assert client.get(target).json()["disposition"] == "unavailable"
        result = until(
            client, runs, sessions, created, lambda value: value["phase"] == "terminal"
        )
        if interruption == "transaction":
            assert (
                result["publication"]["commercial_revision"]
                == ready["catalog_revision"]
            )
            impact = client.get(target).json()
            assert impact["disposition"] == "available"
            assert impact["receipt_id"] == result["publication"]["id"]
            assert impact["resulting_track_a"] != impact["prior_track_a"]
            assert impact["prior_track_b"] == impact["resulting_track_b"]
            assert (
                sum(
                    event["kind"] == "revision_transition" for event in result["events"]
                )
                == 1
            )
        else:
            assert result["publication"] is None
            with sessions() as session:
                op = session.get(AcquisitionOperationRow, run_id)
                assert op.publication is op.workspace_impact is None
        assert len(requests) == 3


def test_two_companies_share_one_delegated_slot(hybrid, sessions):
    client, runs, _, evidence, executor = hybrid
    started = monotonic()
    with (
        publisher() as (origin, requests),
        TestClient(client.app, base_url="http://localhost") as other,
    ):
        other.post(
            COMPANY + "/session", json={**CREDENTIALS, "username": "other-member"}
        ).raise_for_status()
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        first = approve(client, source_id, profile_id)
        second = approve(client, source_id, profile_id, company="other")
        first_body = select_scope(client, first)
        second_body = select_scope(other, second)
        requests.clear()
        with ThreadPoolExecutor(max_workers=2) as pool:
            a = pool.submit(launch, client, first_body)
            b = pool.submit(launch, other, second_body)
            created = a.result(), b.result()
        for viewer, item, body in zip(
            (client, other), created, (first_body, second_body), strict=True
        ):
            assert (
                viewer.post(
                    AGENTS, json={**body, "request_key": str(uuid4())}
                ).status_code
                == 409
            )
            opposite = created[1] if item == created[0] else created[0]
            assert viewer.get(f"{AGENTS}/{opposite['id']}").status_code == 404
        first_id, second_id = (UUID(item["id"]) for item in created)

        def postpone(run_id):
            with sessions.begin() as session:
                session.get(AgentRunRow, run_id).due_at = database_now(
                    session
                ) + timedelta(minutes=1)

        postpone(second_id)
        queued = until(
            client,
            runs,
            sessions,
            created[0],
            lambda value: value["acquisition"] is not None,
        )
        postpone(first_id)
        for _ in range(8):
            advance(runs, sessions, str(second_id))
        with sessions() as session:
            assert session.get(AcquisitionOperationRow, second_id) is None
            assert session.get(AgentRunRow, second_id).phase == "queued"
            assert len(session.scalars(select(AcquisitionOperationRow)).all()) == 1
        assert not requests
        job_id = UUID(queued["acquisition"]["job_id"])
        assert executor.execute(job_id).status == "succeeded"
        postpone(second_id)
        a = until(
            client,
            runs,
            sessions,
            created[0],
            lambda value: value["phase"] == "terminal",
        )
        queued = until(
            other,
            runs,
            sessions,
            created[1],
            lambda value: value["acquisition"] is not None,
        )
        assert queued["acquisition"]["job_id"] != str(job_id)
        assert (
            executor.execute(UUID(queued["acquisition"]["job_id"])).status
            == "succeeded"
        )
        b = until(
            other,
            runs,
            sessions,
            created[1],
            lambda value: value["phase"] == "terminal",
        )
        assert a["publication"]["id"] != b["publication"]["id"]
        assert len(requests) == 6
        with sessions() as session:
            for run_id, company in ((first_id, "review"), (second_id, "other")):
                op = session.get(AcquisitionOperationRow, run_id)
                assert op.grant["company_id"] == company
                assert session.get(AgentRunRow, run_id).company_id == company
                assert len(op.publication["records"]) == 1
        print(
            f"Two synthetic company starts at concurrency 2, six loopback requests, elapsed {monotonic() - started:.3f}s"
        )


@pytest.mark.parametrize("during", ["execution", "recovery"])
@pytest.mark.parametrize("action", ["cancel", "revoke"])
def test_current_authority_fences_the_charged_job(hybrid, sessions, during, action):
    client, runs, _, evidence, executor = hybrid
    with publisher() as (origin, requests):
        source_id, profile_id = approved_profile(sessions, evidence, origin)
        capability = approve(client, source_id, profile_id)
        requests.clear()
        created = launch(client, select_scope(client, capability))
        ready = until(
            client,
            runs,
            sessions,
            created,
            lambda value: value["acquisition"] is not None,
        )
        job_id = UUID(ready["acquisition"]["job_id"])
        job, _ = Jobs(sessions).claim(job_id)
        guard = executor.delegation(job)
        charged_url = f"{origin}/robots.txt"
        assert guard.allowance.reserve(charged_url, robots=True, new_page=False) > 0
        if during == "recovery":
            with sessions.begin() as session:
                row = session.get(JobRow, job_id, with_for_update=True)
                row.lease_expires_at = database_now(session) - timedelta(seconds=6)
        if action == "cancel":
            client.post(f"{AGENTS}/{created['id']}/cancel").raise_for_status()
        else:
            client.post(
                f"{OPERATOR_API}/{capability}/revoke", headers=HEADERS
            ).raise_for_status()
        with pytest.raises(ValueError, match="scope is unavailable"):
            guard.allowance.reserve(charged_url, robots=True, new_page=False)
        if during == "recovery" and action == "revoke":
            assert Dispatcher(sessions).recover_one()
            assert (
                executor.execute(job_id).error.code == "acquisition_authority_changed"
            )
        result = until(
            client, runs, sessions, created, lambda value: value["phase"] == "terminal"
        )
        assert result["publication"] is None and not requests
        with sessions() as session:
            op = session.get(AcquisitionOperationRow, UUID(created["id"]))
            assert op.publication is op.workspace_impact is None
            assert op.requests == 1
