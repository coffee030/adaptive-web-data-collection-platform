"""Campaign, catalog and operator endpoints for the separate intelligence store."""

from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from json import dumps
from secrets import compare_digest
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import AwareDatetime, BaseModel, Field

from backend.marketing.api import NonCacheableRoute, bearer, operator_store
from backend.marketing.company_api import COOKIE, authenticated
from backend.marketing.company_models import CompanyRow
from backend.marketing.pilot_access import BrowserLogin, pilot_customer
from backend.marketing.store import MarketingError

from .analytics import ScenarioResult, scenario
from .catalog import (
    Catalog,
    CreatorDetail,
    CreatorSummary,
    MeasurementWindow,
    PerformanceAvailability,
    PostDetail,
    performance_availability,
    post_detail,
    Observed,
    detail,
    summary,
)
from .contracts import (
    Campaign,
    CompareRequest,
    Content,
    Platform,
    Deliverable,
    DiscoveryFilter,
    ImportDataset,
    Performance,
    PlatformAccount,
    Mode,
    Ref,
    Quote,
    Scenario,
)
from .recommend import CampaignResult, recommend
from .discovery import MatchBasis, discover
from .store import (
    DEMO,
    Config,
    DatasetStatus,
    IntelligenceStore,
    Scope,
    partner_token,
    valid_workspace,
)

router = APIRouter(
    prefix="/marketing/intelligence",
    tags=["marketing intelligence"],
    route_class=NonCacheableRoute,
)
credentials_dependency = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def scope_for(mode: Mode, config: Config, *, administrative: bool = False) -> Scope:
    if mode == "demo" and (config.demo_enabled or administrative):
        return DEMO
    if mode == "partner" and (
        valid_workspace(config) if administrative else partner_token(config)
    ):
        return Scope("partner", config.workspace)
    raise MarketingError(
        403, "workspace_restricted", "This intelligence workspace is unavailable"
    )


def customer_scope(
    mode: Mode,
    request: Request,
    credentials: credentials_dependency,
    login: BrowserLogin,
) -> Scope:
    config = request.app.state.intelligence.config
    scope = scope_for(mode, config)
    if mode == "partner":
        if COOKIE in request.cookies or request.headers.get("X-Harbourline-Company"):
            with request.app.state.sessions() as session:
                return Scope("partner", authenticated(request, session).id)
        with request.app.state.sessions() as session:
            if session.get(CompanyRow, config.workspace):
                raise MarketingError(
                    403, "company_account_required", "Sign in with your company account"
                )
        expected = partner_token(config)
        if credentials is None and pilot_customer(login):
            return scope
        actual = credentials.credentials if credentials else ""
        if not expected or not compare_digest(actual.encode(), expected.encode()):
            raise MarketingError(
                403, "workspace_restricted", "Partner workspace access is required"
            )
    return scope


CustomerScope = Annotated[Scope, Depends(customer_scope)]


def intelligence(request: Request) -> IntelligenceStore:
    return request.app.state.intelligence


Store = Annotated[IntelligenceStore, Depends(intelligence)]


class DiscoveryItem(CreatorSummary):
    preview: Observed[Content] | None
    match_basis: MatchBasis | None
    verified_accounts: int
    comparable_posts: int
    performance_availability: PerformanceAvailability
    latest_publication: datetime | None


class ActivityWeek(BaseModel):
    start: date
    posts: int


class DiscoveryResponse(BaseModel):
    retrieval: Literal["browse", "granite_int8", "character_tfidf"]
    mode: Mode
    state: Literal["available", "empty"]
    creators: list[DiscoveryItem]
    activity: list[ActivityWeek]
    page_revision: str | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    total: int | None = Field(default=None, exclude_if=lambda value: value is None)
    next_offset: int | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class Comparison(BaseModel):
    mode: Mode
    state: Literal["available", "empty", "incomplete"]
    creators: list[CreatorDetail]
    unavailable_ids: list[str]


class Processing(BaseModel):
    revision: str
    mode: Mode
    state: Literal["empty", "preparing", "ready", "fallback"]
    eligible_datasets: int
    indexed_datasets: int


