from __future__ import annotations

import json
import random
import re
import threading
import time
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.orm import Session, sessionmaker

from app.celery_app import reclaim_stale_jobs
from app.config import settings
from app.core.live_discovery import (
    extract_public_emails,
    is_within_recency_window,
    parse_published_age_days,
    parse_youtube_channel_rss_xml,
    parse_youtube_search_html,
)
from app.core.rate_limit import (
    acquire_origin_rate_slot,
    get_cached_etag,
    reset_local_rate_limits,
    set_cached_etag,
)
from app.core.scraper import (
    _claim_job_atomically,
    _is_attempt_still_owner,
    validate_target_url,
)
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import parse_natural_language_brief
from app.harbourline.optimizer import optimize_budget_dp, qualify_commercial_evidence
from app.harbourline.router import AnalyzeCampaignRequest, ParseBriefRequest
from app.main import app
from app.models import (
    CollectionJob,
    CommercialEvidence,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    ProxyEndpoint,
    ScheduledJob,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


def _setup_source_and_profile(
    db: Session, *, name: str = "Invariant Source"
) -> tuple[Source, ProfileVersion]:
    src = Source(
        name=name,
        base_url="https://books.toscrape.com",
        approval_status="approved",
        is_fixture=False,
        rate_limit_ms=0,
    )
    db.add(src)
    db.flush()
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash="c" * 64,
        configuration={
            "start_url": "https://books.toscrape.com",
            "item_selector": "article.product_pod",
            "fields": {"title": "h3 a", "url": "h3 a::attr(href)"},
            "next_page_selector": "",
            "max_pages": 1,
            "proxy_mode": "direct",
        },
        is_active=True,
    )
    db.add(prof)
    db.flush()
    return src, prof


@pytest.fixture()
def formal_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_formal_invariants.db"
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


# ---------------------------------------------------------------------------
# 1. extract_public_emails (.comklook fix) + 120-case Property Test
# ---------------------------------------------------------------------------


def test_extract_public_emails_unspaced_tld_regression_examples() -> None:
    cases = [
        ("Reach us: contact@gmail.comklook", ["contact@gmail.com"]),
        ("Bookings -> biz@agency.comIG: @foo", ["biz@agency.com"]),
        ("DM team@brand.hkBooking now", ["team@brand.hk"]),
        ("Press hello@studio.com.hkFollow @studio", ["hello@studio.com.hk"]),
        ("Info: info@agency.co.ukContact us", ["info@agency.co.uk"]),
        ("Admissions: hi@college.edu.hkAdmissions", ["hi@college.edu.hk"]),
        ("Collab sales@creator.ioInstagram", ["sales@creator.io"]),
        ("Support team@channel.netYouTube", ["team@channel.net"]),
        ("Charity press@ngo.orgJoin today", ["press@ngo.org"]),
        ("Studio dm@minimal.coFollow", ["dm@minimal.co"]),
        ("Lowercase: contact@brand.hkbooking", ["contact@brand.hk"]),
        ("Lowercase: hello@brand.com.hkfollow", ["hello@brand.com.hk"]),
        ("Lowercase: info@agency.co.ukcontact", ["info@agency.co.uk"]),
        ("Valid long TLD preserved: team@agency.company", ["team@agency.company"]),
        ("Valid coffee TLD preserved: hello@roastery.coffee", ["hello@roastery.coffee"]),
        ("Valid codes TLD preserved: dev@toolkit.codes", ["dev@toolkit.codes"]),
        ("Ignored asset with trailing text: hero@banner.pngDownload", []),
    ]
    for raw_text, expected in cases:
        assert extract_public_emails(raw_text) == expected, f"Failed on {raw_text!r}"


