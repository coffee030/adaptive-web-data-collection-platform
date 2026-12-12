import json
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.live_discovery import (
    enrich_public_social_links,
    extract_public_emails,
    parse_youtube_search_html,
)
from app.db import Base, build_engine
from app.models import (
    AcceptedRecord,
    Company,
    CreatorPipelineItem,
    Source,
    WebhookEndpoint,
)


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    engine = build_engine(f"sqlite:///{tmp_path / 'v70_schema.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def test_creator_pipeline_item_defaults_and_company_cascade(db_session: Session) -> None:
    co_a = Company(id="comp_alpha", name="Alpha Brand HK")
    co_b = Company(id="comp_beta", name="Beta Brand HK")
    db_session.add_all([co_a, co_b])
    db_session.commit()

    item_a = CreatorPipelineItem(
        company_id=co_a.id,
        creator_name="HK DimSum Lab",
        utm_code="utm_campaign=ssp_dimsum&utm_content=dimsumlab",
        promo_code="DIMSUM10",
        tracking_url="https://alpha.hk/?utm_source=youtube&utm_content=dimsumlab",
        quoted_hkd=6800,
        agreed_hkd=6000,
        contact_email="collab@dimsumlab.hk",
        notes="Confirmed Cantonese tasting reel",
        deliverables=["1x YouTube Dedicated", "2x IG Stories"],
    )
    item_b = CreatorPipelineItem(
        company_id=co_b.id,
        creator_name="Kowloon Coffee Notes",
        platform="Instagram",
        stage="booked",
        utm_code="utm_campaign=kl_coffee",
        promo_code="COFFEE15",
        tracking_url="https://beta.hk/?utm_source=ig",
    )
    db_session.add_all([item_a, item_b])
    db_session.commit()
    db_session.refresh(item_a)
    db_session.refresh(item_b)

    assert len(item_a.id) == 36
    assert item_a.platform == "YouTube"
    assert item_a.stage == "shortlisted"
    assert item_a.deliverables == ["1x YouTube Dedicated", "2x IG Stories"]
    assert item_a.created_at is not None
    assert item_a.updated_at is not None
    assert item_b.deliverables == []
    assert item_b.stage == "booked"

    # Foreign key prevents orphan company_id
    orphan = CreatorPipelineItem(
        company_id="missing_company",
        creator_name="Orphan Creator",
        utm_code="utm_orphan",
        promo_code="ORPHAN",
        tracking_url="https://example.hk",
    )
    db_session.add(orphan)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Deleting Alpha cascades only Alpha's pipeline items; Beta stays isolated
    db_session.delete(co_a)
    db_session.commit()

    remaining = db_session.scalars(select(CreatorPipelineItem)).all()
    assert len(remaining) == 1
    assert remaining[0].company_id == co_b.id
    assert remaining[0].creator_name == "Kowloon Coffee Notes"


def test_webhook_endpoint_defaults_and_source_set_null(db_session: Session) -> None:
    src = Source(
        name="HK YouTube Watch",
        base_url="https://www.youtube.com",
        approval_status="approved",
        is_fixture=False,
    )
    db_session.add(src)
    db_session.commit()

    hook = WebhookEndpoint(
        name="Slack Ops Alert",
        target_url="https://hooks.slack.example.hk/services/T00/B00/XXX",
        source_id=src.id,
        events=["job.completed", "job.failed"],
    )
    db_session.add(hook)
    db_session.commit()
    db_session.refresh(hook)

    assert len(hook.id) == 36
    assert hook.is_enabled is True
    assert hook.events == ["job.completed", "job.failed"]
    assert hook.last_status_code is None
    assert hook.last_triggered_at is None
    assert hook.last_error is None
    assert hook.created_at is not None

    # Deleting the source sets source_id to NULL rather than deleting the webhook
    db_session.delete(src)
    db_session.commit()
    db_session.refresh(hook)
    assert hook.source_id is None


def test_extract_public_emails_edge_cases() -> None:
    assert extract_public_emails("") == []
    assert extract_public_emails("no contact info @hkfoodie") == []

    noisy_text = """
    hero@2x.png
    banner@2x.webp
    thumb.small@3x.jpg
    retina@2x.com
    style@1.0.css
    bundle@2.1.js
    demo@example.com
    alerts@sub.example.com
    test@example.org
    noreply@brand.hk
    no-reply@agency.hk
    donotreply@mailer.hk
    errors@wixpress.com
    ingest@sentry.wixpress.com
    crash@sentry.io
    bad..dot@creator.hk
    聯絡電郵：Collab@HKFoodie.hk
    Booking: mailto:biz.hk+2026%40dimsum-lab.com.hk?subject=Hello
    Duplicate: collab@hkfoodie.hk
    HTML entity: press&#64;cantonvibe.hk
    JSON escaped: Business:\\nmanager@kowloonstudio.hk\\nIG: @kowloonstudio
    """

    extracted = extract_public_emails(noisy_text)
    assert extracted == [
        "collab@hkfoodie.hk",
        "biz.hk+2026@dimsum-lab.com.hk",
        "press@cantonvibe.hk",
        "manager@kowloonstudio.hk",
    ]


def test_youtube_search_and_channel_about_attach_deduplicated_contact_emails() -> None:
    vr1 = {
        "videoId": "vidEmail01",
        "title": {"runs": [{"text": "深水埗美食實測"}]},
        "ownerText": {
            "runs": [
                {
                    "text": "HK Food Lab",
                    "navigationEndpoint": {
                        "browseEndpoint": {
                            "browseId": "UC1234567890123456789012",
                            "canonicalBaseUrl": "/@hkfoodlab",
                        }
                    },
                }
            ]
        },
        "viewCountText": {"simpleText": "22,000 views"},
        "publishedTimeText": {"simpleText": "2 weeks ago"},
        "lengthText": {"simpleText": "8:12"},
        "detailedMetadataSnippets": [
            {
                "snippetText": {
                    "runs": [
                        {
                            "text": (
                                "合作聯絡: Biz@HKFoodLab.hk "
                                "logo@2x.png noreply@youtube.com"
                            )
                        }
                    ]
                }
            }
        ],
    }
    vr2 = {
        "videoId": "vidEmail02",
        "title": {"runs": [{"text": "旺角咖啡店"}]},
        "ownerText": {
            "runs": [
                {
                    "text": "Cafe Walk HK",
                    "navigationEndpoint": {
                        "browseEndpoint": {"canonicalBaseUrl": "/@cafewalkhk"}
                    },
                }
            ]
        },
        "viewCountText": {"simpleText": "9,500 views"},
        "publishedTimeText": {"simpleText": "1 month ago"},
        "lengthText": {"simpleText": "6:05"},
    }
    payload = {
        "contents": {
            "twoColumnSearchResultsRenderer": {
                "primaryContents": {
                    "sectionListRenderer": {
                        "contents": [
                            {
                                "itemSectionRenderer": {
                                    "contents": [
                                        {"videoRenderer": vr1},
                                        {"videoRenderer": vr2},
                                    ]
                                }
                            }
                        ]
                    }
                }
            }
        }
    }
    raw_json = json.dumps(payload)
    yt_html = f"<html><body><script>var ytInitialData = {raw_json};</script></body></html>"

    parsed = parse_youtube_search_html(yt_html, limit=10)
    assert len(parsed) == 2
    assert parsed[0]["contact_emails"] == ["biz@hkfoodlab.hk"]
    assert parsed[1]["contact_emails"] == []

    recs = [
        AcceptedRecord(
            job_id="job-v70",
            raw_evidence_id="ev-v70",
            source_id="src-v70",
            config_hash="c" * 64,
            deduplication_key=f"dedup-{i}",
            url=item["url"],
            payload=item,
        )
        for i, item in enumerate(parsed)
    ]

    def handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        # Channel 1 has NO social URLs, only public About email (plus duplicate + noise)
        if "/@hkfoodlab/about" in u:
            return httpx.Response(
                200,
                text=(
                    '<html><body><script>var ytInitialData = {"description":'
                    '"Business: biz@hkfoodlab.hk\\nPR: pr@hkfoodlab.hk banner@2x.webp"};'
                    "</script></body></html>"
                ),
            )
        # Channel 2 hits a CAPTCHA wall -> must stop cleanly without bypassing
        if "/@cafewalkhk/about" in u:
            return httpx.Response(
                200,
                text=(
                    "<html><body><div class='g-recaptcha'>Verify you are human</div>"
                    "hidden@cafewalk.hk</body></html>"
                ),
            )
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        stats = enrich_public_social_links(recs, http_client=client)

    assert stats["channels_checked"] == 2
    assert recs[0].payload["contact_emails"] == ["biz@hkfoodlab.hk", "pr@hkfoodlab.hk"]
    assert recs[1].payload["contact_emails"] == []
