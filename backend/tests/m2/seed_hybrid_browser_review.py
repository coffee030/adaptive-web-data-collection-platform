"""Serve and approve a synthetic static source for isolated browser journeys."""

from datetime import UTC, datetime, timedelta
from os import environ
from threading import Event

from hybrid_fixture import KEYWORD, approved_profile, publisher
from seed_agent_browser_review import main as seed_local
from test_agent_research import publish_rows
from test_commercial_evidence import evidence_bundle

from backend.core.evidence import LocalEvidenceStore
from backend.intelligence.hybrid_acquisition import HybridAcquisition
from backend.intelligence.hybrid_contracts import CapabilityApproval
from backend.intelligence.store import Config, IntelligenceStore, Scope
from backend.marketing.company_api import Credentials, add_member
from backend.marketing.company_models import CompanyRow
from backend.persistence.database import (
    database_url,
    evidence_path,
    make_engine,
    session_factory,
)


def main():
    if environ.get("MARKETING_HYBRID_TEST_FIXTURES") != "1":
        raise RuntimeError(
            "Use a dedicated isolated database and explicitly enable the synthetic fixture"
        )
    seed_local()
    sessions = session_factory(make_engine(database_url()))
    store = IntelligenceStore(sessions, Config.load())
    hybrid = HybridAcquisition(store)
    password = environ["AGENT_BROWSER_PASSWORD"]
    with publisher(redirect=True) as (origin, _):
        source, profile = approved_profile(
            sessions, LocalEvidenceStore(evidence_path()), origin
        )
        with sessions.begin() as session:
            for company in (
                "hybrid-browse",
                "hybrid-cancel",
                "hybrid-blocked",
                "agent-dining",
                "agent-rights",
            ):
                if session.get(CompanyRow, company) is None:
                    session.add(
                        CompanyRow(
                            id=company,
                            name=f"Synthetic {company} workspace",
                            commercial_policy="dining-v1",
                        )
                    )
                    session.flush()
                    add_member(
                        session,
                        company,
                        Credentials(username=company, password=password),
                        "admin",
                    )
                if company in {"hybrid-blocked", "agent-rights"}:
                    continue
                approved = hybrid.approve(
                    session,
                    CapabilityApproval(
                        company_id=company,
                        source_id=source,
                        profile_id=profile,
                        permission_reference="controlled-browser-fixture",
                        keyword=KEYWORD,
                        platform="youtube",
                        market="HK",
                        language="yue",
                        expires_at=datetime.now(UTC) + timedelta(hours=2),
                        retention="approved_core_storage",
                        synthetic=True,
                    ),
                )
                print(f"Capability for {company} {approved.id}", flush=True)
        scope = Scope("partner", "agent-rights")
        first = evidence_bundle("rights-zero")
        first["performance"]["views"] = 0
        second = evidence_bundle("rights-missing")
        del second["performance"]
        publish_rows(store, scope, [*first.values(), *second.values()])
        print("Synthetic browser publisher ready", flush=True)
        Event().wait()


if __name__ == "__main__":
    main()
