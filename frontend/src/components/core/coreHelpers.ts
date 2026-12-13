import type {
  AutoDetectResponse,
  CorePreviewV6Response,
  MarkdownScrapeResponse,
  SiteMapResponse,
} from "../../lib/coreV6Api";
import type { BatchMarkdownResponse, NoCssExtractResponse } from "../../lib/coreV8Api";

export type CoreTab = "playground" | "monitors" | "jobs";
export type PlaygroundMode = "css" | "extract" | "markdown" | "map" | "js" | "live";
export type PlaygroundOutputTab = "table" | "markdown" | "json" | "proof";
export type OutputTab = PlaygroundOutputTab;
export type InspectorTab = "records" | "diff" | "quarantined" | "events" | "evidences" | "ai";
export type PickFn = (e: string, z: string) => string;

export interface PlaygroundNotice {
  kind: "login_walled" | "captcha_blocked" | "error";
  message: string;
  url?: string;
}

export interface ActiveProof {
  url: string;
  hash: string | null;
  renderMode: "http" | "js";
  bytes: number | null;
  status: number;
}

export type ActiveJsonPayload =
  | NoCssExtractResponse
  | BatchMarkdownResponse
  | MarkdownScrapeResponse
  | SiteMapResponse
  | CorePreviewV6Response
  | AutoDetectResponse
  | null;

export interface StarterRecipe {
  id: string;
  titleEn: string;
  titleZh: string;
  badge: string;
  url: string;
  itemSelector: string;
  titleSelector: string;
  urlSelector: string;
  creatorSelector: string;
  extraFields: string;
  requiredFields: string;
  nextSelector: string;
  maxPages: string;
  renderMode: "http" | "js";
  maxDepth: string;
  linkSelector: string;
}

export const DOMAIN_STARTER_RECIPES: StarterRecipe[] = [
  {
    id: "tech-news",
    titleEn: "Tech News",
    titleZh: "科技新聞清單",
    badge: "HTTP",
    url: "https://news.ycombinator.com/",
    itemSelector: "tr.athing",
    titleSelector: "span.titleline > a",
    urlSelector: "span.titleline > a::attr(href)",
    creatorSelector: "",
    extraFields: "site=span.sitestr",
    requiredFields: "title,url",
    nextSelector: "a.morelink",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "ecommerce-books",
    titleEn: "E-Commerce Prices",
    titleZh: "電商商品價格",
    badge: "HTTP",
    url: "https://books.toscrape.com/",
    itemSelector: "article.product_pod",
    titleSelector: "h3 > a::attr(title)",
    urlSelector: "h3 > a::attr(href)",
    creatorSelector: "",
    extraFields: "price=p.price_color,availability=p.instock",
    requiredFields: "title,url",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "quotes-directory",
    titleEn: "Public Directory",
    titleZh: "公開名言目錄",
    badge: "HTTP",
    url: "https://quotes.toscrape.com/",
    itemSelector: "div.quote",
    titleSelector: "span.text",
    urlSelector: "span > a::attr(href)",
    creatorSelector: "small.author",
    extraFields: "tags=div.tags",
    requiredFields: "title,creator",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "dynamic-js",
    titleEn: "Dynamic JS SPA",
    titleZh: "動態 JS 渲染",
    badge: "JS",
    url: "https://quotes.toscrape.com/js/",
    itemSelector: "div.quote",
    titleSelector: "span.text",
    urlSelector: "",
    creatorSelector: "small.author",
    extraFields: "tags=div.tags",
    requiredFields: "title,creator",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "js",
    maxDepth: "1",
    linkSelector: "",
  },
];

export const PIPELINE_STAGES = [
  { key: "fetch", en: "1. Fetch & Robots", zh: "1. 抓取與 Robots" },
  { key: "capture", en: "2. SHA-256 Capture", zh: "2. SHA-256 存證" },
  { key: "validate", en: "3. Schema Validate", zh: "3. 結構驗證" },
  { key: "dedup", en: "4. Dedup & Diff", zh: "4. 去重與比對" },
  { key: "done", en: "5. Ready / Export", zh: "5. 完成與匯出" },
] as const;

export const PLAYGROUND_STAGES_EN = [
  "Fetching targets & checking robots.txt…",
  "Extracting structure & stripping boilerplate…",
  "Scoring provenance & computing SHA-256…",
];

export const PLAYGROUND_STAGES_ZH = [
  "正在擷取目標並檢查 robots.txt…",
  "正在解析結構並清除雜訊標籤…",
  "正在驗證來源並計算 SHA-256 存證…",
];

export const LIVE_PROXY_MODE = "auto";
export const SCHED_MAX_ITEMS = 30;

export const CHART_COLORS = ["#111113", "#10B981", "#F59E0B", "#EF4444", "#3B82F6", "#8B5CF6"];

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(iso: string | null | undefined, pick: PickFn): string {
  if (!iso) return "—";
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (diffMin >= 0 && diffMin < 1) return pick("Due now", "即將執行");
  if (diffMin > 0 && diffMin < 60) return pick(`In ${diffMin}m`, `${diffMin} 分鐘後`);
  if (diffMin >= 60) {
    const hrs = Math.round(diffMin / 60);
    return pick(`In ${hrs}h`, `${hrs} 小時後`);
  }
  const ago = Math.abs(diffMin);
  if (ago < 1) return pick("Just now", "剛剛");
  if (ago < 60) return pick(`${ago}m ago`, `${ago} 分鐘前`);
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function statusPillTone(status: string | null | undefined): string {
  switch (status) {
    case "completed":
    case "healthy":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "running":
    case "queued":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "paused":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "partial":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "failed":
    case "cancelled":
    case "unhealthy":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-black/[0.04] text-[#6E6E73] border-black/10";
  }
}
