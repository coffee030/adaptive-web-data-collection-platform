"""Eligible catalog projection with evidence at every creator-facing boundary."""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, Field

from .analytics import Historical, history
from .contracts import (
    Audience,
    Content,
    Origin,
    Performance,
    Profile,
    Quote,
    private_source_link,
)
from .semantic import content_key
from .store import Dataset, Snapshot

AUDIENCE_WINDOW = timedelta(days=90)
METRIC_DEFINITIONS = {
    "youtube": "youtube-video-views-v1",
    "instagram": "instagram-reel-views-v1",
    "tiktok": "tiktok-video-views-v1",
    "facebook": "facebook-video-views-v1",
}
PerformanceAvailability = Literal[
    "verified_organic", "legacy_unverified", "non_comparable", "unavailable"
]


def seven_day_cutoff(published_at: datetime) -> datetime:
    return (published_at.astimezone(UTC) + timedelta(days=7)).astimezone(
        published_at.tzinfo
    )


class MeasurementWindow(BaseModel):
    status: Literal["linked", "matches", "other_window", "content_unavailable"]
    published_at: datetime | None = None
    expected_window_end: datetime | None = None
    reported_window_end: datetime | None = None


class Evidence(BaseModel):
    dataset_id: str
    origin: Origin
    attribution: str
    row_id: str
    reference: str
    source_url: str | None = None
    observed_at: datetime
    expires_at: datetime
    reviewed: Literal[True] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class Observed[T](BaseModel):
    data: T
    evidence: Evidence


class ExcludedMeasurement(BaseModel):
    observation: Observed[Performance]
    reasons: list[str]


@dataclass
class EligibleContent:
    record: Observed[Content]
    key: str
    grams: dict[str, int]
    vector: list[float] | None
    performance: Observed[Performance] | None = None
    other_window: Observed[Performance] | None = None
    organic_performance: Observed[Performance] | None = None
    non_comparable: list[ExcludedMeasurement] = field(default_factory=list)


@dataclass
class Creator:
    record: Observed[Profile]
    posts: list[EligibleContent] = field(default_factory=list)
    quotes: list[Observed[Quote]] = field(default_factory=list)
    audiences: list[Observed[Audience]] = field(default_factory=list)
    strict_organic: bool = False
    quote_history: list[Observed[Quote]] = field(default_factory=list)
    past_audiences: list[Observed[Audience]] = field(default_factory=list)

    def verified_accounts(self, platform=None) -> set[tuple[str, str]]:
        if not self.record.evidence.reviewed:
            return set()
        return {
            (account.platform, account.account_id)
            for account in self.record.data.accounts
            if (platform is None or account.platform == platform)
            and account.identity_review == "verified-v1"
        }

    @property
    def id(self) -> str:
        return self.record.data.creator_id

    def history(self, platform=None) -> Historical:
        if self.strict_organic and platform is None:
            platforms = {account.platform for account in self.record.data.accounts}
            if len(platforms) != 1:
                return history([])
            platform = next(iter(platforms))
        return history(
            [
                post.performance.data
                for post in self.posts
                if post.performance
                and (platform is None or post.record.data.platform == platform)
            ]
        )

    def active_quotes(self) -> list[Observed[Quote]]:
        return [
            item
            for item in self.quotes
            if item.data.quote_type == "firm" and item.data.amount_minor is not None
        ]


def evidence(dataset: Dataset, row) -> Evidence:
    grant = dataset.body.grant
    return Evidence(
        dataset_id=dataset.id,
        origin=grant.origin,
        attribution=grant.attribution,
        row_id=row.id,
        reference=row.evidence_ref,
        source_url=str(row.source_url) if row.source_url else None,
        observed_at=row.observed_at,
        expires_at=grant.expires_at,
        reviewed=True if grant.reviewed_purposes else None,
    )


def measurement_exclusions(item: Observed[Performance], content: Content) -> list[str]:
    row = item.data
    basis = row.measurement
    reasons = []
    if not item.evidence.reviewed:
        reasons.append("measurement_purpose_review_required")
    if basis is None:
        reasons.append("legacy_measurement_basis")
    else:
        if basis.scope != "organic":
            reasons.append(f"measurement_scope_{basis.scope}")
        if basis.review != "independent-v1":
            reasons.append("measurement_basis_unverified")
        if not basis.definition or basis.definition != METRIC_DEFINITIONS.get(
            row.platform
        ):
            reasons.append("incompatible_metric_definition")
        if basis.account_id != content.account_id:
            reasons.append("measurement_account_mismatch")
        if basis.window_start != content.published_at:
            reasons.append("measurement_window_start_mismatch")
    if row.window_end != seven_day_cutoff(content.published_at):
        reasons.append("measurement_window_end_mismatch")
    if row.views is None and row.likes is None and row.comments is None:
        reasons.append("measurement_counts_unavailable")
    return reasons


