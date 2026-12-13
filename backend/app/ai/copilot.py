import json
import math
import re
import time
from typing import Any

import httpx

from app.ai.analyzer import _extract_json_text, call_llm_text, redact_secret, resolve_llm_config
from app.models import CORE_ROLES, User, UserRole
from mcp_server.server import ScopedPlatformClient

MCP_TOOL_SPECS: list[dict[str, Any]] = [
    {
        "name": "platform_whoami",
        "scope": "both",
        "method": "GET",
        "path": "/api/auth/me",
        "description": "Return authenticated user's role, company_id, and allowed workspaces.",
        "parameters": {},
    },
    {
        "name": "harbourline_discover_creators",
        "scope": "harbourline",
        "method": "GET",
        "path": "/api/harbourline/discovery",
        "description": "Search Track A public creators with AI insights and Track B quotes.",
        "parameters": {"query": "optional search keyword string"},
    },
    {
        "name": "harbourline_list_commercial_evidence",
        "scope": "harbourline",
        "method": "GET",
        "path": "/api/harbourline/evidence",
        "description": "List verified company-scoped Track B commercial evidence and firm quotes.",
        "parameters": {},
    },
    {
        "name": "harbourline_list_research_runs",
        "scope": "harbourline",
        "method": "GET",
        "path": "/api/harbourline/research/runs",
        "description": "List saved company campaign research runs and budget decisions.",
        "parameters": {},
    },
    {
        "name": "harbourline_analyze_campaign",
        "scope": "harbourline",
        "method": "POST",
        "path": "/api/harbourline/analyze",
        "description": "Run live HK KOL discovery + deterministic DP budget & payback report.",
        "parameters": {
            "keyword": "required search keyword (e.g. 深水埗點心)",
            "sector": "optional category (default Dining)",
            "budget_hkd": "optional integer HKD budget >= 3000 (default 20000)",
            "goal": "optional: awareness | conversions | store_visits",
            "language": "optional: Cantonese | English",
        },
    },
    {
        "name": "harbourline_calculate_scenario",
        "scope": "harbourline",
        "method": "POST",
        "path": "/api/harbourline/scenario",
        "description": "Deterministically calculate ROAS, contribution ROI, and payback period.",
        "parameters": {
            "impressions": "integer views/impressions",
            "ctr": "float 0-1 (e.g. 0.018)",
            "cvr": "float 0-1 (e.g. 0.03)",
            "value_per_conversion_hkd": "float AOV in HKD",
            "spend_hkd": "float ad spend in HKD",
            "contribution_margin": "float 0-1 (default 0.5)",
        },
    },
    {
        "name": "core_list_sources",
        "scope": "core",
        "method": "GET",
        "path": "/api/core/sources",
        "description": "List approved Collection Core sources, rate limits, and profile versions.",
        "parameters": {},
    },
    {
        "name": "core_list_jobs",
        "scope": "core",
        "method": "GET",
        "path": "/api/core/jobs",
        "description": "List Collection Core jobs with status, worker, and record counts.",
        "parameters": {"include_fixtures": "optional boolean (default false)"},
    },
    {
        "name": "core_list_records",
        "scope": "core",
        "method": "GET",
        "path": "/api/core/records",
        "description": "Search accepted scraped records with capture provenance references.",
        "parameters": {"query": "optional search keyword string"},
    },
    {
        "name": "core_check_proxies",
        "scope": "core",
        "method": "POST",
        "path": "/api/core/proxies/check-all",
        "description": "Run live health and latency checks across authorised proxy endpoints.",
        "parameters": {},
    },
    {
        "name": "core_list_schedules",
        "scope": "core",
        "method": "GET",
        "path": "/api/core/schedules",
        "description": "List recurring scheduled scraping jobs and their next run times.",
        "parameters": {},
    },
]

TOOL_SPEC_BY_NAME = {t["name"]: t for t in MCP_TOOL_SPECS}

_CURRENCY_PREFIX_RE = re.compile(r"^(?:hk\$|hkd|\$|港幣|港元)\s*", re.IGNORECASE)


def _parse_numeric_str(val: Any) -> tuple[float, bool] | None:
    if val is None:
        return None
    if isinstance(val, bool):
        raise ValueError(f"Invalid boolean numeric argument: {val!r}")
    if isinstance(val, (int, float)):
        fval = float(val)
        if not math.isfinite(fval):
            raise ValueError(f"Non-finite numeric argument: {val!r}")
        return fval, False
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return None
        is_pct = s.endswith("%")
        if is_pct:
            s = s[:-1].strip()
        s = _CURRENCY_PREFIX_RE.sub("", s).replace(",", "").strip()
        if not s:
            raise ValueError(f"Invalid numeric argument: {val!r}")
        fval = float(s)
        if not math.isfinite(fval):
            raise ValueError(f"Non-finite numeric argument: {val!r}")
        return fval, is_pct
    raise ValueError(f"Invalid numeric argument type: {type(val).__name__}")