@router.get("/{mode}/creators")
def discover_creators(
    scope: CustomerScope,
    store: Store,
    filters: Annotated[DiscoveryFilter, Query()],
) -> DiscoveryResponse:
    snapshot = store.snapshot(scope)
    creators = []
    today = snapshot.as_of.date()
    first_monday = today - timedelta(days=today.weekday(), weeks=11)
    activity = [
        ActivityWeek(start=first_monday + timedelta(weeks=index), posts=0)
        for index in range(12)
    ]
    method, matches = discover(Catalog(snapshot), filters, store.config.model_dir)
    page_revision = None
    page = matches
    if filters.limit:
        page_revision = result_revision(
            snapshot,
            scope,
            method,
            filters.model_dump(exclude={"offset", "page_revision"}),
            [match.creator.id for match in matches],
        )
        require_page(filters.page_revision, page_revision)
        page = matches[filters.offset : filters.offset + filters.limit]
    for match in matches:
        for post in match.creator.posts:
            week = (post.record.data.published_at.date() - first_monday).days // 7
            if 0 <= week < len(activity):
                activity[week].posts += 1
    for match in page:
        creators.append(
            DiscoveryItem(
                **summary(match.creator).model_dump(),
                preview=match.preview,
                match_basis=match.basis,
                verified_accounts=len(
                    match.creator.verified_accounts(filters.platform)
                ),
                comparable_posts=sum(
                    post.performance is not None for post in match.creator.posts
                ),
                performance_availability=performance_availability(
                    match.creator.posts, match.creator.strict_organic
                ),
                latest_publication=(
                    match.creator.posts[0].record.data.published_at
                    if match.creator.posts
                    else None
                ),
            )
        )
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return DiscoveryResponse(
        retrieval=method,
        mode=scope.mode,
        state="available" if creators else "empty",
        creators=creators,
        activity=activity,
        page_revision=page_revision,
        total=len(matches) if filters.limit else None,
        next_offset=filters.offset + filters.limit
        if filters.limit and filters.offset + filters.limit < len(matches)
        else None,
    )


def result_revision(snapshot, scope, *parts) -> str:
    payload = [
        scope.mode,
        scope.workspace,
        snapshot.revision,
        snapshot.decision_policy,
        *parts,
    ]
    return sha256(dumps(payload, sort_keys=True).encode()).hexdigest()


def require_page(expected: str | None, current: str) -> None:
    if expected is not None and expected != current:
        raise MarketingError(
            409,
            "catalog_changed",
            "Creator evidence changed. Return to the first page.",
        )


class PlatformCoverage(BaseModel):
    creators: int = 0
    posts: int = 0
    firm_quotes: int = 0
    measured_posts: int = 0


class BriefOptions(BaseModel):
    platforms: dict[Platform, PlatformCoverage]
    mode: Mode
    reviewed_facts: list[str]
    quoted_deliverables: list[Deliverable]


@router.get("/{mode}/brief-options")
def brief_options(
    scope: CustomerScope, store: Store, platform: Platform | None = None
) -> BriefOptions:
    snapshot = store.snapshot(scope)
    creators = Catalog(snapshot).creators.values()
    coverage: dict[Platform, PlatformCoverage] = {}
    for creator in creators:
        for key in {account.platform for account in creator.record.data.accounts}:
            scope_coverage = coverage.setdefault(key, PlatformCoverage())
            scope_coverage.creators += 1
            samples = [
                post for post in creator.posts if post.record.data.platform == key
            ]
            scope_coverage.posts += len(samples)
            scope_coverage.measured_posts += sum(
                1
                for post in samples
                if post.performance and post.performance.data.views is not None
            )
            scope_coverage.firm_quotes += sum(
                1
                for quote in creator.active_quotes()
                if quote.data.platform == key and quote.data.currency == "HKD"
            )
    facts = {
        fact
        for creator in creators
        for post in creator.posts
        if post.record.data.platform == platform
        for fact in post.record.data.reviewed_facts
    }
    quoted = {
        quote.data.deliverable
        for creator in creators
        for quote in creator.active_quotes()
        if quote.data.platform == platform and quote.data.currency == "HKD"
    }
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return BriefOptions(
        platforms=coverage,
        mode=scope.mode,
        reviewed_facts=sorted(facts),
        quoted_deliverables=sorted(quoted),
    )


@router.get("/{mode}/creators/{creator_id}")
def get_creator(creator_id: Ref, scope: CustomerScope, store: Store) -> CreatorDetail:
    snapshot = store.snapshot(scope)
    result = detail(
        current_creator(snapshot, creator_id), extended=True, as_of=snapshot.as_of
    )
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return result


def current_creator(snapshot, creator_id):
    creator = Catalog(snapshot).creators.get(creator_id)
    if creator is None:
        raise MarketingError(
            404, "creator_unavailable", "Creator is unavailable in this workspace"
        )
    return creator


class ContentPage(BaseModel):
    posts: list[PostDetail]
    total: int
    page_revision: str
    next_offset: int | None = None