def _newest(records):
    return sorted(
        records,
        key=lambda item: (
            item.data.observed_at,
            item.evidence.dataset_id,
            item.data.id,
        ),
        reverse=True,
    )


class Catalog:
    def __init__(self, snapshot: Snapshot):
        self.snapshot = snapshot
        self.creators: dict[str, Creator] = {}
        entries = [
            (
                dataset,
                row.model_copy(update={"source_url": None})
                if private_source_link(row.source_url)
                else row,
            )
            for dataset in snapshot.datasets
            for row in dataset.body.records
            if row.observed_at <= snapshot.as_of
        ]
        for dataset, row in entries:
            if isinstance(row, Profile):
                self.creators[row.creator_id] = Creator(
                    Observed[Profile](data=row, evidence=evidence(dataset, row)),
                    strict_organic=snapshot.decision_policy is not None,
                )
        posts: dict[tuple[str, str, str], EligibleContent] = {}
        survey = []
        performance = []
        for dataset, row in entries:
            creator = self.creators.get(row.creator_id)
            if creator is None or isinstance(row, Profile):
                continue
            accounts = creator.record.data.accounts
            if not any(account.platform == row.platform for account in accounts):
                continue
            if isinstance(row, Content):
                if not any(
                    account.platform == row.platform
                    and account.account_id == row.account_id
                    for account in accounts
                ):
                    continue
                key = content_key(row.text)
                post = EligibleContent(
                    Observed[Content](data=row, evidence=evidence(dataset, row)),
                    key,
                    dataset.grams[key],
                    dataset.vectors.get(key),
                )
                creator.posts.append(post)
                posts[row.creator_id, row.platform, row.id] = post
            elif isinstance(row, Performance):
                performance.append(
                    Observed[Performance](data=row, evidence=evidence(dataset, row))
                )
            elif isinstance(row, Quote):
                item = Observed[Quote](data=row, evidence=evidence(dataset, row))
                creator.quote_history.append(item)
                if row.valid_until > snapshot.as_of:
                    creator.quotes.append(item)
            elif isinstance(row, Audience):
                item = Observed[Audience](data=row, evidence=evidence(dataset, row))
                if row.period_end > snapshot.as_of - AUDIENCE_WINDOW:
                    survey.append(item)
                else:
                    creator.past_audiences.append(item)
        for item in _newest(performance):
            row = item.data
            post = posts.get((row.creator_id, row.platform, row.post_id))
            if not post:
                continue
            reasons = measurement_exclusions(item, post.record.data)
            if snapshot.decision_policy and not post.record.evidence.reviewed:
                reasons.append("linked_content_purpose_review_required")
            if not reasons and post.organic_performance is None:
                post.organic_performance = item
            if snapshot.decision_policy or row.measurement or item.evidence.reviewed:
                if reasons and len(post.non_comparable) < 10:
                    post.non_comparable.append(
                        ExcludedMeasurement(observation=item, reasons=reasons)
                    )
                continue
            if row.window_end == seven_day_cutoff(post.record.data.published_at):
                if "measurement_counts_unavailable" in reasons:
                    if len(post.non_comparable) < 10:
                        post.non_comparable.append(
                            ExcludedMeasurement(observation=item, reasons=reasons)
                        )
                elif post.performance is None:
                    post.performance = item
            elif post.other_window is None:
                post.other_window = item
        if snapshot.decision_policy:
            for post in posts.values():
                post.performance = post.organic_performance
        groups = set()
        ordered_surveys = _newest(survey)
        if snapshot.decision_policy:
            ordered_surveys.sort(key=lambda item: not item.evidence.reviewed)
        for item in ordered_surveys:
            row = item.data
            group = (row.creator_id, row.platform, row.market)
            if group not in groups:
                self.creators[row.creator_id].audiences.append(item)
                groups.add(group)
        for creator in self.creators.values():
            creator.posts.sort(
                key=lambda post: (post.record.data.published_at, post.record.data.id),
                reverse=True,
            )
            creator.quotes = _newest(creator.quotes)
            creator.quote_history = _newest(creator.quote_history)
            creator.past_audiences = _newest(creator.past_audiences)

    def measurement_window(
        self,
        creator_id: str,
        platform: str,
        post_id: str,
        reported: datetime | None = None,
    ) -> MeasurementWindow:
        creator = self.creators.get(creator_id)
        if creator:
            for post in creator.posts:
                content = post.record.data
                if content.platform == platform and content.id == post_id:
                    cutoff = seven_day_cutoff(content.published_at)
                    status = "linked"
                    if reported is not None:
                        status = "matches" if reported == cutoff else "other_window"
                    return MeasurementWindow(
                        status=status,
                        published_at=content.published_at,
                        expected_window_end=cutoff,
                        reported_window_end=reported,
                    )
        return MeasurementWindow(
            status="content_unavailable", reported_window_end=reported
        )


