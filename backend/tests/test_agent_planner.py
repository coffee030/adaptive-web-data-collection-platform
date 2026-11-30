"""Check deterministic planning and its versioned action schema in isolation."""

import pytest
from pydantic import ValidationError

from backend.intelligence.agent_contracts import (
    Budget,
    Coverage,
    EvidenceState,
    Inspect,
    Search,
    Usage,
)
from backend.intelligence.agent_planner import plan
from backend.intelligence.agent_tools import ACTION, signature


def test_empty_search_spends_only_the_permitted_expansion_then_checks_coverage():
    budget = Budget(query_expansions=1)
    assert plan(EvidenceState(), 3, budget, Usage()).action == Search(query_index=0)
    first = EvidenceState(searches=[0])
    assert plan(first, 3, budget, Usage(query_expansions=0)).action == Search(
        query_index=1
    )
    second = EvidenceState(searches=[0, 1])
    assert plan(second, 3, budget, Usage(query_expansions=1)).action == Coverage()


def test_effectively_same_candidate_order_has_one_action_signature():
    assert signature(Inspect(creator_ids=["one", "two"])) == signature(
        Inspect(creator_ids=["two", "one"])
    )
    assert signature(Inspect(creator_ids=["one"])) != signature(
        Inspect(creator_ids=["one", "two"])
    )


@pytest.mark.parametrize(
    "raw",
    [
        {"tool": "search_creators", "query_index": -1},
        {"tool": "search_creators", "query_index": 999},
        {"tool": "compare_creators", "creator_ids": ["a", "b", "c", "d", "e"]},
        {"tool": "read_content_history", "creator_id": "a", "offset": 100},
        {"tool": "inspect_catalog_coverage", "budget": 999},
        {"tool": "external_provider"},
    ],
)
def test_action_arguments_have_hard_bounds_and_forbid_extra_fields(raw):
    with pytest.raises(ValidationError):
        ACTION.validate_python(raw)