def _safe_int(val: Any, default: int, *, min_val: int = 0) -> int:
    parsed = _parse_numeric_str(val)
    if parsed is None:
        return max(min_val, default)
    num, is_pct = parsed
    if is_pct:
        raise ValueError(f"Expected integer, got percentage: {val!r}")
    return max(min_val, int(round(num)))


def _safe_float(val: Any, default: float, *, min_val: float = 0.0) -> float:
    parsed = _parse_numeric_str(val)
    if parsed is None:
        return max(min_val, default)
    num, is_pct = parsed
    if is_pct:
        num = num / 100.0
    return max(min_val, num)


def list_tools_for_user(user: User) -> list[dict[str, Any]]:
    is_core = UserRole(user.role) in CORE_ROLES
    allowed_scope = "core" if is_core else "harbourline"
    return [t for t in MCP_TOOL_SPECS if t["scope"] in {"both", allowed_scope}]


def _execute_mcp_tool(
    client: ScopedPlatformClient,
    tool_name: str,
    arguments: dict[str, Any],
) -> dict[str, Any]:
    spec = TOOL_SPEC_BY_NAME.get(tool_name)
    t0 = time.perf_counter()
    if spec is None:
        return {
            "tool_name": tool_name,
            "arguments": arguments,
            "http_endpoint": "unknown",
            "status": "error",
            "duration_ms": 0,
            "summary": f"Unknown MCP tool: {tool_name}",
            "data": None,
        }

    method = spec["method"]
    path = spec["path"]
    params: dict[str, Any] | None = None
    json_body: dict[str, Any] | None = None

    try:
        if tool_name in {"harbourline_discover_creators", "core_list_records"}:
            q = str(arguments.get("query") or arguments.get("q") or "").strip()
            params = {"q": q} if q else None
        elif tool_name == "core_list_jobs":
            inc = bool(arguments.get("include_fixtures", False))
            params = {"include_fixtures": str(inc).lower()}
        elif tool_name == "harbourline_analyze_campaign":
            json_body = {
                "keyword": str(arguments.get("keyword") or "香港美食").strip(),
                "sector": str(arguments.get("sector") or "Dining").strip(),
                "budget_hkd": _safe_int(arguments.get("budget_hkd"), 20000, min_val=3000),
                "goal": str(arguments.get("goal") or "conversions"),
                "language": str(arguments.get("language") or "Cantonese"),
            }
        elif tool_name == "harbourline_calculate_scenario":
            json_body = {
                "impressions": _safe_int(arguments.get("impressions"), 50000, min_val=0),
                "ctr": _safe_float(arguments.get("ctr"), 0.018, min_val=0.0),
                "cvr": _safe_float(arguments.get("cvr"), 0.03, min_val=0.0),
                "value_per_conversion_hkd": _safe_float(
                    arguments.get("value_per_conversion_hkd"), 300.0, min_val=0.0
                ),
                "spend_hkd": _safe_float(arguments.get("spend_hkd"), 10000.0, min_val=0.0),
                "contribution_margin": _safe_float(
                    arguments.get("contribution_margin"), 0.5, min_val=0.0
                ),
            }

        result = client.request(method, path, params=params, json_body=json_body)
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        if isinstance(result, list):
            summary = f"Returned {len(result)} items"
            compact: Any = result[:8]
        elif isinstance(result, dict):
            summary = f"Returned object ({len(result)} keys)"
            if "report" in result and isinstance(result["report"], dict):
                rep = result["report"]
                compact = {
                    "run_id": result.get("run_id"),
                    "cached": result.get("cached"),
                    "executive_summary": rep.get("executive_summary"),
                    "top_kols": [
                        {
                            "creator_name": k.get("creator_name"),
                            "observed_views": k.get("observed_views"),
                            "quote_hkd": k.get("quote_hkd"),
                            "pricing_basis": k.get("pricing_basis"),
                        }
                        for k in (rep.get("kol_recommendations") or [])[:6]
                    ],
                }
            else:
                compact = result
        else:
            summary = "OK"
            compact = result
        return {
            "tool_name": tool_name,
            "arguments": arguments,
            "http_endpoint": f"{method} {path}",
            "status": "ok",
            "duration_ms": elapsed_ms,
            "summary": summary,
            "data": compact,
        }
    except httpx.HTTPStatusError as exc:
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        code = exc.response.status_code
        detail = ""
        try:
            detail = str(exc.response.json().get("detail", ""))
        except Exception:
            detail = exc.response.text[:160]
        return {
            "tool_name": tool_name,
            "arguments": arguments,
            "http_endpoint": f"{method} {path}",
            "status": "forbidden" if code == 403 else "error",
            "duration_ms": elapsed_ms,
            "summary": f"HTTP {code}: {detail or 'Request rejected'}",
            "data": {"http_status": code, "detail": detail},
        }
    except Exception as exc:
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return {
            "tool_name": tool_name,
            "arguments": arguments,
            "http_endpoint": f"{method} {path}",
            "status": "error",
            "duration_ms": elapsed_ms,
            "summary": str(exc)[:200],
            "data": None,
        }