@router.get("/{mode}/creators/{creator_id}/content")
def creator_content(
    creator_id: Ref,
    scope: CustomerScope,
    store: Store,
    platform: Platform | None = None,
    since: date | None = None,
    until: date | None = None,
    limit: Annotated[int, Query(ge=1, le=30)] = 15,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
    page_revision: Annotated[str | None, Query(pattern=r"^[0-9a-f]{64}$")] = None,
) -> ContentPage:
    if (since and until and since > until) or (offset and page_revision is None):
        raise MarketingError(
            422, "invalid_content_page", "Check content dates and page revision"
        )
    snapshot = store.snapshot(scope)
    creator = current_creator(snapshot, creator_id)
    hong_kong = timezone(timedelta(hours=8))
    posts = []
    for post in creator.posts:
        publication = post.record.data
        published_date = publication.published_at.astimezone(hong_kong).date()
        if (
            (not platform or publication.platform == platform)
            and (not since or published_date >= since)
            and (not until or published_date <= until)
        ):
            posts.append(post)
    revision = result_revision(
        snapshot,
        scope,
        creator_id,
        platform,
        str(since),
        str(until),
        limit,
        [(post.record.data.platform, post.record.data.id) for post in posts],
    )
    require_page(page_revision, revision)
    result = ContentPage(
        posts=[post_detail(post) for post in posts[offset : offset + limit]],
        total=len(posts),
        page_revision=revision,
        next_offset=offset + limit if offset + limit < len(posts) else None,
    )
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return result


@router.post("/{mode}/creators/compare")
def compare(body: CompareRequest, scope: CustomerScope, store: Store) -> Comparison:
    snapshot = store.snapshot(scope)
    creators = Catalog(snapshot).creators
    requested = list(dict.fromkeys(body.creator_ids))
    selected = [
        detail(creators[key], body.platform) for key in requested if key in creators
    ]
    missing = [key for key in requested if key not in creators]
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return Comparison(
        mode=scope.mode,
        creators=selected,
        unavailable_ids=missing,
        state="empty" if not selected else ("incomplete" if missing else "available"),
    )


@router.post("/{mode}/campaign-briefs")
def campaign_brief(
    body: Campaign, scope: CustomerScope, store: Store
) -> CampaignResult:
    snapshot = store.snapshot(scope)
    result = recommend(Catalog(snapshot), body, scope.mode, store.config.model_dir)
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return result


@router.post("/{mode}/scenarios")
def calculate_scenario(body: Scenario, scope: CustomerScope) -> ScenarioResult:
    return scenario(body)


@router.get("/{mode}/processing")
def processing(scope: CustomerScope, store: Store) -> Processing:
    revision, states, eligible, indexed, policy = store.processing_status(scope)
    if not states:
        state = "empty"
    elif policy or store.config.model_dir is None or "fallback" in states:
        state = "fallback"
    elif states & {"lexical", "running"}:
        state = "preparing"
    else:
        state = "ready"
    return Processing(
        mode=scope.mode,
        state=state,
        revision=revision,
        eligible_datasets=eligible,
        indexed_datasets=indexed,
    )


def dataset_scope(
    mode: Mode, store: Store, company: Ref | None, *, administrative: bool = False
) -> Scope:
    configured = scope_for(mode, store.config, administrative=administrative)
    if company is None:
        if mode == "partner":
            with store.sessions() as session:
                if session.get(CompanyRow, configured.workspace):
                    raise MarketingError(
                        409,
                        "company_destination_required",
                        "Select the company that owns this dataset",
                    )
        return configured
    if mode == "partner":
        with store.sessions() as session:
            if session.get(CompanyRow, company) is not None:
                return Scope("partner", company)
    raise MarketingError(404, "company_unavailable", "Company unavailable")


class IntakeRecord(BaseModel):
    creator_id: str
    name: str
    profile: str
    profile_dataset: str
    imported_at: datetime | None
    description: str
    accounts: list[PlatformAccount]
    publications: list[Observed[Content]]
    quotes: list[Observed[Quote]]
    evidence_versions: dict[str, datetime | None]


