import hashlib
import json
from collections import defaultdict
from dataclasses import replace

from backend.application.jobs import database_now
from backend.marketing.store import MarketingError
from . import commons_works, market_catalog, public_directory, public_feed, work_search
from .catalog import Catalog
from .qualification import DecisionPolicy, POLICIES
from .analytics import scenario
from .decision_evidence import DecisionReview
from .recommend import recommend
from .research_contracts import BusinessBrief
from .research_match import classify, confirmed_evidence_intent, evidence_intent
from .research_preparation_contracts import ConfirmedCriteriaSnapshot
from .retrieval import query_topics, required_words
from .semantic import character_grams, embed, tfidf_scores
from .store import Scope


PUBLIC_FEEDS = (public_directory.feed(), commons_works.feed())
BROAD_TERMS = {
    "dining": ("dining", "food"),
    "outdoors": ("hiking", "outdoors"),
    "budget": ("affordable", "budget"),
    "technology": ("technology", "software"),
    "beauty": ("skincare", "beauty"),
    "sun_protection": ("sunscreen", "spf"),
    "pushchair": ("pushchair", "stroller"),
}


def discovery_queries(brief):
    full = brief.discovery_focus or brief.campaign.description
    subjects = sorted(query_topics(full) or query_topics(brief.product))
    if brief.discovery_focus:
        focus = brief.discovery_focus
    elif subjects:
        focus = " ".join(BROAD_TERMS.get(topic, (topic,))[0] for topic in subjects)
    else:
        words = [
            w
            for w in required_words(full)
            if w
            not in {
                "recommend",
                "launch",
                "business",
                "want",
                "promote",
                "which",
                "best",
                "suitable",
                "research",
                "company",
                "could",
                "would",
                "should",
            }
        ]
        focus = " ".join(words[:8]) or brief.product[:120]
    broad = [
        BROAD_TERMS.get(topic, (topic,))[-1] for topic in subjects if topic != "budget"
    ]
    if not subjects:
        broad.extend(
            word for word in market_catalog.pieces(brief.product) if len(word) > 2
        )
        broad.extend(word for word in market_catalog.pieces(focus) if len(word) > 2)
    return focus[:120], list(dict.fromkeys([focus[:120], *broad]))[:4]


def source_states(sessions):
    states = []
    for spec in PUBLIC_FEEDS:
        state, observed, _, _ = public_feed.records(sessions, spec)
        with sessions() as session:
            feed = session.get(public_feed.DirectoryRow, spec.row_id)
            active = public_feed.approved(session, feed, spec)
            states.append(
                {
                    "key": str(spec.row_id),
                    "name": spec.name,
                    "state": state,
                    "revision": str(feed.published or feed.pending or "")
                    if active
                    else "",
                    "pending": bool(active and feed.pending),
                    "refresh_due": bool(
                        active and feed.next_attempt <= database_now(session)
                    ),
                    "observed_at": observed.isoformat() if observed else None,
                    "error": feed.error if active else None,
                }
            )
    return [
        *states,
        *[
            {**s, "state": s["publication"]}
            for s in market_catalog.research_sources(sessions)
        ],
    ]


def planned_sources(brief, states):
    focus, _ = discovery_queries(brief)
    terms = set(
        market_catalog.pieces(
            " ".join((focus, brief.product, brief.campaign.description))
        )
    )
    specializations = {
        "inaturalist": {
            "outdoor",
            "nature",
            "birds",
            "plants",
            "insects",
            "flora",
            "fauna",
            "botany",
            "biodiversity",
            "ecology",
        },
        "canadian-civil": {
            "mtr",
            "rail",
            "railway",
            "urban",
            "transit",
            "transport",
            "metro",
        },
    }
    focused = bool(
        query_topics(focus) or any(terms & group for group in specializations.values())
    )
    return [
        s
        for s in states
        if not focused
        or s["key"] not in specializations
        or terms & specializations[s["key"]]
    ]


