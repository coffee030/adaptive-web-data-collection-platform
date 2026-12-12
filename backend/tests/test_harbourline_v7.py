import math
import random
import re
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import save_capture_bytes
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import (
    compute_creator_aqs,
    find_lookalike_creators,
    generate_creator_tracking_codes,
    parse_natural_language_brief,
)
from app.harbourline.router import AnalyzeCampaignRequest
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def v7_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_harbourline_v7.db"
    engine = build_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with session_factory() as db:
        seed_demo_data(db)

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield session_factory
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _login(client: TestClient, username: str, password: str) -> None:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200


def _create_source_and_job(db: Session, *, name: str) -> tuple[Source, CollectionJob, RawEvidence]:
    src = Source(
        name=name,
        base_url="https://www.youtube.com",
        approval_status="approved",
        is_fixture=False,
        rate_limit_ms=100,
    )
    db.add(src)
    db.flush()
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash="a" * 64,
        configuration={
            "start_url": "https://www.youtube.com",
            "item_selector": "div",
            "fields": {"title": "h3", "url": "a::attr(href)"},
            "next_page_selector": "",
            "max_pages": 1,
        },
        is_active=True,
    )
    db.add(prof)
    db.flush()
    job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
    )
    db.add(job)
    db.flush()
    ev = RawEvidence(
        job_id=job.id,
        url="https://www.youtube.com/results?search_query=hk",
        http_status=200,
        content_hash="b" * 64,
        storage_path=save_capture_bytes(job.id, "ev", b"<html></html>"),
        byte_size=13,
    )
    db.add(ev)
    db.flush()
    return src, job, ev


def _assert_valid_analyze_request(parsed: dict) -> AnalyzeCampaignRequest:
    kw = parsed["keyword"]
    assert isinstance(kw, str)
    assert 1 <= len(kw) <= 60, f"keyword length out of bounds: {kw!r}"
    assert re.search(r"[A-Za-z0-9\u4e00-\u9fff]", kw), f"punctuation-only keyword: {kw!r}"
    assert len(parsed["preferences"]["content_format"]) <= 64
    assert len(parsed["preferences"]["target_audience"]) <= 48

    req = AnalyzeCampaignRequest(
        sector=parsed["sector"],
        keyword=kw,
        budget_hkd=parsed["mandatory_constraints"]["budget_hkd"],
        goal=parsed["goal"],
        language=parsed["language"],
        platforms=parsed["mandatory_constraints"]["platforms"],
        product_price_hkd=parsed["mandatory_constraints"]["product_price_hkd"],
        target_audience=parsed["preferences"]["target_audience"],
        content_format=parsed["preferences"]["content_format"],
        creator_tier=parsed["preferences"]["creator_tier"],
        recency_window=parsed["preferences"]["recency_window"],
    )
    assert 3000 <= req.budget_hkd <= 10_000_000
    assert req.product_price_hkd is not None and 1 <= req.product_price_hkd <= 500_000
    return req


