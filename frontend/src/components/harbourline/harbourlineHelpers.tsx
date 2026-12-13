import type { PipelineStage } from "../../lib/harbourlineV6Api";
import type { KolRecommendationV8 } from "../../lib/harbourlineV8Api";
import { Button } from "../ui";

export const PROGRESS_STEPS_EN = [
  "Searching public HK creators & channels",
  "Extracting recent video velocity & public social links",
  "Scoring creator commercial fit with AI",
  "Computing balanced creator mix & 30-day payback curve",
];

export const PROGRESS_STEPS_ZH = [
  "搜尋香港公開創作者與頻道",
  "即時擷取影片數據與公開跨平台連結",
  "AI 評估創作者與品牌簡報契合度",
  "運算均衡創作者組合與 30 日回本曲線",
];

export const QUICK_PRESETS = [
  { labelEn: "SSP Dim Sum", labelZh: "深水埗點心", keyword: "深水埗點心", sector: "Dining", budget: 20000, price: 180 },
  { labelEn: "Hydrating Serum", labelZh: "保濕精華", keyword: "保濕精華", sector: "Skincare", budget: 25000, price: 480 },
  { labelEn: "ANC Headphones", labelZh: "降噪耳機", keyword: "降噪耳機", sector: "Tech", budget: 35000, price: 1800 },
  { labelEn: "HK Credit Cards", labelZh: "信用卡回贈", keyword: "信用卡回贈", sector: "Finance", budget: 40000, price: 900 },
];

export const OBJECTIVE_PRESETS = [
  { value: "conversions", en: "Sales / Conversions", zh: "銷售轉化" },
  { value: "awareness", en: "Brand Awareness", zh: "品牌曝光" },
  { value: "leads", en: "Inquiries / Leads", zh: "查詢 / 潛在客戶" },
  { value: "traffic", en: "Store / Site Visits", zh: "門市 / 網站訪客" },
];

export const NL_SAMPLE_BRIEFS = [
  {
    labelEn: "SSP Dim Sum (Cantonese)",
    labelZh: "深水埗點心（粵語範例）",
    text: "預算2萬賣$180深水埗點心，一定要香港YouTube同IG，最好近半年微網紅",
  },
  {
    labelEn: "Hydrating Serum (English)",
    labelZh: "保濕精華（英文範例）",
    text: "Budget HK$25,000 selling $480 hydrating serum in HK, must be YouTube and Instagram, prefer micro creators from last 30 days",
  },
  {
    labelEn: "Specialty Cafe (Cantonese)",
    labelZh: "精品咖啡店（粵語範例）",
    text: "預算1.5萬推廣旺角精品咖啡店，客單價$85，要IG同Threads探店短片，近30日",
  },
];

export const RECENCY_OPTIONS: { value: "30d" | "6m" | "12m" | "any"; en: string; zh: string }[] = [
  { value: "30d", en: "30d", zh: "近30日" },
  { value: "6m", en: "6m", zh: "近半年" },
  { value: "12m", en: "12m", zh: "近1年" },
  { value: "any", en: "Any", zh: "不限" },
];

export const CARD_SOCIAL_BADGE: Record<string, string> = {
  youtube: "border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100",
  instagram: "border-fuchsia-200 bg-fuchsia-50/70 text-fuchsia-700 hover:bg-fuchsia-100",
  threads: "border-black/15 bg-black/[0.04] text-[#141413] hover:bg-black/[0.08]",
  x: "border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100",
};

export const PIPELINE_STAGES: { id: PipelineStage; en: string; zh: string; accent: string }[] = [
  { id: "shortlisted", en: "Shortlisted", zh: "已入圍", accent: "bg-slate-100 text-slate-700" },
  { id: "contacted", en: "Contacted", zh: "已聯絡", accent: "bg-blue-50 text-blue-700" },
  { id: "negotiating", en: "Negotiating", zh: "議價中", accent: "bg-amber-50 text-amber-700" },
  { id: "booked", en: "Booked", zh: "已落實", accent: "bg-indigo-50 text-indigo-700" },
  { id: "live", en: "Live", zh: "已上線", accent: "bg-emerald-50 text-emerald-700" },
];

export type NavSection = "discover" | "budget" | "pipeline" | "plans" | "deck";

export type RecencyWindow = "30d" | "6m" | "12m" | "any";

export type KolSortOption = "best_fit" | "lowest_cpm" | "quote_asc" | "views" | "videos";