def collect_due(sessions, states):
    errors = {}
    for source in states:
        if not source.get("refresh_due") and not source.get("pending"):
            continue
        spec = next((f for f in PUBLIC_FEEDS if str(f.row_id) == source["key"]), None)
        try:
            if spec:
                public_feed.refresh(sessions, spec)
            elif source.get("refresh_due"):
                market_catalog.request_refresh(sessions, source["key"])
        except MarketingError as error:
            errors[source["key"]] = error.code
    return errors


def _evidence_scope(brief, focus, confirmed):
    if confirmed is None:
        return evidence_intent(brief, focus)
    return confirmed_evidence_intent(brief, focus, confirmed.proposal.finalized)


def public_examples(store, brief, as_of, *, confirmed=None, lexical_only=False):
    focus, queries = discovery_queries(brief)
    model_dir = None if lexical_only else store.config.model_dir
    intent = _evidence_scope(brief, focus, confirmed)
    hits = {}
    full_matches = set()
    for query in queries:
        found = market_catalog.search_activity(store.sessions, q=query, page_size=24)
        for record in found["items"]:
            hits.setdefault(record["id"], record)
            if query == focus:
                full_matches.add(record["id"])
    decisions = {key: classify(record, intent, as_of) for key, record in hits.items()}
    records = [record for key, record in hits.items() if decisions[key] is not None]
    method = "source_search"
    if records:
        docs = [
            " ".join(
                filter(
                    None, (r["title"], r["creator_name"], " ".join(r.get("topics", [])))
                )
            )
            for r in records
        ]
        context = " ".join(
            (focus, brief.product, brief.audience, brief.campaign.description)
        )
        vectors = embed(model_dir, [context, *docs]) if model_dir else None
        if vectors:
            scores = {
                r["id"]: sum(a * b for a, b in zip(vectors[0], vector, strict=True))
                for r, vector in zip(records, vectors[1:], strict=True)
            }
            method = "granite_int8"
        else:
            scores = tfidf_scores(
                context,
                {
                    r["id"]: character_grams(text)
                    for r, text in zip(records, docs, strict=True)
                },
            )
            method = "character_tfidf"
        records.sort(
            key=lambda r: (
                decisions[r["id"]]["tier"] == "direct",
                r["id"] in full_matches,
                scores[r["id"]],
                str(r.get("published_at") or ""),
                r["id"],
            ),
            reverse=True,
        )
    by_platform = defaultdict(list)
    for record in records:
        by_platform[record["platform"]].append(record)
    platform_activity = [
        {
            "platform": platform,
            "activities": len(items),
            "creators": len({r["creator_id"] for r in items}),
            "with_metrics": sum(bool(r.get("metrics")) for r in items),
        }
        for platform, items in sorted(by_platform.items())
    ]
    examples = []
    for record in records[:12]:
        examples.append(
            {
                "id": record["id"],
                "creator_id": record["creator_id"],
                "name": record["creator_name"],
                "title": record["title"],
                "url": record["url"],
                "profile_url": record["profile_url"],
                "excerpt": record.get("excerpt"),
                "core_record_id": record.get("core_record_id"),
                "credit_role": record.get("credit_role"),
                "credit_url": record.get("credit_url"),
                "attribution": record.get("attribution"),
                "series_title": record.get("series_title"),
                "broadcaster_url": record.get("broadcaster_url"),
                "platform": record["platform"],
                "published_at": record["published_at"],
                "observed_at": record["observed_at"],
                "license_url": record["license_url"],
                "basis": "market_activity"
                if record["id"] in full_matches
                else "related_market_activity",
                "metrics": record.get("metrics", []),
                "topics": record.get("topics", []),
                **decisions[record["id"]],
            }
        )
    historical = work_search.snapshot(store.sessions, focus, model_dir)
    for contributor in historical.contributors[:6]:
        for work in contributor.matched_works[:2]:
            examples.append(
                {
                    "id": work.id,
                    "creator_id": contributor.id,
                    "name": contributor.name,
                    "title": work.title,
                    "excerpt": work.excerpt,
                    "url": work.revision_url,
                    "profile_url": contributor.profile_url,
                    "platform": work.platform,
                    "published_at": work.date.isoformat(),
                    "observed_at": historical.observed.isoformat(),
                    "license_url": work.license_url,
                    "basis": contributor.match_basis,
                    "metrics": [],
                    "topics": [],
                    "core_record_id": str(work.record_id),
                    "visual_evidence": work.visual_evidence.model_dump(mode="json")
                    if work.visual_evidence
                    else None,
                }
            )
    directory = public_directory.snapshot(store.sessions)
    if directory.profiles:
        identity_hits = {}
        for query in queries:
            found = public_directory.search(
                directory.model_copy(deep=True), query, model_dir
            )
            for profile in found.profiles:
                identity_hits.setdefault(profile.item, profile)
        for profile in list(identity_hits.values())[:4]:
            examples.append(
                {
                    "id": profile.item,
                    "creator_id": "wikidata:" + profile.item,
                    "name": profile.name,
                    "title": profile.description,
                    "excerpt": profile.local_description or None,
                    "url": f"https://www.wikidata.org/w/index.php?title={profile.item}&oldid={profile.revision}",
                    "profile_url": f"https://www.wikidata.org/wiki/{profile.item}",
                    "platform": "Wikidata",
                    "published_at": None,
                    "observed_at": directory.observed.isoformat(),
                    "license_url": public_directory.feed().license_url,
                    "basis": "identity_lead",
                    "metrics": [],
                    "topics": [],
                }
            )
    order = {
        "historical_cost": 0,
        "market_activity": 1,
        "historical_topic": 2,
        "related_market_activity": 3,
        "identity_lead": 4,
    }
    eligible = []
    for item in examples:
        if "tier" not in item:
            identity = item["basis"] == "identity_lead"
            classification = classify(
                item, intent, as_of, historical=not identity, identity=identity
            )
            if classification is None:
                continue
            item.update(classification)
        eligible.append(item)
    examples = sorted(
        eligible,
        key=lambda item: (item["tier"] != "direct", order.get(item["basis"], 2)),
    )
    return {
        "focus": focus,
        "queries": queries,
        "market_ranking": method,
        "historical_ranking": historical.retrieval,
        "historical_criteria": historical.criteria,
        "platform_activity": platform_activity,
        "examples": examples,
        "direct_count": sum(item["tier"] == "direct" for item in examples),
        "publication_window_days": intent["days"],
        "requested_channels": sorted(intent["channels"]),
        "market_candidates_reviewed": len(records),
    }


