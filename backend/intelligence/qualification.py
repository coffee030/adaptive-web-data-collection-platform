"""Versioned decision requirements for a company-selected commercial pilot."""

from dataclasses import dataclass
from datetime import timedelta
from typing import Literal

from .analytics import interactions
from .contracts import Campaign, Platform

DecisionPolicy = Literal["commercial-v1", "dining-v1", "skincare-v1"]


@dataclass(frozen=True)
class Pilot:
    platform: Platform | None = None
    deliverable: str | None = None
    topic: str | None = None
    full_cap: int | None = None
    test_cap: int | None = None
    comparison_creators: int | None = None
    requires_complete_counts: bool = False

    def blockers(self, campaign: Campaign) -> list[str]:
        if not self.platform:
            return [] if campaign.market else ["campaign_market_required"]
        if (
            campaign.platform != self.platform
            or campaign.deliverable != self.deliverable
            or campaign.objective != "awareness"
            or campaign.currency != "HKD"
            or campaign.market != "HK"
            or campaign.language != "yue"
            or campaign.budget_minor > self.full_cap
        ):
            return ["campaign_outside_bound_policy"]
        return []


POLICIES: dict[DecisionPolicy, Pilot] = {
    "commercial-v1": Pilot(),
    "dining-v1": Pilot(
        "youtube",
        "dedicated_video",
        "affordable_neighbourhood_restaurant",
        2_000_000,
        1_200_000,
        2,
        requires_complete_counts=True,
    ),
    "skincare-v1": Pilot(
        "instagram",
        "short_video",
        "skincare_sunscreen_review",
        5_000_000,
        3_000_000,
        requires_complete_counts=True,
    ),
}

FORMATS = {
    "dedicated_video": "standard-video-v1",
    "video_integration": "standard-video-v1",
    "short_video": "short-video-v1",
    "social_post": "social-post-v1",
}


def qualifying_posts(creator, posts, campaign: Campaign, pilot: Pilot, as_of):
    verified_accounts = {
        account for _, account in creator.verified_accounts(campaign.platform)
    }
    relevant = [
        post
        for post in posts
        if post.record.evidence.reviewed
        and post.record.data.published_at >= as_of - timedelta(days=90)
        and (not pilot.topic or pilot.topic in post.record.data.reviewed_facts)
        and (
            not (pilot.topic or campaign.require_language)
            or campaign.language in post.record.data.languages
        )
        and set(campaign.required_facts) <= set(post.record.data.reviewed_facts)
    ]
    qualified = [
        post
        for post in relevant
        if post.record.data.account_id in verified_accounts
        and post.record.data.format_review == FORMATS[campaign.deliverable]
    ]
    blockers = []
    if not verified_accounts:
        blockers.append("verified_creator_account_required")
    if not relevant:
        blockers.append("reviewed_relevant_recent_content_required")
    elif not qualified:
        blockers.append("linked_reviewed_content_format_required")
    return qualified, blockers


def qualifying_measurements(posts, campaign: Campaign, pilot: Pilot):
    awareness = campaign.objective == "awareness"
    return [
        post
        for post in posts
        if (measurement := post.organic_performance) is not None
        and measurement.data.views is not None
        and (awareness or measurement.data.views > 0)
        and (
            (awareness and not pilot.requires_complete_counts)
            or interactions(measurement.data) is not None
        )
    ]
