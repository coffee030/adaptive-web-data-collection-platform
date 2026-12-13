from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, build_engine, get_db
from app.harbourline.advisor import GOOGLE_TRENDS_CATEGORIES, compute_payback_curve
from app.main import app
from app.seed import seed_demo_data


@pytest.fixture()
def test_db(tmp_path: Path) -> Generator[None, None, None]:
    db_path = tmp_path / "test_v22.db"
    engine = build_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    with session_factory() as db:
        seed_demo_data(db)

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _login(client: TestClient, username: str, password: str) -> None:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200


def test_google_trends_catalog_and_platforms(test_db: None) -> None:
    assert len(GOOGLE_TRENDS_CATEGORIES) >= 26
    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        res = client.get("/api/harbourline/catalog")
        assert res.status_code == 200
        data = res.json()
        assert len(data["categories"]) >= 26
        platform_ids = {p["id"] for p in data["platforms"]}
        assert {"YouTube", "Instagram", "Threads", "X", "HK Media"} <= platform_ids
        assert "Xiaohongshu" not in platform_ids


def test_payback_curve_and_plan_simulator_deterministic(test_db: None) -> None:
    curve = compute_payback_curve(spend_hkd=10_000, contribution_profit_hkd=20_000, days=30)
    assert len(curve) == 30
    assert curve[0]["cumulative_profit_hkd"] > 0
    assert curve[-1]["cumulative_profit_hkd"] == 20_000.0
    assert all(
        curve[i]["cumulative_profit_hkd"] >= curve[i - 1]["cumulative_profit_hkd"]
        for i in range(1, len(curve))
    )

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        single = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "Finance",
                "budget_hkd": 20000,
                "platforms": ["YouTube", "Instagram"],
                "selected_kols": [
                    {
                        "creator_name": "HK Finance Lab",
                        "platform": "YouTube",
                        "quote_hkd": 8000,
                        "observed_views": 40000,
                    }
                ],
            },
        )
        assert single.status_code == 200
        s_data = single.json()
        assert s_data["total_spend_hkd"] == 8000
        assert s_data["remaining_budget_hkd"] == 12000
        assert s_data["over_budget_hkd"] == 0
        assert len(s_data["payback_curve"]) == 30

        multi = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "Finance",
                "budget_hkd": 12000,
                "platforms": ["YouTube", "Threads"],
                "selected_kols": [
                    {
                        "creator_name": "HK Finance Lab",
                        "platform": "YouTube",
                        "quote_hkd": 8000,
                        "observed_views": 40000,
                    },
                    {
                        "creator_name": "Kowloon Money",
                        "platform": "YouTube",
                        "quote_hkd": 7000,
                        "observed_views": 35000,
                    },
                ],
            },
        )
        assert multi.status_code == 200
        m_data = multi.json()
        assert m_data["total_spend_hkd"] == 15000
        assert m_data["over_budget_hkd"] == 3000
        assert m_data["estimated_impressions"] == 75000


def test_saved_campaign_plans_actuals_and_company_isolation(test_db: None) -> None:
    with TestClient(app) as dining_client, TestClient(app) as skincare_client:
        _login(dining_client, "planner_dining", "planner123")
        _login(skincare_client, "planner_skincare", "planner123")

        created = dining_client.post(
            "/api/harbourline/plans",
            json={
                "name": "Q2 Sham Shui Po Dim Sum Wave",
                "sector": "Dining",
                "keyword": "深水埗點心",
                "platforms": ["YouTube", "Instagram"],
                "budget_hkd": 20000,
                "goal": "store_visits",
                "selected_kols": [
                    {"creator_name": "HK Foodie", "quote_hkd": 9000, "observed_views": 50000}
                ],
                "predicted_summary": {"expected_roas": 2.4, "payback_days": 14},
            },
        )
        assert created.status_code == 201
        plan_id = created.json()["id"]

        patched = dining_client.patch(
            f"/api/harbourline/plans/{plan_id}/actuals",
            json={
                "actual_spend_hkd": 9000,
                "actual_clicks": 1100,
                "actual_conversions": 88,
                "actual_revenue_hkd": 27000.0,
                "actual_notes": "Weekend store traffic exceeded forecast.",
            },
        )
        assert patched.status_code == 200
        assert patched.json()["actual_roas"] == 3.0

        skincare_created = skincare_client.post(
            "/api/harbourline/plans",
            json={
                "name": "Q2 GlowLab Serum Push",
                "sector": "Skincare",
                "keyword": "抗老精華",
                "platforms": ["YouTube", "Instagram"],
                "budget_hkd": 15000,
                "goal": "conversions",
                "selected_kols": [
                    {"creator_name": "HK Beauty Lab", "quote_hkd": 7500, "observed_views": 32000}
                ],
                "predicted_summary": {"expected_roas": 2.1, "payback_days": 18},
            },
        )
        assert skincare_created.status_code == 201

        other_list = skincare_client.get("/api/harbourline/plans")
        assert other_list.status_code == 200
        other_plans = other_list.json()
        assert len(other_plans) > 0, "Expected skincare_client to see its own saved plan"
        assert all(p["id"] != plan_id for p in other_plans)

        forbidden_patch = skincare_client.patch(
            f"/api/harbourline/plans/{plan_id}/actuals",
            json={
                "actual_spend_hkd": 1000,
                "actual_clicks": 10,
                "actual_conversions": 1,
                "actual_revenue_hkd": 100.0,
            },
        )
        assert forbidden_patch.status_code == 404

        # Nonexistent or cross-company linked_run_id must return 404, never 500
        bad_link = skincare_client.post(
            "/api/harbourline/plans",
            json={
                "name": "Invalid Link Attempt",
                "sector": "Skincare",
                "keyword": "精華",
                "platforms": ["YouTube"],
                "budget_hkd": 10000,
                "linked_run_id": "nonexistent-run-id",
                "selected_kols": [],
                "predicted_summary": {},
            },
        )
        assert bad_link.status_code == 404

        deleted = dining_client.delete(f"/api/harbourline/plans/{plan_id}")
        assert deleted.status_code == 204


def test_core_telemetry_and_mcp_catalog_rbac(test_db: None) -> None:
    with TestClient(app) as adv_client, TestClient(app) as op_client:
        _login(adv_client, "planner_dining", "planner123")
        _login(op_client, "operator", "operator123")

        assert adv_client.get("/api/core/telemetry/overview").status_code == 403
        assert adv_client.get("/api/core/mcp/catalog").status_code == 403

        tel = op_client.get("/api/core/telemetry/overview")
        assert tel.status_code == 200
        assert len(tel.json()["nfr01_benchmark"]) == 3

        mcp = op_client.get("/api/core/mcp/catalog")
        assert mcp.status_code == 200
        assert mcp.json()["tool_count"] >= 13
