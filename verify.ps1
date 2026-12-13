$ErrorActionPreference = "Stop"

Write-Host "`n=== 1/4 Backend Ruff Lint ===" -ForegroundColor Cyan
Push-Location backend
try {
    if (-not (Test-Path .venv\Scripts\python.exe)) {
        python -m venv .venv
        .\.venv\Scripts\pip install -q -e ".[dev]"
    }
    .\.venv\Scripts\ruff check app mcp_server tests migrations ..\scripts ..\benchmark_site ..\proxy_node
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "`n=== 2/4 Backend Pytest & Alembic Migration Check ===" -ForegroundColor Cyan
    .\.venv\Scripts\pytest -v
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $hadDatabaseUrl = Test-Path Env:\DATABASE_URL
    $prevDatabaseUrl = $env:DATABASE_URL
    try {
        $env:DATABASE_URL = "sqlite:///./verify_migrations.db"
        if (Test-Path verify_migrations.db) { Remove-Item verify_migrations.db -Force }
        .\.venv\Scripts\alembic upgrade head
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        .\.venv\Scripts\alembic downgrade base
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        .\.venv\Scripts\alembic upgrade head
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Remove-Item verify_migrations.db -Force -ErrorAction SilentlyContinue
        if ($hadDatabaseUrl) {
            $env:DATABASE_URL = $prevDatabaseUrl
        } else {
            Remove-Item Env:\DATABASE_URL -ErrorAction SilentlyContinue
        }
    }
} finally {
    Pop-Location
}

Write-Host "`n=== 3/4 Frontend Typecheck & Production Build ===" -ForegroundColor Cyan
Push-Location frontend
try {
    if (-not (Test-Path node_modules)) {
        npm install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

Write-Host "`n=== 4/4 Docker Compose Config Check ===" -ForegroundColor Cyan
docker compose config -q
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`nALL CHECKS PASSED!" -ForegroundColor Green