export type KolPricingFilter = "all" | "verified" | "estimate";

export type KolBudgetFilter = "all" | "fits_budget" | "under_5k" | "5k_15k" | "15k_plus";

export type KolTierFilter = "all" | "nano" | "micro" | "mid" | "macro";

export type KolSignalFilter = "rising" | "good_value" | "low_clutter" | "has_email";

export type PickFn = (en: string, zh: string) => string;

export interface UndoToastEntry {
  key: string;
  label: string;
  onUndo: () => void;
  onCommit: () => void | Promise<void>;
}

export interface ActiveAssumptions {
  aov: number;
  margin: number;
  ctr: number;
  cvr: number;
  ltvMultiplier: number;
}

export interface ActiveDiagnostics {
  status: string;
  netProfit: number;
  expectedOrders: number;
  breakEvenOrders: number | null;
  requiredLtv: number | null;
  breakEvenAov: number | null;
  withinCount: number;
  microNanoCount: number;
}

export interface CsvImportResult {
  importedCount: number;
  rejectedCount: number;
  errors: { row: number; creator_name: string; reasons: string[] }[];
}

export interface AnalyzeOverrides {
  sector?: string;
  keyword?: string;
  budget_hkd?: number;
  goal?: string;
  platforms?: string[];
  product_price_hkd?: number;
  target_audience?: string;
  content_format?: string;
  creator_tier?: string;
  recency_window?: RecencyWindow;
  language?: "Cantonese" | "English";
}

export interface SensitivityPatch {
  aov?: string;
  ltv?: string;
  margin?: string;
  ctr?: string;
  cvr?: string;
}

export interface AddPipelineKolInput {
  creator_name: string;
  platform: string;
  quote_hkd?: number | null;
  contact_emails?: string[];
  recommended_format?: string;
}

export interface RecommendedMixItem {
  kol: KolRecommendationV8;
  reasonEn: string;
  reasonZh: string;
}

export interface RecommendedMixResult {
  items: RecommendedMixItem[];
  totalFeeHkd: number;
  totalEstViews: number;
  totalEstOrders: number;
  maxSharePct: number;
  isBalanced: boolean;
}

/** Map raw objective slugs into plain advertiser labels. */
export function formatGoalLabel(goal: string | null | undefined, pick: PickFn): string {
  const key = (goal ?? "").trim().toLowerCase();
  if (!key || key === "conversions" || key === "conversion") {
    return pick("Sales / Conversions", "銷售轉化");
  }
  if (key === "awareness" || key === "brand_awareness") {
    return pick("Brand Awareness", "品牌曝光");
  }
  if (key === "leads" || key === "lead_generation") {
    return pick("Inquiries / Leads", "查詢 / 潛在客戶");
  }
  if (key === "traffic" || key === "store_visits" || key === "site_visits") {
    return pick("Store / Site Visits", "門市 / 網站訪客");
  }
  if (key === "product_launch") {
    return pick("Product Launch", "新品發佈");
  }
  return goal ?? pick("Sales / Conversions", "銷售轉化");
}

/** Format creator tier slug into clean label. */
export function formatTierLabel(tier: string | null | undefined, pick: PickFn): string {
  const key = (tier ?? "").trim().toLowerCase();
  if (key === "nano") return pick("Nano", "微小型 Nano");
  if (key === "micro") return pick("Micro", "成長型 Micro");
  if (key === "mid") return pick("Mid", "中型 Mid");
  if (key === "macro") return pick("Macro", "大型 Macro");
  return pick("All Sizes", "不限規模");
}