def test_fuzz_120_messy_and_ai_generated_briefs_never_422() -> None:
    """Property fuzz test: 120+ randomized, markdown, emoji, CJK/EN AI briefs all validate."""
    rng = random.Random(20260707)

    ai_templates = [
        """# Q3 Hong Kong Influencer Marketing Plan 🚀
## Campaign Overview
- **Product:** Japanese Matcha Latte Kit
- **Brand:** Kyoto Brew HK
- **Budget:** HK$35,000
- **Product Price:** $260
- **Platforms:** YouTube & Instagram Reels
- **Target Audience:** HK Office Professionals 24-38 who love specialty coffee
- **Deliverables:** 3 dedicated unboxing videos + 5 IG story cutdowns with UTM tracking
- **Timeline:** Past 30 days active micro creators only, launch before Mid-Autumn Festival.
""",
        """### 推廣企劃簡報（AI 生成測試計劃）✨
1. **產品：** 敏感肌玻尿酸保濕精華
2. **預算：** 港幣 4.5萬
3. **定價：** $380 / 支
4. **必須平台：** YouTube 同 Instagram
5. **偏好：** 近半年活躍微網紅，開箱實測影片，針對香港 25–40 歲上班族女性。
6. **備註：** https://example.com/brief?ref=ai_plan_v2 🔥🔥🔥
""",
        (
            "**Campaign:** Smart Air Purifier for Small HK Flats\n"
            "We want to drive direct e-commerce conversions in Hong Kong. "
            "Budget is 60k HKD, retail price $2,480.\n"
            "Must use YouTube deep review videos and HK Media press mentions. "
            "Ideally mid-tier creators active in the last 6 months.\n"
            "KPI: 3.0x ROAS, 150 orders, strict Track B firm quotes required.\n"
        ),
        "預算2萬賣$180深水埗點心，一定要香港YouTube同IG，最好近半年微網紅",
        "🔥🔥🔥 !!! --- *** ### >>> () [] {} $$$ 12345 ???",
        "Budget $999,999,999,999 selling $0.0001 item on YouTube",
        "Budget $10 selling $99,999,999 luxury yacht in Hong Kong on IG & Threads",
        "```markdown\n# Test\n- Product: \"Wireless ANC Earbuds\"\n```\nBudget 25k, $1200, YouTube",
        "推廣：「旺角手工貝果」，預算一萬五，客單價$68，只要IG同Threads探店短片，近30日素人KOC",
        "Looking for creators in HK. "
        + ("Extra long strategy notes about omni-channel synergy. " * 90),
    ]

    products = [
        "深水埗點心",
        "Hydrating Vitamin C Serum",
        "Wireless ANC Headphones",
        "旺角精品手沖咖啡",
        "HK Travel eSIM Card",
        "膠原蛋白益生菌",
        "Minimalist Leather Tote",
        "貓糧天然凍乾零食",
        "Home Espresso Machine",
        "自願醫保比較",
        "!!!###🔥🔥",
        "「尖沙咀 Omakase 晚市套餐」",
    ]
    budgets = [
        "預算2萬",
        "預算1.5萬",
        "Budget HK$45,000",
        "spend 120k",
        "budget $500",
        "預算999999999",
        "",
    ]
    prices = ["賣$180", "售價$1,280", "priced at $450", "AOV $88", "price $9999999", ""]
    plats = [
        "YouTube同IG",
        "YouTube and Instagram",
        "Threads & X",
        "HK Media",
        "YT / IG / Threads",
        "",
    ]
    extras = [
        "最好近半年微網紅，目標受眾係香港上班族白領",
        "prefer micro creators from last 30 days doing unboxing reels",
        "## Deliverables\n- Dedicated 10-min review\n- Promo code tracking\n- 30-day payback check",
        "🚀✨📈💡 https://brand.hk/campaign/2026?utm=test **bold** _italic_ `code`",
        "一定要廣東話自然風格，不可過於硬銷，重視香港真實觀眾互動與留言質素。",
        "",
    ]

    briefs: list[str] = list(ai_templates)
    for i in range(115):
        use_label = rng.random() < 0.4
        prod = rng.choice(products)
        if use_label:
            label = rng.choice(["Product:", "Campaign:", "產品：", "推廣：", "**Brand:**"])
            part_prod = f"{label} {prod}\n"
        else:
            part_prod = prod
        parts = [
            part_prod,
            rng.choice(budgets),
            rng.choice(prices),
            rng.choice(plats),
            rng.choice(extras),
        ]
        rng.shuffle(parts)
        sep = rng.choice([" ", "\n- ", "，", " | ", "\n## Section\n"])
        raw = sep.join(p for p in parts if p) or "香港美食"
        if i % 17 == 0:
            raw = (raw + "\n") * 8  # long multi-paragraph brief
        briefs.append(raw)

    assert len(briefs) >= 120
    for idx, b in enumerate(briefs):
        parsed = parse_natural_language_brief(b, use_llm_polish=False)
        req = _assert_valid_analyze_request(parsed)
        assert len(req.keyword) <= 45, f"Brief #{idx} keyword too long: {req.keyword!r}"

    # Verify labeled multi-paragraph AI plan extracts crisp product keyword
    p0 = parse_natural_language_brief(ai_templates[0], use_llm_polish=False)
    assert "Matcha" in p0["keyword"]
    assert p0["mandatory_constraints"]["budget_hkd"] == 35000
    assert p0["mandatory_constraints"]["product_price_hkd"] == 260

    # Verify classic 1-sentence Cantonese brief still extracts 深水埗點心
    p3 = parse_natural_language_brief(ai_templates[3], use_llm_polish=False)
    assert "深水埗點心" in p3["keyword"]
    assert p3["mandatory_constraints"]["budget_hkd"] == 20000
    assert p3["mandatory_constraints"]["product_price_hkd"] == 180


def test_parse_brief_endpoint_accepts_long_8000_char_plan(v7_env: sessionmaker[Session]) -> None:
    client = TestClient(app)
    _login(client, "planner_dining", "planner123")
    long_brief = (
        "# HK Skincare Launch Brief\n"
        "- Product: Ceramide Barrier Cream\n"
        "- Budget: HK$40,000\n"
        "- Price: $320\n"
        "- Platforms: YouTube, Instagram\n\n"
        + ("Detailed agency creative guidelines and brand tone notes. " * 90)
    )
    assert 2000 < len(long_brief) < 8000
    res = client.post(
        "/api/harbourline/parse-brief",
        json={"brief_text": long_brief, "use_llm_polish": False},
    )
    assert res.status_code == 200
    body = res.json()
    _assert_valid_analyze_request(body)
    assert "Ceramide" in body["keyword"]


