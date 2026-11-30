"""Celery transport settings for the collection queue."""

import logging
from threading import Event, Thread
from uuid import UUID, uuid4

from celery import Celery, signals
from celery.worker.control import inspect_command

from backend.marketing.store import ResearchSettings, acquisition_blocker
from backend.persistence.database import settings

from .presence import heartbeat_loop

QUEUE = "collection"
TASK = "collection.execute_job"
MARKETING_TASK = "marketing.execute_youtube_run"
INTELLIGENCE_TASK = "marketing.index_intelligence_dataset"
AGENT_TASK = "marketing.execute_agent_research_step"
RESEARCH_TASK = "marketing.execute_company_research"
TASK_TIME_LIMIT = 60
VISIBILITY_TIMEOUT = 180
LOGGER = logging.getLogger(__name__)
_worker_instance_id: UUID | None = None
_heartbeat_stop: Event | None = None

app = Celery(
    "collection",
    broker=settings().get("CELERY_BROKER_URL") or "redis://127.0.0.1:6379/0",
    include=["backend.queue.tasks"],
)
app.conf.update(
    accept_content=["json"],
    task_serializer="json",
    task_default_queue=QUEUE,
    task_ignore_result=True,
    task_acks_late=True,
    task_acks_on_failure_or_timeout=True,
    task_reject_on_worker_lost=False,
    task_publish_retry=False,
    task_time_limit=TASK_TIME_LIMIT,
    worker_concurrency=1,
    worker_prefetch_multiplier=1,
    worker_cancel_long_running_tasks_on_connection_loss=True,
    broker_transport_options={
        "visibility_timeout": VISIBILITY_TIMEOUT,
        "socket_connect_timeout": 2,
        "socket_timeout": 2,
        "retry_on_timeout": False,
        "max_retries": 0,
    },
)


@signals.worker_init.connect
def _identify_worker(sender, **kwargs) -> None:
    global _worker_instance_id
    if sender.app is app:
        _worker_instance_id = uuid4()


def worker_instance_id() -> UUID:
    if _worker_instance_id is None:
        raise RuntimeError("Collection Worker identity was not initialized")
    return _worker_instance_id


@signals.worker_ready.connect
def _log_worker_identity(sender, **kwargs) -> None:
    global _heartbeat_stop
    if sender.app is app:
        instance = worker_instance_id()
        LOGGER.info("Collection Worker instance ID: %s", instance)
        if _heartbeat_stop is None:
            _heartbeat_stop = Event()
            Thread(
                target=heartbeat_loop,
                args=(instance, _heartbeat_stop),
                name="collection-worker-heartbeat",
                daemon=True,
            ).start()


@signals.worker_shutdown.connect
def _stop_heartbeat(sender, **kwargs) -> None:
    global _heartbeat_stop
    if getattr(sender, "app", None) is app and _heartbeat_stop is not None:
        _heartbeat_stop.set()
        _heartbeat_stop = None


@inspect_command()
def acquisition_status(state):
    """Return only the worker's local operation switches and credential presence."""
    config = ResearchSettings.load()
    return {
        "credential_present": bool((settings().get("YOUTUBE_API_KEY") or "").strip()),
        "discovery": acquisition_blocker(config, "discovery"),
        "refresh": acquisition_blocker(config, "refresh"),
    }