def run_copilot_turn(
    *,
    message: str,
    history: list[dict[str, str]],
    user: User,
    scoped_client: ScopedPlatformClient,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    cfg = resolve_llm_config()
    available_tools = list_tools_for_user(user)
    tool_catalog_json = json.dumps(
        [
            {
                "name": t["name"],
                "description": t["description"],
                "parameters": t["parameters"],
            }
            for t in available_tools
        ],
        ensure_ascii=False,
    )

    if not cfg["configured"]:
        return {
            "reply": (
                "AI Copilot 需要先在 `.env` 設定 `LLM_API_KEY`"
                "（支援 OpenRouter `sk-or-...` 或 Gemini）。"
                "設定後即可用廣東話或英文直接呼叫平台 MCP 工具。"
            ),
            "provider": cfg["provider"],
            "model": cfg["model"],
            "tool_calls": [],
        }

    role_scope = (
        f"Collection Core ({user.role})"
        if UserRole(user.role) in CORE_ROLES
        else f"Harbourline Advertiser (company_id={user.company_id})"
    )

    planner_system = (
        "You are the in-app AI Copilot for the Adaptive Web Data Collection Platform "
        f"(Harbourline & Collection Core). Active user scope: {role_scope}.\n"
        "You MUST answer in the user's language (Traditional Chinese / Cantonese or English). "
        "NEVER fabricate data or do manual ROI math — always call the MCP tools below.\n"
        f"Available MCP tools (HTTP-scoped to this user): {tool_catalog_json}\n\n"
        "Respond with ONLY a valid JSON object:\n"
        '{"thought": "brief reasoning", '
        '"tool_calls": [{"name": "tool_name", "arguments": {}}], '
        '"direct_answer": "optional answer if no tool is needed"}\n'
        "Use at most 3 tool_calls. If the user asks about live data, jobs, creators, quotes, "
        "proxies, schedules, or ROI calculations, populate tool_calls."
    )

    planner_messages: list[dict[str, str]] = [{"role": "system", "content": planner_system}]
    for h in history[-6:]:
        role = h.get("role")
        content = str(h.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            planner_messages.append({"role": role, "content": content[:1200]})
    planner_messages.append({"role": "user", "content": message})

    try:
        raw_plan, used_provider, used_model = call_llm_text(
            planner_messages, temperature=0.1, json_mode=False, http_client=http_client
        )
    except Exception as exc:
        safe = redact_secret(str(exc), cfg["api_key"])
        return {
            "reply": f"AI 模型暫時無法回應：{safe[:220]}",
            "provider": cfg["provider"],
            "model": cfg["model"],
            "tool_calls": [],
        }

    planned_calls: list[dict[str, Any]] = []
    direct_answer = ""
    try:
        plan_obj = json.loads(_extract_json_text(raw_plan))
        if isinstance(plan_obj, dict):
            raw_calls = plan_obj.get("tool_calls") or []
            if isinstance(raw_calls, list):
                for c in raw_calls[:3]:
                    if isinstance(c, dict) and c.get("name"):
                        planned_calls.append(
                            {
                                "name": str(c["name"]),
                                "arguments": c.get("arguments")
                                if isinstance(c.get("arguments"), dict)
                                else {},
                            }
                        )
            direct_answer = str(plan_obj.get("direct_answer") or "").strip()
    except Exception:
        direct_answer = raw_plan.strip()

    if not planned_calls:
        return {
            "reply": direct_answer or raw_plan.strip() or "收到，請問你想查詢邊部分數據？",
            "provider": used_provider,
            "model": used_model,
            "tool_calls": [],
        }

    executed_cards: list[dict[str, Any]] = []
    for call in planned_calls:
        card = _execute_mcp_tool(scoped_client, call["name"], call["arguments"])
        executed_cards.append(card)

    synth_system = (
        "You are the Harbourline & Collection Core AI Copilot. "
        "Summarize the REAL MCP tool execution results below clearly and concisely in the user's "
        "language (Traditional Chinese/Cantonese or English). Quote exact numbers from tool "
        "outputs; never invent figures or claim success if a tool returned HTTP 403/error."
    )
    tool_results_text = json.dumps(executed_cards, ensure_ascii=False)[:8000]
    synth_messages = [
        {"role": "system", "content": synth_system},
        {
            "role": "user",
            "content": f"User request: {message}\n\nMCP tool results:\n{tool_results_text}",
        },
    ]
    try:
        final_reply, used_provider, used_model = call_llm_text(
            synth_messages, temperature=0.2, json_mode=False, http_client=http_client
        )
    except Exception:
        final_reply = "已完成以下 MCP 工具呼叫，請查看上方即時回傳結果。"

    return {
        "reply": final_reply.strip(),
        "provider": used_provider,
        "model": used_model,
        "tool_calls": executed_cards,
    }
