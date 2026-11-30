"""Run a real MCP client and stdio subprocess against the API and disposable PostgreSQL."""

import os
import subprocess
from dataclasses import replace
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from conftest import ROOT
from sqlalchemy import select
from test_agent_research import finish, launch, submission
from test_commercial_evidence import dataset, evidence_bundle
from test_company_workspaces import BASE, DRAFT
from test_intelligence import (
    BRIEF,
    CUSTOMER_TOKEN,
    OP,
    OPERATOR_TOKEN,
    WORKSPACE,
    demo_body,
    grant,
    timestamps,
)
from test_process_restart import child_environment, server

from backend.application.execution import JobExecutor
from backend.core.evidence import LocalEvidenceStore
from backend.intelligence import market_collection
from backend.intelligence.agent_runs import AgentRuns
from backend.intelligence.contracts import ORIGINS, ImportDataset
from backend.intelligence.store import Config, IntelligenceStore, Scope
from backend.intelligence.market_models import MarketBatch
from backend.intelligence.market_sources import SOURCES


def publish_test_lead(sessions, tmp_path, monkeypatch):
    source = "tvmaze-food"
    creator_id = uuid4().hex
    work = {
        "id": "controlled-food-credit",
        "creator_id": creator_id,
        "creator_name": "Controlled host",
        "profile_url": "https://example.invalid/host",
        "title": "Test programme",
        "url": "https://example.invalid/episode",
        "attribution": "Controlled rights fixture",
        "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "credit_role": "Presenter",
        "published_at": datetime.now(UTC).isoformat(),
        "excerpt": None,
        "topics": ["Dining"],
        "metrics": [],
    }
    monkeypatch.setitem(
        SOURCES, source, replace(SOURCES[source], load=lambda *args, **kwargs: [work])
    )
    evidence = LocalEvidenceStore(tmp_path)
    assert (
        market_collection.install(sessions, evidence, source)
        == "validated and scheduled"
    )
    assert market_collection.collect(sessions, source)
    with sessions() as session:
        job = session.scalars(
            select(MarketBatch.job_id).where(MarketBatch.source == source)
        ).one()
    JobExecutor(sessions, evidence).execute(job)
    assert market_collection.publish(sessions, source)
    return creator_id


