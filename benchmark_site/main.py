from fastapi import FastAPI, Query
from fastapi.responses import HTMLResponse, PlainTextResponse

app = FastAPI(title="Controlled Benchmark Publisher (NFR Evaluation)")

PAGES: dict[int, list[dict[str, str]]] = {
    1: [
        {
            "title": "深水埗$45足料點心實測 — 街坊食評",
            "creator": "HK Foodie Ah Ming",
            "views": "48200",
            "published_at": "2026-11-28",
            "url": "/posts/ssp-dimsum-01",
            "summary": "Cantonese YouTube review of affordable Sham Shui Po dim sum.",
        },
        {
            "title": "旺角夜市掃街10間必食清單",
            "creator": "Kowloon Bites",
            "views": "31500",
            "published_at": "2026-11-25",
            "url": "/posts/mk-streetfood-02",
            "summary": "Budget neighbourhood street food tour in Mong Kok.",
        },
        {
            "title": "香港潮濕天氣清爽防曬實測 2026",
            "creator": "GlowWithCathy HK",
            "views": "62400",
            "published_at": "2026-11-22",
            "url": "/posts/hk-sunscreen-03",
            "summary": "Cantonese skincare comparison for humid Hong Kong weather.",
        },
    ],
    2: [
        {
            "title": "銅鑼灣隱世拉麵湯底大比拼",
            "creator": "HK Foodie Ah Ming",
            "views": "27900",
            "published_at": "2026-11-20",
            "url": "/posts/cwb-ramen-04",
            "summary": "In-depth taste test of neighbourhood ramen shops.",
        },
        {
            "title": "",
            "creator": "Broken Entry Fixture",
            "views": "not_a_number",
            "published_at": "invalid-date",
            "url": "/posts/malformed-05",
            "summary": "Intentional malformed record for Quarantine verification.",
        },
        {
            "title": "敏感肌夏日護膚 Routine 分享",
            "creator": "CantonSkin Diary",
            "views": "19800",
            "published_at": "2026-11-18",
            "url": "/posts/sensitive-skin-06",
            "summary": "Short video review of gentle local sunscreen options.",
        },
    ],
    3: [
        {
            "title": "深水埗$45足料點心實測 — 街坊食評 (重複連結測試)",
            "creator": "HK Foodie Ah Ming",
            "views": "48200",
            "published_at": "2026-11-28",
            "url": "/posts/ssp-dimsum-01",
            "summary": "Intentional duplicate URL for deduplication check.",
        },
        {
            "title": "佐敦懷舊茶餐廳地道奶茶評測",
            "creator": "ChaChaanTeng Lab",
            "views": "41100",
            "published_at": "2026-11-15",
            "url": "/posts/jordan-cct-07",
            "summary": "Classic Hong Kong cafe food review in Cantonese.",
        },
    ],
}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "fixture": "controlled-benchmark-site"}


@app.get("/robots.txt", response_class=PlainTextResponse)
def robots() -> str:
    return "User-agent: *\nAllow: /creators\nAllow: /creators-js\nDisallow: /private\n"


@app.get("/creators", response_class=HTMLResponse)
def creators_page(page: int = Query(default=1, ge=1, le=3)) -> str:
    items = PAGES.get(page, [])
    cards = []
    for item in items:
        cards.append(
            f"""
            <article class="post-card">
              <h2 class="title">{item['title']}</h2>
              <span class="creator">{item['creator']}</span>
              <span class="views">{item['views']}</span>
              <time class="published-at">{item['published_at']}</time>
              <a class="post-url" href="{item['url']}">Read</a>
              <p class="summary">{item['summary']}</p>
            </article>
            """
        )
    next_link = (
        f'<a class="next-page" href="/creators?page={page + 1}">Next</a>' if page < 3 else ""
    )
    return f"""<!doctype html>
<html lang="zh-HK">
  <head><meta charset="utf-8"><title>Controlled Benchmark Publisher — Page {page}</title></head>
  <body>
    <header><h1>HK Creator Benchmark Listings (Controlled Fixture) — Page {page}</h1></header>
    <main>{"".join(cards)}</main>
    <nav>{next_link}</nav>
  </body>
</html>"""


@app.get("/creators-js", response_class=HTMLResponse)
def creators_js_page() -> str:
    import json

    items_json = json.dumps(PAGES[1], ensure_ascii=False)
    return f"""<!doctype html>
<html lang="zh-HK">
  <head><meta charset="utf-8"><title>Controlled JS Benchmark Publisher</title></head>
  <body>
    <header><h1>HK Creator JS-Hydrated Benchmark Fixture</h1></header>
    <main id="js-root" data-rendered="pending"></main>
    <script>
      const items = {items_json};
      const root = document.getElementById("js-root");
      root.innerHTML = items.map(item => `
        <article class="post-card">
          <h2 class="title">${{item.title}}</h2>
          <span class="creator">${{item.creator}}</span>
          <span class="views">${{item.views}}</span>
          <time class="published-at">${{item.published_at}}</time>
          <a class="post-url" href="${{item.url}}">Read</a>
          <p class="summary">${{item.summary}}</p>
        </article>
      `).join("");
      root.dataset.rendered = "true";
    </script>
  </body>
</html>"""
