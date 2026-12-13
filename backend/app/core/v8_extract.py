from __future__ import annotations

import hashlib
import re
from collections.abc import Callable
from typing import Any
from urllib.parse import urlparse

import httpx
from scrapling.parser import Selector

from app.core.scraper import (
    DEFAULT_SCRAPER_HEADERS,
    SEMANTIC_GROUP_HINTS,
    SKIP_CONTAINER_TAGS,
    _detect_access_wall,
    _first_good_class,
    _has_ancestor_tag,
    _parent_scope_selector,
    _split_classes,
    _walk_descendants,
    canonicalize_url,
    css_first_match,
    fetch_with_validated_redirects,
    load_robots_parser,
    render_js_page,
    validate_target_url,
)

_PRICE_RE = re.compile(
    r"(?:HK\$|US\$|RMB|CNY|NT\$|£|€|¥|\$)\s*\d[\d,]*(?:\.\d{1,2})?"
    r"|\d[\d,]*(?:\.\d{1,2})?\s*(?:HKD|USD|RMB|CNY|元)",
    re.IGNORECASE,
)
_RATING_RE = re.compile(
    r"(?:\b\d(?:\.\d+)?\s*/\s*(?:5|10|100)\b|\b\d(?:\.\d+)?\s*(?:stars?|分|★)\b|★+)",
    re.IGNORECASE,
)
_ISO_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
_STAR_WORDS = {"one": "1/5", "two": "2/5", "three": "3/5", "four": "4/5", "five": "5/5"}

_SEMANTIC_FIELD_SPECS: dict[str, tuple[str, ...]] = {
    "title": (
        "title", "name", "headline", "heading", "subject", "product", "item", "quote",
        "標題", "名稱",
    ),
    "price": (
        "price", "cost", "amount", "currency", "fee", "hkd", "usd",
        "價格", "價錢", "售價",
    ),
    "rating": ("rating", "star", "stars", "score", "review", "grade", "評分", "星級"),
    "url": ("url", "link", "href", "website", "uri", "連結", "網址"),
    "author": (
        "author", "creator", "byline", "user", "seller", "brand",
        "channel", "publisher", "site", "sitestr", "作者", "來源",
    ),
    "date": (
        "date", "time", "published", "published_at", "created", "updated", "age", "posted",
        "日期", "時間",
    ),
    "stock": ("stock", "avail", "instock", "availability", "status", "庫存", "狀態"),
    "summary": (
        "summary", "desc", "description", "excerpt", "snippet", "bio", "detail",
        "摘要", "描述",
    ),
    "category": ("category", "tag", "tags", "genre", "badge", "label", "topic", "分類", "標籤"),
    "views": ("views", "view", "likes", "points", "comments", "count", "瀏覽", "點擊"),
}


def _normalize_field_token(field_name: str) -> str:
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]+", "_", field_name.strip().lower()).strip("_")


def _has_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in text)


def _classify_semantic_kind(field_name: str) -> str:
    tok = _normalize_field_token(field_name)
    parts = [p for p in tok.split("_") if p]
    for kind, aliases in _SEMANTIC_FIELD_SPECS.items():
        if (
            tok in aliases
            or any(part in aliases for part in parts)
            or any(_has_cjk(alias) and alias in tok for alias in aliases)
        ):
            return kind
    return tok


def _clean_text(el: Any) -> str:
    if el is None:
        return ""
    raw = el.get_all_text() if hasattr(el, "get_all_text") else getattr(el, "text", "")
    return " ".join(str(raw or "").split()).strip()


def _element_attr_blob(el: Any) -> str:
    attrib = getattr(el, "attrib", {}) or {}
    parts = [
        " ".join(_split_classes(el)),
        str(attrib.get("id", "") or ""),
        str(attrib.get("itemprop", "") or ""),
        str(attrib.get("data-field", "") or ""),
        str(attrib.get("data-testid", "") or ""),
        str(attrib.get("aria-label", "") or ""),
        str(attrib.get("name", "") or ""),
    ]
    return " ".join(parts).lower()


