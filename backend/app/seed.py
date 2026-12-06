from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.core.scraper import compute_config_hash
from app.db import SessionLocal
from app.models import (
    CommercialEvidence,
    Company,
    CompanyCampaign,
    ProfileVersion,
    ProxyEndpoint,
    Source,
    User,
    UserRole,
    utcnow,
)
from app.security import hash_password

DEMO_COMPANIES = [
    ("harbour_dining_hk", "Harbour Dining Group HK"),
    ("glowlab_hk", "GlowLab Skincare HK"),
]

DEMO_USERS = [
    ("admin", "Core Administrator", "admin123", UserRole.ADMIN, None),
    ("operator", "Collection Operator", "operator123", UserRole.OPERATOR, None),
    (
        "planner_dining",
        "May Chan (Dining Planner)",
        "planner123",
        UserRole.COMPANY_ADMIN,
        "harbour_dining_hk",
    ),
    (
        "planner_skincare",
        "Ken Wong (Skincare Planner)",
        "planner123",
        UserRole.COMPANY_MEMBER,
        "glowlab_hk",
    ),
]

DEMO_CAMPAIGNS = [
    (
        "harbour_dining_hk",
        "HK Neighbourhood Restaurants — YouTube Dedicated Video",
        "Hong Kong",
        20000,
    ),
    (
        "glowlab_hk",
        "Summer Sunscreen Launch — IG Short Video",
        "Hong Kong",
        50000,
    ),
]


def seed_demo_data(db: Session) -> None:
    for company_id, name in DEMO_COMPANIES:
        if db.get(Company, company_id) is None:
            db.add(Company(id=company_id, name=name))
    db.flush()

    for username, display_name, password, role, company_id in DEMO_USERS:
        exists = db.scalar(select(User).where(User.username == username))
        if exists is None:
            db.add(
                User(
                    username=username,
                    display_name=display_name,
                    password_hash=hash_password(password),
                    role=role.value,
                    company_id=company_id,
                )
            )
    db.flush()

    for company_id, title, market, budget_hkd in DEMO_CAMPAIGNS:
        exists = db.scalar(
            select(CompanyCampaign).where(
                CompanyCampaign.company_id == company_id,
                CompanyCampaign.title == title,
            )
        )
        if exists is None:
            db.add(
                CompanyCampaign(
                    company_id=company_id,
                    title=title,
                    market=market,
                    budget_hkd=budget_hkd,
                    status="draft",
                )
            )

    benchmark_name = "HK Creator Benchmark Publisher (Controlled Fixture)"
    if db.scalar(select(Source).where(Source.name == benchmark_name)) is None:
        benchmark_source = Source(
            name=benchmark_name,
            base_url="http://benchmark_site:8090",
            approval_status="approved",
            is_fixture=True,
            rate_limit_ms=150,
        )
        db.add(benchmark_source)
        db.flush()
        benchmark_cfg = {
            "start_url": "http://benchmark_site:8090/creators?page=1",
            "item_selector": "article.post-card",
            "fields": {
                "title": "h2.title",
                "creator": "span.creator",
                "views": "span.views",
                "published_at": "time.published-at",
                "url": "a.post-url::attr(href)",
                "summary": "p.summary",
            },
            "next_page_selector": "a.next-page",
            "max_pages": 3,
        }
        db.add(
            ProfileVersion(
                source_id=benchmark_source.id,
                version=1,
                config_hash=compute_config_hash(benchmark_cfg),
                configuration=benchmark_cfg,
                is_active=True,
            )
        )

    for proxy_name, proxy_url in [
        ("Proxy A (Primary)", "http://proxy_a:8888"),
        ("Proxy B (Failover)", "http://proxy_b:8888"),
    ]:
        if db.scalar(select(ProxyEndpoint).where(ProxyEndpoint.name == proxy_name)) is None:
            db.add(ProxyEndpoint(name=proxy_name, proxy_url=proxy_url, is_enabled=True))

    valid_future = utcnow() + timedelta(days=90)
    demo_track_b = [
        (
            "harbour_dining_hk",
            "HK Foodie Ah Ming",
            "YouTube",
            "Dedicated Video",
            "Hong Kong",
            True,
            45000,
            0.052,
            0.84,
            12000,
            "firm",
            "Authorised Partner Rate Card #HK-D01",
        ),
        (
            "harbour_dining_hk",
            "Kowloon Bites",
            "YouTube",
            "Dedicated Video",
            "Hong Kong",
            True,
            31000,
            0.044,
            0.79,
            8000,
            "firm",
            "Authorised Partner Rate Card #HK-D02",
        ),
        (
            "harbour_dining_hk",
            "ChaChaanTeng Lab",
            "YouTube",
            "Dedicated Video",
            "Hong Kong",
            False,
            39000,
            0.048,
            0.81,
            9500,
            "indicative",
            "Unverified Indicative Estimate (Excluded from Paid Plan)",
        ),
        (
            "glowlab_hk",
            "GlowWithCathy HK",
            "Instagram",
            "Short Video",
            "Hong Kong",
            True,
            60000,
            0.061,
            0.88,
            28000,
            "firm",
            "Authorised Partner Rate Card #HK-S01",
        ),
    ]
    for (
        cid,
        creator,
        platform,
        deliverable,
        market,
        verified,
        views,
        ir,
        hk_share,
        quote,
        qtype,
        ref,
    ) in demo_track_b:
        exists = db.scalar(
            select(CommercialEvidence).where(
                CommercialEvidence.company_id == cid,
                CommercialEvidence.creator_name == creator,
            )
        )
        if exists is None:
            db.add(
                CommercialEvidence(
                    company_id=cid,
                    creator_name=creator,
                    platform=platform,
                    deliverable=deliverable,
                    market=market,
                    verified_linkage=verified,
                    median_views=views,
                    interaction_rate=ir,
                    hk_audience_share=hk_share,
                    quote_hkd=quote,
                    quote_type=qtype,
                    valid_until=valid_future,
                    source_reference=ref,
                )
            )

    db.commit()


if __name__ == "__main__":
    if settings.seed_demo_data:
        with SessionLocal() as session:
            seed_demo_data(session)
