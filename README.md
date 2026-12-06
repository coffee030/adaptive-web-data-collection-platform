# Adaptive Scalable and Observable Web Data Collection Platform (`v2`)

Clean rebuild of our FYP platform (**Collection Core** + **AI Analysis Layer** + **Harbourline Advertiser Workspace** + **MCP Server**).

## For Teammates: How We Work on `v2`

This repo is configured so every teammate's AI coding agent (Antigravity, Claude Code, Cursor, OpenCode) automatically follows the exact same **3-Layer Agent Setup**:

1. **Layer 1 — Core Workflow (`AGENTS.md`, `FEATURE_MAP.md`, `.agents/skills/`):**
   - **Poteto Pyramid:** Architecture & static checks first, empirical runtime verification before claiming done, no useless comments, periodic codebase gardening.
   - **Matt Pocock Skills:** `to-spec` (requirement alignment), `implement-spec`, `tdd`, `code-review`.
2. **Layer 2 — Frontend UI (`DESIGN.md`, `.agents/skills/emil-design-eng/`):**
   - React + TypeScript + Tailwind + `shadcn/ui` + Emil Kowalski design engineering polish.
3. **Layer 3 — FYP Runtime Stack:**
   - FastAPI, PostgreSQL (SQLAlchemy + Alembic), Redis, Celery, `Scrapling`, AI Analysis Layer (LLM API via `.env`), MCP Server, Docker Compose (Windows 11 / WSL 2).

## Quick Start (Windows 11 + Docker Desktop)
1. Copy `.env.example` to `.env` (optional: add a free Gemini key from `https://aistudio.google.com/apikey` to `LLM_API_KEY=` for live AI Insights).
2. Boot the full 8-container stack:
   ```powershell
   docker compose up -d --build
   ```
3. Open **http://localhost:3000** (Demo accounts: `planner_dining` / `planner123`, `planner_skincare` / `planner123`, `operator` / `operator123`, `admin` / `admin123`).
4. Run all automated checks on your PC:
   ```powershell
   .\verify.ps1
   ```
5. Connect an external AI Agent via MCP: see `mcp_config.example.json` (`python -m mcp_server.server`).
6. Run the repeatable `NFR01` 1 / 2 / 4 Celery worker scaling benchmark:
   ```powershell
   backend\.venv\Scripts\python.exe scripts\benchmark_scaling.py --jobs 12
   ```

## Branching Rules
- **`v2`** is our clean rebuild trunk. Do **not** merge legacy `main` or `codex/*` branches into `v2`.
- Create a short-lived feature branch per slice (e.g., `v2/slice-1-skeleton`), run all verification checks in `FEATURE_MAP.md`, and merge via PR.
