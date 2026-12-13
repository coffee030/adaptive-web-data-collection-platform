from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, build_engine, get_db
from app.main import app
from app.models import User, UserRole
from app.security import hash_password
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "slice1_test.db"
    engine = build_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = testing_session_local()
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


def login_headers(client: TestClient, username: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def test_health_endpoint_reports_database_ok(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "ok"
    assert body["status"] in {"ok", "degraded"}


def test_invalid_credentials_rejected(client: TestClient) -> None:
    res = client.post("/api/auth/login", json={"username": "operator", "password": "wrong"})
    assert res.status_code == 401


def test_core_operator_can_access_core_and_is_denied_harbourline(client: TestClient) -> None:
    headers = login_headers(client, "operator", "operator123")

    me_res = client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["allowed_workspaces"] == ["core"]

    core_res = client.get("/api/core/overview", headers=headers)
    assert core_res.status_code == 200
    assert core_res.json()["database"] == "ok"

    mkt_res = client.get("/api/harbourline/campaigns", headers=headers)
    assert mkt_res.status_code == 403


def test_company_isolation_blocks_core_and_cross_company_reads(client: TestClient) -> None:
    dining_headers = login_headers(client, "planner_dining", "planner123")
    skincare_headers = login_headers(client, "planner_skincare", "planner123")

    assert client.get("/api/core/overview", headers=dining_headers).status_code == 403

    create_res = client.post(
        "/api/harbourline/campaigns",
        headers=dining_headers,
        json={"title": "Sham Shui Po Dim Sum Push", "market": "Hong Kong", "budget_hkd": 25000},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["company_id"] == "harbour_dining_hk"

    own_read = client.get(
        f"/api/harbourline/campaigns/{created['company_id']}/{created['id']}",
        headers=dining_headers,
    )
    assert own_read.status_code == 200
    assert own_read.json()["title"] == "Sham Shui Po Dim Sum Push"

    cross_read = client.get(
        f"/api/harbourline/campaigns/{created['company_id']}/{created['id']}",
        headers=skincare_headers,
    )
    assert cross_read.status_code == 403

    skincare_list = client.get("/api/harbourline/campaigns", headers=skincare_headers)
    assert skincare_list.status_code == 200
    skincare_campaigns = skincare_list.json()
    assert len(skincare_campaigns) > 0, "Expected seeded campaigns for glowlab_hk"
    assert all(item["company_id"] == "glowlab_hk" for item in skincare_campaigns)


def test_logout_invalidates_session(client: TestClient) -> None:
    headers = login_headers(client, "admin", "admin123")
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    logout_res = client.post("/api/auth/logout", headers=headers)
    assert logout_res.status_code == 204
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_db_constraint_rejects_core_user_with_company_id(db_session: Session) -> None:
    bad_user = User(
        username="invalid_hybrid_user",
        display_name="Invalid",
        password_hash=hash_password("pw"),
        role=UserRole.OPERATOR.value,
        company_id="harbour_dining_hk",
    )
    db_session.add(bad_user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_db_constraint_rejects_company_user_without_company_id(db_session: Session) -> None:
    bad_user = User(
        username="orphan_company_user",
        display_name="Orphan",
        password_hash=hash_password("pw"),
        role=UserRole.COMPANY_MEMBER.value,
        company_id=None,
    )
    db_session.add(bad_user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_whitespace_only_campaign_title_rejected(client: TestClient) -> None:
    headers = login_headers(client, "planner_dining", "planner123")
    res = client.post(
        "/api/harbourline/campaigns",
        headers=headers,
        json={"title": "   ", "market": "Hong Kong", "budget_hkd": 20000},
    )
    assert res.status_code == 422
