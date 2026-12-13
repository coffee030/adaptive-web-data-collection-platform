from __future__ import annotations

import ast
import inspect
import re
from pathlib import Path

from fastapi.routing import APIRoute

from app.core.router import build_core_router

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent


def _extract_iter_var_names(call_node: ast.Call) -> set[str]:
    """Return variable names iterated inside `all(...)`."""
    names: set[str] = set()
    if not call_node.args:
        return names
    arg = call_node.args[0]
    if isinstance(arg, (ast.GeneratorExp, ast.ListComp, ast.SetComp)):
        for gen in arg.generators:
            iter_node = gen.iter
            if isinstance(iter_node, ast.Name):
                names.add(iter_node.id)
            elif (
                isinstance(iter_node, ast.Call)
                and isinstance(iter_node.func, ast.Name)
                and iter_node.func.id == "range"
            ):
                # e.g. `for i in range(1, len(curve))` -> `curve`
                for r_arg in iter_node.args:
                    if (
                        isinstance(r_arg, ast.Call)
                        and isinstance(r_arg.func, ast.Name)
                        and r_arg.func.id == "len"
                        and r_arg.args
                        and isinstance(r_arg.args[0], ast.Name)
                    ):
                        names.add(r_arg.args[0].id)
    elif isinstance(arg, ast.Name):
        names.add(arg.id)
    return names


def _is_non_empty_assert_for(assert_stmt: ast.Assert, targets: set[str]) -> bool:
    """Check whether `assert_stmt` asserts non-emptiness for any name in `targets`."""
    test = assert_stmt.test
    if isinstance(test, ast.Name) and test.id in targets:
        return True
    if not isinstance(test, ast.Compare) or len(test.ops) != 1 or len(test.comparators) != 1:
        return False

    left, op, right = test.left, test.ops[0], test.comparators[0]

    def _len_arg_name(node: ast.expr) -> str | None:
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "len"
            and len(node.args) == 1
            and isinstance(node.args[0], ast.Name)
        ):
            return node.args[0].id
        return None

    def _int_val(node: ast.expr) -> int | None:
        if isinstance(node, ast.Constant) and isinstance(node.value, int):
            return node.value
        return None

    left_len = _len_arg_name(left)
    right_len = _len_arg_name(right)
    left_int = _int_val(left)
    right_int = _int_val(right)

    if left_len and left_len in targets and right_int is not None:
        if isinstance(op, ast.Gt) and right_int >= 0:
            return True
        if isinstance(op, (ast.GtE, ast.Eq)) and right_int >= 1:
            return True
        if isinstance(op, ast.NotEq) and right_int == 0:
            return True

    if right_len and right_len in targets and left_int is not None:
        if isinstance(op, ast.Lt) and left_int >= 0:
            return True
        if isinstance(op, (ast.LtE, ast.Eq)) and left_int >= 1:
            return True
        if isinstance(op, ast.NotEq) and left_int == 0:
            return True

    return False


def find_bare_assert_all(tree: ast.AST) -> list[tuple[str, int]]:
    """Return `(func_name, lineno)` for any `assert all(...)` lacking a prior non-empty check."""
    violations: list[tuple[str, int]] = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        asserts = sorted(
            (n for n in ast.walk(node) if isinstance(n, ast.Assert)),
            key=lambda n: n.lineno,
        )
        for idx, stmt in enumerate(asserts):
            if not (
                isinstance(stmt.test, ast.Call)
                and isinstance(stmt.test.func, ast.Name)
                and stmt.test.func.id == "all"
            ):
                continue
            targets = _extract_iter_var_names(stmt.test)
            if not targets:
                violations.append((node.name, stmt.lineno))
                continue
            has_guard = any(_is_non_empty_assert_for(prev, targets) for prev in asserts[:idx])
            if not has_guard:
                violations.append((node.name, stmt.lineno))
    return violations