class CreatorSummary(BaseModel):
    profile: Observed[Profile]
    post_count: int
    pricing: str
    audience: str


class PostDetail(BaseModel):
    content: Observed[Content]
    performance: Observed[Performance] | None
    other_window: Observed[Performance] | None = None
    non_comparable: list[ExcludedMeasurement] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class PerformanceBasis(BaseModel):
    scope: Literal["organic", "legacy_unverified"]
    availability: PerformanceAvailability
    definition: str | None
    observations: int
    first_publication: datetime | None
    last_publication: datetime | None
    last_observation: datetime | None


class PastSurvey(BaseModel):
    platform: str
    market: str
    period_end: datetime
    evidence: Evidence


class CreatorDetail(CreatorSummary):
    posts: list[PostDetail]
    historical: Historical | None
    historical_by_platform: dict[str, Historical]
    quotes: list[Observed[Quote]]
    audiences: list[Observed[Audience]]
    comparison_basis: Literal["verified-organic-v1"] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )

    performance_basis: dict[str, PerformanceBasis] = Field(default_factory=dict)
    commercial_quotes: list[Observed[Quote]] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    commercial_quote_count: int | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    past_audiences: list[PastSurvey] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    as_of: datetime | None = Field(default=None, exclude_if=lambda value: value is None)


def summary(creator: Creator) -> CreatorSummary:
    return CreatorSummary(
        profile=creator.record,
        post_count=len(creator.posts),
        pricing="available" if creator.active_quotes() else "unknown",
        audience="available"
        if any(row.data.share is not None for row in creator.audiences)
        else "unknown",
    )


def post_detail(post: EligibleContent) -> PostDetail:
    return PostDetail(
        content=post.record,
        performance=post.performance,
        other_window=post.other_window,
        non_comparable=post.non_comparable or None,
    )


def performance_availability(
    posts: list[EligibleContent], strict_organic: bool
) -> PerformanceAvailability:
    if any(post.performance is not None for post in posts):
        return "verified_organic" if strict_organic else "legacy_unverified"
    if any(post.non_comparable or post.other_window for post in posts):
        return "non_comparable"
    return "unavailable"


def detail(
    creator: Creator, platform=None, *, extended=False, as_of=None
) -> CreatorDetail:
    platforms = sorted(
        {
            account.platform
            for account in creator.record.data.accounts
            if platform is None or account.platform == platform
        }
    )
    historical = {platform: creator.history(platform) for platform in platforms}
    posts = [post for post in creator.posts if post.record.data.platform in platforms]
    basis = {}
    for key in platforms:
        platform_posts = [post for post in posts if post.record.data.platform == key]
        measured = [post for post in platform_posts if post.performance]
        basis[key] = PerformanceBasis(
            scope="organic" if creator.strict_organic else "legacy_unverified",
            availability=performance_availability(
                platform_posts, creator.strict_organic
            ),
            definition=METRIC_DEFINITIONS.get(key) if creator.strict_organic else None,
            observations=len(measured),
            first_publication=measured[-1].record.data.published_at
            if measured
            else None,
            last_publication=measured[0].record.data.published_at if measured else None,
            last_observation=max(
                (post.performance.data.observed_at for post in measured), default=None
            ),
        )
    return CreatorDetail(
        **summary(creator).model_dump(),
        posts=[post_detail(post) for post in posts[:20]],
        historical=historical[platforms[0]] if len(platforms) == 1 else None,
        historical_by_platform=historical,
        quotes=[
            row for row in creator.active_quotes() if row.data.platform in platforms
        ],
        audiences=[row for row in creator.audiences if row.data.platform in platforms],
        comparison_basis="verified-organic-v1" if creator.strict_organic else None,
        performance_basis=basis,
        commercial_quotes=creator.quote_history[:50] if extended else None,
        commercial_quote_count=len(creator.quote_history) if extended else None,
        past_audiences=[
            PastSurvey(
                platform=row.data.platform,
                market=row.data.market,
                period_end=row.data.period_end,
                evidence=row.evidence,
            )
            for row in creator.past_audiences[:10]
        ]
        if extended
        else None,
        as_of=as_of,
    )
