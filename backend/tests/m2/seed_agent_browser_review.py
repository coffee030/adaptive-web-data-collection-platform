"""Seed synthetic commercial evidence for the isolated PR29A browser review."""

import os
from dataclasses import replace

from test_agent_research import seed
from test_commercial_evidence import DINING

from backend.intelligence.store import Config, IntelligenceStore, Scope
from backend.marketing.company_api import Credentials, add_member
from backend.marketing.company_models import CompanyRow
from backend.persistence.database import database_url, make_engine, session_factory


def main():
    password = os.environ["AGENT_BROWSER_PASSWORD"]
    sessions = session_factory(make_engine(database_url()))
    store = IntelligenceStore(
        sessions, replace(Config.load(), controlled_fixtures=True)
    )
    cases = {
        "agent-dining": ("Synthetic dining workspace", "complete"),
        "agent-missing": ("Synthetic incomplete workspace", "missing_audience"),
        "agent-empty": ("Synthetic empty workspace", None),
        "agent-cancel": ("Synthetic cancellation workspace", "complete"),
    }
    for company, (name, case) in cases.items():
        with sessions.begin() as session:
            if session.get(CompanyRow, company) is None:
                session.add(
                    CompanyRow(id=company, name=name, commercial_policy="dining-v1")
                )
                session.flush()
                add_member(
                    session,
                    company,
                    Credentials(username=company, password=password),
                    "admin",
                )
        if case:
            seed(store, Scope("partner", company), {"a": DINING, "b": DINING}, case)
    print("Prepared four isolated workspaces with synthetic evidence only")


if __name__ == "__main__":
    main()