def find_unmocked_slow_sleeps(
    tree: ast.AST, *, threshold_s: float = 0.5
) -> list[tuple[str, int, float]]:
    """Return `(func_name, lineno, seconds)` for unmocked `time.sleep(x)` with `x > threshold_s`."""
    violations: list[tuple[str, int, float]] = []
    imported_sleep_names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module == "time":
            for alias in node.names:
                if alias.name == "sleep":
                    imported_sleep_names.add(alias.asname or alias.name)

    if not isinstance(tree, ast.Module):
        return violations

    for top_node in tree.body:
        if not isinstance(top_node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue

        sleep_patched = False
        mocked_callbacks: set[str] = set()
        for sub in ast.walk(top_node):
            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Attribute):
                attr = sub.func.attr
                if attr == "setattr":
                    # monkeypatch.setattr(time, "sleep", ...) or monkeypatch.setattr(fn, slow_fn)
                    if (
                        len(sub.args) >= 2
                        and isinstance(sub.args[1], ast.Constant)
                        and sub.args[1].value == "sleep"
                    ):
                        sleep_patched = True
                    if (
                        len(sub.args) >= 2
                        and isinstance(sub.args[0], ast.Constant)
                        and "sleep" in str(sub.args[0].value)
                    ):
                        sleep_patched = True
                    if sub.args and isinstance(sub.args[-1], ast.Name):
                        mocked_callbacks.add(sub.args[-1].id)
                elif attr in {"patch", "object"}:
                    for kw in sub.keywords:
                        if kw.arg in {"side_effect", "new"} and isinstance(kw.value, ast.Name):
                            mocked_callbacks.add(kw.value.id)

        if sleep_patched:
            continue

        mocked_lines: set[int] = set()
        for sub in ast.walk(top_node):
            if (
                isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef))
                and sub is not top_node
                and sub.name in mocked_callbacks
            ):
                for inner in ast.walk(sub):
                    if hasattr(inner, "lineno"):
                        mocked_lines.add(inner.lineno)

        for sub in ast.walk(top_node):
            if not isinstance(sub, ast.Call):
                continue
            is_sleep = (
                isinstance(sub.func, ast.Attribute)
                and sub.func.attr == "sleep"
                and isinstance(sub.func.value, ast.Name)
                and sub.func.value.id == "time"
            ) or (isinstance(sub.func, ast.Name) and sub.func.id in imported_sleep_names)
            if not is_sleep or not sub.args:
                continue
            arg0 = sub.args[0]
            if (
                isinstance(arg0, ast.Constant)
                and isinstance(arg0.value, (int, float))
                and float(arg0.value) > threshold_s
                and sub.lineno not in mocked_lines
            ):
                violations.append((top_node.name, sub.lineno, float(arg0.value)))
    return violations


def test_mcp_server_ast_zero_db_imports() -> None:
    forbidden = ("sqlalchemy", "app.db", "app.models", "psycopg", "sqlite3")
    mcp_dir = BACKEND_DIR / "mcp_server"
    py_files = sorted(mcp_dir.rglob("*.py"))
    assert len(py_files) > 0, "Expected Python modules in backend/mcp_server"

    for py_file in py_files:
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not any(
                        alias.name == p or alias.name.startswith(f"{p}.") for p in forbidden
                    ), f"Forbidden DB import '{alias.name}' in {py_file.name}"
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not any(
                    node.module == p or node.module.startswith(f"{p}.") for p in forbidden
                ), f"Forbidden DB import '{node.module}' in {py_file.name}"


def test_tests_ast_no_vacuous_assert_all_and_no_unmocked_slow_sleeps() -> None:
    tests_dir = BACKEND_DIR / "tests"
    test_files = sorted(tests_dir.rglob("*.py"))
    assert len(test_files) > 0

    all_bare_asserts: list[str] = []
    all_slow_sleeps: list[str] = []
    for tf in test_files:
        tree = ast.parse(tf.read_text(encoding="utf-8"), filename=str(tf))
        for fn_name, lineno in find_bare_assert_all(tree):
            all_bare_asserts.append(f"{tf.name}:{lineno} ({fn_name})")
        for fn_name, lineno, secs in find_unmocked_slow_sleeps(tree):
            all_slow_sleeps.append(f"{tf.name}:{lineno} ({fn_name}, sleep={secs}s)")

    assert not all_bare_asserts, (
        f"Vacuous `assert all(` without non-empty check: {all_bare_asserts}"
    )
    assert not all_slow_sleeps, f"Unmocked time.sleep(>0.5s) found: {all_slow_sleeps}"

    # Verify our AST detectors catch synthetic violations
    bad_assert_tree = ast.parse(
        "def test_bad():\n    items = []\n    assert all(x > 0 for x in items)\n"
    )
    assert len(find_bare_assert_all(bad_assert_tree)) == 1

    bad_sleep_tree = ast.parse("import time\ndef test_slow():\n    time.sleep(1.5)\n")
    assert len(find_unmocked_slow_sleeps(bad_sleep_tree)) == 1