def strategy(catalog, campaign, model_dir, name, *, expected_cap=None, decision=None):
    report = recommend(
        catalog,
        campaign,
        "partner",
        model_dir,
        expected_cap=expected_cap,
        evidence_ids=frozenset({decision.creator_id}) if decision else frozenset(),
    )
    selected = set(report.plan.selected)
    rows = sorted(
        report.recommendations,
        key=lambda candidate: candidate.creator_id not in selected,
    )
    candidates = []
    for row in rows[: max(6, len(selected))]:
        support = row.evidence[0] if row.evidence else None
        if report.decision_policy and (
            basis := row.requirement_evidence.get("organic_performance")
        ):
            support = next(
                post
                for post in row.evidence
                if post.performance and post.performance.evidence == basis
            )
        candidate = {
            "id": row.creator_id,
            "name": row.name,
            "selected": row.creator_id in selected,
            "eligible": row.eligible,
            "limitations": row.limitations,
            "quote": row.quote.model_dump(mode="json") if row.quote else None,
            "audience": row.market_evidence.model_dump(mode="json")
            if row.market_evidence
            else None,
            "historical": row.historical.model_dump(mode="json"),
            "content": support.content.model_dump(mode="json") if support else None,
            "factors": row.factors,
            "weight": row.factor_weights,
        }
        if support and support.performance:
            candidate["performance"] = support.performance.model_dump(mode="json")
        if support and support.other_window:
            candidate["other_window"] = support.other_window.model_dump(mode="json")
        if support and support.non_comparable:
            candidate["non_comparable"] = [
                item.model_dump(mode="json") for item in support.non_comparable
            ]
        candidates.append(candidate)
    quoted = any(c.quote for c in report.recommendations)
    state = report.plan.status
    if state == "infeasible" and (
        report.decision_blockers
        or not quoted
        or (
            report.decision_policy
            and not any(
                c.eligible or set(c.limitations) == {"quote_exceeds_budget"}
                for c in report.recommendations
            )
        )
        or not any(
            c.eligible or "quote_exceeds_budget" in c.limitations
            for c in report.recommendations
        )
    ):
        state = "needs_evidence"
    if decision:
        decision.reviews.append(
            next(
                (
                    DecisionReview(
                        basis=row.decision_basis,
                        eligible=row.eligible,
                        selected=row.creator_id in selected,
                        limitations=row.limitations,
                        blockers=report.decision_blockers or [],
                        plan=state,
                        placements=len(selected),
                    )
                    for row in rows[: max(6, len(selected))]
                    if row.creator_id == decision.creator_id
                ),
                None,
            )
        )
    decision = report.model_dump(
        mode="json",
        include={
            "decision_policy",
            "decision_blockers",
            "comparison_eligible_creators",
            "comparison_required_creators",
        },
    )
    return {
        **decision,
        "name": name,
        "platform": campaign.platform,
        "budget_minor": campaign.budget_minor,
        "currency": campaign.currency,
        "status": state,
        "selected": report.plan.selected,
        "allocated_minor": report.plan.total_minor,
        "reviewed": report.reviewed_count,
        "exclusions": report.exclusions,
        "candidates": candidates,
        "retrieval": report.retrieval,
        "model_version": report.model_version,
        "topics": report.categories.labels,
        "topic_basis": report.categories.source,
    }