def _extract_value_from_element(el: Any, kind: str, page_url: str) -> str | None:
    if el is None:
        return None
    tag = str(getattr(el, "tag", "") or "").lower()
    attrib = getattr(el, "attrib", {}) or {}
    text = _clean_text(el)

    if kind == "url":
        href = str(attrib.get("href", "") or "").strip()
        if not href and tag != "a":
            anchor = css_first_match(el, "a[href]")
            if anchor is not None:
                href = str((getattr(anchor, "attrib", {}) or {}).get("href", "") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            return None
        try:
            return canonicalize_url(href, page_url)
        except ValueError:
            return None

    if kind == "rating":
        classes = [c.lower() for c in _split_classes(el)]
        if any("star" in c or "rating" in c for c in classes):
            for c in classes:
                if c in _STAR_WORDS:
                    return _STAR_WORDS[c]
        aria = str(attrib.get("aria-label", "") or attrib.get("title", "") or "").strip()
        if aria and not text:
            return aria
        if text:
            return text
        return None

    if kind == "date":
        dt = str(attrib.get("datetime", "") or "").strip()
        if dt:
            return dt
        return text or None

    if kind == "title":
        if tag == "a":
            title_attr = str(attrib.get("title", "") or "").strip()
            if title_attr and (not text or len(title_attr) >= len(text)):
                return title_attr
        anchor = css_first_match(el, "a[title]") if tag != "a" else None
        if anchor is not None:
            t_attr = str((getattr(anchor, "attrib", {}) or {}).get("title", "") or "").strip()
            if t_attr and len(t_attr) >= len(text):
                return t_attr
        return text or None

    if kind == "price":
        if text:
            match = _PRICE_RE.search(text)
            if match:
                return match.group(0).strip()
        return text or None

    return text or None


def _score_candidate_for_field(
    el: Any, field_name: str, kind: str, page_url: str
) -> tuple[float, str | None]:
    tag = str(getattr(el, "tag", "") or "").lower()
    if tag in SKIP_CONTAINER_TAGS:
        return 0.0, None
    blob = _element_attr_blob(el)
    text = _clean_text(el)
    norm_field = _normalize_field_token(field_name)
    el_children = [
        c
        for c in (getattr(el, "children", []) or [])
        if str(getattr(c, "tag", "") or "").lower() not in SKIP_CONTAINER_TAGS
    ]
    is_leaf_like = len(el_children) == 0 or (len(text) <= 80 and "\n" not in text)

    val = _extract_value_from_element(el, kind, page_url)
    if not val:
        return 0.0, None

    score = 0.0
    if norm_field and norm_field in blob:
        score += 45.0

    if kind == "title":
        if tag in {"h1", "h2", "h3", "h4", "h5"}:
            score += 55.0
        if any(k in blob for k in ("title", "headline", "heading", "name", "subject", "quote")):
            score += 45.0
        if (
            tag == "a"
            and str((getattr(el, "attrib", {}) or {}).get("href", "") or "").strip()
            and len(val) >= 4
        ):
            score += 22.0
    elif kind == "url":
        if tag == "a" or css_first_match(el, "a[href]") is not None:
            score += 50.0
            if el.parent is not None and str(getattr(el.parent, "tag", "") or "").lower() in {
                "h1",
                "h2",
                "h3",
                "h4",
            }:
                score += 20.0
    elif kind == "price":
        if any(k in blob for k in ("price", "cost", "amount", "currency")):
            score += 60.0
        if _PRICE_RE.search(text) and is_leaf_like:
            score += 50.0
    elif kind == "rating":
        if any(k in blob for k in ("rating", "star", "score", "review")):
            score += 60.0
        if _RATING_RE.search(text) and is_leaf_like:
            score += 45.0
    elif kind == "author":
        if is_leaf_like and (
            any(
                k in blob
                for k in ("author", "creator", "byline", "user", "seller", "brand", "sitestr")
            )
            or tag in {"cite", "small"}
        ):
            score += 55.0
    elif kind == "date":
        if tag == "time" or (
            is_leaf_like and any(k in blob for k in ("date", "time", "published", "age"))
        ):
            score += 55.0
        if _ISO_DATE_RE.search(text) and is_leaf_like:
            score += 40.0
    elif kind == "stock":
        if is_leaf_like and any(k in blob for k in ("stock", "avail", "instock", "status")):
            score += 55.0
    elif kind == "summary":
        if (tag == "p" or is_leaf_like) and any(
            k in blob for k in ("summary", "desc", "excerpt", "snippet", "detail")
        ):
            score += 50.0
        elif tag == "p" and len(text) >= 12 and not _PRICE_RE.search(text):
            score += 28.0
    elif kind == "category":
        if is_leaf_like and any(k in blob for k in ("tag", "category", "genre", "badge", "label")):
            score += 50.0
    elif kind == "views" and is_leaf_like and any(
        k in blob for k in ("view", "like", "point", "comment", "count")
    ):
        score += 50.0

    if score > 0 and is_leaf_like:
        score += 5.0
    if score > 0 and len(el_children) == 0:
        score += 18.0
    return score, val


def _extract_from_html_tables(
    selector: Selector, page_url: str, fields: list[str]
) -> tuple[float, list[dict[str, str | None]]]:
    best_score = -1.0
    best_rows: list[dict[str, str | None]] = []

    for table in selector.css("table"):
        if _has_ancestor_tag(table, {"nav", "footer"}):
            continue
        all_trs = table.css("tr")
        if len(all_trs) < 2:
            continue

        header_cells: list[str] = []
        data_trs: list[Any] = []
        for idx, tr in enumerate(all_trs):
            ths = tr.css("th")
            tds = tr.css("td")
            if idx == 0 and ths and not tds:
                header_cells = [_clean_text(th) for th in ths]
            elif tds:
                data_trs.append(tr)

        if len(data_trs) < 2:
            continue

        # Map each requested field to a column index
        col_map: dict[str, int] = {}
        used_cols: set[int] = set()
        if header_cells:
            for field in fields:
                kind = _classify_semantic_kind(field)
                norm_f = _normalize_field_token(field)
                aliases = _SEMANTIC_FIELD_SPECS.get(kind, (norm_f,))
                matched_idx: int | None = None
                for ci, h_text in enumerate(header_cells):
                    if ci in used_cols:
                        continue
                    h_norm = _normalize_field_token(h_text)
                    h_parts = [p for p in h_norm.split("_") if p]
                    if h_norm == norm_f or (
                        norm_f and (norm_f in h_parts or (_has_cjk(norm_f) and norm_f in h_norm))
                    ):
                        matched_idx = ci
                        break
                    if any(
                        a == h_norm or a in h_parts or (_has_cjk(a) and a in h_norm)
                        for a in aliases
                    ):
                        matched_idx = ci
                        break
                if matched_idx is not None:
                    col_map[field] = matched_idx
                    used_cols.add(matched_idx)

        # Fallback positional slots for unmapped fields
        max_cols = max(len(tr.css("td, th")) for tr in data_trs)
        next_col = 0
        for field in fields:
            if field in col_map:
                continue
            while next_col in used_cols and next_col < max_cols:
                next_col += 1
            if next_col < max_cols:
                col_map[field] = next_col
                used_cols.add(next_col)
                next_col += 1

        rows: list[dict[str, str | None]] = []
        populated_cells = 0
        for tr in data_trs:
            cells = tr.css("td, th")
            row_obj: dict[str, str | None] = {}
            for field in fields:
                ci = col_map.get(field)
                if ci is None or ci >= len(cells):
                    row_obj[field] = None
                    continue
                kind = _classify_semantic_kind(field)
                cell = cells[ci]
                val = _extract_value_from_element(cell, kind, page_url)
                if val:
                    populated_cells += 1
                row_obj[field] = val
            if any(v is not None for v in row_obj.values()):
                rows.append(row_obj)

        if len(rows) < 2:
            continue
        header_bonus = 30.0 if header_cells else 0.0
        coverage = populated_cells / max(1, len(rows) * len(fields))
        score = header_bonus + coverage * 80.0 + min(len(rows), 50) * 1.5
        if score > best_score:
            best_score = score
            best_rows = rows

    return best_score, best_rows


def _discover_repeating_groups(selector: Selector) -> list[tuple[str, list[Any]]]:
    groups: list[tuple[str, list[Any]]] = []
    seen_sel: set[str] = set()
    body_nodes = selector.css("body")
    roots = [body_nodes[0]] + selector.css("body *") if body_nodes else selector.css("*")

    for parent in roots[:600]:
        p_tag = str(getattr(parent, "tag", "") or "").lower()
        if p_tag in SKIP_CONTAINER_TAGS:
            continue
        children = [
            c
            for c in (getattr(parent, "children", []) or [])
            if str(getattr(c, "tag", "") or "").lower() not in SKIP_CONTAINER_TAGS | {"a", "span"}
        ]
        if len(children) < 2:
            continue

        grouped: dict[tuple[str, str | None], list[Any]] = {}
        for child in children:
            c_tag = str(getattr(child, "tag", "") or "").lower()
            if not c_tag:
                continue
            cls = _first_good_class(child)
            grouped.setdefault((c_tag, cls), []).append(child)

        parent_scope = _parent_scope_selector(parent)
        for (c_tag, cls), grp in grouped.items():
            if len(grp) < 2:
                continue
            if cls:
                sel = f"{c_tag}.{cls}"
                matched_global = selector.css(sel)
                if parent_scope and len(matched_global) > max(len(grp) * 2, len(grp) + 6):
                    sel = f"{parent_scope} > {c_tag}.{cls}"
            elif parent_scope and c_tag in {"article", "li", "tr", "div", "blockquote", "section"}:
                sel = f"{parent_scope} > {c_tag}"
            elif c_tag in {"article", "blockquote", "tr"}:
                sel = c_tag
            else:
                continue
            if sel not in seen_sel:
                seen_sel.add(sel)
                try:
                    matched = selector.css(sel)
                except Exception:
                    continue
                if len(matched) >= 2:
                    groups.append((sel, matched))
    return groups


def _extract_from_group(
    nodes: list[Any], page_url: str, fields: list[str]
) -> tuple[float, list[dict[str, str | None]]]:
    rows: list[dict[str, str | None]] = []
    semantic_hits = 0
    populated_cells = 0

    for node in nodes:
        descs = [node] + _walk_descendants(node, max_depth=5)
        used_indices: set[int] = set()
        row_obj: dict[str, str | None] = {}

        # Pass 1: semantic match per requested field
        unmatched_fields: list[str] = []
        for field in fields:
            kind = _classify_semantic_kind(field)
            best_idx: int | None = None
            best_score = 0.0
            best_val: str | None = None
            for idx, el in enumerate(descs):
                if idx == 0 and kind != "url" and len(descs) > 1:
                    continue
                if idx in used_indices and kind != "url":
                    continue
                sc, val = _score_candidate_for_field(el, field, kind, page_url)
                if sc > best_score and val:
                    best_score = sc
                    best_idx = idx
                    best_val = val

            if best_idx is not None and best_val is not None and best_score >= 20.0:
                row_obj[field] = best_val
                if kind != "url":
                    used_indices.add(best_idx)
                semantic_hits += 1
                populated_cells += 1
            else:
                unmatched_fields.append(field)

        # Pass 2: fallback column slots from remaining leaf descendants in DOM order
        if unmatched_fields:
            leaf_slots: list[tuple[int, Any, str]] = []
            for idx, el in enumerate(descs):
                if idx == 0 or idx in used_indices:
                    continue
                tag = str(getattr(el, "tag", "") or "").lower()
                if tag in SKIP_CONTAINER_TAGS:
                    continue
                children = [
                    c
                    for c in (getattr(el, "children", []) or [])
                    if str(getattr(c, "tag", "") or "").lower() not in SKIP_CONTAINER_TAGS
                ]
                txt = _clean_text(el)
                if not children and txt and len(txt) <= 240:
                    leaf_slots.append((idx, el, txt))

            slot_cursor = 0
            for field in unmatched_fields:
                kind = _classify_semantic_kind(field)
                val: str | None = None
                while slot_cursor < len(leaf_slots):
                    s_idx, s_el, s_txt = leaf_slots[slot_cursor]
                    slot_cursor += 1
                    candidate = (
                        _extract_value_from_element(s_el, kind, page_url)
                        if kind == "url"
                        else s_txt
                    )
                    if candidate and candidate not in row_obj.values():
                        val = candidate
                        used_indices.add(s_idx)
                        break
                if val:
                    populated_cells += 1
                row_obj[field] = val

        rows.append({field: row_obj.get(field) for field in fields})

    if not rows:
        return -1.0, []

    in_nav = _has_ancestor_tag(nodes[0], {"nav", "footer"})
    coverage = populated_cells / max(1, len(rows) * len(fields))
    semantic_ratio = semantic_hits / max(1, len(rows) * len(fields))
    avg_text_len = sum(len(_clean_text(n)) for n in nodes[:5]) / min(len(nodes), 5)
    nav_penalty = 55.0 if in_nav else 0.0
    short_penalty = 20.0 if avg_text_len < 10 else 0.0
    score = (
        coverage * 60.0
        + semantic_ratio * 65.0
        + min(len(rows), 50) * 1.2
        - nav_penalty
        - short_penalty
    )
    return score, rows


def extract_structured_rows_from_html(
    html: str, page_url: str, fields: list[str]
) -> list[dict[str, str | None]]:
    """Deterministically extract structured rows matching semantic fields without CSS."""
    clean_fields = [f.strip() for f in fields if f and f.strip()][:12]
    if not clean_fields:
        return []

    selector = Selector(html)
    best_score, best_rows = _extract_from_html_tables(selector, page_url, clean_fields)

    for item_sel, nodes in _discover_repeating_groups(selector):
        grp_score, grp_rows = _extract_from_group(nodes, page_url, clean_fields)
        if any(h in item_sel.lower() for h in SEMANTIC_GROUP_HINTS):
            grp_score += 18.0
        if item_sel.startswith("article"):
            grp_score += 10.0
        if grp_score > best_score:
            best_score = grp_score
            best_rows = grp_rows

    return best_rows


def extract_table_no_css(
    url: str,
    *,
    fields: list[str],
    render_mode: str = "http",
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_url: str | None = None,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> dict[str, Any]:
    """Fetch a public URL with SSRF/robots guards and extract a structured table without CSS."""
    clean_url = url.strip()
    clean_fields = [f.strip() for f in fields if f and f.strip()][:12]
    if not clean_fields:
        raise ValueError("At least 1 field name is required")

    mode = (render_mode or "http").strip().lower()
    validate_target_url(clean_url, allow_fixture=allow_fixture)
    parsed = urlparse(clean_url)
    base_url = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": DEFAULT_SCRAPER_HEADERS,
        "follow_redirects": False,
        "timeout": 15.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)
    try:
        rp = load_robots_parser(client, base_url, allow_fixture=allow_fixture)
        if rp is not None and not rp.can_fetch("*", clean_url):
            raise ValueError(f"Blocked by robots.txt: {clean_url}")

        if mode == "js":
            html, final_url, status_code, content_bytes = render_js_page(
                clean_url,
                base_url=base_url,
                allow_fixture=allow_fixture,
                proxy_url=proxy_url,
                js_renderer=js_renderer,
            )
        else:
            response = fetch_with_validated_redirects(
                client, clean_url, base_url, allow_fixture=allow_fixture
            )
            html = response.text
            final_url = str(response.url)
            content_bytes = response.content
            status_code = response.status_code
    finally:
        if owns_client:
            client.close()

    content_hash = hashlib.sha256(content_bytes).hexdigest()
    wall = _detect_access_wall(html, final_url, status_code)
    if wall is not None:
        return {
            "url": final_url,
            "fields": clean_fields,
            "rows": [],
            "row_count": 0,
            "content_hash": content_hash,
            "render_mode": mode,
            "http_status": status_code,
            "access_wall": wall,
        }

    if status_code >= 400:
        raise ValueError(f"HTTP {status_code} fetching {final_url}")

    rows = extract_structured_rows_from_html(html, final_url, clean_fields)
    return {
        "url": final_url,
        "fields": clean_fields,
        "rows": rows,
        "row_count": len(rows),
        "content_hash": content_hash,
        "render_mode": mode,
        "http_status": status_code,
        "access_wall": None,
    }
