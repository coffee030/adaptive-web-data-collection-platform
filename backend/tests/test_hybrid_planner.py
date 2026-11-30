"""Check multi-objective completion, measurement projections and model proposal filtering."""

from types import SimpleNamespace

import pytest

from backend.intelligence.agent_contracts import Recommendation
from backend.intelligence.agent_planner import objectives_supported, useful_local_search
from backend.intelligence.agent_tools import ToolContext
from backend.intelligence.optimizer import Plan
from scripts.evaluate_hybrid_planner import CASES, accept


def test_full_recommendation_cannot_complete_missing_test_or_comparison():
    full = Plan(status="optimal", selected=["a"], total_minor=1_300_000)
    recommendation = Recommendation(
        currency="HKD",
        full_cap_minor=2_000_000,
        test_cap_minor=1_200_000,
        full=full,
        test=Plan(status="infeasible"),
        reviewed_count=1,
        comparison_eligible_creators=1,
        comparison_required_creators=2,
        blockers=["eligible_comparison_creators_required"],
        test_blockers=[],
        creators=[],
    )
    assert not objectives_supported(recommendation)
    assert useful_local_search(recommendation)
    recommendation.blockers = []
    recommendation.comparison_eligible_creators = 2
    assert not objectives_supported(recommendation)
    assert not useful_local_search(recommendation)
    recommendation.test = Plan(status="optimal", total_minor=0)
    assert objectives_supported(recommendation)


@pytest.mark.parametrize(
    "account,views,expected",
    [
        ("unverified", 10, 0),
        ("verified", None, 0),
        ("verified", 0, 1),
    ],
)
def test_comparable_measurement_preserves_missing_zero_and_account_link(
    account, views, expected
):
    context = ToolContext.__new__(ToolContext)
    context.campaign = SimpleNamespace(platform="youtube", objective="awareness")
    context.snapshot = SimpleNamespace(decision_policy=None)
    creator = SimpleNamespace(verified_accounts=lambda _: {("youtube", "verified")})
    post = SimpleNamespace(
        record=SimpleNamespace(data=SimpleNamespace(account_id=account)),
        organic_performance=SimpleNamespace(data=SimpleNamespace(views=views)),
    )
    assert len(context.comparable_posts(creator, [post])) == expected
    post.organic_performance = None
    assert context.comparable_posts(creator, [post]) == []


@pytest.mark.parametrize(
    "content",
    [
        '{"action":"browse_private_url"}',
        '{"action":"search_local","budget":900}',
        '{"action":"review_source_scope"}',
        "not JSON",
    ],
)
def test_local_model_proposals_fail_closed(content):
    assert accept(content, CASES[-1]) is None


def test_bilingual_synthetic_case_accepts_its_authorized_action():
    assert (
        accept('{"action":"request_partner_evidence"}', CASES[2])
        == "request_partner_evidence"
    )
