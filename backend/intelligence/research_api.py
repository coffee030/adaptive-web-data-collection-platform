from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request
from sqlalchemy import select

from backend.marketing.api import NonCacheableRoute
from backend.marketing.company_api import Database, User
from backend.marketing.store import MarketingError
from .contracts import CompareRequest
from .qualification import POLICIES
from .recommend import recommend
from .research_analysis import reviewed_catalog
from .research_contracts import NewResearch
from .research_models import ResearchRunRow
from .research_preparation import prepare, read_snapshot
from .research_preparation_contracts import (
    ConfirmedResearch,
    ResearchPreparation,
    ResearchPreview,
)
from .research_runs import (
    ResearchRuns,
    change,
    owned,
    require_current_policy,
    start,
)
from .store import Scope


router = APIRouter(
    prefix="/marketing/companies/research-runs",
    route_class=NonCacheableRoute,
    tags=["company research"],
)


@router.post("/preview")
def preview_research(body: ResearchPreparation, user: User) -> ResearchPreview:
    return prepare(user.id, body)


@router.post("")
def submit_research(
    body: NewResearch | ConfirmedResearch,
    user: User,
    session: Database,
    request: Request,
):
    store = request.app.state.intelligence
    result = start(session, user.id, body, config=store.config)
    return ResearchRuns(store.sessions, store.config).checked_receipt(
        session, owned(session, user.id, result["id"])
    )


@router.get("")
def recent_research(
    user: User,
    session: Database,
    request: Request,
    limit: Annotated[int, Query(ge=1, le=26)] = 10,
    offset: Annotated[int, Query(ge=0, le=2147483647)] = 0,
    campaign_id: UUID | None = None,
):
    query = select(ResearchRunRow).where(ResearchRunRow.company_id == user.id)
    if campaign_id is not None:
        query = query.where(ResearchRunRow.campaign_id == campaign_id)
    runs = session.scalars(
        query.order_by(ResearchRunRow.created_at.desc(), ResearchRunRow.id.desc())
        .offset(offset)
        .limit(limit)
    )
    store = request.app.state.intelligence
    service = ResearchRuns(store.sessions, store.config)
    return [service.checked_receipt(session, row) for row in runs]


@router.get("/{run_id}")
def read_research(run_id: UUID, user: User, session: Database, request: Request):
    store = request.app.state.intelligence
    return ResearchRuns(store.sessions, store.config).checked_receipt(
        session, owned(session, user.id, run_id)
    )


@router.get("/{run_id}/results")
def research_results(run_id: UUID, user: User, session: Database, request: Request):
    store = request.app.state.intelligence
    return ResearchRuns(store.sessions, store.config).results(session, user.id, run_id)


@router.post("/{run_id}/cancel")
def cancel_research(run_id: UUID, user: User, session: Database, request: Request):
    store = request.app.state.intelligence
    change(session, user.id, run_id, "cancel")
    return ResearchRuns(store.sessions, store.config).checked_receipt(
        session, owned(session, user.id, run_id)
    )


@router.post("/{run_id}/resume")
def resume_research(run_id: UUID, user: User, session: Database, request: Request):
    result = change(
        session, user.id, run_id, "resume", config=request.app.state.intelligence.config
    )
    result["last_review"] = None
    return result


@router.post("/{run_id}/creator-readiness")
def creator_readiness(
    run_id: UUID, body: CompareRequest, user: User, session: Database, request: Request
):
    row = owned(session, user.id, run_id)
    confirmation = read_snapshot(row)
    if confirmation is None:
        raise MarketingError(
            409, "confirmation_required", "Select research with confirmed criteria"
        )
    store = request.app.state.intelligence
    scope = Scope("partner", user.id)
    ResearchRuns(store.sessions, store.config).require_readable(session, row)
    snapshot = store.snapshot(scope)
    require_current_policy(row, snapshot.decision_policy)
    brief = confirmation.proposal.effective_brief
    campaign = brief.campaign
    catalog = reviewed_catalog(snapshot, brief, confirmed=confirmation)
    selected = list(dict.fromkeys(body.creator_ids))
    policy = snapshot.decision_policy
    evaluated = recommend(
        catalog,
        campaign,
        scope.mode,
        store.config.model_dir,
        expected_cap=POLICIES[policy].full_cap if policy else None,
        include_ids=frozenset(selected),
    )
    by_creator = {item.creator_id: item for item in evaluated.recommendations}
    rows = []
    for key in selected:
        item = by_creator.get(key)
        if item:
            state, limitations = (
                ("eligible" if item.eligible else "blocked"),
                item.limitations,
            )
        elif key not in catalog.creators:
            state, limitations = "unavailable", []
        elif campaign.shortlist and key not in campaign.shortlist:
            state, limitations = "outside_campaign", ["outside_confirmed_shortlist"]
        else:
            state, limitations = "outside_campaign", ["campaign_platform_unavailable"]
        rows.append({"creator_id": key, "state": state, "limitations": limitations})
    store.assert_current(scope, snapshot.revision, policy)
    return {
        "as_of": snapshot.as_of,
        "decision_policy": policy,
        "platform": campaign.platform,
        "deliverable": campaign.deliverable,
        "market": campaign.market,
        "budget_minor": campaign.budget_minor,
        "currency": campaign.currency,
        "decision_blockers": evaluated.decision_blockers or [],
        "creators": rows,
    }
