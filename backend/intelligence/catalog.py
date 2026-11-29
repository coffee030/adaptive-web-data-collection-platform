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
            elif isinstance(row, Quote) and row.valid_until > snapshot.as_of:
                creator.quotes.append(
                    Observed[Quote](data=row, evidence=evidence(dataset, row))
                )
            elif (
                isinstance(row, Audience)
                and row.period_end > snapshot.as_of - AUDIENCE_WINDOW
            ):
                survey.append(
                    Observed[Audience](data=row, evidence=evidence(dataset, row))
                )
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
                if post.performance is None:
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


class CreatorDetail(CreatorSummary):
    posts: list[PostDetail]
    historical: Historical | None
    historical_by_platform: dict[str, Historical]
    quotes: list[Observed[Quote]]
    audiences: list[Observed[Audience]]
    comparison_basis: Literal["verified-organic-v1"] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


def summary(creator: Creator) -> CreatorSummary:
    return CreatorSummary(
        profile=creator.record,
        post_count=len(creator.posts),
        pricing="available" if creator.active_quotes() else "unknown",
        audience="available"
        if any(row.data.share is not None for row in creator.audiences)
        else "unknown",
    )


def detail(creator: Creator) -> CreatorDetail:
    platforms = sorted({account.platform for account in creator.record.data.accounts})
    historical = {platform: creator.history(platform) for platform in platforms}
    return CreatorDetail(
        **summary(creator).model_dump(),
        posts=[
            PostDetail(
                content=post.record,
                performance=post.performance,
                other_window=post.other_window,
                non_comparable=post.non_comparable or None,
            )
            for post in creator.posts[:20]
        ],
        historical=historical[platforms[0]] if len(platforms) == 1 else None,
        historical_by_platform=historical,
        quotes=creator.active_quotes(),
        audiences=creator.audiences,
        comparison_basis="verified-organic-v1" if creator.strict_organic else None,
    )
