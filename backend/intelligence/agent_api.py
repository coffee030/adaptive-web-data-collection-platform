"""Company-authenticated lifecycle for explicitly confirmed agent research."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import AwareDatetime

from backend.marketing.company_api import Database, User, session_digest

from .agent_contracts import AgentStart, AgentStatus, AgentSummary
from .agent_runs import AgentRuns, owned


def disable_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/marketing/companies/agent-research-runs",
    tags=["marketing-agent-research"],
    dependencies=[Depends(disable_caching)],
)


@router.post("", status_code=202)
def start_agent(
    body: AgentStart, user: User, session: Database, request: Request
) -> AgentStatus:
    return AgentRuns(request.app.state.intelligence).start(
        session, user.id, user.username, session_digest(request), body
    )


@router.get("")
def recent_agents(
    user: User,
    session: Database,
    request: Request,
    campaign_id: UUID | None = None,
    before: AwareDatetime | None = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> list[AgentSummary]:
    return AgentRuns(request.app.state.intelligence).history(
        session, user.id, campaign_id, before, limit
    )


@router.get("/{run_id}")
def read_agent(
    run_id: UUID, user: User, session: Database, request: Request
) -> AgentStatus:
    return AgentRuns(request.app.state.intelligence).status(
        session,
        owned(session, user.id, run_id),
        viewer=(user.username, session_digest(request)),
    )


@router.post("/{run_id}/cancel")
def cancel_agent(
    run_id: UUID, user: User, session: Database, request: Request
) -> AgentStatus:
    return AgentRuns(request.app.state.intelligence).cancel(
        session, user.id, run_id, (user.username, session_digest(request))
    )
