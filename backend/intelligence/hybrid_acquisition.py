"""Bridge confirmed hybrid research to one operator-reviewed Core operation."""

from datetime import timedelta
from hashlib import sha256
from urllib.parse import urlsplit
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy import exists, func, select, text

from backend.application.execution import DelegatedExecution
from backend.application.inputs import WebEntry, check_entry
from backend.application.jobs import (
    TERMINAL,
    Job,
    Jobs,
    database_now,
    delegated_input,
    is_delegated_input,
    stage_job,
)
from backend.core.contracts import ExtractionConfiguration, canonical_json
from backend.core.inputs import InputError
from backend.core.profiles import ProfileError, ProfileRepository
from backend.core.search import keyword_input
from backend.core.web_adapter import checked_url
from backend.marketing.company_models import CompanyRow
from backend.marketing.store import MarketingError
from backend.persistence.database import settings
from backend.persistence.models import (
    EvidenceRow,
    JobRow,
    ProfileRow,
    RecordRow,
    SourceRow,
)
from backend.persistence.profiles import profile_from_row, source_from_row

from .agent_models import AgentRunRow
from .agent_tools import queries
from .hybrid_contracts import (
    MAX_BODY,
    AcquisitionGrant,
    AcquisitionLimits,
    AcquisitionStatus,
    Capability,
    CapabilityApproval,
    HybridConsent,
    Publication,
    ResearchEvidence,
)
from .hybrid_models import AcquisitionCapabilityRow, AcquisitionOperationRow
from .research_preparation import validate_confirmation
from .research_preparation_contracts import ConfirmedResearch
from .store import IntelligenceStore, Scope, lock_scope

RECORD_TYPE = "research_lead"
SCHEMA_VERSION = "1"
RESEARCH_FIELDS = {"title", "platform", "language", "market", "published_at"}
POLL_DELAY = timedelta(seconds=2)
DELEGATED_SLOT = 290003


def digest(value) -> str:
    return sha256(canonical_json(value)).hexdigest()


def _denied(code="acquisition_authority_changed"):
    return ProfileError(code, "The approved acquisition scope is unavailable")


def _fixed_entry(keyword):
    return WebEntry(adapter_type="web", keyword=keyword)


