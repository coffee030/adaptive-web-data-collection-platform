"""Synchronous application entry point for a claimed collection job."""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import func, select
from sqlalchemy.exc import DBAPIError, OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import Session, sessionmaker

from backend.core.contracts import CollectionError, CollectionRunResult
from backend.core.evidence import EvidenceError, LocalEvidenceStore
from backend.core.profiles import ProfileError, ProfileRepository
from backend.core.runner import CollectionRunner
from backend.core.web_adapter import TransportAllowance
from backend.persistence.models import JobRow, ProfileRow, SourceRow
from backend.persistence.profiles import source_from_row
from backend.persistence.results import publish_results

from .inputs import Entry
from .jobs import ACTIVE_ATTEMPT, Job, Jobs, job_from_row
from .profiles import Profiles
from .retry import retry_delay

LOGGER = logging.getLogger(__name__)
ENTRY = TypeAdapter(Entry)


@dataclass(frozen=True)
class DelegatedExecution:
    allowance: TransportAllowance
    max_records: int
    reserve_records: Callable[[int], None]
    check: Callable[[Session], object]


class JobExecutor:
    def __init__(
        self,
        sessions: sessionmaker[Session],
        evidence: LocalEvidenceStore,
        *,
        delegation: Callable[[Job], DelegatedExecution] | None = None,
    ):
        self.sessions = sessions
        self.jobs = Jobs(sessions)
        self.profiles = Profiles(sessions)
        self.evidence = evidence
        self.delegation = delegation

    def execute(self, job_id: UUID, *, worker_instance_id: UUID | None = None) -> Job:
        job, entry = self.jobs.claim(job_id, worker_instance_id=worker_instance_id)
        if worker_instance_id is not None:
            with self.jobs.maintain_worker_lease(job):
                return self._execute_claim(job, entry)
        return self._execute_claim(job, entry)

    def _execute_claim(self, job: Job, entry: dict) -> Job:
        try:
            guard = None
            if job.delegated:
                if self.delegation is None:
                    raise ProfileError(
                        "delegation_unavailable", "Delegated collection is unavailable"
                    )
                guard = self.delegation(job)
                with self.sessions.begin() as session:
                    guard.check(session)
            result = self._run(job, entry, guard)
        except ProfileError as error:
            return self._fail(job, CollectionError(code=error.code, message=str(error)))
        except (DBAPIError, PoolTimeoutError) as error:
            return self._fail(job, self._database_error(error))
        except Exception as error:  # noqa: BLE001 - persist an unexpected runner failure
            LOGGER.error(
                "Job %s runner failed with %s", job.job_id, type(error).__name__
            )
            return self._fail(
                job,
                CollectionError(
                    code="runner_failure", message="Collection execution failed"
                ),
            )
        try:
            return self._publish(job, result, guard)
        except ProfileError as error:
            return self._fail(job, CollectionError(code=error.code, message=str(error)))
        except EvidenceError as error:
            return self._fail(job, CollectionError(code=error.code, message=str(error)))
        except SQLAlchemyError as error:
            LOGGER.error(
                "Job %s could not publish results (%s)",
                job.job_id,
                type(error).__name__,
            )
            return self._fail(job, self._database_error(error))

    def _run(
        self, job: Job, entry: dict, guard: DelegatedExecution | None = None
    ) -> CollectionRunResult:
        if job.delegated and guard is None:
            raise ProfileError(
                "delegation_unavailable", "Delegated collection is unavailable"
            )

        def active_source(source_id: str):
            with self.sessions() as session:
                source = session.scalar(
                    select(SourceRow)
                    .join(JobRow, JobRow.source_id == SourceRow.id)
                    .where(
                        JobRow.id == job.job_id,
                        JobRow.status.in_(ACTIVE_ATTEMPT),
                        JobRow.execution_attempt == job.execution_attempt,
                        JobRow.lease_expires_at > func.clock_timestamp(),
                        SourceRow.id == UUID(source_id),
                    )
                )
                if source is None:
                    raise ProfileError(
                        "job_attempt_ended", "This attempt no longer owns the job"
                    )
                return source_from_row(source)

        source = active_source(job.source_id.hex)
        version = self.profiles.get_version(job.source_id, job.profile_version_id)
        if version.config_hash != job.config_hash:
            raise ProfileError(
                "job_profile_changed", "Job profile hash no longer matches the pin"
            )
        repo = ProfileRepository.from_snapshot(
            source, version, check_source_access=active_source
        )
        return CollectionRunner(
            repo,
            self.evidence,
            rate=self.profiles.rate,
            **(
                {
                    "allowance": guard.allowance,
                    "max_records": guard.max_records,
                    "reserve_records": guard.reserve_records,
                }
                if guard
                else {}
            ),
        ).run(
            version.profile_version_id, ENTRY.validate_python(entry).collection_input()
        )

    def _publish(
        self,
        job: Job,
        result: CollectionRunResult,
        guard: DelegatedExecution | None = None,
    ) -> Job:
        if job.delegated and guard is None:
            raise ProfileError(
                "delegation_unavailable", "Delegated collection is unavailable"
            )
        status = "succeeded" if result.status == "completed" else result.status
        with self.sessions.begin() as session:
            if guard:
                guard.check(session)
            row = self.jobs._get_row(session, job.job_id, lock=True)
            if not self.jobs.owns_attempt(session, row, job.execution_attempt):
                return job_from_row(row)
            if (
                result.error
                and (delay := retry_delay(result.error, row.execution_attempt))
                is not None
            ):
                limit = self.jobs.attempt_limit(session, row)
                if row.execution_attempt < limit:
                    for evidence in result.all_evidence:
                        LOGGER.info(
                            "Job %s retry left unreferenced evidence %s",
                            row.id,
                            evidence.evidence_id,
                        )
                    return self.jobs.retry(
                        session, row, result.error, delay, attempt_limit=limit
                    )
            if any(capture.rendered_dom for capture in result.all_evidence):
                source = session.get(SourceRow, row.source_id, with_for_update=True)
                profile = session.get(
                    ProfileRow, row.profile_version_id, with_for_update=True
                )
                if (
                    source.approval_status != "approved"
                    or profile.approval_status != "approved"
                ):
                    error = CollectionError(
                        code="render_authorization_changed",
                        message="Source or profile authorization changed before rendered results could be published",
                    )
                    return self.jobs._finish(session, row, "failed", error=error)
            publish_results(session, row, result, self.evidence)
            return self.jobs._finish(
                session,
                row,
                status,
                counts=(
                    len(result.records),
                    len(result.invalid),
                    len(result.duplicates),
                ),
                error=result.error,
            )

    def _fail(self, job: Job, error: CollectionError) -> Job:
        with self.sessions.begin() as session:
            row = self.jobs._get_row(session, job.job_id, lock=True)
            if not self.jobs.owns_attempt(session, row, job.execution_attempt):
                return job_from_row(row)
            delay = retry_delay(error, row.execution_attempt)
            if delay is not None:
                return self.jobs.retry(session, row, error, delay)
            return self.jobs._finish(session, row, "failed", error=error)

    @staticmethod
    def _database_error(error: SQLAlchemyError) -> CollectionError:
        if isinstance(error, (OperationalError, PoolTimeoutError)) or (
            isinstance(error, DBAPIError) and error.connection_invalidated
        ):
            return CollectionError(
                code="database_unavailable",
                message="PostgreSQL temporarily unavailable",
            )
        return CollectionError(
            code="result_persistence_failed",
            message="Collection results could not be committed",
        )