def test_fuzz_compute_creator_aqs_120_histories() -> None:
    """Property fuzz test: AQS is always deterministic, finite, and strictly in [0, 100]."""
    rng = random.Random(777)
    date_samples = [
        "2 days ago",
        "3 weeks ago",
        "4 months ago",
        "2 years ago",
        "3 天前",
        "2 個月前",
        "2026-01-15T10:00:00Z",
        "",
        None,
        "unknown",
    ]
    for _ in range(120):
        n_vids = rng.randint(0, 12)
        history = []
        for _v in range(n_vids):
            v_views = rng.choice([None, 0, -5, rng.randint(100, 2_000_000)])
            history.append(
                {
                    "title": "Sample Video",
                    "views": v_views,
                    "published_at": rng.choice(date_samples),
                }
            )
        links = {}
        for k in ("youtube", "instagram", "threads", "x"):
            if rng.random() < 0.5:
                links[k] = f"https://{k}.com/demo"
        emails = ["biz@creator.hk"] if rng.random() < 0.4 else []
        brand_safe = rng.random() < 0.85

        res = compute_creator_aqs(
            video_history=history,
            observed_views=rng.choice([None, 0, 15000, 400000]),
            social_links=links,
            contact_emails=emails,
            brand_safe=brand_safe,
        )
        assert isinstance(res["aqs_score"], int)
        assert math.isfinite(res["aqs_score"])
        assert 0 <= res["aqs_score"] <= 100
        assert res["aqs_grade"] in ("A", "B", "C", "D")
        assert isinstance(res["aqs_factors"], list) and len(res["aqs_factors"]) >= 3

    # Verify steady creator outscores single-viral-spike creator
    steady = compute_creator_aqs(
        video_history=[
            {"views": 25000, "published_at": "5 days ago"},
            {"views": 28000, "published_at": "12 days ago"},
            {"views": 24000, "published_at": "20 days ago"},
            {"views": 26500, "published_at": "28 days ago"},
        ],
        social_links={"youtube": "https://youtube.com/@a", "instagram": "https://instagram.com/a"},
        contact_emails=["hi@a.hk"],
        brand_safe=True,
    )
    spiky = compute_creator_aqs(
        video_history=[
            {"views": 500000, "published_at": "5 days ago"},
            {"views": 8000, "published_at": "12 days ago"},
            {"views": 7500, "published_at": "20 days ago"},
            {"views": 9000, "published_at": "28 days ago"},
        ],
        social_links={"youtube": "https://youtube.com/@b"},
        contact_emails=[],
        brand_safe=True,
    )
    assert steady["aqs_score"] > spiky["aqs_score"]
    assert steady["view_volatility"] == "steady"
    assert spiky["view_volatility"] == "viral_spike"