class HybridAcquisition:
    def __init__(self, store: IntelligenceStore):
        self.store = store
        self.sessions = store.sessions

    @staticmethod
    def _source_profile(session, approval, *, lock=False):
        # Lock in the Source Registry's order. Only the operator can change these pins.
        source_row = session.get(
            SourceRow,
            approval.source_id,
            with_for_update={"read": True} if lock else None,
        )
        profile_row = session.get(
            ProfileRow,
            approval.profile_id,
            with_for_update={"read": True} if lock else None,
        )
        if (
            source_row is None
            or profile_row is None
            or profile_row.source_id != source_row.id
        ):
            raise _denied()
        source, profile = source_from_row(source_row), profile_from_row(profile_row)
        ProfileRepository.from_snapshot(source, profile).approved_for_run(
            profile.profile_version_id
        )
        config = profile.configuration
        if (
            not isinstance(config, ExtractionConfiguration)
            or not config.search
            or config.rendering
            or config.article
            or config.config_hash() != profile.config_hash
            or config.record_schema.record_type != RECORD_TYPE
            or config.record_schema.schema_version != SCHEMA_VERSION
            or {field.name for field in config.record_schema.fields} != RESEARCH_FIELDS
            or any(
                not field.required or field.value_type != "string"
                for field in config.record_schema.fields
            )
            or config.search.origin not in source.allowed_paths
            or "/" in source.allowed_paths[config.search.origin]
        ):
            raise _denied("acquisition_profile_incompatible")
        is_fixture = not config.search.origin.startswith("https://")
        if is_fixture and (
            not approval.synthetic
            or settings().get("MARKETING_HYBRID_TEST_FIXTURES") != "1"
        ):
            raise _denied("acquisition_fixture_disabled")
        check_entry(source, config, _fixed_entry(approval.keyword).collection_input())
        source_pin = digest(
            [source.model_dump(mode="json"), source_row.updated_at.isoformat()]
        )
        return source, profile, source_pin

    def approve(self, session, body: CapabilityApproval):
        now = database_now(session)
        if session.get(CompanyRow, body.company_id) is None or body.expires_at <= now:
            raise MarketingError(
                422, "invalid_acquisition_scope", "Use a current company and expiry"
            )
        try:
            _, profile, source_pin = self._source_profile(session, body, lock=True)
        except (ProfileError, InputError, ValidationError) as error:
            raise MarketingError(
                422,
                "invalid_acquisition_profile",
                "Choose an approved static keyword profile with scoped paths and the research lead schema",
            ) from error
        row = AcquisitionCapabilityRow(
            id=uuid4(),
            company_id=body.company_id,
            source_id=body.source_id,
            profile_id=body.profile_id,
            source_pin=source_pin,
            profile_hash=profile.config_hash,
            terms=body.model_dump(mode="json"),
            approved_at=now,
            expires_at=body.expires_at,
        )
        session.add(row)
        session.flush()
        return row

    def available(self, session, row, now, *, lock=False):
        if row is None or row.revoked_at is not None or row.expires_at <= now:
            raise _denied()
        approval = CapabilityApproval.model_validate(row.terms)
        if (approval.company_id, approval.source_id, approval.profile_id) != (
            row.company_id,
            row.source_id,
            row.profile_id,
        ):
            raise _denied()
        source, profile, source_pin = self._source_profile(session, approval, lock=lock)
        if row.source_pin != source_pin or profile.config_hash != row.profile_hash:
            raise _denied()
        search = profile.configuration.search
        pages = 1 if search.pagination is None else search.pagination.max_pages
        limits = AcquisitionLimits(
            requests=min(approval.limits.requests, search.max_requests),
            pages=min(approval.limits.pages, pages + search.max_detail_pages),
            records=approval.limits.records,
            bytes=approval.limits.bytes,
        )
        capability = Capability(
            id=row.id,
            fingerprint=digest(
                [str(row.id), row.source_pin, row.profile_hash, row.terms]
            ),
            source_name=source.source_name,
            origin=search.origin,
            paths=source.allowed_paths[search.origin],
            keyword=approval.keyword,
            platform=approval.platform,
            limits=limits,
            expires_at=row.expires_at,
            synthetic=approval.synthetic,
        )
        return capability, approval, source

    @staticmethod
    def _matches(approval, snapshot):
        campaign = snapshot.proposal.effective_brief.campaign
        return (
            approval.platform == campaign.platform
            and approval.market == campaign.market
            and approval.language == campaign.language
            and approval.keyword.casefold() in queries(snapshot)
        )

    def preview(self, session, company, body: ConfirmedResearch):
        from .research_preparation import request_fingerprint
        from .research_preparation_contracts import ConfirmedCriteriaSnapshot

        now = database_now(session)
        snapshot = ConfirmedCriteriaSnapshot(
            proposal=validate_confirmation(company, body),
            confirmation=body.confirmation,
            confirmed_at=now,
            request_fingerprint=request_fingerprint(body),
        )
        rows = session.scalars(
            select(AcquisitionCapabilityRow)
            .where(
                AcquisitionCapabilityRow.company_id == company,
                AcquisitionCapabilityRow.revoked_at.is_(None),
                AcquisitionCapabilityRow.expires_at > now,
            )
            .order_by(
                AcquisitionCapabilityRow.approved_at.desc(), AcquisitionCapabilityRow.id
            )
            .limit(32)
        )
        matches = []
        for row in rows:
            try:
                capability, approval, _ = self.available(session, row, now)
            except (ProfileError, InputError, ValidationError):
                continue
            if self._matches(approval, snapshot):
                matches.append(capability)
        return matches[:8]

    def consent(self, session, company, snapshot, choice, now):
        cap_row = session.get(
            AcquisitionCapabilityRow,
            choice.capability_id,
            with_for_update={"read": True},
        )
        if cap_row is None or cap_row.company_id != company:
            raise _denied()
        cap, approval, source = self.available(session, cap_row, now, lock=True)
        if cap.fingerprint != choice.fingerprint or not self._matches(
            approval, snapshot
        ):
            raise _denied()
        return cap_row, cap, approval, source

    def stage(self, session, run, snapshot, now, gap):
        if (
            run.mode != "hybrid"
            or run.hybrid_consent is None
            or run.phase != "planning"
        ):
            raise _denied()
        previous = session.get(AcquisitionOperationRow, run.id)
        if previous is not None:
            return previous
        if not session.scalar(
            select(func.pg_try_advisory_xact_lock(DELEGATED_SLOT))
        ) or session.scalar(
            select(
                exists().where(
                    AcquisitionOperationRow.job_id == JobRow.id,
                    JobRow.status.not_in(TERMINAL),
                )
            )
        ):
            raise _denied("acquisition_capacity")
        choice = HybridConsent.model_validate(run.hybrid_consent)
        cap_row, cap, approval, _ = self.consent(
            session, run.company_id, snapshot, choice, now
        )
        grant = AcquisitionGrant(
            capability=cap,
            company_id=run.company_id,
            run_id=run.id,
            actor=run.actor,
            criteria_fingerprint=snapshot.request_fingerprint,
            decision_policy=run.decision_policy,
            gap=gap,
            source_id=cap_row.source_id,
            profile_id=cap_row.profile_id,
            profile_hash=cap_row.profile_hash,
            permission_reference=approval.permission_reference,
            retention=approval.retention,
            source_approved_at=cap_row.approved_at,
            consent_at=run.created_at,
            expires_at=min(run.deadline, run.authorization_until, cap.expires_at),
        )
        if grant.expires_at <= database_now(session):
            raise _denied()
        operation_id = uuid4()
        job = stage_job(
            session,
            grant.source_id,
            grant.profile_id,
            grant.profile_hash,
            _fixed_entry(cap.keyword),
            request_key=operation_id,
            delegated=True,
        )
        op = AcquisitionOperationRow(
            run_id=run.id,
            id=operation_id,
            capability_id=cap.id,
            job_id=job.id,
            grant=grant.model_dump(mode="json"),
            state="collection_queued",
        )
        session.add(op)
        session.flush()
        return op

    def _current(self, session, run, op, now, *, execution):
        from .agent_runs import confirmed

        grant = AcquisitionGrant.model_validate(op.grant)
        snapshot = confirmed(run)
        if (
            run.mode != "hybrid"
            or run.hybrid_consent is None
            or (
                grant.company_id,
                grant.run_id,
                grant.actor,
                grant.criteria_fingerprint,
                grant.decision_policy,
            )
            != (
                run.company_id,
                run.id,
                run.actor,
                snapshot.request_fingerprint,
                run.decision_policy,
            )
            or (execution and (grant.expires_at <= now or run.phase == "terminal"))
        ):
            raise _denied()
        row, cap, approval, source = self.consent(
            session,
            run.company_id,
            snapshot,
            HybridConsent.model_validate(run.hybrid_consent),
            now,
        )
        if (row.id, row.source_id, row.profile_id, row.profile_hash, cap) != (
            op.capability_id,
            grant.source_id,
            grant.profile_id,
            grant.profile_hash,
            grant.capability,
        ) or approval.permission_reference != grant.permission_reference:
            raise _denied()
        return grant, approval, source

    @staticmethod
    def _job_matches(job, op, grant):
        payload = _fixed_entry(grant.capability.keyword).model_dump(mode="json")
        return (
            job is not None
            and job.id == op.job_id
            and job.request_key == op.id
            and (job.source_id, job.profile_version_id, job.config_hash)
            == (grant.source_id, grant.profile_id, grant.profile_hash)
            and job.input_hash == digest(payload)
            and (
                job.input_payload == delegated_input(payload)
                or (job.status in TERMINAL and job.input_payload is None)
            )
        )

    def for_job(self, job: Job) -> DelegatedExecution:
        # Join from the job only inside the trust boundary. The grant binds the actual claim.
        with self.sessions() as session:
            op = session.scalar(
                select(AcquisitionOperationRow).where(
                    AcquisitionOperationRow.job_id == job.job_id
                )
            )
            if op is None:
                raise _denied()
            grant = AcquisitionGrant.model_validate(op.grant)
            allowance = RunAllowance(self, job, op.run_id)
        return DelegatedExecution(
            allowance,
            grant.capability.limits.records,
            allowance.reserve_records,
            allowance.check,
        )

    def publication(self, session, run, op, job, now):
        """Create a single run-scoped projection and attributable Track A transition."""
        grant, approval, source = self._current(session, run, op, now, execution=True)
        if not self._job_matches(job, op, grant) or job.status not in {
            "succeeded",
            "partial",
        }:
            raise _denied("acquisition_lineage_invalid")
        if op.publication is not None:
            raise _denied("acquisition_publication_repeated")
        from .agent_runs import confirmed

        brief = confirmed(run).proposal.effective_brief
        age = timedelta(days=brief.max_evidence_age_days or 90)
        records = session.execute(
            select(RecordRow, EvidenceRow)
            .join(
                EvidenceRow,
                (EvidenceRow.id == RecordRow.evidence_id)
                & (EvidenceRow.job_id == RecordRow.job_id),
            )
            .where(RecordRow.job_id == job.id)
            .order_by(EvidenceRow.page_number, RecordRow.id)
            .limit(grant.capability.limits.records + 1)
        ).all()
        if (
            len(records) != job.valid_count
            or len(records) > grant.capability.limits.records
        ):
            raise _denied("acquisition_lineage_invalid")
        projection = []
        seen = set()
        irrelevant = 0
        duplicates = job.duplicate_count
        for record, evidence in records:
            item = self._project(grant, approval, source, record, evidence)
            if (
                item is None
                or not now - age <= item.published_at <= now
                or approval.keyword.casefold() not in item.title.casefold()
            ):
                irrelevant += 1
                continue
            key = (item.source_url, item.title.casefold())
            if key in seen:
                duplicates += 1
                continue
            seen.add(key)
            projection.append(item)
        previous = digest(["run-research-v1", str(run.id)])
        revision = (
            digest(
                [
                    previous,
                    str(op.id),
                    [item.model_dump(mode="json") for item in projection],
                ]
            )
            if projection
            else previous
        )
        result = Publication(
            id=uuid4(),
            operation_id=op.id,
            job_id=job.id,
            previous_revision=previous,
            revision=revision,
            commercial_revision=run.revision,
            published_at=now,
            evidence_until=min(
                [
                    grant.capability.expires_at,
                    *(item.published_at + age for item in projection),
                ]
            ),
            records=projection,
            irrelevant=irrelevant,
            duplicates=duplicates,
        )
        op.publication = result.model_dump(mode="json")
        op.state = "evidence_available" if projection else "no_relevant_evidence"
        return result

    @staticmethod
    def _project(grant, approval, source, record, evidence):
        data = record.payload
        if (
            record.record_type != RECORD_TYPE
            or record.schema_version != SCHEMA_VERSION
            or set(data) != RESEARCH_FIELDS
            or record.validation_status != "passed"
            or evidence.http_status != 200
            or evidence.capture_kind != "detail"
            or (data["platform"], data["market"], data["language"])
            != (approval.platform, approval.market, approval.language)
        ):
            return None
        try:
            url, origin = checked_url(source, evidence.original_location)
            if origin != grant.capability.origin:
                return None
            return ResearchEvidence(
                record_id=record.id,
                title=" ".join(data["title"].split()),
                source_name=grant.capability.source_name,
                source_url=url,
                captured_at=evidence.captured_at,
                published_at=data["published_at"],
                platform=approval.platform,
                synthetic=grant.capability.synthetic,
            )
        except (InputError, ValidationError, AttributeError):
            return None

    def current_publication(self, session, run, op, now):
        if op.publication is None:
            return None
        self._current(session, run, op, now, execution=False)
        receipt = Publication.model_validate(op.publication)
        expected_start = digest(["run-research-v1", str(run.id)])
        expected_end = (
            digest(
                [
                    expected_start,
                    str(op.id),
                    [item.model_dump(mode="json") for item in receipt.records],
                ]
            )
            if receipt.records
            else expected_start
        )
        if (
            receipt.operation_id != op.id
            or receipt.job_id != op.job_id
            or receipt.commercial_revision != run.revision
            or receipt.evidence_until <= now
            or (receipt.previous_revision, receipt.revision)
            != (expected_start, expected_end)
        ):
            raise _denied()
        return receipt

    @staticmethod
    def status(op, job):
        grant = AcquisitionGrant.model_validate(op.grant)
        state = op.state
        if state in {"collection_queued", "collection_running"}:
            state = {
                "pending": "collection_queued",
                "running": "collection_running",
                "succeeded": "publication_pending",
                "partial": "publication_pending",
            }.get(job.status, job.status)
        return AcquisitionStatus(
            id=op.id,
            gap=grant.gap,
            job_id=job.id,
            source_name=grant.capability.source_name,
            state=state,
            job_state=job.status,
            job_attempt=job.execution_attempt,
            error_code=job.error.get("code") if job.error else None,
            approved_at=grant.consent_at,
            expires_at=grant.expires_at,
            requests=op.requests,
            pages=op.pages,
            robots=op.robots,
            redirects=op.redirects,
            bytes_reserved=op.bytes_reserved,
            bytes_received=op.bytes_received,
            records_processed=op.records,
            accepted_records=job.valid_count,
            invalid_records=job.invalid_count,
            duplicate_records=job.duplicate_count,
            limits=grant.capability.limits,
        )

    @staticmethod
    def cancel(session, run_id):
        op = session.get(AcquisitionOperationRow, run_id, with_for_update=True)
        if op is not None:
            job = session.get(JobRow, op.job_id, with_for_update=True)
            if (
                job
                and is_delegated_input(job.input_payload)
                and job.request_key == op.id
                and job.status not in TERMINAL
            ):
                Jobs.cancel_staged(session, job)
            if op.publication is None:
                op.state = "cancelled"