def test_extract_public_emails_120_case_property_fuzz() -> None:
    rng = random.Random(20261213)
    valid_domains = [
        "gmail.com",
        "agency.com.hk",
        "london.co.uk",
        "hku.edu.hk",
        "creator.io",
        "channel.net",
        "charity.org",
        "minimal.co",
        "hkfoodie.hk",
        "studio.company",
        "roast.coffee",
    ]
    unspaced_suffixes = [
        "klook",
        "IG: @hkfoodie",
        "Booking",
        "Follow",
        "YouTube",
        "Contact",
        "DM",
        "Sponsor",
        "Email",
        "Threads",
        "聯絡合作",
        "booking",
        "follow",
        "",
    ]
    noise_tokens = [
        "hero@2x.png",
        "banner@3x.webp",
        "avatar@2x.jpg",
        "bundle@1.0.js",
        "style@2.0.css",
        "noreply@brand.hk",
        "no-reply@agency.com",
        "donotreply@mailer.io",
        "demo@example.com",
        "ops@example.org",
        "err@wixpress.com",
        "trace@sentry.io",
        "bad..dot@creator.hk",
        "root@localhost",
        "short@domain.c",
        "bad@-dash.com",
        "banner@site.pngDownload",
    ]

    for idx in range(120):
        local = f"biz.{rng.choice(['hk', 'collab', 'press', 'team'])}{idx}"
        domain = rng.choice(valid_domains)
        # Keep .company/.coffee only with space or camelCase/lowercase-non-colliding check
        suffix = rng.choice(unspaced_suffixes)
        if domain in {"studio.company", "roast.coffee"} and suffix and suffix[0].islower():
            suffix = f" {suffix}"
        expected_email = f"{local}@{domain}".lower()

        variant = idx % 4
        if variant == 0:
            email_chunk = f"{local.title()}@{domain}{suffix}"
        elif variant == 1:
            email_chunk = (
                f"mailto:{local}%40{domain}{suffix}?subject=Hi"
                if not suffix
                else f"mailto:{local}%40{domain}"
            )
        elif variant == 2:
            email_chunk = f"{local}&#64;{domain}{suffix}"
        else:
            email_chunk = f"Contact:\\n{local}@{domain}{suffix}\\nThanks"

        injected_noise = " ".join(rng.sample(noise_tokens, 4))
        bio = f"{injected_noise} | {email_chunk} | {expected_email.upper()}"
        extracted = extract_public_emails(bio)

        assert expected_email in extracted, (
            f"Missing {expected_email!r} in {extracted!r} from {bio!r}"
        )
        assert len(extracted) == 1, f"Unexpected extra/noise emails in {extracted!r} from {bio!r}"


# ---------------------------------------------------------------------------
# 2. Liveness: reclaim_stale_jobs
# ---------------------------------------------------------------------------


