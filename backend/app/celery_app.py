import socket
from datetime import timedelta
from typing import Any

from celery import Celery
from celery.signals import worker_ready
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.models import (
    CollectionJob,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    ScheduledJob,
    Source,
    WorkerHeartbeat,
    utcnow,
)

celery_app = Celery("platform_worker", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    beat_schedule={
        "dispatch-due-scheduled-jobs": {
            "task": "platform.dispatch_due_scheduled_jobs",
            "schedule": 60.0,
        },
        "reclaim-stale-collection-jobs": {
            "task": "platform.reclaim_stale_jobs",
            "schedule": 60.0,
        },
    },
)


def record_worker_heartbeat(instance_id: str, hostname: str) -> None:
    db = SessionLocal()
    try:
        hb = db.get(WorkerHeartbeat, instance_id)
        if hb is None:
            hb = WorkerHeartbeat(
                instance_id=instance_id,
                hostname=hostname,
                status="online",
                last_heartbeat_at=utcnow(),
            )
            db.add(hb)
        else:
            hb.hostname = hostname
            hb.status = "online"
            hb.last_heartbeat_at = utcnow()
        db.commit()
    finally:
        db.close()


@worker_ready.connect
def on_worker_ready(sender=None, **kwargs) -> None:
    hostname = getattr(sender, "hostname", None) or socket.gethostname()
    record_worker_heartbeat(instance_id=hostname, hostname=hostname)


@celery_app.task(bind=True, name="platform.ping")
def ping_task(self) -> dict[str, str]:
    hostname = self.request.hostname or socket.gethostname()
    record_worker_heartbeat(instance_id=hostname, hostname=hostname)
    return {"status": "pong", "worker": hostname}


@celery_app.task(bind=True, name="platform.run_collection_job")
def run_collection_job_task(self, job_id: str) -> dict[str, str | int]:
    from app.core.scraper import execute_collection_job

    hostname = self.request.hostname or socket.gethostname()
    record_worker_heartbeat(instance_id=hostname, hostname=hostname)
    db = SessionLocal()
    try:
        job = execute_collection_job(db, job_id=job_id, worker_id=hostname)
        return {
            "job_id": job.id,
            "status": job.status,
            "accepted_count": job.accepted_count,
            "quarantined_count": job.quarantined_count,
        }
    finally:
        db.close()


def dispatch_due_scheduled_jobs(db, *, enqueue_async: bool = True) -> int:
    from app.core.live_discovery import LIVE_DISCOVERY_SOURCE_NAME, run_live_keyword_scrape
    from app.core.proxies import resolve_proxy_url, resolve_schedule_profile

    now = utcnow()
    due_rows = db.scalars(
        select(ScheduledJob).where(
            ScheduledJob.is_enabled.is_(True),
            ScheduledJob.next_run_at.is_not(None),
            ScheduledJob.next_run_at <= now,
        )
    ).all()
    dispatched = 0
    for sched in due_rows:
        try:
            source = db.get(Source, sched.source_id)
            if source is None or source.approval_status != "approved":
                continue
            if source.name == LIVE_DISCOVERY_SOURCE_NAME:
                proxy_url = resolve_proxy_url(db, sched.proxy_mode or "direct")
                yt_cap = max(5, min(int(sched.max_items or 30), 80))
                job, _ = run_live_keyword_scrape(
                    db,
                    keyword=(sched.keyword_override or sched.name or "香港熱門").strip(),
                    sector="General",
                    language="Cantonese",
                    max_youtube_items=yt_cap,
                    max_rss_items=8,
                    proxy_url=proxy_url,
                )
                sched.last_run_at = now
                sched.next_run_at = now + timedelta(minutes=sched.interval_minutes)
                sched.last_job_id = job.id
                db.commit()
                dispatched += 1
                continue

            profile = db.scalar(
                select(ProfileVersion)
                .where(ProfileVersion.source_id == source.id, ProfileVersion.is_active.is_(True))
                .order_by(ProfileVersion.version.desc())
            )
            if profile is None:
                continue
            target_profile = resolve_schedule_profile(
                db, source, profile, sched.proxy_mode or ""
            )
            job = CollectionJob(
                source_id=source.id,
                profile_version_id=target_profile.id,
                config_hash=target_profile.config_hash,
                status=JobStatus.QUEUED.value,
            )
            db.add(job)
            db.flush()
            sched.last_run_at = now
            sched.next_run_at = now + timedelta(minutes=sched.interval_minutes)
            sched.last_job_id = job.id
            db.commit()
            if enqueue_async:
                run_collection_job_task.delay(job.id)
            dispatched += 1
        except Exception:
            db.rollback()
    return dispatched


@celery_app.task(bind=True, name="platform.dispatch_due_scheduled_jobs")
def dispatch_due_scheduled_jobs_task(self) -> dict[str, int]:
    db = SessionLocal()
    try:
        count = dispatch_due_scheduled_jobs(db, enqueue_async=True)
        return {"dispatched": count}
    finally:
        db.close()


def reclaim_stale_jobs(db, *, enqueue_async: bool = True) -> list[str]:
    """Detect RUNNING jobs with expired leases, release their claim, and requeue."""
    now = utcnow()
    stale_rows = db.scalars(
        select(CollectionJob).where(
            CollectionJob.status == JobStatus.RUNNING.value,
            CollectionJob.lease_expires_at.is_not(None),
            CollectionJob.lease_expires_at <= now,
        )
    ).all()
    reclaimed_ids: list[str] = []
    for job in stale_rows:
        prev_worker = job.worker_instance_id
        prev_attempt = job.execution_attempt
        job.status = JobStatus.QUEUED.value
        job.lease_expires_at = None
        job.error_message = "Worker lease expired; requeued for reassignment"
        job.updated_at = now
        db.add(
            ExecutionEvent(
                job_id=job.id,
                stage="recovery",
                level="warning",
                message=(
                    f"Reclaimed stale lease from worker '{prev_worker or 'unknown'}' "
                    f"(attempt {prev_attempt}) and requeued job"
                ),
                details={
                    "previous_worker": prev_worker,
                    "previous_attempt": prev_attempt,
                },
                occurred_at=now,
            )
        )
        reclaimed_ids.append(job.id)
    if reclaimed_ids:
        db.commit()
        if enqueue_async:
            for job_id in reclaimed_ids:
                run_collection_job_task.delay(job_id)
    return reclaimed_ids


@celery_app.task(bind=True, name="platform.reclaim_stale_jobs")
def reclaim_stale_jobs_task(self) -> dict[str, Any]:
    db = SessionLocal()
    try:
        ids = reclaim_stale_jobs(db, enqueue_async=True)
        return {"reclaimed_count": len(ids), "reclaimed_job_ids": ids}
    finally:
        db.close()


@celery_app.task(bind=True, name="platform.analyze_job_insights")
def analyze_job_insights_task(self, job_id: str, limit: int = 12) -> dict[str, int]:
    from app.ai.analyzer import analyze_pending_records

    hostname = self.request.hostname or socket.gethostname()
    record_worker_heartbeat(instance_id=hostname, hostname=hostname)
    db = SessionLocal()
    try:
        return analyze_pending_records(db, job_id=job_id, limit=limit)
    finally:
        db.close()
