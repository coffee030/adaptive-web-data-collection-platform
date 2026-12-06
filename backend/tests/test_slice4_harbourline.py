from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, build_engine, get_db
from app.harbourline.optimizer import compute_scenario_metrics
from app.main import app
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    engine = build_engine(f"sqlite:///{tmp_path / 'slice4.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()
    seed_demo_data(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def login_as(client: TestClient, username: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def test_deterministic_scenario_matches_initial_report_worked_example() -> None:
    result = compute_scenario_metrics(
        impressions=50_000,
        ctr=0.01,
        cvr=0.02,
        value_per_conversion_hkd=300.0,
        spend_hkd=2000.0,
        contribution_margin=0.5,
    )
    assert result["basis"] == "assumption_based_scenario"
    assert result["expected_clicks"] == 500.0
    assert result["expected_conversions"] == 10.0
    assert result["attributed_revenue_hkd"] == 3000.0
    assert result["roas"] == 1.5
    assert result["contribution_roi"] == -0.25


def test_harbourline_dp_allocation_excludes_unverified_and_respects_withdrawal(
    client: TestClient,
) -> None:
    dining_headers = login_as(client, "planner_dining", "planner123")
    skincare_headers = login_as(client, "planner_skincare", "planner123")

    run_res = client.post(
        "/api/harbourline/research/run",
        headers=dining_headers,
        json={
            "brief_text": "Affordable HK neighbourhood restaurants on Cantonese YouTube",
            "market": "Hong Kong",
            "platform": "YouTube",
            "deliverable": "Dedicated Video",
            "full_budget_hkd": 20000,
            "test_budget_hkd": 12000,
            "mode": "standard",
            "hybrid_consent": False,
        },
    )
    assert run_res.status_code == 201
    run = run_res.json()
    assert run["phase"] == "completed"
    full_plan = run["allocation_result"]["full_plan"]
    test_plan = run["allocation_result"]["test_plan"]

    assert full_plan["status"] == "optimal"
    assert full_plan["total_allocated_hkd"] == 20000
    assert {s["creator_name"] for s in full_plan["selected"]} == {
        "HK Foodie Ah Ming",
        "Kowloon Bites",
    }

    assert test_plan["status"] == "optimal"
    assert test_plan["total_allocated_hkd"] == 12000
    assert [s["creator_name"] for s in test_plan["selected"]] == ["HK Foodie Ah Ming"]

    excluded_names = {e["creator_name"] for e in run["findings"]["excluded_commercial"]}
    assert "ChaChaanTeng Lab" in excluded_names

    export_res = client.get(
        f"/api/harbourline/research/runs/{run['id']}/export", headers=dining_headers
    )
    assert export_res.status_code == 200
    assert "HK Foodie Ah Ming" in export_res.text

    assert (
        client.get(
            f"/api/harbourline/research/runs/{run['id']}/export", headers=skincare_headers
        ).status_code
        == 404
    )

    ev_list = client.get("/api/harbourline/evidence", headers=dining_headers).json()
    ah_ming = next(e for e in ev_list if e["creator_name"] == "HK Foodie Ah Ming")
    wd_res = client.post(
        f"/api/harbourline/evidence/{ah_ming['id']}/withdraw", headers=dining_headers
    )
    assert wd_res.status_code == 200
    assert wd_res.json()["withdrawn_at"] is not None

    run2 = client.post(
        "/api/harbourline/research/run",
        headers=dining_headers,
        json={
            "brief_text": "Post-withdrawal check",
            "market": "Hong Kong",
            "platform": "YouTube",
            "deliverable": "Dedicated Video",
            "full_budget_hkd": 20000,
            "test_budget_hkd": 12000,
            "mode": "local_agent",
            "hybrid_consent": False,
        },
    ).json()
    selected_after = [s["creator_name"] for s in run2["allocation_result"]["full_plan"]["selected"]]
    assert "HK Foodie Ah Ming" not in selected_after
    assert selected_after == ["Kowloon Bites"]


def test_core_operator_denied_harbourline_endpoints(client: TestClient) -> None:
    op_headers = login_as(client, "operator", "operator123")
    assert client.get("/api/harbourline/discovery", headers=op_headers).status_code == 403
    assert client.get("/api/harbourline/evidence", headers=op_headers).status_code == 403
    assert client.get("/api/harbourline/research/runs", headers=op_headers).status_code == 403


def test_dp_optimizer_never_exceeds_budget_when_cap_quantized() -> None:
    from app.harbourline.optimizer import EligiblePlacement, optimize_budget_dp

    items = [
        EligiblePlacement(
            evidence_id="e1",
            creator_name="Creator A",
            platform="YouTube",
            deliverable="Dedicated Video",
            quote_hkd=50_001,
            median_views=50_000,
            hk_audience_share=0.8,
            interaction_rate=0.05,
            utility=42_000.0,
            source_reference="Ref 1",
        ),
        EligiblePlacement(
            evidence_id="e2",
            creator_name="Creator B",
            platform="YouTube",
            deliverable="Dedicated Video",
            quote_hkd=50_002,
            median_views=52_000,
            hk_audience_share=0.8,
            interaction_rate=0.05,
            utility=43_680.0,
            source_reference="Ref 2",
        ),
    ]
    plan = optimize_budget_dp(items, budget_hkd=100_000)
    assert plan["status"] == "optimal"
    assert plan["total_allocated_hkd"] <= 100_000
    assert plan["unallocated_hkd"] >= 0
    assert len(plan["selected"]) == 1
    assert plan["selected"][0]["creator_name"] == "Creator B"
