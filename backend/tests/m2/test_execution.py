from conftest import approve_job_profile
from fastapi.testclient import TestClient

from backend.api.app import create_app

from backend.application.execution import JobExecutor
from backend.marketing import acquisition


def test_execute_partial_job(sessions, job_setup):
    approve_job_profile(job_setup)
    _, source, version, entry, evidence = job_setup
    executor = JobExecutor(sessions, evidence)
    mixed = entry.model_copy(update={"content": "Name,Count\nAlpha,2\nBeta,invalid\n"})
    job, _ = executor.jobs.create(source, version, mixed)
    result = executor.execute(job.job_id)
    assert result.status == "partial"
    assert (result.valid_count, result.invalid_count, result.duplicate_count) == (
        1,
        1,
        0,
    )


def test_execution_rechecks_revoked_source(sessions, job_setup):
    approve_job_profile(job_setup)
    profiles, source, version, entry, evidence = job_setup
    executor = JobExecutor(sessions, evidence)
    job, _ = executor.jobs.create(source, version, entry)
    profiles.set_authorization(source, "revoked")
    result = executor.execute(job.job_id)
    assert result.status == "failed"
    assert result.error.code == "source_not_approved"


def test_core_preflight_uses_current_approved_profile(
    pg_engine, job_setup, tmp_path, monkeypatch
):
    token = "controlled-core-readiness-operator"
    monkeypatch.setenv("MARKETING_OPERATOR_TOKEN", token)

    def local_transport(checks, **options):
        assert options == {"needs_dispatcher": True, "needs_worker": True}
        checks.update(queue="available", dispatcher="available", worker="available")
        return {"refresh": None}, [{}]

    monkeypatch.setattr(acquisition, "_transport", local_transport)
    profiles, source, version, _, _ = job_setup
    with TestClient(
        create_app(engine=pg_engine, evidence_root=tmp_path),
        base_url="http://localhost",
    ) as client:

        def check():
            response = client.get(
                "/api/v1/marketing/operator/acquisition-readiness",
                headers={"Authorization": "Bearer " + token},
                params={
                    "operation": "core-collection",
                    "source": str(source),
                    "profile": str(version),
                },
            )
            assert response.status_code == 200
            return response.json()

        assert check()["blockers"] == ["source_approval_missing"]
        approve_job_profile(job_setup)
        assert check()["status"] == "ready"
        profiles.set_authorization(source, "revoked")
        assert check()["blockers"] == ["source_approval_missing"]