def test_reclaim_stale_jobs_liveness_property(tmp_path: Path) -> None:
    engine = build_engine(f"sqlite:///{tmp_path / 'liveness.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    rng = random.Random(77)

    try:
        with session_factory() as db:
            _, prof = _setup_source_and_profile(db)
            now = utcnow()

            for trial in range(12):
                expired_ids: set[str] = set()
                fresh_ids: set[str] = set()
                other_ids: set[str] = set()

                for i in range(rng.randint(2, 6)):
                    j = CollectionJob(
                        source_id=prof.source_id,
                        profile_version_id=prof.id,
                        config_hash=prof.config_hash,
                        status=JobStatus.RUNNING.value,
                        worker_instance_id=f"dead-worker-{trial}-{i}",
                        execution_attempt=1,
                        lease_expires_at=now - timedelta(seconds=rng.randint(1, 3600)),
                    )
                    db.add(j)
                    db.flush()
                    expired_ids.add(j.id)

                for i in range(rng.randint(1, 4)):
                    j = CollectionJob(
                        source_id=prof.source_id,
                        profile_version_id=prof.id,
                        config_hash=prof.config_hash,
                        status=JobStatus.RUNNING.value,
                        worker_instance_id=f"live-worker-{trial}-{i}",
                        execution_attempt=1,
                        lease_expires_at=now + timedelta(seconds=rng.randint(30, 600)),
                    )
                    db.add(j)
                    db.flush()
                    fresh_ids.add(j.id)

                for status_val in (
                    JobStatus.QUEUED.value,
                    JobStatus.COMPLETED.value,
                    JobStatus.FAILED.value,
                ):
                    j = CollectionJob(
                        source_id=prof.source_id,
                        profile_version_id=prof.id,
                        config_hash=prof.config_hash,
                        status=status_val,
                        lease_expires_at=now - timedelta(minutes=10),
                    )
                    db.add(j)
                    db.flush()
                    other_ids.add(j.id)
                db.commit()

                reclaimed = reclaim_stale_jobs(db, enqueue_async=False)
                assert set(reclaimed) == expired_ids

                for jid in expired_ids:
                    row = db.get(CollectionJob, jid)
                    assert row is not None
                    assert row.status == JobStatus.QUEUED.value
                    assert row.lease_expires_at is None
                    ev = db.scalar(
                        select(ExecutionEvent).where(
                            ExecutionEvent.job_id == jid,
                            ExecutionEvent.stage == "recovery",
                        )
                    )
                    assert ev is not None

                for jid in fresh_ids:
                    row = db.get(CollectionJob, jid)
                    assert row is not None
                    assert row.status == JobStatus.RUNNING.value
                    assert row.lease_expires_at is not None

                # Idempotent second sweep: 0 additional reclaims
                assert reclaim_stale_jobs(db, enqueue_async=False) == []

                # Clean up trial jobs so next trial starts fresh
                for jid in expired_ids | fresh_ids | other_ids:
                    row = db.get(CollectionJob, jid)
                    if row is not None:
                        db.delete(row)
                db.commit()
    finally:
        engine.dispose()


# ---------------------------------------------------------------------------
# 3. Deadlock Freedom: rate_limit.py 16-thread stress test
# ---------------------------------------------------------------------------


def test_rate_limiter_16_thread_deadlock_freedom() -> None:
    reset_local_rate_limits()
    origins = ["https://alpha.example.hk", "https://beta.example.hk", "https://gamma.example.hk"]
    recorded_waits: list[float] = []
    waits_lock = threading.Lock()

    def _fake_sleep(secs: float) -> None:
        with waits_lock:
            recorded_waits.append(secs)

    def _worker(tid: int) -> int:
        completed = 0
        for step in range(25):
            origin = origins[(tid + step) % len(origins)]
            waited = acquire_origin_rate_slot(
                origin,
                rate_limit_ms=10,
                redis_client=None,
                sleep_fn=_fake_sleep,
            )
            assert waited >= 0.0
            etag_url = f"{origin}/page/{step % 3}"
            set_cached_etag(etag_url, f'"v-{tid}-{step}"', ttl_seconds=60)
            _ = get_cached_etag(etag_url)
            completed += 1
        return completed

    with ThreadPoolExecutor(max_workers=16) as pool:
        futures = [pool.submit(_worker, tid) for tid in range(16)]
        counts = [fut.result(timeout=5.0) for fut in futures]

    assert sum(counts) == 400
    assert len(recorded_waits) > 0, "Expected overlapping threads to trigger rate spacing"
    assert all(w >= 0.0 for w in recorded_waits)

    # Bounded real-sleep check across 16 threads with tiny 3ms gap (must finish well under 3s)
    reset_local_rate_limits()
    t0 = time.monotonic()
    with ThreadPoolExecutor(max_workers=16) as pool:
        real_futs = [
            pool.submit(
                acquire_origin_rate_slot,
                origins[i % len(origins)],
                3,
                redis_client=None,
            )
            for i in range(48)
        ]
        real_waits = [fut.result(timeout=3.0) for fut in real_futs]
    elapsed = time.monotonic() - t0
    assert elapsed < 3.0
    assert len(real_waits) == 48
    assert all(w >= 0.0 for w in real_waits)


# ---------------------------------------------------------------------------
# 4. Linearizability & Fencing Tokens: _claim_job_atomically / _is_attempt_still_owner
# ---------------------------------------------------------------------------


def test_atomic_claim_linearizability_and_fencing_tokens(tmp_path: Path) -> None:
    db_path = tmp_path / "fencing.db"
    engine = build_engine(f"sqlite:///{db_path}")

    @event.listens_for(engine, "connect")
    def _set_sqlite_wal(dbapi_conn, _conn_record) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=30000;")
        cur.close()

    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    try:
        with session_factory() as db:
            _, prof = _setup_source_and_profile(db, name="Fencing Source")
            job = CollectionJob(
                source_id=prof.source_id,
                profile_version_id=prof.id,
                config_hash=prof.config_hash,
                status=JobStatus.QUEUED.value,
            )
            db.add(job)
            db.commit()
            job_id = job.id

        # 8 workers race simultaneously via Barrier to claim the same QUEUED job
        barrier = threading.Barrier(8)

        def _race_claim(idx: int) -> tuple[str, int] | None:
            with session_factory() as sess:
                barrier.wait(timeout=5.0)
                res = _claim_job_atomically(sess, job_id, f"worker-{idx}")
                if res is None:
                    return None
                claimed_job, attempt = res
                return claimed_job.worker_instance_id or "", attempt

        with ThreadPoolExecutor(max_workers=8) as pool:
            futs = [pool.submit(_race_claim, idx) for idx in range(8)]
            outcomes = [f.result(timeout=10.0) for f in futs]

        winners = [o for o in outcomes if o is not None]
        assert len(winners) == 1, f"Expected exactly 1 winning worker, got {winners}"
        winner_id, winner_attempt = winners[0]
        assert winner_attempt == 1

        # Winner holds fencing token 1 while lease is active
        with session_factory() as db:
            assert _is_attempt_still_owner(db, job_id, 1) is True
            # Attempt another claim while lease is still active -> rejected
            assert _claim_job_atomically(db, job_id, "worker-intruder") is None

            # Simulate lease expiration on Worker 1, then Worker 2 claims attempt 2
            row = db.get(CollectionJob, job_id)
            assert row is not None
            row.lease_expires_at = utcnow() - timedelta(minutes=2)
            db.commit()

            reclaimed = _claim_job_atomically(db, job_id, "worker-2")
            assert reclaimed is not None
            _, new_attempt = reclaimed
            assert new_attempt == 2
            assert reclaimed[0].worker_instance_id == "worker-2"

            # Stale Worker 1's fencing token (1) MUST now fail ownership check!
            assert _is_attempt_still_owner(db, job_id, 1) is False
            assert _is_attempt_still_owner(db, job_id, 2) is True

            # Cancelling or pausing the job also invalidates Worker 2's token
            row2 = db.get(CollectionJob, job_id)
            assert row2 is not None
            row2.status = JobStatus.PAUSED.value
            db.commit()
            assert _is_attempt_still_owner(db, job_id, 2) is False
            assert winner_id.startswith("worker-")
    finally:
        engine.dispose()


# ---------------------------------------------------------------------------
# 5. Every Past Bug -> Property / Fuzz Tests
# ---------------------------------------------------------------------------


def test_brief_parser_8000_char_messy_property_fuzz(
    formal_env: sessionmaker[Session],
) -> None:
    rng = random.Random(9001)
    topics = [
        "深水埗點心",
        "香港精品咖啡",
        "抗老美白精華",
        "電動車充電體驗",
        "Hong Kong matcha desserts",
        "Smart home air purifier",
        "Travel luggage review",
    ]
    noise_paragraphs = [
        (
            "## Campaign Objectives\n- Drive measurable conversions & trackable promo redemptions."
            "\n- Avoid generic lifestyle fluff."
        ),
        (
            "### Deliverables\n* 1x 8–12 min YouTube integration\n"
            "* 2x IG Reels with pinned link\n* Clear Cantonese narration ✨🔥"
        ),
        (
            "### Compliance & Guardrails\n"
            "Ensure Track B firm quotes before budget sign-off; no fabricated claims."
        ),
        "備註：請優先考慮近6個月有穩定更新、高互動率之香港創作者，預算與價位需合理。",
    ]

    for idx in range(110):
        topic = rng.choice(topics)
        budget = rng.randint(5_000, 180_000)
        price = rng.randint(50, 4_500)
        plat = rng.choice(["YouTube同IG", "YouTube and Threads", "Instagram Reels", "HK Media"])
        filler_repeat = rng.randint(1, 25)
        long_notes = "\n\n".join(rng.choice(noise_paragraphs) for _ in range(filler_repeat))
        brief = (
            f"# Brief #{idx}\n"
            f"Product: {topic}\n"
            f"預算HK${budget:,}，產品定價${price}，需要{plat}。\n\n"
            f"{long_notes}"
        )[:8000]

        req = ParseBriefRequest(brief_text=brief, use_llm_polish=False)
        parsed = parse_natural_language_brief(req.brief_text, use_llm_polish=False)
        kw = parsed["keyword"]
        assert isinstance(kw, str)
        assert 1 <= len(kw) <= 45, f"Keyword > 45 chars: {kw!r}"
        assert re.search(r"[A-Za-z0-9\u4e00-\u9fff]", kw)

        # Every parsed brief MUST pass AnalyzeCampaignRequest without ValidationError (zero 422s)
        AnalyzeCampaignRequest(
            brief_text=parsed["brief_text"],
            keyword=kw,
            sector=parsed["sector"],
            goal=parsed["goal"],
            language=parsed["language"],
            platforms=parsed["mandatory_constraints"]["platforms"],
            market=parsed["mandatory_constraints"]["market"],
            full_budget_hkd=parsed["mandatory_constraints"]["budget_hkd"],
            test_budget_hkd=max(3000, parsed["mandatory_constraints"]["budget_hkd"] // 2),
            product_price_hkd=parsed["mandatory_constraints"]["product_price_hkd"],
            target_audience=parsed["preferences"]["target_audience"],
            content_format=parsed["preferences"]["content_format"],
            creator_tier=parsed["preferences"]["creator_tier"],
            recency_window=parsed["preferences"]["recency_window"],
        )

    # Also verify HTTP endpoint accepts max 8000-char messy brief with 200 OK (no 422)
    max_brief = (
        "Product: HK Specialty Matcha\n預算3萬賣$180 YouTube同IG。\n"
        + ("# Notes\n- Quality creator brief. " * 400)
    )[:8000]
    assert len(max_brief) == 8000
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login", json={"username": "planner_dining", "password": "planner123"}
        )
        assert login.status_code == 200
        res = client.post(
            "/api/harbourline/parse-brief",
            json={"brief_text": max_brief, "use_llm_polish": False},
        )
        assert res.status_code == 200
        assert 1 <= len(res.json()["keyword"]) <= 45


def test_schedule_proxy_mode_raw_preservation_and_execution_alias_resolution(
    formal_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured_proxies: list[str] = []

    def _fake_exec(db: Session, job_id: str, worker_id: str, **kwargs) -> CollectionJob:
        job = db.get(CollectionJob, job_id)
        assert job is not None
        prof = db.get(ProfileVersion, job.profile_version_id)
        assert prof is not None
        captured_proxies.append(str(prof.configuration.get("proxy_mode")))
        job.status = JobStatus.COMPLETED.value
        db.commit()
        return job

    monkeypatch.setattr("app.core.router.execute_collection_job", _fake_exec)

    with formal_env() as db:
        src, _ = _setup_source_and_profile(db, name="Schedule Proxy Source")
        custom_proxy = ProxyEndpoint(
            id="pxy-alias-test-1",
            name="proxy_alias_target",
            proxy_url="http://proxy_a:8888",
            is_enabled=True,
        )
        db.add(custom_proxy)
        db.commit()
        src_id = src.id
        proxy_id = custom_proxy.id
        proxy_name = custom_proxy.name

    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/login", json={"username": "operator", "password": "operator123"}
            ).status_code
            == 200
        )

        for raw_mode, expected_exec in [
            ("direct", "direct"),
            ("auto", "auto"),
            (proxy_id, proxy_name),
            (proxy_name, proxy_name),
        ]:
            c_res = client.post(
                "/api/core/schedules",
                json={
                    "name": f"Sched {raw_mode}",
                    "source_id": src_id,
                    "interval_minutes": 30,
                    "proxy_mode": raw_mode,
                },
            )
            assert c_res.status_code == 201
            sched_id = c_res.json()["id"]
            assert c_res.json()["proxy_mode"] == raw_mode

            with formal_env() as db:
                row = db.get(ScheduledJob, sched_id)
                assert row is not None
                assert row.proxy_mode == raw_mode

            run_res = client.post(f"/api/core/schedules/{sched_id}/run-now?run_inline=true")
            assert run_res.status_code == 200
            assert captured_proxies[-1] == expected_exec


