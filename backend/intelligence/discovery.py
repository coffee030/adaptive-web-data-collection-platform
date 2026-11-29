"""Find corroborating historical material within a single eligible workspace."""

from dataclasses import dataclass, replace
from datetime import timedelta
from pathlib import Path
from typing import Literal

from .catalog import Catalog, Creator, Observed
from .contracts import Content, CreatorFilter, DiscoveryFilter
from .retrieval import (
    evidence_match,
    query_topics,
    required_words,
    scores,
    semantic_support,
    topics,
)
from .semantic import normalized

MatchBasis = Literal[
    "name", "description", "post_text", "reviewed_topic", "related_content"
]


@dataclass
class Match:
    creator: Creator
    preview: Observed[Content] | None
    basis: MatchBasis | None
    weight: int = 0
    score: float = 0


def discover(catalog: Catalog, filters: CreatorFilter, model_dir: Path | None):
    query = normalized(filters.query or "")
    extended = (
        filters
        if isinstance(filters, DiscoveryFilter)
        else DiscoveryFilter(**filters.model_dump())
    )
    shortlisted = set(extended.shortlist.split(",")) if extended.shortlist else set()
    cutoff = catalog.snapshot.as_of - timedelta(days=extended.recent_days or 0)
    pool = []
    for creator in catalog.creators.values():
        if extended.shortlist is not None and creator.id not in shortlisted:
            continue
        if (
            extended.verified is not None
            and bool(creator.verified_accounts(filters.platform)) != extended.verified
        ):
            continue
        if filters.platform and not any(
            a.platform == filters.platform for a in creator.record.data.accounts
        ):
            continue
        audiences = [
            row
            for row in creator.audiences
            if (not filters.platform or row.data.platform == filters.platform)
            and (not filters.market or row.data.market == filters.market)
        ]
        if (filters.market or extended.audience) and not any(
            row.data.share is not None for row in audiences
        ):
            continue
        posts = [
            p
            for p in creator.posts
            if (not filters.platform or p.record.data.platform == filters.platform)
            and (not filters.language or filters.language in p.record.data.languages)
            and (
                not extended.topic
                or (
                    p.record.evidence.reviewed
                    and extended.topic in p.record.data.reviewed_facts
                )
            )
            and (not extended.recent_days or p.record.data.published_at >= cutoff)
            and (not extended.comparable or p.performance is not None)
        ]
        if posts or not (
            filters.language
            or extended.topic
            or extended.recent_days
            or extended.comparable
        ):
            quotes = [
                row
                for row in creator.quotes
                if not filters.platform or row.data.platform == filters.platform
            ]
            candidate = replace(
                creator, posts=posts, quotes=quotes, audiences=audiences
            )
            if not extended.firm_quote or candidate.active_quotes():
                pool.append(candidate)
    method, similarity = (
        scores(query, [post for creator in pool for post in creator.posts], model_dir)
        if query
        else ("browse", {})
    )
    matches = []
    labels, words = query_topics(query), required_words(query)
    semantic = semantic_support(method, similarity) if not labels else set()
    for creator in pool:
        posts = creator.posts
        first = posts[0].record if posts else None
        if not query:
            matches.append(Match(creator, first, None))
            continue
        data = creator.record.data
        name_match = query in normalized(data.name)
        description_match = query in normalized(data.description)
        match = (
            Match(
                creator,
                first,
                "name" if name_match else "description",
                4 if name_match else 2,
            )
            if name_match or description_match
            else None
        )
        matched_posts = []
        for post in posts:
            text = post.record.data.text
            priority = 3
            basis: MatchBasis = "post_text"
            if query not in normalized(text):
                if post.key not in semantic and not evidence_match(
                    post, labels, words, all_terms=True
                ):
                    continue
                fact_labels = topics(" ".join(post.record.data.reviewed_facts))
                basis = (
                    "reviewed_topic"
                    if labels and labels <= fact_labels
                    else "related_content"
                )
                priority = 1
            matched_posts.append(post)
            score = similarity[post.key]
            if not match or (priority, score) > (match.weight, match.score):
                match = Match(creator, post.record, basis, priority, score)
        if match is not None:
            if extended.limit and (
                matched_posts or not name_match and not description_match
            ):
                match.creator = replace(creator, posts=matched_posts)
            matches.append(match)
    matches.sort(
        key=lambda row: (
            -row.weight,
            -row.score,
            row.creator.record.data.name.casefold(),
            row.creator.id,
        )
    )

    def views(match):
        value = match.creator.history(extended.platform).median_views.value
        return (value is None, -value if value is not None else 0)

    sorts = {
        "name": lambda item: (
            item.creator.record.data.name.casefold(),
            item.creator.id,
        ),
        "recent": lambda item: (
            -item.creator.posts[0].record.data.published_at.timestamp()
            if item.creator.posts
            else float("inf")
        ),
        "posts": lambda item: -len(item.creator.posts),
        "views": views,
        "quote": lambda item: not item.creator.active_quotes(),
    }
    if extended.sort in sorts:
        matches.sort(key=sorts[extended.sort])
    return method, matches
