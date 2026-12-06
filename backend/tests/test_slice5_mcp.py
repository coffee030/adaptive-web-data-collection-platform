import ast
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, build_engine, get_db
from app.main import app
from app.seed import seed_demo_data
from mcp_server import server as mcp_mod


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    engine = build_engine(f"sqlite:///{tmp_path / 'slice5_mcp.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()
    seed_demo_data(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _bind_mcp_client(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    *,
    username: str,
    password: str,
) -> Generator[None, None, None]:
    from fastapi.testclient import TestClient

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    test_client = TestClient(app)

    class AsgiAdapter(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            path = request.url.raw_path.decode("ascii")
            res = test_client.request(
                request.method,
                path,
                headers=dict(request.headers),
                content=request.content,
            )
            return httpx.Response(
                status_code=res.status_code,
                headers=dict(res.headers),
                content=res.content,
                request=request,
            )

    scoped = mcp_mod.ScopedPlatformClient(
        base_url="http://testserver",
        username=username,
        password=password,
        transport=AsgiAdapter(),
    )
    monkeypatch.setattr(mcp_mod, "_default_client", scoped)
    try:
        yield
    finally:
        test_client.close()
        app.dependency_overrides.clear()


def test_mcp_server_has_zero_direct_database_imports() -> None:
    mcp_file = Path(__file__).resolve().parents[1] / "mcp_server" / "server.py"
    tree = ast.parse(mcp_file.read_text(encoding="utf-8"))
    imported: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module)
    for forbidden in ("sqlalchemy", "app.db", "app.models"):
        assert not any(m == forbidden or m.startswith(f"{forbidden}.") for m in imported)


def test_mcp_company_planner_scoped_access(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    gen = _bind_mcp_client(
        db_session, monkeypatch, username="planner_dining", password="planner123"
    )
    next(gen)
    try:
        me = mcp_mod.platform_whoami()
        assert me["company_id"] == "harbour_dining_hk"
        assert me["allowed_workspaces"] == ["harbourline"]

        ev = mcp_mod.harbourline_list_commercial_evidence()
        assert len(ev) == 3
        assert all(item["company_id"] == "harbour_dining_hk" for item in ev)

        run = mcp_mod.harbourline_run_research(
            brief_text="HK Cantonese dining YouTube placements",
            full_budget_hkd=20000,
            test_budget_hkd=12000,
            mode="standard",
        )
        assert run["allocation_result"]["full_plan"]["total_allocated_hkd"] == 20000

        scenario = mcp_mod.harbourline_calculate_scenario(
            impressions=50_000,
            ctr=0.01,
            cvr=0.02,
            value_per_conversion_hkd=300.0,
            spend_hkd=2000.0,
            contribution_margin=0.5,
        )
        assert scenario["roas"] == 1.5

        with pytest.raises(httpx.HTTPStatusError) as exc_info:
            mcp_mod.core_list_sources()
        assert exc_info.value.response.status_code == 403
    finally:
        gen.close()


def test_mcp_core_operator_scoped_access(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    gen = _bind_mcp_client(db_session, monkeypatch, username="operator", password="operator123")
    next(gen)
    try:
        me = mcp_mod.platform_whoami()
        assert me["allowed_workspaces"] == ["core"]

        sources = mcp_mod.core_list_sources()
        assert len(sources) >= 1

        with pytest.raises(httpx.HTTPStatusError) as exc_info:
            mcp_mod.harbourline_list_commercial_evidence()
        assert exc_info.value.response.status_code == 403
    finally:
        gen.close()