def test_track_a_vs_track_b_strict_exclusion_in_dp_fuzz() -> None:
    rng = random.Random(314159)
    now = datetime(2026, 12, 13, 0, 0, tzinfo=UTC)

    for trial in range(60):
        rows: list[CommercialEvidence] = []
        valid_ids: set[str] = set()
        disqualified_ids: set[str] = set()

        for idx in range(24):
            ev_id = f"ev-{trial}-{idx}"
            is_valid = idx < 6 or rng.random() < 0.35
            if is_valid:
                row = CommercialEvidence(
                    id=ev_id,
                    company_id="cmp_formal",
                    creator_name=f"Firm Creator {idx}",
                    platform="YouTube",
                    deliverable="Video",
                    market="Hong Kong",
                    verified_linkage=True,
                    median_views=rng.randint(5_000, 120_000),
                    interaction_rate=round(rng.uniform(0.01, 0.08), 4),
                    hk_audience_share=round(rng.uniform(0.3, 0.95), 2),
                    quote_hkd=rng.randint(2_000, 25_000),
                    quote_type="firm",
                    valid_until=now + timedelta(days=30),
                    withdrawn_at=None,
                    source_reference=f"firm-quote-{idx}",
                )
                valid_ids.add(ev_id)
            else:
                mode = rng.choice(
                    [
                        "track_a_indicative",
                        "unverified",
                        "expired",
                        "withdrawn",
                        "zero_quote",
                        "no_views",
                    ]
                )
                row = CommercialEvidence(
                    id=ev_id,
                    company_id="cmp_formal",
                    creator_name=f"Excluded Creator {idx}",
                    platform="YouTube",
                    deliverable="Video",
                    market="Hong Kong",
                    verified_linkage=(mode != "unverified"),
                    median_views=(0 if mode == "no_views" else 80_000),
                    interaction_rate=0.05,
                    hk_audience_share=0.8,
                    quote_hkd=(0 if mode == "zero_quote" else 3_000),
                    quote_type=("indicative" if mode == "track_a_indicative" else "firm"),
                    valid_until=(
                        now - timedelta(days=1) if mode == "expired" else now + timedelta(days=14)
                    ),
                    withdrawn_at=(now - timedelta(hours=2) if mode == "withdrawn" else None),
                    source_reference=f"track-a-{idx}",
                )
                disqualified_ids.add(ev_id)
            rows.append(row)

        eligible, excluded = qualify_commercial_evidence(
            rows, market="Hong Kong", platform="YouTube", deliverable="Video", now=now
        )
        assert len(excluded) > 0, "Expected Track A / invalid rows to be excluded"
        assert all(item["reasons"] for item in excluded)
        eligible_ids = {item.evidence_id for item in eligible}
        assert eligible_ids == valid_ids
        assert eligible_ids.isdisjoint(disqualified_ids)

        budget = rng.randint(10_000, 80_000)
        plan = optimize_budget_dp(eligible, budget, max_creators=5)
        selected_ids = {s["evidence_id"] for s in plan["selected"]}
        assert selected_ids <= valid_ids
        assert selected_ids.isdisjoint(disqualified_ids)
        assert plan["total_allocated_hkd"] <= budget


