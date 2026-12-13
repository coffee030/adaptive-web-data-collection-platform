"""Repeatable NFR01 worker scaling benchmark (1, 2, and 4 Celery workers).

Usage:
    backend/.venv/Scripts/python.exe scripts/benchmark_scaling.py --jobs 12
"""

import argparse
import subprocess
import time

import httpx

API_URL = "http://127.0.0.1:8000"


def scale_workers(replicas: int) -> None:
    subprocess.run(
        ["docker", "compose", "up", "-d", "--scale", f"worker={replicas}", "--no-recreate"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    time.sleep(4)


def run_batch(
    client: httpx.Client,
    headers: dict[str, str],
    source_id: str,
    job_count: int,
    max_wait_s: float = 300.0,
) -> float:
    start = time.perf_counter()
    job_ids: list[str] = []
    for _ in range(job_count):
        res = client.post("/api/core/jobs", headers=headers, json={"source_id": source_id})
        res.raise_for_status()
        job_ids.append(res.json()["id"])

    terminal = {"completed", "partial", "failed", "cancelled"}
    deadline = start + max_wait_s
    while True:
        jobs = client.get("/api/core/jobs", headers=headers).json()
        by_id = {j["id"]: j for j in jobs}
        if all(by_id.get(jid, {}).get("status") in terminal for jid in job_ids):
            break
        if time.perf_counter() >= deadline:
            pending = [
                jid for jid in job_ids if by_id.get(jid, {}).get("status") not in terminal
            ]
            raise TimeoutError(
                f"Scaling batch timed out after {max_wait_s:.1f}s waiting on {len(pending)} job(s)"
            )
        time.sleep(0.25)

    return time.perf_counter() - start


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jobs", type=int, default=12)
    parser.add_argument("--workers", type=int, nargs="+", default=[1, 2, 4])
    parser.add_argument("--max-wait-sec", type=float, default=300.0)
    args = parser.parse_args()

    with httpx.Client(base_url=API_URL, timeout=30.0) as client:
        login = client.post(
            "/api/auth/login", json={"username": "operator", "password": "operator123"}
        )
        login.raise_for_status()
        headers = {"Authorization": f"Bearer {login.json()['token']}"}

        sources = client.get("/api/core/sources", headers=headers).json()
        fixture = next(s for s in sources if s["is_fixture"])

        results: list[tuple[int, float, float]] = []
        for count in args.workers:
            scale_workers(count)
            elapsed = run_batch(
                client,
                headers,
                fixture["id"],
                args.jobs,
                max_wait_s=args.max_wait_sec,
            )
            throughput = args.jobs / elapsed
            results.append((count, elapsed, throughput))

        scale_workers(1)

    baseline = results[0][2]
    print("\n| Workers | Jobs | Elapsed (s) | Throughput (jobs/s) | Speedup |")
    print("| :--- | ---: | ---: | ---: | ---: |")
    for count, elapsed, throughput in results:
        speedup = throughput / baseline
        print(
            f"| {count} | {args.jobs} | {elapsed:.2f} | {throughput:.2f} | {speedup:.2f}x |"
        )


if __name__ == "__main__":
    main()