def test_company_marketing_mcp(sessions, pg_url, pg_schema, tmp_path, monkeypatch):
    python = os.environ.get("HARBOURLINE_MCP_TEST_PYTHON")
    if not python:
        pytest.skip("Set HARBOURLINE_MCP_TEST_PYTHON to the optional MCP interpreter")
    lead = publish_test_lead(sessions, tmp_path, monkeypatch)
    env = child_environment(pg_url, pg_schema, tmp_path) | {
        "MARKETING_PILOT_PASSWORD": "controlled-browser-password",
        "MARKETING_PARTNER_WORKSPACE": WORKSPACE,
        "MARKETING_CUSTOMER_TOKEN": CUSTOMER_TOKEN,
        "MARKETING_OPERATOR_TOKEN": OPERATOR_TOKEN,
        "MARKETING_COMMERCIAL_POLICIES": f"{WORKSPACE}=dining-v1",
    }
    password = "controlled-test-member-password"
    with server(env, tmp_path / "api.log") as (_, http):

        def account(name):
            receipt = http.post(
                BASE + "/registry",
                headers=OP,
                json={"name": name, "username": name, "password": password},
            )
            assert receipt.status_code == 201, receipt.text
            return receipt.json()["id"]

        def sign(user):
            http.cookies.clear()
            receipt = http.post(
                BASE + "/session", json={"username": user, "password": password}
            )
            assert receipt.status_code == 200, receipt.text
            return http.cookies.get("harbourline_company_session")

        alpha = account("research-alpha")
        beta = account("research-beta")
        beta_session = sign("research-beta")
        sign("research-alpha")
        member = {
            "username": "research-planner",
            "password": password,
            "role": "member",
        }
        assert http.post(BASE + "/members", json=member).status_code == 201
        user_session = sign(member["username"])
        _, end = timestamps()
        for record in demo_body()["records"]:
            if record["id"] in ("c-audience", "a-post-copy"):
                continue
            permission = grant(
                ORIGINS[record["kind"]],
                end,
                record["creator_id"],
                pilot_analytics=True,
                commercial_display=True,
            )
            receipt = IntelligenceStore(
                sessions, Config(controlled_fixtures=True)
            ).ingest(
                Scope("partner", alpha),
                record["id"],
                ImportDataset.model_validate(
                    {"grant": permission, "records": [record]}
                ),
            )
            assert receipt.record_count == 1
        campaign_id = str(uuid4())
        draft = {
            **DRAFT,
            "evaluation": BRIEF,
            "shortlist": ["a", "b", "c"],
            "scenario": {"currency": "HKD", "impressions": 1000},
        }
        assert (
            http.put(
                BASE + "/campaigns/" + campaign_id, json={"version": 0, "draft": draft}
            ).status_code
            == 200
        )
        strict = http.post(
            BASE + "/registry",
            headers=OP,
            json={
                "name": "Controlled strict MCP",
                "username": "strict-planner",
                "password": password,
                "claim_existing_pilot": True,
            },
        )
        assert strict.status_code == 201, strict.text
        bound = http.put(
            BASE + f"/registry/{WORKSPACE}/commercial-policy",
            headers=OP,
            json={"expected": None, "policy": "dining-v1"},
        )
        assert bound.status_code == 200, bound.text
        strict_session = sign("strict-planner")
        for creator in ("a", "b", "lead"):
            for kind, row in evidence_bundle(creator).items():
                if creator == "lead" and kind == "audience":
                    continue
                stored = http.put(
                    "/api/v1/marketing/intelligence/operator/partner/datasets/"
                    + row["id"],
                    headers=OP,
                    params={"company": WORKSPACE},
                    json=dataset(row).model_dump(mode="json"),
                )
                assert stored.status_code == 200, stored.text
        strict_store = IntelligenceStore(
            sessions, Config(commercial_policies=((WORKSPACE, "dining-v1"),))
        )
        research = launch(http, submission(http))
        assert (
            finish(http, AgentRuns(strict_store), research)["current_findings"]
            == "available"
        )

        client_env = os.environ.copy()
        command = [python, "-m", "mcp_access.tests.company_client"]
        if os.name == "nt":
            client_env.pop("PSMODULEPATH", None)
            command = [
                "powershell.exe",
                "-NoProfile",
                "-Command",
                """
$ErrorActionPreference = 'Stop'
$password = ConvertTo-SecureString $env:MCP_TEST_PASSWORD -AsPlainText -Force
$credential = [PSCredential]::new('research-planner', $password)
& ./mcp_access/Connect-HarbourlineMcp.ps1 -ApiBase $env:MCP_TEST_API_BASE -Credential $credential
if ($env:HARBOURLINE_MCP_COMPANY_ID -ne $env:MCP_TEST_COMPANY -or $env:HARBOURLINE_MCP_ALLOW_BUDGET_EDITS -ne '0') { throw 'Unexpected company scope' }
$env:MCP_TEST_MEMBER_SESSION = $env:HARBOURLINE_MCP_SESSION
& $env:HARBOURLINE_MCP_TEST_PYTHON -m mcp_access.tests.company_client
exit $LASTEXITCODE
""",
            ]
        result = subprocess.run(
            command,
            cwd=ROOT,
            check=False,
            env=client_env
            | {
                "MCP_TEST_API_BASE": str(http.base_url).rstrip("/") + "/api/v1",
                "MCP_TEST_CAMPAIGN": campaign_id,
                "MCP_TEST_MARKET_CREATOR": lead,
                "MCP_TEST_MEMBER_SESSION": user_session,
                "MCP_TEST_PASSWORD": password,
                "MCP_TEST_COMPANY": alpha,
                "MCP_TEST_OTHER": beta,
                "MCP_TEST_OTHER_SESSION": beta_session,
                "MCP_TEST_STRICT_COMPANY": WORKSPACE,
                "MCP_TEST_STRICT_SESSION": strict_session,
                "MCP_TEST_STRICT_RESEARCH": research["id"],
            },
            capture_output=True,
            text=True,
            timeout=100,
        )
        assert result.returncode == 0, result.stdout + result.stderr
        print(result.stdout)