def test_alembic_migrations_single_linear_chain() -> None:
    versions_dir = BACKEND_DIR / "migrations" / "versions"
    mig_files = sorted(versions_dir.glob("*.py"))
    assert len(mig_files) >= 9, f"Expected >= 9 migrations, found {len(mig_files)}"

    rev_to_down: dict[str, str | None] = {}
    children_by_parent: dict[str | None, list[str]] = {}

    for mf in mig_files:
        tree = ast.parse(mf.read_text(encoding="utf-8"), filename=str(mf))
        rev: str | None = None
        down_rev_seen = False
        down_rev: str | None = None

        for stmt in tree.body:
            target_name: str | None = None
            val_node: ast.expr | None = None
            if (
                isinstance(stmt, ast.Assign)
                and len(stmt.targets) == 1
                and isinstance(stmt.targets[0], ast.Name)
            ):
                target_name = stmt.targets[0].id
                val_node = stmt.value
            elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
                target_name = stmt.target.id
                val_node = stmt.value

            if (
                target_name == "revision"
                and isinstance(val_node, ast.Constant)
                and isinstance(val_node.value, str)
            ):
                rev = val_node.value
            elif target_name == "down_revision":
                assert isinstance(val_node, ast.Constant) and (
                    val_node.value is None or isinstance(val_node.value, str)
                ), f"Branching or non-constant down_revision in {mf.name}"
                down_rev_seen = True
                down_rev = val_node.value

        assert rev, f"Missing revision in {mf.name}"
        assert down_rev_seen, f"Missing down_revision in {mf.name}"
        assert rev not in rev_to_down, f"Duplicate revision '{rev}' in {mf.name}"
        rev_to_down[rev] = down_rev
        children_by_parent.setdefault(down_rev, []).append(rev)

    roots = children_by_parent.get(None, [])
    assert len(roots) == 1, f"Expected exactly 1 root migration (down_revision=None), got {roots}"

    for parent, kids in children_by_parent.items():
        assert len(kids) == 1, f"Migration branch/fork detected at parent={parent!r}: {kids}"

    heads = [rev for rev in rev_to_down if rev not in children_by_parent]
    assert len(heads) == 1, f"Expected exactly 1 Alembic head revision, got {heads}"

    visited: list[str] = []
    cur: str | None = roots[0]
    while cur is not None:
        assert cur not in visited, f"Cycle detected at revision {cur}"
        visited.append(cur)
        next_list = children_by_parent.get(cur, [])
        cur = next_list[0] if next_list else None

    assert len(visited) == len(rev_to_down), (
        f"Disconnected migration chain: visited {visited} vs all {list(rev_to_down)}"
    )


def test_core_list_endpoints_expose_include_fixtures_and_ui_defaults_false() -> None:
    expected_paths = {
        "/api/core/sources": "list_sources",
        "/api/core/jobs": "list_jobs",
        "/api/core/schedules": "list_schedules",
    }
    core_router = build_core_router(lambda: None)
    found: dict[str, inspect.Signature] = {}
    for route in core_router.routes:
        if isinstance(route, APIRoute) and "GET" in route.methods and route.path in expected_paths:
            assert route.endpoint.__name__ == expected_paths[route.path]
            found[route.path] = inspect.signature(route.endpoint)

    assert set(found.keys()) == set(expected_paths.keys())
    for path, sig in found.items():
        assert "include_fixtures" in sig.parameters, f"{path} missing include_fixtures query param"
        param = sig.parameters["include_fixtures"]
        assert param.annotation is bool or "bool" in str(param.annotation)

    api_ts = (REPO_ROOT / "frontend" / "src" / "lib" / "api.ts").read_text(encoding="utf-8")
    assert re.search(r"listSources\s*:\s*\(\s*includeFixtures\s*=\s*false\s*\)", api_ts), (
        "frontend api.ts listSources must default includeFixtures = false"
    )
    assert re.search(r"listJobs\s*:\s*\(\s*includeFixtures\s*=\s*false\s*\)", api_ts), (
        "frontend api.ts listJobs must default includeFixtures = false"
    )
    core_ws = (
        REPO_ROOT / "frontend" / "src" / "components" / "CollectionCoreWorkspace.tsx"
    ).read_text(encoding="utf-8")
    assert "useState(false)" in core_ws or "includeFixtures" in core_ws


