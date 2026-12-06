$ErrorActionPreference = "Stop"

Write-Host "`n=== 1/4 Backend Ruff Lint ===" -ForegroundColor Cyan
Push-Location backend
if (-not (Test-Path .venv\Scripts\python.exe)) {
    python -m venv .venv
    .\.venv\Scripts\pip install -q -e ".[dev]"
}
.\.venv\Scripts\ruff check app mcp_server tests migrations
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }

Write-Host "`n=== 2/4 Backend Pytest & Alembic Migration Check ===" -ForegroundColor Cyan
.\.venv\Scripts\pytest -v
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }

$env:DATABASE_URL = "sqlite:///./verify_migrations.db"
if (Test-Path verify_migrations.db) { Remove-Item verify_migrations.db -Force }
.\.venv\Scripts\alembic upgrade head
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
.\.venv\Scripts\alembic downgrade base
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
.\.venv\Scripts\alembic upgrade head
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Remove-Item verify_migrations.db -Force -ErrorAction SilentlyContinue
Remove-Item Env:\DATABASE_URL -ErrorAction SilentlyContinue
Pop-Location

Write-Host "`n=== 3/4 Frontend Typecheck & Production Build ===" -ForegroundColor Cyan
Push-Location frontend
if (-not (Test-Path node_modules)) {
    npm install --no-audit --no-fund
}
npm run typecheck
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

Write-Host "`n=== 4/4 Docker Compose Config Check ===" -ForegroundColor Cyan
docker compose config -q
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`nALL CHECKS PASSED!" -ForegroundColor Green