@router.get("/operator/partner/creator-lookup", dependencies=[Depends(operator_store)])
def intake_lookup(
    company: Ref,
    store: Store,
    q: Annotated[str, Query(max_length=120)] = "",
    creator_id: Ref | None = None,
) -> list[IntakeRecord]:
    scope = dataset_scope("partner", store, company)
    snapshot = store.snapshot(scope)
    matches = [
        creator
        for creator in Catalog(snapshot).creators.values()
        if (
            creator.id == creator_id
            if creator_id
            else (
                q.casefold() in creator.id.casefold()
                or q.casefold() in creator.record.data.name.casefold()
            )
        )
    ]
    matches.sort(key=lambda item: (item.record.data.name.casefold(), item.id))
    versions = {dataset.id: dataset.imported_at for dataset in snapshot.datasets}
    result = [
        IntakeRecord(
            creator_id=creator.id,
            name=creator.record.data.name,
            profile=creator.record.data.id,
            profile_dataset=creator.record.evidence.dataset_id,
            imported_at=versions[creator.record.evidence.dataset_id],
            description=creator.record.data.description,
            accounts=creator.record.data.accounts,
            publications=[post.record for post in creator.posts[:30]]
            if creator_id
            else [],
            quotes=creator.quote_history[:30] if creator_id else [],
            evidence_versions={
                item.evidence.dataset_id: versions[item.evidence.dataset_id]
                for item in [
                    *(post.record for post in creator.posts[:30]),
                    *creator.quote_history[:30],
                ]
            }
            if creator_id
            else {},
        )
        for creator in matches[:20]
    ]
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    return result


class ReviewedReceipt(DatasetStatus):
    performance_window: MeasurementWindow | None = None


@router.get(
    "/operator/partner/performance-window", dependencies=[Depends(operator_store)]
)
def linked_performance_window(
    company: Ref, creator_id: Ref, platform: Platform, post_id: Ref, store: Store
) -> MeasurementWindow:
    scope = dataset_scope("partner", store, company)
    return Catalog(store.snapshot(scope)).measurement_window(
        creator_id, platform, post_id
    )


@router.post(
    "/operator/partner/receipts",
    dependencies=[Depends(operator_store)],
    response_model_exclude_unset=True,
)
def register_receipt(
    company: Ref,
    body: ImportDataset,
    store: Store,
    expected_imported_at: AwareDatetime | None = None,
    dataset_id: Ref | None = None,
    guided: bool = False,
    preview: bool = False,
) -> ReviewedReceipt | dict[str, bool | MeasurementWindow]:
    if len(body.records) != 1:
        raise MarketingError(
            422, "one_receipt_required", "Review one first-party record at a time"
        )
    row = body.records[0]
    key = sha256(f"{row.creator_id}/{row.kind}/{row.id}".encode()).hexdigest()[:48]
    scope = dataset_scope("partner", store, company)
    target = "receipt-" + key
    if (dataset_id is not None and dataset_id != target) or (
        dataset_id is not None and expected_imported_at is None
    ):
        raise MarketingError(
            409,
            "replacement_conflict",
            "Use dataset management for a multi-record delivery",
        )
    saved = store.ingest(
        scope,
        target,
        body,
        create_only=expected_imported_at is None,
        replacement_version=expected_imported_at,
        preview=preview,
        guided=guided,
    )
    window = None
    if isinstance(row, Performance):
        window = Catalog(store.snapshot(scope)).measurement_window(
            row.creator_id, row.platform, row.post_id, row.window_end
        )
    if preview:
        return {"valid": True, **({"performance_window": window} if window else {})}
    if window:
        return ReviewedReceipt(**saved.model_dump(), performance_window=window)
    return ReviewedReceipt(**saved.model_dump())


@router.get("/operator/{mode}/datasets", dependencies=[Depends(operator_store)])
def dataset_directory(
    mode: Mode, store: Store, after: Ref | None = None, company: Ref | None = None
) -> list[str]:
    return store.dataset_ids(
        dataset_scope(mode, store, company, administrative=True), after
    )


@router.put(
    "/operator/{mode}/datasets/{dataset_id}", dependencies=[Depends(operator_store)]
)
def ingest(
    mode: Mode,
    dataset_id: Ref,
    body: ImportDataset,
    store: Store,
    company: Ref | None = None,
    expected_imported_at: AwareDatetime | None = None,
    guarded: bool = False,
) -> DatasetStatus:
    return store.ingest(
        dataset_scope(mode, store, company),
        dataset_id,
        body,
        replacement_version=expected_imported_at,
        require_version=guarded,
    )


@router.get(
    "/operator/{mode}/datasets/{dataset_id}", dependencies=[Depends(operator_store)]
)
def dataset_status(
    mode: Mode, dataset_id: Ref, store: Store, company: Ref | None = None
) -> DatasetStatus:
    return store.status(
        dataset_scope(mode, store, company, administrative=True), dataset_id
    )


@router.delete(
    "/operator/{mode}/datasets/{dataset_id}",
    status_code=204,
    dependencies=[Depends(operator_store)],
)
def withdraw(
    mode: Mode,
    dataset_id: Ref,
    store: Store,
    company: Ref | None = None,
    expected_imported_at: AwareDatetime | None = None,
) -> Response:
    store.withdraw(
        dataset_scope(mode, store, company, administrative=True),
        dataset_id,
        expected_imported_at,
    )
    return Response(status_code=204)
