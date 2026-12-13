import type { PipelineStage } from "../../lib/harbourlineV6Api";
import { Button } from "../ui";

export const PROGRESS_STEPS_EN = [
  "Searching public HK creators & channels",
  "Extracting recent video velocity & public social links",
  "Scoring creator commercial fit with AI",
  "Computing optimal budget mix & 30-day payback curve",
];

export const PROGRESS_STEPS_ZH = [
  "搜尋香港公開創作者與頻道",
  "即時擷取影片數據與公開跨平台連結",
  "AI 評估創作者與品牌簡報契合度",
  "運算最佳預算配搭與 30 日回本曲線",
];

export const QUICK_PRESETS = [
  { labelEn: "SSP Dim Sum", labelZh: "深水埗點心", keyword: "深水埗點心", sector: "Dining", budget: 20000, price: 180 },
  { labelEn: "Hydrating Serum", labelZh: "保濕精華", keyword: "保濕精華", sector: "Skincare", budget: 25000, price: 480 },
  { labelEn: "ANC Headphones", labelZh: "降噪耳機", keyword: "降噪耳機", sector: "Tech", budget: 35000, price: 1800 },
  { labelEn: "HK Credit Cards", labelZh: "信用卡回贈", keyword: "信用卡回贈", sector: "Finance", budget: 40000, price: 900 },
];

export const OBJECTIVE_PRESETS = [
  { value: "conversions", en: "Sales & Conversions", zh: "銷售轉化" },
  { value: "awareness", en: "Brand Awareness", zh: "品牌曝光" },
  { value: "store_visits", en: "Store Visits", zh: "門市到店" },
  { value: "product_launch", en: "Product Launch", zh: "新品發佈" },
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

export type NavSection = "discover" | "pipeline" | "budget" | "plans" | "deck";

export type RecencyWindow = "30d" | "6m" | "12m" | "any";

export type KolSortOption = "best_fit" | "views" | "quote_asc" | "roi" | "videos";

export type KolPricingFilter = "all" | "verified" | "estimate";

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

/** Shared empty-state card shown in Budget Lab and Executive Deck before discovery runs. */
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
