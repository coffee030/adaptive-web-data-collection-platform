import socket

from celery import Celery
from celery.signals import worker_ready

from app.config import settings
from app.db import SessionLocal
from app.models import WorkerHeartbeat, utcnow

celery_app = Celery("platform_worker", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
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