def test_ssrf_private_and_loopback_rejection_property(formal_env: sessionmaker[Session]) -> None:
    blocked_urls = [
        "http://127.0.0.1:8000/api/health",
        "https://127.0.0.1/hook",
        "http://10.0.0.1/internal",
        "http://10.254.1.8:8080/metrics",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]:8000/",
        "https://[::1]/hook",
        "http://localhost:3000/api",
        "http://192.168.1.1/router",
        "http://172.16.0.5:9000/hook",
        "http://0.0.0.0:8000/",
        "http://redis:6379/",
        "http://benchmark_site/items",
        "http://service.local/api",
        "file:///etc/passwd",
        "ftp://example.com/file",
        "javascript:alert(1)",
    ]
    for url in blocked_urls:
        with pytest.raises(ValueError):
            validate_target_url(url, allow_fixture=False)

    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/login", json={"username": "operator", "password": "operator123"}
            ).status_code
            == 200
        )
        for idx, url in enumerate(blocked_urls):
            res = client.post(
                "/api/core/webhooks",
                json={"name": f"SSRF Probe {idx}", "target_url": url, "events": ["job.completed"]},
            )
            assert res.status_code == 400, (
                f"SSRF URL {url!r} was not rejected (got {res.status_code})"
            )


def test_youtube_recency_window_zero_multi_year_leaks_property() -> None:
    now = datetime(2026, 12, 13, 12, 0, tzinfo=UTC)
    rng = random.Random(2026)

    stale_samples = [
        "2 years ago",
        "3 years ago",
        "5 years ago",
        "2 年前",
        "4 年前",
        "18 months ago",
        "15 個月前",
        (now - timedelta(days=400)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        (now - timedelta(days=900)).strftime("%Y-%m-%d"),
    ]
    recent_samples = [
        "2 hours ago",
        "3 days ago",
        "2 weeks ago",
        "3 星期前",
        "5 天前",
        (now - timedelta(days=5)).strftime("%Y-%m-%dT%H:%M:%SZ"),
    ]

    for window in ("30d", "6m", "12m"):
        for stale in stale_samples:
            age = parse_published_age_days(stale, now=now)
            assert age is not None and age > 365.0
            assert is_within_recency_window(stale, window, now=now) is False, (
                f"Multi-year leak for {stale!r} under {window}"
            )
        for fresh in recent_samples:
            assert is_within_recency_window(fresh, window, now=now) is True

    # Also fuzz YouTube search HTML & RSS feed parsers directly
    for window in ("30d", "6m", "12m"):
        stale_vid = rng.choice(stale_samples[:5])
        fresh_vid = rng.choice(recent_samples[:4])
        yt_payload = {
            "contents": {
                "twoColumnSearchResultsRenderer": {
                    "primaryContents": {
                        "sectionListRenderer": {
                            "contents": [
                                {
                                    "itemSectionRenderer": {
                                        "contents": [
                                            {
                                                "videoRenderer": {
                                                    "videoId": "staleVid001",
                                                    "title": {"runs": [{"text": "Old Video"}]},
                                                    "ownerText": {
                                                        "runs": [{"text": "Old Channel"}]
                                                    },
                                                    "viewCountText": {"simpleText": "10,000 views"},
                                                    "publishedTimeText": {"simpleText": stale_vid},
                                                }
                                            },
                                            {
                                                "videoRenderer": {
                                                    "videoId": "freshVid002",
                                                    "title": {"runs": [{"text": "Fresh Video"}]},
                                                    "ownerText": {
                                                        "runs": [{"text": "Fresh Channel"}]
                                                    },
                                                    "viewCountText": {"simpleText": "12,000 views"},
                                                    "publishedTimeText": {"simpleText": fresh_vid},
                                                }
                                            },
                                        ]
                                    }
                                }
                            ]
                        }
                    }
                }
            }
        }
        raw_json = json.dumps(yt_payload)
        html = f"<html><body><script>var ytInitialData = {raw_json};</script></body></html>"
        parsed = parse_youtube_search_html(html, recency_window=window, now=now)
        parsed_urls = [p["url"] for p in parsed]
        assert not any("staleVid001" in u for u in parsed_urls)
        assert any("freshVid002" in u for u in parsed_urls)

        stale_iso = (now - timedelta(days=750)).strftime("%Y-%m-%dT%H:%M:%SZ")
        fresh_iso = (now - timedelta(days=4)).strftime("%Y-%m-%dT%H:%M:%SZ")
        rss_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <yt:videoId>rssOld01</yt:videoId>
            <title>Old RSS Video</title>
            <published>{stale_iso}</published>
          </entry>
          <entry>
            <yt:videoId>rssNew02</yt:videoId>
            <title>Fresh RSS Video</title>
            <published>{fresh_iso}</published>
          </entry>
        </feed>"""
        rss_items = parse_youtube_channel_rss_xml(rss_xml, recency_window=window, now=now)
        rss_ids = [r["video_id"] for r in rss_items]
        assert "rssOld01" not in rss_ids
        assert "rssNew02" in rss_ids


def test_qualify_commercial_evidence_naive_and_aware_now_invariant() -> None:
    """Naive or tz-aware `now` and `valid_until` combinations must never raise TypeError."""
    from app.harbourline.optimizer import qualify_commercial_evidence
    from app.models import CommercialEvidence

    naive_now = datetime(2026, 6, 1, 12, 0, 0)
    aware_now = naive_now.replace(tzinfo=UTC)

    for now_val in (naive_now, aware_now):
        for valid_until in (
            naive_now + timedelta(days=5),
            aware_now + timedelta(days=5),
            naive_now - timedelta(days=5),
            aware_now - timedelta(days=5),
        ):
            row = CommercialEvidence(
                id="ev-tz",
                company_id="harbour_dining_hk",
                creator_name="TZ Creator",
                platform="YouTube",
                deliverable="1x Video",
                market="Hong Kong",
                verified_linkage=True,
                median_views=40_000,
                interaction_rate=0.05,
                hk_audience_share=0.75,
                quote_hkd=8000,
                quote_type="firm",
                valid_until=valid_until,
                source_reference="tz:test",
            )
            eligible, excluded = qualify_commercial_evidence(
                [row],
                market="Hong Kong",
                platform="YouTube",
                deliverable="1x Video",
                now=now_val,
            )
            assert len(eligible) + len(excluded) == 1
            if valid_until.replace(tzinfo=None) > naive_now:
                assert len(eligible) == 1
            else:
                assert len(excluded) == 1
                assert "Quote expired" in excluded[0]["reasons"]