def digest(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, default=str, ensure_ascii=False).encode()
    ).hexdigest()


def publication_version(states):
    return sorted(
        (
            str(s["key"]),
            str(s["state"]),
            str(s.get("revision") or ""),
            str(s.get("observed_at") or ""),
        )
        for s in states
    )


def saved_review(result, analyzed_at):
    return {
        "analyzed_at": analyzed_at.isoformat(),
        "strategies": [
            {
                key: item[key]
                for key in ("name", "platform", "currency", "budget_minor", "status")
            }
            for item in result["strategies"]
        ],
        "example_count": len(result["research"]["examples"]),
        "objective": result["objective"],
        **(
            {"decision_policy": policy}
            if (policy := result.get("decision_policy"))
            else {}
        ),
    }


def reviewed_catalog(snapshot, brief, *, confirmed=None):
    catalog = Catalog(snapshot)
    intent = _evidence_scope(brief, discovery_queries(brief)[0], confirmed)
    for key, creator in catalog.creators.items():
        supported = []
        for post in creator.posts:
            content = post.record.data
            review = (
                {
                    "format_review": content.format_review,
                    "reviewed_facts": content.reviewed_facts,
                }
                if snapshot.decision_policy and post.record.evidence.reviewed
                else {}
            )
            scope = classify(
                {
                    "platform": content.platform,
                    "title": content.text,
                    "published_at": content.published_at,
                    "topics": [f.replace("_", " ") for f in content.reviewed_facts],
                    "languages": content.languages,
                    **review,
                },
                intent,
                snapshot.as_of,
            )
            if scope and scope["tier"] == "direct":
                supported.append(post)
        catalog.creators[key] = replace(creator, posts=supported)
    return catalog