def test_harbourline_optimizer_deterministic_no_llm_or_http_imports() -> None:
    optimizer_path = BACKEND_DIR / "app" / "harbourline" / "optimizer.py"
    tree = ast.parse(optimizer_path.read_text(encoding="utf-8"), filename=str(optimizer_path))
    forbidden_tokens = {"llm", "httpx", "openai", "google", "ai", "anthropic", "litellm"}

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                parts = {p.lower() for p in alias.name.split(".")}
                overlap = parts & forbidden_tokens
                assert not overlap, (
                    f"Forbidden non-deterministic import '{alias.name}' in optimizer.py"
                )
        elif isinstance(node, ast.ImportFrom) and node.module:
            parts = {p.lower() for p in node.module.split(".")}
            overlap = parts & forbidden_tokens
            assert not overlap, (
                f"Forbidden non-deterministic import '{node.module}' in optimizer.py"
            )


def test_mcp_server_ast_quotes_dynamic_path_params() -> None:
    """Every dynamic f-string segment in MCP URL paths must use `quote(..., safe='')`."""
    mcp_file = BACKEND_DIR / "mcp_server" / "server.py"
    tree = ast.parse(mcp_file.read_text(encoding="utf-8"), filename=str(mcp_file))
    violations: list[str] = []

    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "request"
            and len(node.args) >= 2
            and isinstance(node.args[1], ast.JoinedStr)
        ):
            for part in node.args[1].values:
                if isinstance(part, ast.FormattedValue):
                    is_quoted = (
                        isinstance(part.value, ast.Call)
                        and isinstance(part.value.func, ast.Name)
                        and part.value.func.id == "quote"
                    )
                    if not is_quoted:
                        violations.append(f"server.py:{part.lineno} unquoted f-string path arg")

    assert not violations, (
        f"MCP URL path parameters must use urllib.parse.quote(..., safe=''): {violations}"
    )


def test_mcp_catalog_and_copilot_tools_match_mcp_server_ast() -> None:
    """Every tool in /api/core/mcp/catalog and Copilot MCP_TOOL_SPECS must exist in server.py."""
    mcp_file = BACKEND_DIR / "mcp_server" / "server.py"
    tree = ast.parse(mcp_file.read_text(encoding="utf-8"), filename=str(mcp_file))

    server_tools: set[str] = set()
    for node in tree.body:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        for dec in node.decorator_list:
            if (
                isinstance(dec, ast.Call)
                and isinstance(dec.func, ast.Attribute)
                and dec.func.attr == "tool"
                and isinstance(dec.func.value, ast.Name)
                and dec.func.value.id == "mcp"
            ):
                server_tools.add(node.name)

    assert len(server_tools) >= 13, f"Expected >= 13 @mcp.tool() functions, got {server_tools}"

    core_router = build_core_router(lambda: None)
    catalog_endpoint = None
    for route in core_router.routes:
        if isinstance(route, APIRoute) and route.path == "/api/core/mcp/catalog":
            catalog_endpoint = route.endpoint
            break
    assert catalog_endpoint is not None
    catalog_payload = catalog_endpoint(None)
    catalog_names = {str(t["name"]) for t in catalog_payload["tools"]}
    assert len(catalog_names) > 0
    assert catalog_names == server_tools, (
        f"MCP catalog drifted from server.py: extra={catalog_names - server_tools}, "
        f"missing={server_tools - catalog_names}"
    )

    from app.ai.copilot import MCP_TOOL_SPECS

    copilot_names = {str(t["name"]) for t in MCP_TOOL_SPECS}
    assert len(copilot_names) > 0
    missing_in_server = copilot_names - server_tools
    assert not missing_in_server, (
        f"Copilot MCP_TOOL_SPECS references unknown MCP tools: {missing_in_server}"
    )