def test_crm_pipeline_crud_utm_sanitization_and_company_isolation(
    v7_env: sessionmaker[Session],
) -> None:
    # Verify UTM/promo sanitization for both ASCII and CJK-only creator names
    ascii_codes = generate_creator_tracking_codes("HK Foodie Ah Ming!!!")
    assert re.fullmatch(r"[a-z0-9_-]+", ascii_codes["utm_code"])
    assert re.fullmatch(r"[A-Z0-9-]+", ascii_codes["promo_code"])
    assert "utm_source=harbourline" in ascii_codes["tracking_url"]
    assert "utm_medium=creator" in ascii_codes["tracking_url"]

    cjk_codes = generate_creator_tracking_codes("深水埗點心食神")
    assert re.fullmatch(r"[a-z0-9_-]+", cjk_codes["utm_code"])
    assert re.fullmatch(r"[A-Z0-9-]+", cjk_codes["promo_code"])
    assert cjk_codes["utm_code"].startswith("hl_kol")

    client_a = TestClient(app)
    _login(client_a, "planner_dining", "planner123")

    # Create pipeline item for Company A
    create_res = client_a.post(
        "/api/harbourline/pipeline",
        json={
            "creator_name": "Ming Foodie HK",
            "platform": "YouTube",
            "stage": "shortlisted",
            "quoted_hkd": 9500,
            "contact_email": "ming@foodie.hk",
            "notes": "Great Cantonese dim sum vibe",
            "deliverables": ["1x Dedicated YouTube Video", "2x IG Stories"],
        },
    )
    assert create_res.status_code == 201
    item = create_res.json()
    item_id = item["id"]
    assert item["stage"] == "shortlisted"
    assert item["utm_code"].startswith("hl_")
    assert item["promo_code"].startswith("HL-")
    assert "utm_source=harbourline" in item["tracking_url"]
    assert item["contact_email"] == "ming@foodie.hk"

    # Update stage -> booked + agreed_hkd
    patch_res = client_a.patch(
        f"/api/harbourline/pipeline/{item_id}",
        json={"stage": "booked", "agreed_hkd": 8500, "notes": "Confirmed Q4 slot"},
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["stage"] == "booked"
    assert patched["agreed_hkd"] == 8500
    assert patched["notes"] == "Confirmed Q4 slot"

    # List pipeline for Company A
    list_a = client_a.get("/api/harbourline/pipeline")
    assert list_a.status_code == 200
    assert len(list_a.json()) == 1

    # Strict cross-company isolation: Company B cannot see, patch, or delete Company A's item
    client_b = TestClient(app)
    _login(client_b, "planner_skincare", "planner123")

    list_b = client_b.get("/api/harbourline/pipeline")
    assert list_b.status_code == 200
    assert list_b.json() == []

    patch_b = client_b.patch(f"/api/harbourline/pipeline/{item_id}", json={"stage": "live"})
    assert patch_b.status_code in (403, 404)

    del_b = client_b.delete(f"/api/harbourline/pipeline/{item_id}")
    assert del_b.status_code in (403, 404)

    # Company A deletes its own item
    del_a = client_a.delete(f"/api/harbourline/pipeline/{item_id}")
    assert del_a.status_code == 204
    assert client_a.get("/api/harbourline/pipeline").json() == []


def test_lookalike_ranking_and_contact_emails(v7_env: sessionmaker[Session]) -> None:
    with v7_env() as db:
        src, job, ev = _create_source_and_job(db, name="V7LookalikeSrc")
        recs = [
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                url="https://www.youtube.com/watch?v=seed1",
                config_hash=job.config_hash,
                deduplication_key="seed1-key",
                captured_at=utcnow(),
                payload={
                    "title": "深水埗點心實測",
                    "creator": "Seed Foodie",
                    "views": 30000,
                    "platform": "YouTube",
                    "social_links": {"youtube": "https://youtube.com/@seed", "instagram": "https://instagram.com/seed"},
                    "contact_emails": ["seed@hkfood.hk"],
                },
            ),
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                url="https://www.youtube.com/watch?v=twin1",
                config_hash=job.config_hash,
                deduplication_key="twin1-key",
                captured_at=utcnow(),
                payload={
                    "title": "深水埗點心茶樓推介",
                    "creator": "Close Twin Creator",
                    "views": 34000,
                    "platform": "YouTube",
                    "social_links": {"youtube": "https://youtube.com/@twin", "instagram": "https://instagram.com/twin"},
                    "contact_emails": ["twin@hkfood.hk"],
                },
            ),
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                url="https://www.youtube.com/watch?v=far1",
                config_hash=job.config_hash,
                deduplication_key="far1-key",
                captured_at=utcnow(),
                payload={
                    "title": "Luxury Yacht Review Monaco",
                    "creator": "Far Macro Channel",
                    "views": 1_800_000,
                    "platform": "X",
                    "social_links": {"x": "https://x.com/far"},
                },
            ),
        ]
        db.add_all(recs)
        db.commit()

    client = TestClient(app)
    _login(client, "planner_dining", "planner123")
    res = client.post(
        "/api/harbourline/lookalike",
        json={
            "creator_name": "Seed Foodie",
            "platform": "YouTube",
            "creator_tier": "micro",
            "observed_views": 30000,
            "sample_title": "深水埗點心實測",
            "social_links": {"youtube": "https://youtube.com/@seed", "instagram": "https://instagram.com/seed"},
            "limit": 5,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["count"] >= 2
    top = body["lookalikes"][0]
    assert top["creator_name"] == "Close Twin Creator"
    assert "twin@hkfood.hk" in top["contact_emails"]
    assert top["similarity_reason"]
    assert top["similarity_score"] > body["lookalikes"][-1]["similarity_score"]

    # Direct unit test of find_lookalike_creators excludes seed itself
    direct = find_lookalike_creators(
        {"creator_name": "Seed Foodie", "observed_views": 30000, "platform": "YouTube"},
        [
            {"creator_name": "Seed Foodie", "observed_views": 30000, "platform": "YouTube"},
            {"creator_name": "Peer One", "observed_views": 29000, "platform": "YouTube"},
        ],
    )
    assert [d["creator_name"] for d in direct] == ["Peer One"]