def analyze(
    store,
    company_id: str,
    brief: BusinessBrief,
    *,
    confirmed: ConfirmedCriteriaSnapshot | None = None,
    expected_policy: DecisionPolicy | None,
    decision=None,
):
    scope = Scope("partner", company_id)
    before = publication_version(source_states(store.sessions))
    snapshot = store.snapshot(scope)
    policy = snapshot.decision_policy
    if policy != expected_policy:
        raise MarketingError(
            409,
            "research_policy_changed",
            "The company's decision policy changed. Submit a new research run.",
        )
    catalog = reviewed_catalog(snapshot, brief, confirmed=confirmed)
    pilot = POLICIES[policy] if policy else None
    if not pilot or confirmed is None:
        decision = None
    if decision:
        decision.revision = snapshot.revision
    examples = public_examples(
        store, brief, snapshot.as_of, confirmed=confirmed, lexical_only=bool(policy)
    )
    campaign = brief.campaign
    strategies = [
        strategy(
            catalog,
            campaign,
            store.config.model_dir,
            "Full budget",
            expected_cap=pilot.full_cap if pilot else None,
            decision=decision,
        )
    ]
    test = campaign.model_copy(
        update={"budget_minor": campaign.budget_minor * brief.test_share // 100}
    )
    strategies.append(
        strategy(
            catalog,
            test,
            store.config.model_dir,
            f"{brief.test_share}% test budget",
            expected_cap=pilot.test_cap if pilot else None,
            decision=decision,
        )
    )
    for platform in brief.alternative_platforms:
        option = campaign.model_copy(update={"platform": platform})
        strategies.append(
            strategy(catalog, option, store.config.model_dir, "Alternative channel")
        )
    store.assert_current(scope, snapshot.revision, snapshot.decision_policy)
    if before != publication_version(source_states(store.sessions)):
        raise MarketingError(
            409, "catalog_changed", "Research sources changed during analysis"
        )
    gaps = []
    if not examples["direct_count"]:
        gaps.append(
            "No published example satisfies the direct discovery criteria. Review your topic, permitted channels or publication window before identifying outreach candidates."
        )
    baseline = strategies[0]
    exclusions = set(baseline["exclusions"])
    if not examples["direct_count"] and not baseline["reviewed"]:
        gaps.append(
            "The company has no authorized creator profile for this channel. Obtain permission to review relevant creator content before requesting campaign terms."
        )
    elif not baseline["reviewed"] or "confirmed_quote_unavailable" in exclusions:
        gaps.append(
            f"Ask shortlisted publishers for a dated {campaign.currency} quote covering one {campaign.deliverable.replace('_', ' ')} on {campaign.platform}. Confirm usage rights and the quote’s expiry."
        )
    if not baseline["reviewed"] or any(
        not c["audience"] for c in baseline["candidates"]
    ):
        gaps.append(
            f"Request an authorized audience breakdown for {campaign.market or 'the intended market'} to assess your audience: {brief.audience}."
        )
    if not baseline["candidates"] or all(
        c["historical"]["median_views"]["value"] is None for c in baseline["candidates"]
    ):
        measure = (
            "views"
            if campaign.objective == "awareness"
            else "views, likes and comments"
        )
        gaps.append(
            f"Request first-party seven-day {measure} for comparable posts before evaluating expected {campaign.objective}."
        )
    result = {
        **({"decision_policy": policy} if policy else {}),
        "research": examples,
        "strategies": strategies,
        "next_steps": gaps,
        "objective": campaign.objective,
        "audience": brief.audience,
        "product": brief.product,
        "scenario": scenario(brief.scenario).model_dump(mode="json")
        if brief.scenario
        else None,
        "outcome_basis": "No campaign outcomes are predicted. Each allocation uses current firm quotes for the stated deliverable.",
    }
    identity = (
        result
        if confirmed is None
        else {"proposal": confirmed.proposal.fingerprint, "report": result}
    )
    if policy:
        identity = {"analysis": identity, "catalog_revision": snapshot.revision}
    revision = digest(identity)
    return result, revision
