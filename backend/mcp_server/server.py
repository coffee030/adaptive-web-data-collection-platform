import os
from typing import Any
from urllib.parse import quote

import httpx
from mcp.server.mcpserver import MCPServer

mcp = MCPServer("adaptive-web-data-collection-platform")


class ScopedPlatformClient:
    def __init__(
        self,
        *,
        base_url: str | None = None,
        username: str | None = None,
        password: str | None = None,
        token: str | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.base_url = (
            base_url or os.environ.get("PLATFORM_API_URL", "http://127.0.0.1:8000")
        ).rstrip("/")
        self.username = username or os.environ.get("PLATFORM_USERNAME", "")
        self.password = password or os.environ.get("PLATFORM_PASSWORD", "")
        self._token = token or os.environ.get("PLATFORM_SESSION_TOKEN", "")
        self._transport = transport

    def _client(self) -> httpx.Client:
        if self._transport is not None:
            return httpx.Client(base_url=self.base_url, transport=self._transport, timeout=20.0)
        return httpx.Client(base_url=self.base_url, timeout=20.0)

    def _ensure_token(self, client: httpx.Client) -> str:
        if self._token:
            return self._token
        if not self.username or not self.password:
            raise RuntimeError(
                "Set PLATFORM_SESSION_TOKEN or PLATFORM_USERNAME + PLATFORM_PASSWORD"
            )
        res = client.post(
            "/api/auth/login",
            json={"username": self.username, "password": self.password},
        )
        res.raise_for_status()
        self._token = str(res.json()["token"])
        return self._token

    def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> Any:
        with self._client() as client:
            token = self._ensure_token(client)
            res = client.request(
                method,
                path,
                params=params,
                json=json_body,
                headers={"Authorization": f"Bearer {token}"},
            )
            if res.status_code == 401 and self.username and self.password:
                self._token = ""
                token = self._ensure_token(client)
                res = client.request(
                    method,
                    path,
                    params=params,
                    json=json_body,
                    headers={"Authorization": f"Bearer {token}"},
                )
            res.raise_for_status()
            return res.json()


_default_client = ScopedPlatformClient()


@mcp.tool()
def platform_whoami() -> dict[str, Any]:
    """Return the authenticated user's role, company scope, and allowed workspaces."""
    return _default_client.request("GET", "/api/auth/me")


@mcp.tool()
def harbourline_discover_creators(query: str = "") -> list[dict[str, Any]]:
    """Search creators with separated Track A observations, AI insights, and Track B quotes."""
    params = {"q": query} if query.strip() else None
    return _default_client.request("GET", "/api/harbourline/discovery", params=params)


@mcp.tool()
def harbourline_list_commercial_evidence() -> list[dict[str, Any]]:
    """List authorised company-scoped Track B commercial evidence and firm quotes."""
    return _default_client.request("GET", "/api/harbourline/evidence")


@mcp.tool()
def harbourline_list_research_runs() -> list[dict[str, Any]]:
    """List saved company campaign research runs and budget decisions."""
    return _default_client.request("GET", "/api/harbourline/research/runs")


@mcp.tool()
def harbourline_analyze_campaign(
    keyword: str,
    sector: str = "Dining",
    budget_hkd: int = 20000,
    goal: str = "conversions",
    language: str = "Cantonese",
) -> dict[str, Any]:
    """Run Google Trends-style live KOL scraping and return the full decision & payback report."""
    return _default_client.request(
        "POST",
        "/api/harbourline/analyze",
        json_body={
            "sector": sector,
            "keyword": keyword,
            "budget_hkd": budget_hkd,
            "goal": goal,
            "language": language,
        },
    )


@mcp.tool()
def harbourline_run_research(
    brief_text: str,
    platform: str = "YouTube",
    deliverable: str = "Dedicated Video",
    full_budget_hkd: int = 20000,
    test_budget_hkd: int = 12000,
    mode: str = "standard",
    hybrid_consent: bool = False,
) -> dict[str, Any]:
    """Run Standard, Local Agent, or Hybrid research with deterministic DP budget optimization."""
    return _default_client.request(
        "POST",
        "/api/harbourline/research/run",
        json_body={
            "brief_text": brief_text,
            "market": "Hong Kong",
            "platform": platform,
            "deliverable": deliverable,
            "full_budget_hkd": full_budget_hkd,
            "test_budget_hkd": test_budget_hkd,
            "mode": mode,
            "hybrid_consent": hybrid_consent,
        },
    )


@mcp.tool()
def harbourline_calculate_scenario(
    impressions: int,
    ctr: float,
    cvr: float,
    value_per_conversion_hkd: float,
    spend_hkd: float,
    contribution_margin: float = 0.5,
) -> dict[str, Any]:
    """Deterministically calculate assumption-based ROAS and contribution ROI scenarios."""
    return _default_client.request(
        "POST",
        "/api/harbourline/scenario",
        json_body={
            "impressions": impressions,
            "ctr": ctr,
            "cvr": cvr,
            "value_per_conversion_hkd": value_per_conversion_hkd,
            "spend_hkd": spend_hkd,
            "contribution_margin": contribution_margin,
        },
    )


@mcp.tool()
def core_list_sources() -> list[dict[str, Any]]:
    """List approved Collection Core sources and pinned profile versions (operator/admin only)."""
    return _default_client.request("GET", "/api/core/sources")


@mcp.tool()
def core_list_jobs() -> list[dict[str, Any]]:
    """List Collection Core jobs, worker attempts, and accepted/quarantined counts."""
    return _default_client.request("GET", "/api/core/jobs")


@mcp.tool()
def core_list_records(query: str = "") -> list[dict[str, Any]]:
    """Search accepted Collection Core records with capture provenance references."""
    params = {"q": query} if query.strip() else None
    return _default_client.request("GET", "/api/core/records", params=params)


@mcp.tool()
def core_inspect_evidence(evidence_id: str) -> dict[str, Any]:
    """Inspect original capture SHA-256 digest, config hash, and raw HTML preview (FR15)."""
    return _default_client.request("GET", f"/api/core/evidence/{quote(evidence_id, safe='')}")


@mcp.tool()
def core_check_proxies() -> list[dict[str, Any]]:
    """Run live health and latency checks across authorised proxy endpoints (FR08)."""
    return _default_client.request("POST", "/api/core/proxies/check-all")


@mcp.tool()
def core_list_schedules() -> list[dict[str, Any]]:
    """List recurring scheduled collection jobs (operator/admin only)."""
    return _default_client.request("GET", "/api/core/schedules")


if __name__ == "__main__":
    mcp.run(transport="stdio")