/** Compact view count formatter (e.g. 18.4K views). */
export function formatCompactViews(views: number | null | undefined, pick: PickFn): string {
  if (views === null || views === undefined) return "—";
  if (views >= 1_000_000) {
    return `${(views / 1_000_000).toFixed(1)}M ${pick("views", "次觀看")}`;
  }
  if (views >= 1_000) {
    const k = views / 1_000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(1)}K ${pick("views", "次觀看")}`;
  }
  return `${views.toLocaleString("en-HK")} ${pick("views", "次觀看")}`;
}

/** Format ISO or raw published_at date into short calm localized label. */
export function formatVideoDate(raw: string | null | undefined, pick?: PickFn): string {
  if (!raw) return "—";
  const trimmed = raw.trim();
  const zhRelMatch = /^(\d+)\s*(年|個月|月|週|星期|日|天|小時|分鐘)前$/.exec(trimmed);
  if (zhRelMatch) {
    const n = zhRelMatch[1];
    const unit = zhRelMatch[2];
    const enUnit =
      unit === "年"
        ? "y"
        : unit === "個月" || unit === "月"
          ? "mo"
          : unit === "週" || unit === "星期"
            ? "w"
            : unit === "日" || unit === "天"
              ? "d"
              : unit === "小時"
                ? "h"
                : "m";
    return pick ? pick(`${n}${enUnit} ago`, trimmed) : `${n}${enUnit} ago`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return trimmed.length > 14 ? trimmed.slice(0, 14) : trimmed;
  }
  const diffDays = Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
  if (diffDays === 0) return pick ? pick("Today", "今日") : "Today";
  if (diffDays === 1) return pick ? pick("1d ago", "1日前") : "1d ago";
  if (diffDays < 30) return pick ? pick(`${diffDays}d ago`, `${diffDays}日前`) : `${diffDays}d ago`;
  return new Date(parsed).toLocaleDateString("en-HK", { month: "short", day: "numeric" });
}

/** Check whether a creator belongs to a given platform filter (inspecting primary platform and linked socials). */
export function creatorMatchesPlatform(kol: KolRecommendationV8, filterPlatform: string): boolean {
  if (!filterPlatform || filterPlatform === "all") return true;
  const target = filterPlatform.trim().toLowerCase();
  const primary = (kol.platform ?? "").trim().toLowerCase();
  if (primary === target) return true;
  if (target === "hk media" && (primary.includes("media") || primary.includes("editorial") || primary.includes("hk"))) {
    return true;
  }
  const links = kol.social_links ?? {};
  for (const [key, url] of Object.entries(links)) {
    if (!url || !url.startsWith("http")) continue;
    const normKey = key.trim().toLowerCase();
    if (normKey === target) return true;
    if (target === "instagram" && (normKey === "ig" || normKey === "instagram")) return true;
    if (target === "x" && (normKey === "x" || normKey === "twitter")) return true;
  }
  return false;
}

/** Build a concise plain-English/Cantonese 1-sentence reason why a creator fits or what to watch out for. */
export function buildCreatorVerdict(kol: KolRecommendationV8, pick: PickFn): {
  text: string;
  tone: "positive" | "caution" | "neutral";
} {
  const notes = kol.ai_insight?.brand_fit_notes?.trim();
  const risk = kol.ai_insight?.risk_flags?.[0]?.trim();
  const intel = kol.intel;

  const highlights: string[] = [];
  if (intel?.value_tier === "undervalued") {
    highlights.push(pick("Good value vs market rate", "性價比高於同類市價"));
  } else if (intel?.value_tier === "fair") {
    highlights.push(pick("Fair market pricing", "報價符合市場水平"));
  }
  if (intel?.momentum_label === "rising_star") {
    highlights.push(
      pick(
        `growing reach (${intel.momentum_pct != null ? `+${intel.momentum_pct}%` : "trending up"})`,
        `近期流量急升（${intel.momentum_pct != null ? `+${intel.momentum_pct}%` : "上升趨勢"}）`
      )
    );
  }
  if (intel?.ad_fatigue_tier === "clean") {
    highlights.push(pick("low sponsored clutter", "商業廣告比例低，受眾信任度較高"));
  }

  const cautions: string[] = [];
  if (intel?.value_tier === "overpriced") {
    cautions.push(pick("Watch out: quoted above market avg", "留意：報價高於市場平均"));
  }
  if (intel?.ad_fatigue_tier === "saturated") {
    cautions.push(pick("Watch out: frequent sponsored posts", "留意：近期業配比例偏高"));
  }
  if (intel?.momentum_label === "declining") {
    cautions.push(pick("Watch out: recent view trend dipping", "留意：近期觀看走勢回落"));
  }
  if (risk && cautions.length === 0) {
    cautions.push(risk);
  }

  if (notes) {
    if (cautions.length > 0) {
      return { text: `${notes} (${cautions[0]})`, tone: "caution" };
    }
    return { text: notes, tone: highlights.length > 0 ? "positive" : "neutral" };
  }

  if (highlights.length > 0 && cautions.length === 0) {
    const joined = highlights.join(" · ");
    return { text: joined.charAt(0).toUpperCase() + joined.slice(1) + ".", tone: "positive" };
  }
  if (cautions.length > 0) {
    return { text: cautions[0], tone: "caution" };
  }
  if (kol.ai_insight?.summary) {
    return { text: kol.ai_insight.summary, tone: "neutral" };
  }
  return {
    text: pick(
      `Active on ${kol.platform} with ${kol.videos_found} recent sample posts.`,
      `活躍於 ${kol.platform}，已擷取 ${kol.videos_found} 條近期內容樣本。`
    ),
    tone: "neutral",
  };
}

/** Score a single creator deterministically for balanced mix selection. */
function scoreCreatorForMix(kol: KolRecommendationV8, budgetCap: number): number {
  let score = kol.ai_insight?.hk_relevance_score ?? kol.fit_score ?? 52;
  const intel = kol.intel;
  if (intel?.value_tier === "undervalued") score += 18;
  else if (intel?.value_tier === "fair") score += 9;
  else if (intel?.value_tier === "overpriced") score -= 14;

  if (intel?.momentum_label === "rising_star") score += 14;
  else if (intel?.momentum_label === "steady") score += 6;
  else if (intel?.momentum_label === "declining") score -= 14;

  if (intel?.ad_fatigue_tier === "clean") score += 10;
  else if (intel?.ad_fatigue_tier === "moderate") score += 2;
  else if (intel?.ad_fatigue_tier === "saturated") score -= 14;

  if (kol.aqs_score != null) score += kol.aqs_score * 0.25;
  if (kol.view_volatility === "steady") score += 6;
  if (kol.pricing_basis === "verified_track_b") score += 8;
  if (budgetCap > 0 && kol.quote_hkd <= budgetCap * 0.45) score += 8;
  return score;
}

function buildMixReason(kol: KolRecommendationV8): { en: string; zh: string } {
  const partsEn: string[] = [];
  const partsZh: string[] = [];
  const intel = kol.intel;

  if (kol.pricing_basis === "verified_track_b") {
    partsEn.push("confirmed partner quote");
    partsZh.push("已核實合作報價");
  } else if (intel?.value_tier === "undervalued") {
    partsEn.push("priced below market average");
    partsZh.push("收費低於同類市場平均");
  } else if (intel?.value_tier === "fair") {
    partsEn.push("fair market pricing");
    partsZh.push("市價合理");
  }

  if (intel?.momentum_label === "rising_star") {
    partsEn.push(
      `rising views (${intel.momentum_pct != null ? `+${intel.momentum_pct}%` : "trending up"})`
    );
    partsZh.push(
      `近期觀看急升${intel.momentum_pct != null ? ` +${intel.momentum_pct}%` : ""}`
    );
  } else if (kol.view_volatility === "steady") {
    partsEn.push("steady view performance");
    partsZh.push("觀看表現穩定");
  }

  if (intel?.ad_fatigue_tier === "clean") {
    partsEn.push("low sponsored clutter");
    partsZh.push("商業廣告比例低");
  }

  const fit = kol.ai_insight?.hk_relevance_score ?? kol.fit_score;
  if (partsEn.length === 0) {
    partsEn.push(fit != null ? `strong campaign match (${fit} fit)` : `active ${kol.platform} channel`);
    partsZh.push(fit != null ? `品牌契合度高（${fit} 分）` : `活躍於 ${kol.platform}`);
  }

  const rawEn = partsEn.slice(0, 3).join(", ");
  return {
    en: `${rawEn.charAt(0).toUpperCase()}${rawEn.slice(1)}.`,
    zh: `${partsZh.slice(0, 3).join("，")}。`,
  };
}

/**
 * Deterministic balanced 2-3 creator mix helper.
 * Respects budgetCap and caps any single creator at ~45% of budgetCap whenever >=3 eligible creators exist.
 */
export function computeRecommendedMix(
  kols: KolRecommendationV8[],
  budgetCap: number,
  assumptions: ActiveAssumptions,
  maxCreators = 3
): RecommendedMixResult | null {
  if (!kols || kols.length === 0 || budgetCap <= 0) return null;

  const deduped: KolRecommendationV8[] = [];
  const seen = new Set<string>();
  for (const k of kols) {
    const key = k.creator_name.trim().toLowerCase();
    if (!seen.has(key) && k.quote_hkd > 0 && k.quote_hkd <= budgetCap) {
      seen.add(key);
      deduped.push(k);
    }
  }

  const eligible = deduped.sort(
    (a, b) => scoreCreatorForMix(b, budgetCap) - scoreCreatorForMix(a, budgetCap)
  );

  if (eligible.length === 0) return null;

  const singleCap = budgetCap * 0.45;
  const balancedPool = eligible.filter((k) => k.quote_hkd <= singleCap);

  const chosen: KolRecommendationV8[] = [];
  let running = 0;

  if (balancedPool.length >= 3) {
    for (const k of balancedPool) {
      if (running + k.quote_hkd <= budgetCap) {
        chosen.push(k);
        running += k.quote_hkd;
      }
      if (chosen.length >= maxCreators) break;
    }
  }

  // Fallback if <2 creators fit under strict 45% single cap: allow up to 65% first, then full budgetCap
  if (chosen.length < 2) {
    chosen.length = 0;
    running = 0;
    const relaxedCap = budgetCap * 0.65;
    const relaxedPool = eligible.filter((k) => k.quote_hkd <= relaxedCap);
    for (const k of relaxedPool) {
      if (running + k.quote_hkd <= budgetCap) {
        chosen.push(k);
        running += k.quote_hkd;
      }
      if (chosen.length >= maxCreators) break;
    }
  }

  if (chosen.length === 0) {
    for (const k of eligible) {
      if (running + k.quote_hkd <= budgetCap) {
        chosen.push(k);
        running += k.quote_hkd;
      }
      if (chosen.length >= maxCreators) break;
    }
  }

  if (chosen.length === 0) return null;

  const totalFeeHkd = chosen.reduce((sum, k) => sum + k.quote_hkd, 0);
  const totalEstViews = chosen.reduce((sum, k) => sum + Math.max(8000, k.observed_views ?? 18000), 0);
  const totalEstOrders = totalEstViews * assumptions.ctr * assumptions.cvr;
  const topQuote = Math.max(...chosen.map((k) => k.quote_hkd));
  const maxSharePct = totalFeeHkd > 0 ? Math.round((topQuote / totalFeeHkd) * 1000) / 10 : 0;

  const items: RecommendedMixItem[] = chosen.map((kol) => {
    const r = buildMixReason(kol);
    return {
      kol,
      reasonEn: r.en,
      reasonZh: r.zh,
    };
  });

  return {
    items,
    totalFeeHkd,
    totalEstViews,
    totalEstOrders,
    maxSharePct,
    isBalanced: chosen.length >= 2 && maxSharePct <= 48,
  };
}

/** Compact vertical bar sparkline of recent observed video view counts. */
export function MiniVideoSparkline({
  videos,
}: {
  videos?: { views: number | null; title?: string }[];
}) {
  const vals = (videos ?? [])
    .map((v) => v.views)
    .filter((n): n is number => typeof n === "number" && n > 0)
    .slice(0, 8);
  if (vals.length === 0) {
    return <span className="font-mono text-[10px] text-[#8E8E93]">—</span>;
  }
  const max = Math.max(...vals, 1);
  return (
    <div
      className="inline-flex h-5 items-end gap-[2px]"
      title={`Recent ${vals.length} video views: ${vals.map((v) => v.toLocaleString()).join(", ")}`}
    >
      {vals.map((v, idx) => {
        const pct = Math.max(18, Math.round((v / max) * 100));
        return (
          <span
            key={idx}
            style={{ height: `${pct}%` }}
            className="w-1.5 rounded-t-[2px] bg-[#141413]/75 transition-all"
          />
        );
      })}
    </div>
  );
}

/** Format an integer count in en-HK locale, rendering missing values as em dash. */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-HK");
}

/** Format a HKD currency figure rounded to the nearest dollar, or em dash when missing. */
export function formatHkd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const rounded = Math.round(n);
  return rounded < 0
    ? `-HK$${Math.abs(rounded).toLocaleString("en-HK")}`
    : `HK$${rounded.toLocaleString("en-HK")}`;
}

/** Format a signed HKD delta (+HK$ / -HK$), or em dash when missing. */
export function formatSignedHkd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const rounded = Math.round(n);
  return rounded >= 0
    ? `+HK$${rounded.toLocaleString("en-HK")}`
    : `-HK$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

/** Shared empty-state card shown in Budget & ROI and Client Proposal before discovery runs. */
export function EmptyReportCard({
  title,
  ctaLabel,
  onGoDiscover,
}: {
  title: string;
  ctaLabel: string;
  onGoDiscover: () => void;
}) {
  return (
    <div className="editorial-card p-10 text-center space-y-3">
      <p className="font-editorial text-3xl text-[#141413]">{title}</p>
      <Button onClick={onGoDiscover} className="rounded-full bg-[#141413] text-white">
        {ctaLabel}
      </Button>
    </div>
  );
}
