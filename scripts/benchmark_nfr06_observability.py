"""Reproducible NFR06 Observability Latency Benchmark.

Measures end-to-end latency from a committed database state change
(``CollectionJob`` + ``ExecutionEvent`` commit) to API-visible observation via
``GET /api/core/jobs/{job_id}/inspect`` (target <= 3.0 s / 3000 ms).

Usage:
    # Fast in-process TestClient + SQLite mode (no Docker required)
    backend/.venv/Scripts/python.exe scripts/benchmark_nfr06_observability.py --local

    # Live Docker Compose stack mode (PostgreSQL + FastAPI)
    backend/.venv/Scripts/python.exe scripts/benchmark_nfr06_observability.py --api-url http://127.0.0.1:8000
"""

from __future__ import annotations

import argparse
import json
import math
import os
import statistics
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
DEFAULT_TARGET_MS = 3000.0
DEFAULT_LIVE_DB_URL = "postgresql+psycopg://platform:platform_dev_pass@127.0.0.1:5432/platform"


def _ensure_import_paths() -> None:
    for path_str in (str(REPO_ROOT), str(BACKEND_DIR)):
        if path_str not in sys.path:
            sys.path.insert(0, path_str)


def compute_percentile(sorted_vals: list[float], pct: float) -> float:
    """Linearly interpolated percentile on pre-sorted values."""
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    rank = (pct / 100.0) * (len(sorted_vals) - 1)
    low = int(math.floor(rank))
    high = int(math.ceil(rank))
    if low == high:
        return sorted_vals[low]
    weight = rank - low
    return sorted_vals[low] * (1.0 - weight) + sorted_vals[high] * weight


def summarize_latencies(
    latencies_ms: list[float],
    poll_attempts: list[int],
    *,
    target_ms: float = DEFAULT_TARGET_MS,
) -> dict[str, Any]:
    """Compute min, median, p95, max, mean, and pass/fail against target_ms."""
    if not latencies_ms:
        raise ValueError("At least one trial latency measurement is required")
    ordered = sorted(latencies_ms)
    max_ms = max(ordered)
    p95_ms = compute_percentile(ordered, 95.0)
    return {
        "trials": len(ordered),
        "target_ms": target_ms,
        "min_ms": round(ordered[0], 3),
        "median_ms": round(statistics.median(ordered), 3),
        "p95_ms": round(p95_ms, 3),
        "max_ms": round(max_ms, 3),
        "mean_ms": round(statistics.fmean(ordered), 3),
        "poll_attempts": {
            "min": min(poll_attempts),
            "median": statistics.median(poll_attempts),
            "max": max(poll_attempts),
        },
        "passed": max_ms <= target_ms,
    }


def _measure_trials(
    *,
    session_factory: Any,
    api_get: Any,
    trials: int,
    poll_interval_ms: float,
    timeout_per_trial_sec: float,
) -> tuple[list[float], list[int]]:
    from sqlalchemy import select

    from app.models import CollectionJob, ExecutionEvent, JobStatus, ProfileVersion, Source, utcnow

    latencies_ms: list[float] = []
    poll_counts: list[int] = []
    created_probe_job_ids: list[str] = []

    def _create_probe_job() -> str:
        with session_factory() as db:
            source = db.scalar(select(Source).where(Source.is_fixture.is_(True)))
            if source is None:
                source = db.scalar(select(Source))
            if source is None:
                raise RuntimeError("No Source row found in database for observability probe")
            profile = db.scalar(
                select(ProfileVersion).where(
                    ProfileVersion.source_id == source.id,
                    ProfileVersion.is_active.is_(True),
                )
            )
            if profile is None:
                raise RuntimeError(f"No active ProfileVersion found for source {source.id}")
            probe = CollectionJob(
                source_id=source.id,
                profile_version_id=profile.id,
                config_hash=profile.config_hash,
                status=JobStatus.PAUSED.value,
                worker_instance_id="nfr06-benchmark-probe",
            )
            db.add(probe)
            db.commit()
            created_probe_job_ids.append(probe.id)
            return probe.id

    try:
        current_job_id = _create_probe_job()
        events_on_job = 0
        for trial_idx in range(1, trials + 1):
            # Keep event list well below /inspect's 100-event cap
            if events_on_job >= 80:
                current_job_id = _create_probe_job()
                events_on_job = 0

            marker = f"nfr06-{trial_idx}-{uuid4().hex[:10]}"
            with session_factory() as writer:
                job = writer.get(CollectionJob, current_job_id)
                if job is None:
                    raise RuntimeError(f"Probe job {current_job_id} vanished unexpectedly")
                job.accepted_count = trial_idx
                job.updated_at = utcnow()
                writer.add(
                    ExecutionEvent(
                        job_id=current_job_id,
                        stage="parsing",
                        level="info",
                        message=f"NFR06 probe trial {trial_idx} ({marker})",
                        details={"probe_marker": marker, "trial": trial_idx},
                        occurred_at=utcnow(),
                    )
                )
                writer.commit()
                t_commit = time.perf_counter()

            events_on_job += 1
            attempts = 0
            deadline = t_commit + timeout_per_trial_sec
            while True:
                attempts += 1
                payload = api_get(f"/api/core/jobs/{current_job_id}/inspect")
                job_view = payload.get("job") or {}
                events_view = payload.get("events") or []
                marker_visible = any(
                    (ev.get("details") or {}).get("probe_marker") == marker for ev in events_view
                )
                if job_view.get("accepted_count") == trial_idx and marker_visible:
                    t_visible = time.perf_counter()
                    latencies_ms.append((t_visible - t_commit) * 1000.0)
                    poll_counts.append(attempts)
                    break
                if time.perf_counter() >= deadline:
                    raise TimeoutError(
                        f"Committed marker {marker} not visible in API within "
                        f"{timeout_per_trial_sec:.1f}s"
                    )
                if poll_interval_ms > 0:
                    time.sleep(poll_interval_ms / 1000.0)
    finally:
        if created_probe_job_ids:
            with session_factory() as cleanup_db:
                for job_id in created_probe_job_ids:
                    row = cleanup_db.get(CollectionJob, job_id)
                    if row is not None:
                        cleanup_db.delete(row)
                cleanup_db.commit()

    return latencies_ms, poll_counts