class RunAllowance:
    """Reserve durable capacity in PostgreSQL immediately before Core transport."""

    def __init__(self, acquisition, job, run_id):
        self.acquisition = acquisition
        self.job = job
        self.run_id = run_id

    def check(self, session):
        from .agent_runs import AgentRuns

        session.execute(text("SET LOCAL statement_timeout = '4s'"))
        run = session.get(AgentRunRow, self.run_id, with_for_update=True)
        if run is None:
            raise _denied()
        scope = Scope("partner", run.company_id)
        lock_scope(session, scope)
        op = session.get(AcquisitionOperationRow, run.id, with_for_update=True)
        now = database_now(session)
        if op is None or AgentRuns(self.acquisition.store).guard_rights(
            session, run, scope, now
        ):
            raise _denied()
        grant, _, source = self.acquisition._current(
            session, run, op, now, execution=True
        )
        job = session.get(JobRow, self.job.job_id)
        if not self.acquisition._job_matches(job, op, grant) or not Jobs.owns_attempt(
            session, job, self.job.execution_attempt
        ):
            raise _denied("acquisition_attempt_ended")
        if grant.expires_at <= database_now(session):
            raise _denied()
        return op, grant, source

    def reserve(self, url, *, robots, new_page):
        with self.acquisition.sessions.begin() as session:
            op, grant, source = self.check(session)
            cap = grant.capability
            if robots:
                if url != f"{cap.origin}/robots.txt":
                    raise _denied("acquisition_destination_denied")
            elif checked_url(source, url)[1] != cap.origin:
                raise _denied("acquisition_destination_denied")
            elif urlsplit(url).query:
                search = session.get(ProfileRow, grant.profile_id).configuration[
                    "search"
                ]
                approved = keyword_input(
                    source,
                    cap.origin,
                    search["path"],
                    search["keyword_parameter"],
                    cap.keyword,
                )
                if url != approved.url:
                    raise _denied("acquisition_query_denied")
            if op.requests >= cap.limits.requests:
                raise InputError(
                    "acquisition_request_limit", "Delegated request allowance exhausted"
                )
            if new_page and op.pages >= cap.limits.pages:
                raise InputError(
                    "acquisition_page_limit", "Delegated page allowance exhausted"
                )
            maximum = min(MAX_BODY, cap.limits.bytes - op.bytes_reserved)
            if maximum <= 0:
                raise InputError(
                    "acquisition_byte_limit", "Delegated response allowance exhausted"
                )
            op.requests += 1
            op.pages += int(new_page)
            op.robots += int(robots)
            op.redirects += int(not robots and not new_page)
            op.bytes_reserved += maximum
            return maximum

    def received(self, size, reservation):
        with self.acquisition.sessions.begin() as session:
            op = session.get(AcquisitionOperationRow, self.run_id, with_for_update=True)
            # Responses completed successfully can safely release unused body capacity.
            # A worker loss or failed/oversized body leaves the reservation charged.
            op.bytes_reserved -= reservation - size
            op.bytes_received += size

    def reserve_records(self, count):
        with self.acquisition.sessions.begin() as session:
            op, grant, _ = self.check(session)
            if op.records + count > grant.capability.limits.records:
                raise InputError(
                    "acquisition_record_limit", "Delegated record allowance exhausted"
                )
            op.records += count
