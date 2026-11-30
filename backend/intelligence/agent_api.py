"""Company-authenticated lifecycle for explicitly confirmed agent research."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import AwareDatetime
from sqlalchemy import select

from backend.application.jobs import database_now
from backend.marketing.api import NonCacheableRoute, operator_store
from backend.marketing.company_api import Database, User, session_digest
from backend.marketing.store import MarketingError
from backend.persistence.models import JobRow

from .agent_contracts import AgentStart, AgentStatus, AgentSummary
from .agent_runs import AgentRuns, enabled, owned
from .contracts import Ref
from .hybrid_acquisition import HybridAcquisition
from .hybrid_contracts import AcquisitionStatus, Capability, CapabilityApproval
from .hybrid_models import AcquisitionCapabilityRow, AcquisitionOperationRow
from .research_preparation_contracts import ConfirmedResearch


def disable_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/marketing/companies/agent-research-runs",
    tags=["marketing-agent-research"],
    route_class=NonCacheableRoute,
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


@router.post("/acquisition-capabilities")
def preview_capabilities(
    body: ConfirmedResearch,
    user: User,
    session: Database,
    request: Request,
) -> list[Capability]:
    if not enabled():
        return []
    return HybridAcquisition(request.app.state.intelligence).preview(
        session, user.id, body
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


operator_router = APIRouter(
    prefix="/marketing/operator/agent-acquisition",
    tags=["marketing-agent-acquisition"],
    dependencies=[Depends(operator_store), Depends(disable_caching)],
)


@operator_router.get("/capabilities")
def operator_capabilities(company_id: Ref, session: Database) -> list[dict]:
    rows = session.scalars(
        select(AcquisitionCapabilityRow)
        .where(AcquisitionCapabilityRow.company_id == company_id)
        .order_by(AcquisitionCapabilityRow.approved_at.desc())
        .limit(32)
    )
    return [
        {
            "id": row.id,
            "approval": row.terms,
            "profile_hash": row.profile_hash,
            "approved_at": row.approved_at,
            "revoked_at": row.revoked_at,
        }
        for row in rows
    ]


@operator_router.post("/capabilities", status_code=201)
def approve_capability(
    body: CapabilityApproval, session: Database, request: Request
) -> dict:
    row = HybridAcquisition(request.app.state.intelligence).approve(session, body)
    return {"id": row.id, "approved_at": row.approved_at}


@operator_router.post("/capabilities/{capability_id}/revoke")
def revoke_capability(capability_id: UUID, session: Database) -> dict:
    row = session.get(AcquisitionCapabilityRow, capability_id, with_for_update=True)
    if row is None:
        raise MarketingError(
            404, "acquisition_capability_unavailable", "Acquisition scope unavailable"
        )
    if row.revoked_at is None:
        row.revoked_at = database_now(session)
    return {"id": row.id, "revoked_at": row.revoked_at}


@operator_router.get("/capabilities/{capability_id}/operations")
def inspect_operations(
    capability_id: UUID, session: Database
) -> list[AcquisitionStatus]:
    rows = session.execute(
        select(AcquisitionOperationRow, JobRow)
        .join(JobRow, JobRow.id == AcquisitionOperationRow.job_id)
        .where(AcquisitionOperationRow.capability_id == capability_id)
        .order_by(JobRow.created_at.desc())
        .limit(20)
    ).all()
    return [HybridAcquisition.status(op, job) for op, job in rows]