def _run_local_observability(
    *,
    trials: int,
    poll_interval_ms: float,
    timeout_per_trial_sec: float,
    username: str,
    password: str,
) -> tuple[list[float], list[int]]:
    _ensure_import_paths()
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import sessionmaker

    from app.db import Base, build_engine, get_db
    from app.main import app as backend_app
    from app.seed import seed_demo_data

    with tempfile.TemporaryDirectory(prefix="nfr06_local_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        engine = build_engine(f"sqlite:///{tmp_path / 'nfr06.db'}")
        Base.metadata.create_all(bind=engine)
        session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
        previous_override = backend_app.dependency_overrides.get(get_db)

        def override_get_db():
            db = session_factory()
            try:
                yield db
            finally:
                db.close()

        backend_app.dependency_overrides[get_db] = override_get_db
        try:
            with session_factory() as db:
                seed_demo_data(db)

            with TestClient(backend_app) as client:
                login = client.post(
                    "/api/auth/login",
                    json={"username": username, "password": password},
                )
                login.raise_for_status()
                headers = {"Authorization": f"Bearer {login.json()['token']}"}

                def api_get(path: str) -> dict[str, Any]:
                    res = client.get(path, headers=headers)
                    res.raise_for_status()
                    return res.json()

                return _measure_trials(
                    session_factory=session_factory,
                    api_get=api_get,
                    trials=trials,
                    poll_interval_ms=poll_interval_ms,
                    timeout_per_trial_sec=timeout_per_trial_sec,
                )
        finally:
            if previous_override is None:
                backend_app.dependency_overrides.pop(get_db, None)
            else:
                backend_app.dependency_overrides[get_db] = previous_override
            engine.dispose()


def _run_live_observability(
    *,
    api_url: str,
    database_url: str,
    trials: int,
    poll_interval_ms: float,
    timeout_per_trial_sec: float,
    username: str,
    password: str,
) -> tuple[list[float], list[int]]:
    _ensure_import_paths()
    from sqlalchemy.orm import sessionmaker

    from app.db import build_engine

    engine = build_engine(database_url)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    try:
        with httpx.Client(base_url=api_url.rstrip("/"), timeout=15.0) as client:
            login = client.post(
                "/api/auth/login",
                json={"username": username, "password": password},
            )
            login.raise_for_status()
            headers = {"Authorization": f"Bearer {login.json()['token']}"}

            def api_get(path: str) -> dict[str, Any]:
                res = client.get(path, headers=headers)
                res.raise_for_status()
                return res.json()

            return _measure_trials(
                session_factory=session_factory,
                api_get=api_get,
                trials=trials,
                poll_interval_ms=poll_interval_ms,
                timeout_per_trial_sec=timeout_per_trial_sec,
            )
    finally:
        engine.dispose()


def run_nfr06_benchmark(
    *,
    local: bool = False,
    api_url: str = "http://127.0.0.1:8000",
    database_url: str | None = None,
    trials: int = 20,
    poll_interval_ms: float = 5.0,
    timeout_per_trial_sec: float = 5.0,
    target_ms: float = DEFAULT_TARGET_MS,
    username: str = "operator",
    password: str = "operator123",
) -> dict[str, Any]:
    """Run NFR06 DB-commit-to-API-visibility latency benchmark and return JSON report."""
    if trials < 1:
        raise ValueError("trials must be >= 1")

    resolved_db_url = database_url or os.getenv("DATABASE_URL") or DEFAULT_LIVE_DB_URL
    if local:
        latencies_ms, poll_counts = _run_local_observability(
            trials=trials,
            poll_interval_ms=poll_interval_ms,
            timeout_per_trial_sec=timeout_per_trial_sec,
            username=username,
            password=password,
        )
        mode = "local-testclient"
        target_desc = "FastAPI TestClient + SQLite temp DB"
    else:
        latencies_ms, poll_counts = _run_live_observability(
            api_url=api_url,
            database_url=resolved_db_url,
            trials=trials,
            poll_interval_ms=poll_interval_ms,
            timeout_per_trial_sec=timeout_per_trial_sec,
            username=username,
            password=password,
        )
        mode = "live-http"
        target_desc = f"{api_url.rstrip('/')} + DB"

    summary = summarize_latencies(latencies_ms, poll_counts, target_ms=target_ms)
    return {
        "benchmark": "NFR06 Observability State Propagation Latency",
        "measured_at": datetime.now(UTC).isoformat(),
        "mode": mode,
        "target": target_desc,
        "poll_interval_ms": poll_interval_ms,
        "methodology": (
            f"Across {trials} sequential trials, an independent writer DB session commits a "
            "CollectionJob.accepted_count increment plus a uniquely tagged ExecutionEvent row. "
            "Immediately upon commit() return (t_commit), the benchmark polls "
            "GET /api/core/jobs/{job_id}/inspect until both the updated counter and marker event "
            "appear in the HTTP JSON response (t_visible). Latency = (t_visible - t_commit) * 1000 "
            "ms; p95 uses linear interpolation over sorted trial latencies."
        ),
        "samples_ms": [round(val, 3) for val in latencies_ms],
        **summary,
    }


def format_markdown_report(report: dict[str, Any]) -> str:
    """Format a concise Markdown summary for the NFR06 latency benchmark."""
    status_badge = "PASS" if report["passed"] else "FAIL"
    med_status = "PASS" if report["median_ms"] <= report["target_ms"] else "FAIL"
    p95_status = "PASS" if report["p95_ms"] <= report["target_ms"] else "FAIL"
    max_status = "PASS" if report["passed"] else "FAIL"
    lines = [
        f"### {report['benchmark']} — {status_badge}",
        "",
        f"- **Mode:** `{report['mode']}` (`{report['target']}`)",
        f"- **Trials:** `{report['trials']}` (poll interval `{report['poll_interval_ms']} ms`)",
        f"- **Methodology:** {report['methodology']}",
        "",
        "| Metric | Measured | Target | Status |",
        "| :--- | ---: | ---: | :---: |",
        f"| Min Latency | {report['min_ms']:.3f} ms | <= {report['target_ms']:.1f} ms | PASS |",
        f"| Median (p50) Latency | {report['median_ms']:.3f} ms "
        f"| <= {report['target_ms']:.1f} ms | {med_status} |",
        f"| p95 Latency | {report['p95_ms']:.3f} ms "
        f"| <= {report['target_ms']:.1f} ms | {p95_status} |",
        f"| Max Latency | {report['max_ms']:.3f} ms "
        f"| <= {report['target_ms']:.1f} ms | {max_status} |",
        f"| Mean Latency | {report['mean_ms']:.3f} ms | — | — |",
        f"| Poll Attempts (min/med/max) | "
        f"{report['poll_attempts']['min']}/{report['poll_attempts']['median']}/"
        f"{report['poll_attempts']['max']} | — | — |",
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="NFR06 Observability Latency Benchmark")
    parser.add_argument("--local", action="store_true", help="Run in-process via TestClient")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000", help="Backend API base URL")
    parser.add_argument("--database-url", default=None, help="SQLAlchemy DB URL for live mode")
    parser.add_argument("--trials", type=int, default=20, help="Number of commit->API trials")
    parser.add_argument("--poll-interval-ms", type=float, default=5.0)
    parser.add_argument("--timeout-per-trial-sec", type=float, default=5.0)
    parser.add_argument("--target-ms", type=float, default=DEFAULT_TARGET_MS)
    parser.add_argument("--username", default="operator")
    parser.add_argument("--password", default="operator123")
    parser.add_argument("--format", choices=["both", "json", "markdown"], default="both")
    parser.add_argument("--json-out", type=Path, default=None)
    parser.add_argument("--md-out", type=Path, default=None)
    args = parser.parse_args()

    report = run_nfr06_benchmark(
        local=args.local,
        api_url=args.api_url,
        database_url=args.database_url,
        trials=args.trials,
        poll_interval_ms=args.poll_interval_ms,
        timeout_per_trial_sec=args.timeout_per_trial_sec,
        target_ms=args.target_ms,
        username=args.username,
        password=args.password,
    )
    md_text = format_markdown_report(report)
    json_text = json.dumps(report, ensure_ascii=False, indent=2)

    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json_text + "\n", encoding="utf-8")
    if args.md_out is not None:
        args.md_out.parent.mkdir(parents=True, exist_ok=True)
        args.md_out.write_text(md_text + "\n", encoding="utf-8")

    if args.format == "json":
        print(json_text)
    elif args.format == "markdown":
        print(md_text)
    else:
        print(md_text)
        print("\n```json")
        print(json_text)
        print("```")

    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
