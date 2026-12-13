"""Reproducible NFR02 & NFR03 Extraction Quality Benchmark.

Evaluates field-level Precision & Recall (target >= 95%), Duplicate URL rate
(target < 1%), quarantine detection, and capture provenance against the
controlled ``benchmark_site`` ground truth.

Usage:
    # Fast in-process CI/local mode (no Docker required)
    backend/.venv/Scripts/python.exe scripts/benchmark_nfr02_quality.py --local

    # Live Docker Compose stack mode
    backend/.venv/Scripts/python.exe scripts/benchmark_nfr02_quality.py --api-url http://127.0.0.1:8000
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
EVALUATED_FIELDS = ("title", "creator", "views", "published_at", "url", "summary")
PRECISION_TARGET = 0.95
RECALL_TARGET = 0.95
DUPLICATE_RATE_TARGET = 0.01


def _ensure_import_paths() -> None:
    for path_str in (str(REPO_ROOT), str(BACKEND_DIR)):
        if path_str not in sys.path:
            sys.path.insert(0, path_str)


def _canonical_path(raw_url: str) -> str:
    parsed = urlparse(str(raw_url).strip())
    return (parsed.path or "/").rstrip("/") or "/"


def _canonical_url(raw_url: str) -> str:
    parsed = urlparse(str(raw_url).strip())
    path = (parsed.path or "/").rstrip("/") or "/"
    query = f"?{parsed.query}" if parsed.query else ""
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}{path}{query}"
    return f"{path}{query}"


def _is_valid_fixture_item(item: dict[str, str]) -> bool:
    title = str(item.get("title", "")).strip()
    raw_views = str(item.get("views", "")).replace(",", "").strip()
    published = str(item.get("published_at", "")).strip()
    if not title or not raw_views.isdigit():
        return False
    try:
        datetime.strptime(published, "%Y-%m-%d")
    except ValueError:
        return False
    return True


def load_benchmark_ground_truth(
    expected_base_url: str = "http://benchmark_site:8090",
) -> dict[str, Any]:
    """Build canonical ground truth directly from ``benchmark_site.main.PAGES``."""
    _ensure_import_paths()
    from benchmark_site.main import PAGES

    base = expected_base_url.rstrip("/")
    valid_by_path: dict[str, dict[str, Any]] = {}
    duplicate_items: list[dict[str, Any]] = []
    malformed_items: list[dict[str, Any]] = []
    total_raw_cards = 0

    for page_num in sorted(PAGES):
        for raw_item in PAGES[page_num]:
            total_raw_cards += 1
            path = _canonical_path(raw_item["url"])
            if not _is_valid_fixture_item(raw_item):
                malformed_items.append({"page": page_num, "path": path, "raw": dict(raw_item)})
                continue
            if path in valid_by_path:
                duplicate_items.append({"page": page_num, "path": path, "raw": dict(raw_item)})
                continue
            valid_by_path[path] = {
                "title": raw_item["title"].strip(),
                "creator": raw_item["creator"].strip(),
                "views": int(raw_item["views"]),
                "published_at": raw_item["published_at"].strip(),
                "url": f"{base}{path}",
                "summary": raw_item["summary"].strip(),
            }

    return {
        "total_raw_cards": total_raw_cards,
        "valid_records": valid_by_path,
        "expected_accepted_count": len(valid_by_path),
        "expected_quarantined_count": len(malformed_items),
        "expected_duplicate_count": len(duplicate_items),
    }


def _extract_field_value(record: dict[str, Any], field: str) -> Any:
    payload = record.get("payload") or {}
    if field == "url":
        raw_val = payload.get("url") or record.get("url") or ""
        return _canonical_url(str(raw_val))
    if field == "views":
        val = payload.get("views")
        if val is None or val == "":
            return None
        try:
            return int(val)
        except (TypeError, ValueError):
            return str(val).strip()
    val = payload.get(field)
    return str(val).strip() if val is not None else None


def evaluate_extraction_quality(
    inspect_payload: dict[str, Any],
    ground_truth: dict[str, Any],
) -> dict[str, Any]:
    """Compute NFR02 Precision/Recall and NFR03 Duplicate URL rate from job inspect data."""
    job = inspect_payload["job"]
    records: list[dict[str, Any]] = inspect_payload.get("records", [])
    quarantined: list[dict[str, Any]] = inspect_payload.get("quarantined", [])
    evidences: list[dict[str, Any]] = inspect_payload.get("evidences", [])
    expected_by_path: dict[str, dict[str, Any]] = ground_truth["valid_records"]

    evidence_by_id = {ev["id"]: ev for ev in evidences}
    provenance_failures = 0
    for rec in records:
        ev_id = rec.get("raw_evidence_id")
        ev = evidence_by_id.get(ev_id or "")
        if (
            rec.get("job_id") != job["id"]
            or rec.get("config_hash") != job["config_hash"]
            or ev is None
            or len(str(ev.get("content_hash", ""))) != 64
        ):
            provenance_failures += 1

    seen_accepted_urls: set[str] = set()
    duplicate_accepted_urls = 0
    matched_by_path: dict[str, dict[str, Any]] = {}
    unexpected_records: list[dict[str, Any]] = []

    for rec in records:
        raw_rec_url = str(rec.get("url") or (rec.get("payload") or {}).get("url") or "")
        full_url = _canonical_url(raw_rec_url)
        if full_url in seen_accepted_urls:
            duplicate_accepted_urls += 1
        else:
            seen_accepted_urls.add(full_url)

        path = _canonical_path(full_url)
        if path in expected_by_path and path not in matched_by_path:
            matched_by_path[path] = rec
        else:
            unexpected_records.append(rec)

    per_field: dict[str, dict[str, Any]] = {
        field: {"tp": 0, "fp": 0, "fn": 0, "expected": len(expected_by_path)}
        for field in EVALUATED_FIELDS
    }

    for path, gt in expected_by_path.items():
        rec = matched_by_path.get(path)
        if rec is None:
            for field in EVALUATED_FIELDS:
                per_field[field]["fn"] += 1
            continue
        for field in EVALUATED_FIELDS:
            expected_val = _canonical_url(gt[field]) if field == "url" else gt[field]
            actual_val = _extract_field_value(rec, field)
            if actual_val == expected_val:
                per_field[field]["tp"] += 1
            else:
                per_field[field]["fn"] += 1
                if actual_val not in (None, ""):
                    per_field[field]["fp"] += 1

    for extra_rec in unexpected_records:
        for field in EVALUATED_FIELDS:
            if _extract_field_value(extra_rec, field) not in (None, ""):
                per_field[field]["fp"] += 1

    total_tp = sum(stats["tp"] for stats in per_field.values())
    total_fp = sum(stats["fp"] for stats in per_field.values())
    total_fn = sum(stats["fn"] for stats in per_field.values())

    for stats in per_field.values():
        denom_p = stats["tp"] + stats["fp"]
        denom_r = stats["tp"] + stats["fn"]
        stats["precision"] = round(stats["tp"] / denom_p, 6) if denom_p > 0 else 0.0
        stats["recall"] = round(stats["tp"] / denom_r, 6) if denom_r > 0 else 0.0

    precision = round(total_tp / (total_tp + total_fp), 6) if (total_tp + total_fp) > 0 else 0.0
    recall = round(total_tp / (total_tp + total_fn), 6) if (total_tp + total_fn) > 0 else 0.0
    f1 = (
        round(2 * precision * recall / (precision + recall), 6)
        if (precision + recall) > 0
        else 0.0
    )

    total_accepted = len(records)
    duplicate_url_rate = (
        round(duplicate_accepted_urls / total_accepted, 6) if total_accepted > 0 else 0.0
    )
    quarantined_count = len(quarantined)
    provenance_complete = provenance_failures == 0 and len(records) > 0

    passed = (
        precision >= PRECISION_TARGET
        and recall >= RECALL_TARGET
        and duplicate_url_rate < DUPLICATE_RATE_TARGET
        and quarantined_count == ground_truth["expected_quarantined_count"]
        and int(job.get("duplicate_count", 0)) >= ground_truth["expected_duplicate_count"]
        and total_accepted == ground_truth["expected_accepted_count"]
        and provenance_complete
    )

    return {
        "job_id": job["id"],
        "job_status": job["status"],
        "pages_fetched": job["pages_fetched"],
        "ground_truth_counts": {
            "total_raw_cards": ground_truth["total_raw_cards"],
            "expected_accepted": ground_truth["expected_accepted_count"],
            "expected_quarantined": ground_truth["expected_quarantined_count"],
            "expected_duplicate_suppressed": ground_truth["expected_duplicate_count"],
            "evaluated_fields_total": len(expected_by_path) * len(EVALUATED_FIELDS),
        },
        "observed_counts": {
            "accepted": total_accepted,
            "unique_accepted_urls": len(seen_accepted_urls),
            "duplicate_accepted_urls": duplicate_accepted_urls,
            "quarantined": quarantined_count,
            "duplicate_suppressed_by_pipeline": int(job.get("duplicate_count", 0)),
            "raw_evidences": len(evidences),
            "provenance_failures": provenance_failures,
        },
        "metrics": {
            "tp": total_tp,
            "fp": total_fp,
            "fn": total_fn,
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "precision_pct": round(precision * 100.0, 2),
            "recall_pct": round(recall * 100.0, 2),
            "duplicate_url_rate": duplicate_url_rate,
            "duplicate_url_rate_pct": round(duplicate_url_rate * 100.0, 4),
            "provenance_complete": provenance_complete,
        },
        "per_field": per_field,
        "targets": {
            "min_precision": PRECISION_TARGET,
            "min_recall": RECALL_TARGET,
            "max_duplicate_url_rate": DUPLICATE_RATE_TARGET,
        },
        "passed": passed,
    }


def _run_local_benchmark(
    *,
    username: str,
    password: str,
) -> tuple[dict[str, Any], float]:
    _ensure_import_paths()
    from app.config import settings
    from app.core.scraper import execute_collection_job
    from app.db import Base, build_engine, get_db
    from app.main import app as backend_app
    from app.models import CollectionJob, JobStatus, ProfileVersion, Source
    from app.seed import seed_demo_data
    from fastapi.testclient import TestClient
    from sqlalchemy import select
    from sqlalchemy.orm import sessionmaker

    from benchmark_site.main import app as benchmark_app

    class _BenchmarkAsgiTransport(httpx.BaseTransport):
        def __init__(self, target_app: Any) -> None:
            self._client = TestClient(target_app)

        def handle_request(self, request: httpx.Request) -> httpx.Response:
            raw_path = request.url.raw_path.decode("ascii")
            res = self._client.request(
                request.method,
                raw_path,
                headers=dict(request.headers),
                content=request.content,
            )
            return httpx.Response(
                status_code=res.status_code,
                headers=dict(res.headers),
                content=res.content,
                request=request,
            )

        def close(self) -> None:
            self._client.close()

    with tempfile.TemporaryDirectory(prefix="nfr02_local_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        prev_capture_dir = settings.capture_dir
        settings.capture_dir = str(tmp_path / "captures")
        engine = build_engine(f"sqlite:///{tmp_path / 'nfr02.db'}")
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
                source = db.scalar(select(Source).where(Source.is_fixture.is_(True)))
                if source is None:
                    raise RuntimeError("Seeded benchmark fixture source not found")
                profile = db.scalar(
                    select(ProfileVersion).where(
                        ProfileVersion.source_id == source.id,
                        ProfileVersion.is_active.is_(True),
                    )
                )
                if profile is None:
                    raise RuntimeError("Seeded benchmark profile version not found")
                job = CollectionJob(
                    source_id=source.id,
                    profile_version_id=profile.id,
                    config_hash=profile.config_hash,
                    status=JobStatus.QUEUED.value,
                )
                db.add(job)
                db.commit()
                job_id = job.id

            started = time.perf_counter()
            with (
                session_factory() as worker_db,
                _BenchmarkAsgiTransport(benchmark_app) as transport,
                httpx.Client(transport=transport) as benchmark_http,
            ):
                execute_collection_job(
                    worker_db,
                    job_id,
                    worker_id="nfr02-local-worker",
                    http_client=benchmark_http,
                )
            elapsed_ms = (time.perf_counter() - started) * 1000.0

            with TestClient(backend_app) as client:
                login = client.post(
                    "/api/auth/login",
                    json={"username": username, "password": password},
                )
                login.raise_for_status()
                headers = {"Authorization": f"Bearer {login.json()['token']}"}
                inspect_res = client.get(f"/api/core/jobs/{job_id}/inspect", headers=headers)
                inspect_res.raise_for_status()
                return inspect_res.json(), elapsed_ms
        finally:
            if previous_override is None:
                backend_app.dependency_overrides.pop(get_db, None)
            else:
                backend_app.dependency_overrides[get_db] = previous_override
            settings.capture_dir = prev_capture_dir
            engine.dispose()


def _run_live_benchmark(
    *,
    api_url: str,
    username: str,
    password: str,
    run_inline: bool,
    timeout_sec: float,
) -> tuple[dict[str, Any], float]:
    terminal = {"completed", "partial", "failed", "cancelled"}
    with httpx.Client(base_url=api_url.rstrip("/"), timeout=30.0) as client:
        login = client.post("/api/auth/login", json={"username": username, "password": password})
        login.raise_for_status()
        headers = {"Authorization": f"Bearer {login.json()['token']}"}

        sources = client.get("/api/core/sources", headers=headers)
        sources.raise_for_status()
        fixture = next(
            (
                s
                for s in sources.json()
                if s.get("is_fixture") and "benchmark_site" in s["base_url"]
            ),
            None,
        )
        if fixture is None:
            raise RuntimeError("No benchmark_site fixture source found in /api/core/sources")

        started = time.perf_counter()
        create_res = client.post(
            "/api/core/jobs",
            headers=headers,
            json={"source_id": fixture["id"], "run_inline": run_inline},
        )
        create_res.raise_for_status()
        job_id = create_res.json()["id"]

        deadline = started + timeout_sec
        while True:
            inspect_res = client.get(f"/api/core/jobs/{job_id}/inspect", headers=headers)
            inspect_res.raise_for_status()
            payload = inspect_res.json()
            if payload["job"]["status"] in terminal:
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                return payload, elapsed_ms
            if time.perf_counter() >= deadline:
                raise TimeoutError(
                    f"Collection job {job_id} did not finish within {timeout_sec:.1f}s"
                )
            time.sleep(0.15)


def run_nfr02_benchmark(
    *,
    local: bool = False,
    api_url: str = "http://127.0.0.1:8000",
    expected_base_url: str = "http://benchmark_site:8090",
    username: str = "operator",
    password: str = "operator123",
    run_inline: bool = False,
    timeout_sec: float = 30.0,
) -> dict[str, Any]:
    """Execute the NFR02 & NFR03 extraction quality benchmark and return structured JSON."""
    ground_truth = load_benchmark_ground_truth(expected_base_url=expected_base_url)
    if local:
        inspect_payload, elapsed_ms = _run_local_benchmark(username=username, password=password)
        mode = "local-inprocess"
        target_desc = "benchmark_site.main.app (ASGI) + SQLite temp DB"
    else:
        inspect_payload, elapsed_ms = _run_live_benchmark(
            api_url=api_url,
            username=username,
            password=password,
            run_inline=run_inline,
            timeout_sec=timeout_sec,
        )
        mode = "live-http"
        target_desc = f"{api_url.rstrip('/')} -> {expected_base_url}"

    evaluation = evaluate_extraction_quality(inspect_payload, ground_truth)
    return {
        "benchmark": "NFR02 & NFR03 Extraction Quality & Deduplication",
        "measured_at": datetime.now(UTC).isoformat(),
        "mode": mode,
        "target": target_desc,
        "elapsed_ms": round(elapsed_ms, 2),
        "methodology": (
            "Runs a full 3-page Collection Core job against the controlled benchmark_site "
            "fixture (8 total HTML post cards: 6 valid unique items x 6 fields = 36 ground-truth "
            "field values, 1 intentional malformed item expected in quarantine, and 1 intentional "
            "duplicate URL expected to be suppressed). Compares every AcceptedRecord field "
            "(title, creator, views, published_at, url, summary) retrieved via "
            "GET /api/core/jobs/{job_id}/inspect against benchmark_site.main.PAGES."
        ),
        **evaluation,
    }


def format_markdown_report(report: dict[str, Any]) -> str:
    """Format a concise Markdown summary with exact measurement methodology."""
    m = report["metrics"]
    obs = report["observed_counts"]
    gt = report["ground_truth_counts"]
    status_badge = "PASS" if report["passed"] else "FAIL"
    prec_status = "PASS" if m["precision"] >= PRECISION_TARGET else "FAIL"
    rec_status = "PASS" if m["recall"] >= RECALL_TARGET else "FAIL"
    dup_status = "PASS" if m["duplicate_url_rate"] < DUPLICATE_RATE_TARGET else "FAIL"
    quar_status = "PASS" if obs["quarantined"] == gt["expected_quarantined"] else "FAIL"
    dedup_ok = obs["duplicate_suppressed_by_pipeline"] >= gt["expected_duplicate_suppressed"]
    dedup_status = "PASS" if dedup_ok else "FAIL"
    prov_ok_count = obs["accepted"] - obs["provenance_failures"]
    prov_status = "PASS" if m["provenance_complete"] else "FAIL"

    lines = [
        f"### {report['benchmark']} — {status_badge}",
        "",
        f"- **Mode:** `{report['mode']}` (`{report['target']}`)",
        f"- **Job ID / Status:** `{report['job_id']}` (`{report['job_status']}`, "
        f"{report['pages_fetched']} pages in {report['elapsed_ms']:.2f} ms)",
        f"- **Methodology:** {report['methodology']}",
        "",
        "| Metric | Measured | Target | Status |",
        "| :--- | ---: | ---: | :---: |",
        f"| Field-Level Precision (NFR02) | {m['precision_pct']:.2f}% "
        f"({m['tp']}/{m['tp'] + m['fp']}) | >= 95.00% | {prec_status} |",
        f"| Field-Level Recall (NFR02) | {m['recall_pct']:.2f}% "
        f"({m['tp']}/{m['tp'] + m['fn']}) | >= 95.00% | {rec_status} |",
        f"| Duplicate URL Rate (NFR03) | {m['duplicate_url_rate_pct']:.4f}% "
        f"({obs['duplicate_accepted_urls']}/{obs['accepted']}) | < 1.0000% | {dup_status} |",
        f"| Quarantine Detection | {obs['quarantined']}/{gt['expected_quarantined']} "
        f"| {gt['expected_quarantined']}/{gt['expected_quarantined']} | {quar_status} |",
        f"| Pipeline URL Dedup Suppressed | {obs['duplicate_suppressed_by_pipeline']} "
        f"| >= {gt['expected_duplicate_suppressed']} | {dedup_status} |",
        f"| Capture Provenance Links | {prov_ok_count}/{obs['accepted']} "
        f"| 100% | {prov_status} |",
        "",
        "| Field | TP | FP | FN | Precision | Recall |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for field in EVALUATED_FIELDS:
        fs = report["per_field"][field]
        lines.append(
            f"| `{field}` | {fs['tp']} | {fs['fp']} | {fs['fn']} | "
            f"{fs['precision'] * 100:.2f}% | {fs['recall'] * 100:.2f}% |"
        )
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="NFR02 & NFR03 Extraction Quality Benchmark")
    parser.add_argument("--local", action="store_true", help="Run in-process against ASGI fixture")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000", help="Backend API base URL")
    parser.add_argument(
        "--expected-base-url",
        default="http://benchmark_site:8090",
        help="Expected canonical base URL for benchmark_site items",
    )
    parser.add_argument("--username", default="operator")
    parser.add_argument("--password", default="operator123")
    parser.add_argument("--run-inline", action="store_true", help="Execute live job inline in API")
    parser.add_argument("--timeout-sec", type=float, default=30.0)
    parser.add_argument("--format", choices=["both", "json", "markdown"], default="both")
    parser.add_argument("--json-out", type=Path, default=None)
    parser.add_argument("--md-out", type=Path, default=None)
    args = parser.parse_args()

    report = run_nfr02_benchmark(
        local=args.local,
        api_url=args.api_url,
        expected_base_url=args.expected_base_url,
        username=args.username,
        password=args.password,
        run_inline=args.run_inline,
        timeout_sec=args.timeout_sec,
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
