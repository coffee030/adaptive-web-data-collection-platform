"""Company research workspace REST routes."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import AwareDatetime

from backend.marketing.api import NonCacheableRoute
from backend.marketing.company_api import Database, User, session_digest
from backend.marketing.store import MarketingError

from . import workspace_evidence
from .workspace import Workspace
from .agent_models import AgentRunRow
from .agent_runs import owned as agent_owned
from .workspace_contracts import (
    BoundedLimit,
    CreatorSelection,
    Cursor,
    EvidenceInspection,
    EvidenceSelector,
    FollowupPreparation,
    FollowupPreview,
    FollowupStart,
    HistoryPage,
    Impact,
    Mode,
    RunRef,
    WorkspaceComparison,
    WorkspaceRun,
)

router = APIRouter(
    prefix="/marketing/companies/research-workspace",
    route_class=NonCacheableRoute,
    tags=["company research workspace"],
)


def workspace(user: User, session: Database, request: Request) -> Workspace:
    return Workspace(
        session, request.app.state.intelligence, user, session_digest(request)
    )


Service = Annotated[Workspace, Depends(workspace)]


@router.get("")
def history(
    service: Service,
    limit: Annotated[BoundedLimit, Query()] = 12,
    before_at: AwareDatetime | None = None,
    before_id: UUID | None = None,
    before_mode: Mode | None = None,
) -> HistoryPage:
    cursor = (before_at, before_id, before_mode)
    if any(part is not None for part in cursor) and not all(
        part is not None for part in cursor
    ):
        raise MarketingError(
            422, "research_cursor_invalid", "Supply all research history cursor fields"
        )
    return service.history(
        limit,
        Cursor(created_at=before_at, id=before_id, mode=before_mode)
        if before_at is not None
        else None,
    )


@router.get("/{mode}/{run_id}")
def overview(mode: Mode, run_id: UUID, service: Service) -> WorkspaceRun:
    return service.overview(RunRef(mode=mode, id=run_id))


@router.post("/{mode}/{run_id}/followups/prepare")
def prepare_followup(
    mode: Mode,
    run_id: UUID,
    body: FollowupPreparation,
    service: Service,
) -> FollowupPreview:
    return service.prepare(RunRef(mode=mode, id=run_id), body)


@router.post("/{mode}/{run_id}/followups/start", status_code=202)
def start_followup(
    mode: Mode, run_id: UUID, body: FollowupStart, service: Service
) -> RunRef:
    return service.start(RunRef(mode=mode, id=run_id), body)


@router.post("/{mode}/{run_id}/cancel")
def cancel(mode: Mode, run_id: UUID, service: Service) -> RunRef:
    return service.cancel(RunRef(mode=mode, id=run_id))


@router.get("/{run_id}")
def open_legacy_agent(run_id: UUID, service: Service) -> WorkspaceRun:
    service.now()
    row: AgentRunRow = agent_owned(service.session, service.company, run_id)
    return service.overview(RunRef(mode=row.mode, id=run_id))


@router.post("/{mode}/{run_id}/refresh")
def refresh(mode: Mode, run_id: UUID, service: Service) -> RunRef:
    return service.refresh(RunRef(mode=mode, id=run_id))


@router.post("/{mode}/{run_id}/evidence")
def evidence(
    mode: Mode, run_id: UUID, body: EvidenceSelector, service: Service
) -> EvidenceInspection:
    return workspace_evidence.evidence(service, RunRef(mode=mode, id=run_id), body)


@router.post("/{mode}/{run_id}/compare")
def compare(
    mode: Mode, run_id: UUID, body: CreatorSelection, service: Service
) -> WorkspaceComparison:
    return workspace_evidence.compare(service, RunRef(mode=mode, id=run_id), body)


@router.get("/{mode}/{run_id}/impact")
def impact(mode: Mode, run_id: UUID, service: Service) -> Impact:
    return workspace_evidence.impact(service, RunRef(mode=mode, id=run_id))
