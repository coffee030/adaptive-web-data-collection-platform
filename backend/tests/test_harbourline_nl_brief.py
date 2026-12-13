from app.harbourline.advisor import get_sector_benchmark, parse_natural_language_brief


def test_english_brief_extracts_currency_product_price_and_clean_keyword() -> None:
    parsed = parse_natural_language_brief(
        "You have HK$20,000 to promote a HK$180 Sham Shui Po dim sum spot on YouTube and IG",
        use_llm_polish=False,
    )
    constraints = parsed["mandatory_constraints"]
    assert constraints["budget_hkd"] == 20000
    assert constraints["product_price_hkd"] == 180
    assert "YouTube" in constraints["platforms"]
    assert "Instagram" in constraints["platforms"]
    assert "180" not in parsed["keyword"]
    assert "20000" not in parsed["keyword"]
    assert "HK180" not in parsed["keyword"]
    assert "dim sum" in parsed["keyword"].lower()


def test_budget_only_brief_keeps_default_product_price() -> None:
    parsed = parse_natural_language_brief(
        "預算HK$25,000搵微網紅推餐廳",
        use_llm_polish=False,
    )
    constraints = parsed["mandatory_constraints"]
    expected_default = int(round(float(get_sector_benchmark(parsed["sector"])["avg_order_hkd"])))
    assert constraints["budget_hkd"] == 25000
    assert constraints["product_price_hkd"] == expected_default
    assert parsed["field_sources"]["product_price_hkd"] == "default"


def test_small_budget_token_not_mistaken_for_product_price() -> None:
    parsed = parse_natural_language_brief(
        "budget $500 promote iced coffee on YouTube",
        use_llm_polish=False,
    )
    constraints = parsed["mandatory_constraints"]
    expected_default = int(round(float(get_sector_benchmark(parsed["sector"])["avg_order_hkd"])))
    assert constraints["product_price_hkd"] == expected_default
    assert parsed["field_sources"]["product_price_hkd"] == "default"
