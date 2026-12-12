import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_script_module(script_name: str) -> Any:
    script_path = REPO_ROOT / "scripts" / script_name
    module_name = f"scripts_{script_path.stem}"
    spec = importlib.util.spec_from_file_location(module_name, script_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module


def test_dockerfile_and_compose_support_fr06_playwright_chromium() -> None:
    dockerfile_text = (REPO_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    compose_text = (REPO_ROOT / "compose.yaml").read_text(encoding="utf-8")
    benchmark_site_text = (REPO_ROOT / "benchmark_site" / "main.py").read_text(encoding="utf-8")

    assert '".[dev,browser]"' in dockerfile_text
    assert "playwright install --with-deps chromium" in dockerfile_text
    assert "PLAYWRIGHT_BROWSERS_PATH=" in dockerfile_text

    # Apt lists and caches must be removed in the same RUN layer as playwright install --with-deps
    playwright_run_match = re.search(
        r"RUN\b[\s\S]*?playwright install --with-deps chromium[\s\S]*?(?=\n[A-Z]+ |\Z)",
        dockerfile_text,
    )
    assert playwright_run_match is not None
    run_layer = playwright_run_match.group(0)
    assert "libatomic1" in run_layer
    assert "/var/lib/apt/lists/*" in run_layer

    assert "benchmark_site:" in compose_text
    assert '"8090:8090"' in compose_text
    assert 'context: ./backend' in compose_text
    assert "/creators-js" in benchmark_site_text
    assert 'data-rendered' in benchmark_site_text


def test_nfr02_and_nfr03_quality_benchmark_local_and_evaluator_guards(tmp_path: Path) -> None:
    mod = _load_script_module("benchmark_nfr02_quality.py")

    report = mod.run_nfr02_benchmark(local=True)
    assert report["passed"] is True
    assert report["mode"] == "local-inprocess"
    assert report["metrics"]["precision"] >= 0.95
    assert report["metrics"]["recall"] >= 0.95
    assert report["metrics"]["duplicate_url_rate"] < 0.01
    assert report["metrics"]["provenance_complete"] is True
    assert report["observed_counts"]["accepted"] == 6
    assert report["observed_counts"]["quarantined"] == 1
    assert report["observed_counts"]["duplicate_suppressed_by_pipeline"] == 1
    assert set(report["per_field"].keys()) == set(mod.EVALUATED_FIELDS)

    markdown = mod.format_markdown_report(report)
    assert "Field-Level Precision (NFR02)" in markdown
    assert "Duplicate URL Rate (NFR03)" in markdown
    assert "PASS" in markdown

    # Negative check: corrupting one field and adding a duplicate URL must fail the evaluator
    gt = mod.load_benchmark_ground_truth()
    corrupted_inspect = {
        "job": {
            "id": "job-corrupt",
            "config_hash": "cfg-123",
            "status": "partial",
            "pages_fetched": 3,
            "duplicate_count": 1,
        },
        "evidences": [{"id": "ev-1", "content_hash": "a" * 64}],
        "quarantined": [{"id": "q-1"}],
        "records": [
            {
                "id": f"rec-{idx}",
                "job_id": "job-corrupt",
                "raw_evidence_id": "ev-1",
                "config_hash": "cfg-123",
                "url": item["url"],
                "payload": {
                    **item,
                    "title": "WRONG" if idx == 0 else item["title"],
                },
            }
            for idx, item in enumerate(gt["valid_records"].values())
        ],
    }
    corrupted_inspect["records"].append(dict(corrupted_inspect["records"][0]))
    bad_eval = mod.evaluate_extraction_quality(corrupted_inspect, gt)
    assert bad_eval["passed"] is False
    assert bad_eval["metrics"]["duplicate_url_rate"] > 0.01
    assert bad_eval["metrics"]["recall"] < 1.0

    # CLI end-to-end check
    json_out = tmp_path / "nfr02.json"
    md_out = tmp_path / "nfr02.md"
    proc = subprocess.run(
        [
            sys.executable,
            str(REPO_ROOT / "scripts" / "benchmark_nfr02_quality.py"),
            "--local",
            "--format",
            "json",
            "--json-out",
            str(json_out),
            "--md-out",
            str(md_out),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    cli_data = json.loads(proc.stdout)
    assert cli_data["passed"] is True
    assert json_out.is_file()
    assert md_out.is_file()


def test_nfr06_observability_latency_benchmark_local_and_stats(tmp_path: Path) -> None:
    mod = _load_script_module("benchmark_nfr06_observability.py")

    report = mod.run_nfr06_benchmark(local=True, trials=10, poll_interval_ms=0.0)
    assert report["passed"] is True
    assert report["mode"] == "local-testclient"
    assert report["trials"] == 10
    assert report["target_ms"] == 3000.0
    assert 0.0 < report["min_ms"] <= report["median_ms"] <= report["p95_ms"] <= report["max_ms"]
    assert report["max_ms"] <= 3000.0
    assert report["poll_attempts"]["min"] >= 1
    assert len(report["samples_ms"]) == 10

    markdown = mod.format_markdown_report(report)
    assert "NFR06 Observability State Propagation Latency" in markdown
    assert "p95 Latency" in markdown
    assert "PASS" in markdown

    # Summary helper boundary check: exceeding 3000ms must fail
    failing = mod.summarize_latencies([10.0, 25.0, 3100.0], [1, 1, 2], target_ms=3000.0)
    assert failing["passed"] is False
    assert failing["max_ms"] == 3100.0
    assert failing["median_ms"] == 25.0

    # CLI end-to-end check
    json_out = tmp_path / "nfr06.json"
    md_out = tmp_path / "nfr06.md"
    proc = subprocess.run(
        [
            sys.executable,
            str(REPO_ROOT / "scripts" / "benchmark_nfr06_observability.py"),
            "--local",
            "--trials",
            "5",
            "--poll-interval-ms",
            "0",
            "--format",
            "json",
            "--json-out",
            str(json_out),
            "--md-out",
            str(md_out),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    cli_data = json.loads(proc.stdout)
    assert cli_data["passed"] is True
    assert cli_data["trials"] == 5
    assert json_out.is_file()
    assert md_out.is_file()
