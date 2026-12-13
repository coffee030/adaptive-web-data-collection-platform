from collections.abc import Generator
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, build_engine, get_db
from app.main import app
from app.models import CoreApiKey, MarketWatchlist, User
from app.security import create_core_api_key, hash_token
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "v80_test.db"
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


def test_core_api_key_helper_and_watchlist_defaults(db_session: Session) -> None:
    raw_key, key_prefix, key_hash = create_core_api_key()
    assert raw_key.startswith("sk_core_")
    assert key_prefix == raw_key[:14]
    assert key_hash == hash_token(raw_key)
    assert len(key_hash) == 64

    operator = db_session.scalar(select(User).where(User.username == "operator"))
    assert operator is not None

    key_row = CoreApiKey(
        name="CI Runner Key",
        key_prefix=key_prefix,
        key_hash=key_hash,
        created_by_user_id=operator.id,
    )
    watchlist = MarketWatchlist(
        company_id="harbour_dining_hk",
        keyword="omakase central",
    )
    db_session.add_all([key_row, watchlist])
    db_session.commit()
    db_session.refresh(key_row)
    db_session.refresh(watchlist)

    assert key_row.usage_count == 0
    assert key_row.last_used_at is None
    assert key_row.revoked_at is None
    assert watchlist.sector == "Dining"
    assert watchlist.interval_minutes == 1440
    assert watchlist.is_enabled is True
    assert watchlist.webhook_url is None
    assert watchlist.last_alert_summary is None


def test_core_api_key_auth_x_api_key_and_bearer_scoping(
    client: TestClient,
    db_session: Session,
) -> None:
    operator = db_session.scalar(select(User).where(User.username == "operator"))
    assert operator is not None

    raw_key, key_prefix, key_hash = create_core_api_key()
    key_row = CoreApiKey(
        name="Scraper Key",
        key_prefix=key_prefix,
        key_hash=key_hash,
        created_by_user_id=operator.id,
    )
    db_session.add(key_row)
    db_session.commit()

    res_x = client.get("/api/core/sources", headers={"X-API-Key": raw_key})
    assert res_x.status_code == 200
    assert isinstance(res_x.json(), list)

    res_x_harbourline = client.get("/api/harbourline/evidence", headers={"X-API-Key": raw_key})
    assert res_x_harbourline.status_code == 403

    db_session.refresh(key_row)
    assert key_row.usage_count == 2
    assert key_row.last_used_at is not None

    res_bearer = client.get(
        "/api/core/sources",
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert res_bearer.status_code == 200

    res_bearer_harbourline = client.get(
        "/api/harbourline/evidence",
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert res_bearer_harbourline.status_code == 403

    db_session.refresh(key_row)
    assert key_row.usage_count == 4


def test_revoked_and_bogus_core_api_keys_rejected(
    client: TestClient,
    db_session: Session,
) -> None:
    operator = db_session.scalar(select(User).where(User.username == "operator"))
    assert operator is not None

    raw_key, key_prefix, key_hash = create_core_api_key()
    key_row = CoreApiKey(
        name="Revoked Key",
        key_prefix=key_prefix,
        key_hash=key_hash,
        created_by_user_id=operator.id,
        revoked_at=datetime.now(UTC),
    )
    db_session.add(key_row)
    db_session.commit()

    assert client.get("/api/core/sources", headers={"X-API-Key": raw_key}).status_code == 401
    assert (
        client.get(
            "/api/core/sources",
            headers={"Authorization": f"Bearer {raw_key}"},
        ).status_code
        == 401
    )

    bogus_key = "sk_core_bogus_nonexistent_key_12345"
    assert client.get("/api/core/sources", headers={"X-API-Key": bogus_key}).status_code == 401
    assert (
        client.get(
            "/api/core/sources",
            headers={"Authorization": f"Bearer {bogus_key}"},
        ).status_code
        == 401
    )


def test_core_api_key_rejects_non_core_and_inactive_owners(
    client: TestClient,
    db_session: Session,
) -> None:
    planner = db_session.scalar(select(User).where(User.username == "planner_dining"))
    assert planner is not None
    raw_company_key, prefix1, hash1 = create_core_api_key()
    db_session.add(
        CoreApiKey(
            name="Company Owned Key",
            key_prefix=prefix1,
            key_hash=hash1,
            created_by_user_id=planner.id,
        )
    )

    admin = db_session.scalar(select(User).where(User.username == "admin"))
    assert admin is not None
    admin.is_active = False
    raw_inactive_key, prefix2, hash2 = create_core_api_key()
    db_session.add(
        CoreApiKey(
            name="Inactive Admin Key",
            key_prefix=prefix2,
            key_hash=hash2,
            created_by_user_id=admin.id,
        )
    )
    db_session.commit()

    assert (
        client.get("/api/core/sources", headers={"X-API-Key": raw_company_key}).status_code == 403
    )
    assert (
        client.get("/api/core/sources", headers={"X-API-Key": raw_inactive_key}).status_code == 401
    )
