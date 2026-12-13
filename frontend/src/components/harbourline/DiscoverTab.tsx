import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  Lock,
  Mail,
  MessageSquareText,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type {
  CatalogCategory,
  CatalogPlatform,
  ParsedBriefResponse,
} from "../../lib/api";
import {
  copyTextToClipboard,
  type CreatorPipelineItem,
  type OutreachLanguage,
  type SimulatedPlanResponseV6,
} from "../../lib/harbourlineV6Api";
import {
  harbourlineV8Api,
  type DecisionReportV8,
  type KolRecommendationV8,
  type MarketWatchlistItem,
} from "../../lib/harbourlineV8Api";
import { useI18n } from "../../lib/i18n";
import {
  AnimatedNumber,
  classifyAccessWall,
  getAqsBadgeClass,
  getFreshnessInfo,
  getSocialEntries,
  ShimmerBlock,
} from "../CreatorProfileView";
import { useToast } from "../ToastProvider";
import { Button, Input } from "../ui";
import {
  type ActiveAssumptions,
  type ActiveDiagnostics,
  type AddPipelineKolInput,
  type AnalyzeOverrides,
  CARD_SOCIAL_BADGE,
  formatHkd,
  formatNumber,
  formatSignedHkd,
  type KolPricingFilter,
  type KolSortOption,
  MiniVideoSparkline,
  type NavSection,
  NL_SAMPLE_BRIEFS,
  OBJECTIVE_PRESETS,
  PROGRESS_STEPS_EN,
  PROGRESS_STEPS_ZH,
  QUICK_PRESETS,
  RECENCY_OPTIONS,
  type RecencyWindow,
  type SensitivityPatch,
} from "./harbourlineHelpers";

export interface DiscoverTabProps {
  composerMode: "nl" | "studio";
  setComposerMode: (mode: "nl" | "studio") => void;
  nlBriefText: string;
  setNlBriefText: (text: string) => void;
  parsingBrief: boolean;
  parsedBrief: ParsedBriefResponse | null;
  setParsedBrief: (brief: ParsedBriefResponse | null) => void;
  parseError: string | null;
  setParseError: (err: string | null) => void;
  handleParseBrief: (e?: FormEvent) => Promise<void>;
  handleLaunchFromParsed: () => Promise<void>;

  categories: CatalogCategory[];
  platformsCatalog: CatalogPlatform[];
  sector: string;
  setSector: (sector: string) => void;
  selectedSubcategory: string;
  setSelectedSubcategory: (sub: string) => void;
  customSectorName: string;
  setCustomSectorName: (name: string) => void;

  keyword: string;
  setKeyword: (kw: string) => void;
  budgetHkd: string;
  setBudgetHkd: (val: string) => void;
  productPriceHkd: string;
  setProductPriceHkd: (val: string) => void;
  priceManuallyEdited: boolean;
  setPriceManuallyEdited: (edited: boolean) => void;
  goal: string;
  setGoal: (goal: string) => void;
  targetAudience: string;
  setTargetAudience: (aud: string) => void;
  contentFormat: string;
  setContentFormat: (fmt: string) => void;
  creatorTier: string;
  setCreatorTier: (tier: string) => void;
  recencyWindow: RecencyWindow;
  setRecencyWindow: (w: RecencyWindow) => void;
  selectedPlatforms: string[];
  togglePlatform: (pid: string) => void;
  showFitFilters: boolean;
  setShowFitFilters: (updater: boolean | ((prev: boolean) => boolean)) => void;

  analyzing: boolean;
  refreshingStale: boolean;
  analyzeError: string | null;
  progressIdx: number;
  runId: string | null;
  report: DecisionReportV8 | null;
  activeWatchlist: MarketWatchlistItem | null;
  togglingWatchlist: boolean;
  handleToggleWatchMarket: () => Promise<void>;
  copiedNegotiateCreator: string | null;
  handleCopyNegotiationScript: (kol: KolRecommendationV8) => Promise<void>;
  executeAnalyze: (overrides?: AnalyzeOverrides, forceRefresh?: boolean) => Promise<void>;
  handleAnalyze: (e?: FormEvent, forceRefresh?: boolean) => Promise<void>;
  handleRefreshStale: () => Promise<void>;

  activeSim: SimulatedPlanResponseV6 | null;
  activeBase: SimulatedPlanResponseV6["scenarios"]["base"] | null;
  totalSpend: number;
  budgetCap: number;
  utilPct: number;
  isOverBudget: boolean;
  activeAssumptions: ActiveAssumptions;
  activeDiagnostics: ActiveDiagnostics | null;
  handleApplySensitivity: (patch: SensitivityPatch) => void;
  handlePickUnderBudgetMix: () => void;

  filteredSortedKols: KolRecommendationV8[];
  kolSearch: string;
  setKolSearch: (q: string) => void;
  kolPricingFilter: KolPricingFilter;
  setKolPricingFilter: (f: KolPricingFilter) => void;
  kolSortBy: KolSortOption;
  setKolSortBy: (s: KolSortOption) => void;
  cardOutreachLang: OutreachLanguage;
  setCardOutreachLang: (lang: OutreachLanguage) => void;
  copiedCreatorName: string | null;
  pickedNames: string[];
  pkCompareNames: string[];
  pipelineByCreatorKey: Map<string, CreatorPipelineItem>;
  toggleKolSelection: (creatorName: string) => void;
  togglePkCompare: (creatorName: string) => void;
  handleCopyCardOutreach: (kol: KolRecommendationV8) => Promise<void>;
  handleOpenLookalike: (kol: KolRecommendationV8) => Promise<void>;
  handleAddCreatorToPipeline: (kol: AddPipelineKolInput) => Promise<void>;
  onSelectKol: (kol: KolRecommendationV8) => void;
  onOpenPkCompare: () => void;
  onNavigate: (tab: NavSection) => void;
}

/** VIEW 1: Dual-Mode Brief Composer, discovery status, Bento summary, diagnostics, and Creator Gallery. */
export function DiscoverTab({
  composerMode,
  setComposerMode,
  nlBriefText,
  setNlBriefText,
  parsingBrief,
  parsedBrief,
  setParsedBrief,
  parseError,
  setParseError,
  handleParseBrief,
  handleLaunchFromParsed,
  categories,
  platformsCatalog,
  sector,
  setSector,
  selectedSubcategory,
  setSelectedSubcategory,
  customSectorName,
  setCustomSectorName,
  keyword,
  setKeyword,
  budgetHkd,
  setBudgetHkd,
  productPriceHkd,
  setProductPriceHkd,
  priceManuallyEdited,
  setPriceManuallyEdited,
  goal,
  setGoal,
  targetAudience,
  setTargetAudience,
  contentFormat,
  setContentFormat,
  creatorTier,
  setCreatorTier,
  recencyWindow,
  setRecencyWindow,
  selectedPlatforms,
  togglePlatform,
  showFitFilters,
  setShowFitFilters,
  analyzing,
  refreshingStale,
  analyzeError,
  progressIdx,
  runId,
  report,
  activeWatchlist,
  togglingWatchlist,
  handleToggleWatchMarket,
  copiedNegotiateCreator,
  handleCopyNegotiationScript,
  executeAnalyze,
  handleAnalyze,
  handleRefreshStale,
  activeSim,
  activeBase,
  totalSpend,
  budgetCap,
  utilPct,
  isOverBudget,
  activeAssumptions,
  activeDiagnostics,
  handleApplySensitivity,
  handlePickUnderBudgetMix,
  filteredSortedKols,
  kolSearch,
  setKolSearch,
  kolPricingFilter,
  setKolPricingFilter,
  kolSortBy,
  setKolSortBy,
  cardOutreachLang,
  setCardOutreachLang,
  copiedCreatorName,
  pickedNames,
  pkCompareNames,
  pipelineByCreatorKey,
  toggleKolSelection,
  togglePkCompare,
  handleCopyCardOutreach,
  handleOpenLookalike,
  handleAddCreatorToPipeline,
  onSelectKol,
  onOpenPkCompare,
  onNavigate,
}: DiscoverTabProps) {
  const { locale, pick } = useI18n();
  const toast = useToast();

  const [categorySearch, setCategorySearch] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!categoryOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setCategoryOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCategoryOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [categoryOpen]);

  const filteredCategories = useMemo(() => {
    const standard = categories.filter((c) => c.id !== "Custom");
    const q = categorySearch.trim().toLowerCase();
    if (!q) return standard;
    return standard.filter(
      (c) =>
        c.label_zh.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
    );
  }, [categories, categorySearch]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.id === sector),
    [categories, sector]
  );

  const progressSteps = locale === "zh-HK" ? PROGRESS_STEPS_ZH : PROGRESS_STEPS_EN;
  const activeSectorDisplay =
    sector === "Custom"
      ? customSectorName.trim() || pick("Custom Industry", "自訂行業")
      : activeCategoryObj
        ? pick(activeCategoryObj.name, activeCategoryObj.label_zh)
        : sector;

  const analyzeWallKind = classifyAccessWall(analyzeError);
  const discoveryProgressBanner = analyzing ? (
    <div className="editorial-card space-y-3 p-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-2 font-semibold text-[#141413]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#141413]" />
          {progressSteps[progressIdx]}
        </span>
        <span className="font-mono text-[11px] text-[#6E6E73]">
          {progressIdx + 1} / {progressSteps.length}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
        <motion.div
          className="h-full rounded-full bg-[#141413]"
          initial={{ width: "12%" }}
          animate={{ width: `${Math.round(((progressIdx + 1) / progressSteps.length) * 100)}%` }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {progressSteps.map((step, idx) => (
          <div
            key={step}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] leading-snug transition ${
              idx < progressIdx
                ? "bg-emerald-50/80 font-medium text-emerald-800"
                : idx === progressIdx
                  ? "bg-[#FAF9F5] font-semibold text-[#141413] ring-1 ring-black/10"
                  : "text-[#8E8E93]"
            }`}
          >
            {idx < progressIdx ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-600" />
            ) : (
              <span className="font-mono text-[10px]">{idx + 1}.</span>
            )}
            <span className="truncate">{step}</span>
          </div>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <>
      {/* Editorial Command Canvas Hero + Dual-Mode Brief Composer */}
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="text-center space-y-2 pt-2">
          <h1 className="font-editorial text-4xl sm:text-5xl tracking-tight text-[#141413]">
            {pick(
              "Cast creators by real unit economics.",
              "以真實單位經濟效益挑選香港創作者。"
            )}
          </h1>
          <p className="text-sm text-[#6E6E73]">
            {pick(
              "Describe your campaign in one sentence or tune every parameter in the structured studio.",
              "用一句話描述推廣目標即可自動拆解條件，或切換至進階表單精準微調。"
            )}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setComposerMode("nl")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
                composerMode === "nl"
                  ? "bg-[#141413] text-white shadow-xs"
                  : "text-[#6E6E73] hover:text-[#141413]"
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              {pick("1-Sentence Brief", "一句話智能簡報")}
            </button>
            <button
              type="button"
              onClick={() => setComposerMode("studio")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
                composerMode === "studio"
                  ? "bg-[#141413] text-white shadow-xs"
                  : "text-[#6E6E73] hover:text-[#141413]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {pick("Structured Studio", "進階結構化表單")}
            </button>
          </div>
        </div>

        {composerMode === "nl" ? (
          <div className="editorial-card p-6 space-y-5">
            <form onSubmit={(e) => void handleParseBrief(e)} className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="hl-nl-brief" className="text-xs font-medium text-[#52525B]">
                    {pick(
                      "Tell us your budget, product price, target platforms, and ideal creator in plain Cantonese or English",
                      "用廣東話或英文輸入預算、產品售價、必選平台及創作者偏好"
                    )}
                  </label>
                  <span className="text-[11px] text-[#8E8E93]">
                    {pick("Deterministic offline parser · zero hallucinated math", "確定性離線解析 · 絕不虛構預算")}
                  </span>
                </div>
                <textarea
                  id="hl-nl-brief"
                  rows={3}
                  value={nlBriefText}
                  onChange={(e) => setNlBriefText(e.target.value)}
                  placeholder={pick(
                    "Paste a 1-sentence brief OR a full multi-paragraph AI campaign plan (up to 8,000 chars) — we extract a crisp search keyword, budget, price & platforms automatically.",
                    "輸入一句簡報，或直接貼上完整多段 AI 推廣計劃（支援高達 8,000 字）——系統自動提取精準關鍵字、預算、定價及平台。"
                  )}
                  className="w-full rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] px-4 py-3 text-sm text-[#141413] placeholder:text-[#A1A1AA] focus:border-[#141413] focus:bg-white focus:outline-none"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[#8E8E93]">{pick("Examples:", "範例：")}</span>
                  {NL_SAMPLE_BRIEFS.map((sample) => (
                    <button
                      key={sample.labelEn}
                      type="button"
                      onClick={() => {
                        setNlBriefText(sample.text);
                        setParsedBrief(null);
                        setParseError(null);
                      }}
                      className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1 text-[11px] text-[#52525B] transition hover:border-black/30 hover:text-[#141413] cursor-pointer"
                    >
                      {pick(sample.labelEn, sample.labelZh)}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={parsingBrief || analyzing}
                  className="inline-flex items-center gap-2 rounded-full bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#272725] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                  {parsingBrief ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  {parsingBrief ? pick("Parsing…", "解析中…") : pick("Parse Brief", "解析簡報")}
                </button>
              </div>
            </form>

            {parseError && (
              <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{parseError}</span>
              </div>
            )}

            {parsedBrief && (
              <div className="space-y-4 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E5E0] pb-3">
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      {pick("Parsed Brief Confirmation", "簡報拆解確認卡")}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                      {pick("Keyword", "關鍵字")}: <strong className="text-[#141413]">{parsedBrief.keyword}</strong> ·{" "}
                      {pick("Sector", "行業")}:{" "}
                      <strong className="text-[#141413]">
                        {pick(parsedBrief.sector, parsedBrief.sector_label_zh)}
                      </strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {classifyAccessWall(parsedBrief.parser_mode) === "llm_offline" ||
                    parsedBrief.parser_mode.toLowerCase().includes("rule") ||
                    parsedBrief.parser_mode.toLowerCase().includes("deterministic") ? (
                      <span
                        title={pick(
                          "Parsed deterministically without LLM calls — zero fabricated math.",
                          "採用確定性離線解析（非 LLM 生成），絕不虛構數據。"
                        )}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-medium text-amber-800"
                      >
                        {pick("Deterministic Offline", "確定性離線解析")} · {parsedBrief.parser_mode}
                      </span>
                    ) : (
                      <span className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 font-mono text-[10px] text-[#6E6E73]">
                        {parsedBrief.parser_mode}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {/* Mandatory Constraints */}
                  <div className="space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-white p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#141413]">
                        {pick("Mandatory Constraints", "必須條件 (Hard Constraints)")}
                      </span>
                      <span className="rounded-full bg-[#141413] px-2 py-0.5 text-[10px] font-medium text-white">
                        {pick("Required", "必達")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      {[
                        {
                          label: pick("Budget", "廣告預算"),
                          tag:
                            parsedBrief.field_sources.budget_hkd === "default"
                              ? pick("Default", "預設")
                              : pick("Parsed", "已解析"),
                          value: formatHkd(parsedBrief.mandatory_constraints.budget_hkd),
                        },
                        {
                          label: pick("Product Price", "產品單價"),
                          tag:
                            parsedBrief.field_sources.product_price_hkd === "default"
                              ? pick("Default", "預設")
                              : pick("Parsed", "已解析"),
                          value: formatHkd(parsedBrief.mandatory_constraints.product_price_hkd),
                        },
                      ].map((tile) => (
                        <div key={tile.label} className="rounded-xl bg-[#FAF9F5] p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                            <span>{tile.label}</span>
                            <span>{tile.tag}</span>
                          </div>
                          <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                            {tile.value}
                          </div>
                        </div>
                      ))}
                      <div className="col-span-2 rounded-xl bg-[#FAF9F5] p-2.5">
                        <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                          <span>{pick("Required Platforms & Market", "必選平台與市場")}</span>
                          <span>{parsedBrief.mandatory_constraints.market}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {parsedBrief.mandatory_constraints.platforms.map((p) => (
                            <span
                              key={p}
                              className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#141413]"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Preferences & Applied Defaults */}
                  <div className="space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-white p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#141413]">
                        {pick("Preferences & Applied Defaults", "偏好設定與自動預設值")}
                      </span>
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                        {pick("Flexible", "可調校")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                        <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                          <span>{pick("Creator Tier", "KOL 級數")}</span>
                          <span>
                            {parsedBrief.field_sources.creator_tier === "default"
                              ? pick("Default", "預設")
                              : pick("Pref", "偏好")}
                          </span>
                        </div>
                        <div className="mt-0.5 font-semibold uppercase text-[#141413]">
                          {parsedBrief.preferences.creator_tier}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                        <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                          <span>{pick("Recency Window", "影片時間範圍")}</span>
                          <span>
                            {parsedBrief.field_sources.recency_window === "default"
                              ? pick("Default", "預設")
                              : pick("Pref", "偏好")}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                          {parsedBrief.preferences.recency_window}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                        <div className="text-[10px] text-[#6E6E73]">{pick("Format", "內容形式")}</div>
                        <div className="mt-0.5 truncate font-medium text-[#141413]">
                          {parsedBrief.preferences.content_format}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                        <div className="text-[10px] text-[#6E6E73]">{pick("Audience", "目標受眾")}</div>
                        <div className="mt-0.5 truncate font-medium text-[#141413]">
                          {parsedBrief.preferences.target_audience}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setComposerMode("studio")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium text-[#141413] hover:bg-black/[0.03] cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {pick("Edit in Structured Studio", "切換至表單微調")}
                  </button>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => void handleLaunchFromParsed()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#141413] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#272725] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {analyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {analyzing
                      ? pick("Discovering Creators…", "正在探索創作者…")
                      : pick("Launch Discovery", "確認並開始探索")}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleAnalyze(e, false)} className="editorial-card p-6 space-y-5">
            <div className="grid gap-4 md:grid-cols-12">
              {/* Keyword */}
              <div className="md:col-span-5 space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="hl-keyword">
                  {pick("Topic or Product Keyword", "產品或推廣關鍵字")}
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8E8E93]" />
                  <Input
                    id="hl-keyword"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder={pick("e.g. Matcha Cafe HK", "例如：深水埗點心、保濕精華")}
                    className="h-10 rounded-xl border-[#E7E5E0] bg-[#FAF9F5] pl-10 text-sm"
                    required
                  />
                </div>
              </div>

              {/* Industry 2-level Picker */}
              <div ref={categoryDropdownRef} className="relative md:col-span-3 space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]">
                  {pick("Industry Category", "行業分類")}
                </label>
                <button
                  type="button"
                  onClick={() => setCategoryOpen((v) => !v)}
                  className="flex h-10 w-full items-center justify-between rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] px-3 text-left text-xs font-medium text-[#141413] hover:border-black/25 cursor-pointer"
                >
                  <span className="truncate">{activeSectorDisplay}</span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 text-[#8E8E93] transition-transform ${
                      categoryOpen ? "rotate-90" : ""
                    }`}
                  />
                </button>

                {categoryOpen && (
                  <div className="absolute left-0 top-[70px] z-30 w-80 rounded-2xl border border-[#E7E5E0] bg-white p-3 shadow-2xl">
                    <div className="mb-2 flex items-center gap-1.5">
                      <Input
                        value={categorySearch}
                        onChange={(e) => setCategorySearch(e.target.value)}
                        placeholder={pick("Filter industries…", "搜尋行業…")}
                        className="h-8 flex-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setCategoryOpen(false)}
                        aria-label={pick("Close category menu", "關閉行業選單")}
                        className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FAF9F5] hover:text-[#141413] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-1.5">
                      {filteredCategories.map((c) => {
                        const selected = sector === c.id;
                        return (
                          <div key={c.id} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSector(c.id);
                                setSelectedSubcategory("");
                                if (!priceManuallyEdited && c.avg_order_hkd) {
                                  setProductPriceHkd(String(Math.round(c.avg_order_hkd)));
                                }
                                if (!c.subcategories?.length) setCategoryOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs ${
                                selected ? "bg-[#141413] text-white" : "hover:bg-[#FAF9F5]"
                              }`}
                            >
                              <span className="font-medium">{pick(c.name, c.label_zh)}</span>
                              <span className="font-mono text-[10px] opacity-70">CPM ${c.cpm_hkd}</span>
                            </button>
                            {selected && c.subcategories && (
                              <div className="grid grid-cols-2 gap-1 pl-2">
                                {c.subcategories.map((sub) => (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedSubcategory(sub.id);
                                      setKeyword(sub.suggested_keyword);
                                      setCategoryOpen(false);
                                    }}
                                    className={`rounded-lg border px-2 py-1 text-left text-[11px] ${
                                      selectedSubcategory === sub.id
                                        ? "border-[#141413] bg-[#FAF9F5] font-semibold"
                                        : "border-[#E7E5E0] text-[#52525B] hover:border-black/30"
                                    }`}
                                  >
                                    {pick(sub.name, sub.label_zh)}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setSector("Custom");
                          setSelectedSubcategory("");
                          setCategoryOpen(false);
                        }}
                        className="w-full rounded-xl border border-dashed border-black/20 px-2.5 py-1.5 text-left text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                      >
                        + {pick("Custom Industry", "自訂行業")}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Budget */}
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="hl-budget">
                  {pick("Budget (HK$)", "廣告預算 (HK$)")}
                </label>
                <Input
                  id="hl-budget"
                  type="number"
                  min={3000}
                  step={1}
                  value={budgetHkd}
                  onChange={(e) => setBudgetHkd(e.target.value)}
                  className="h-10 rounded-xl border-[#E7E5E0] bg-[#FAF9F5] font-mono text-sm"
                />
              </div>

              {/* Product Price */}
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="hl-price">
                  {pick("Product Price (HK$)", "產品定價 (HK$)")}
                </label>
                <Input
                  id="hl-price"
                  type="number"
                  min={1}
                  step={1}
                  value={productPriceHkd}
                  onChange={(e) => {
                    setProductPriceHkd(e.target.value);
                    setPriceManuallyEdited(true);
                  }}
                  className="h-10 rounded-xl border-[#E7E5E0] bg-[#FAF9F5] font-mono text-sm"
                />
              </div>
            </div>

            {sector === "Custom" && (
              <Input
                value={customSectorName}
                onChange={(e) => setCustomSectorName(e.target.value)}
                placeholder={pick("Enter your custom industry name…", "輸入你的自訂行業名稱…")}
                className="h-9 rounded-xl border-[#E7E5E0] bg-[#FAF9F5] text-xs"
              />
            )}

            {/* Flexible Objective + Fit Filters */}
            <div className="grid gap-4 border-t border-[#E7E5E0] pt-4 md:grid-cols-12">
              <div className="md:col-span-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#52525B]">
                    {pick("Marketing Objective (Preset or Custom)", "營銷目標（可選預設或自訂）")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OBJECTIVE_PRESETS.map((obj) => (
                    <button
                      key={obj.value}
                      type="button"
                      onClick={() => setGoal(obj.value)}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition cursor-pointer ${
                        goal === obj.value
                          ? "bg-[#141413] text-white"
                          : "border border-[#E7E5E0] bg-[#FAF9F5] text-[#52525B] hover:border-black/30"
                      }`}
                    >
                      {pick(obj.en, obj.zh)}
                    </button>
                  ))}
                </div>
                <Input
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder={pick(
                    "Or type a custom goal, e.g. 500 trial signups before CNY",
                    "或直接輸入自訂目標，例如：農曆年前吸納 500 位試用客"
                  )}
                  className="h-9 rounded-xl border-[#E7E5E0] bg-[#FAF9F5] text-xs"
                />
              </div>

              <div className="md:col-span-6 space-y-2">
                <span className="text-xs font-medium text-[#52525B]">
                  {pick("Platforms", "投放及追蹤平台")}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {platformsCatalog.map((p) => {
                    const on = selectedPlatforms.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePlatform(p.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition cursor-pointer ${
                          on
                            ? "border-[#141413] bg-[#141413] text-white"
                            : "border-[#E7E5E0] bg-[#FAF9F5] text-[#52525B] hover:border-black/30"
                        }`}
                      >
                        {on && <Check className="h-3 w-3" />}
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowFitFilters((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E73] hover:text-[#141413] cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    {showFitFilters
                      ? pick("Hide Audience & Tier Filters", "收起受眾與創作者級數")
                      : pick("Target Audience, Format & Creator Tier", "設定受眾、內容形式及級數")}
                  </button>
                </div>
              </div>
            </div>

            {showFitFilters && (
              <div className="grid gap-3 rounded-2xl bg-[#FAF9F5] p-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">
                    {pick("Target Audience", "目標受眾畫像")}
                  </label>
                  <Input
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder={pick("e.g. HK Families 28–45", "例如：香港 25–38 歲上班族")}
                    className="h-9 rounded-xl border-[#E7E5E0] bg-white text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">
                    {pick("Preferred Format", "偏好內容形式")}
                  </label>
                  <Input
                    value={contentFormat}
                    onChange={(e) => setContentFormat(e.target.value)}
                    placeholder={pick("Shorts / Deep Review / Live", "開箱深測 / 短片實拍 / 直播")}
                    className="h-9 rounded-xl border-[#E7E5E0] bg-white text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">
                    {pick("Creator Tier", "KOL 體量級數")}
                  </label>
                  <select
                    value={creatorTier}
                    onChange={(e) => setCreatorTier(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
                  >
                    <option value="any">{pick("All Tiers", "不限級數")}</option>
                    <option value="nano">{pick("Nano (<10K views)", "微小型 Nano (<1萬觀看)")}</option>
                    <option value="micro">{pick("Micro (10K–100K)", "腰部成長 Micro (1萬–10萬)")}</option>
                    <option value="mid">{pick("Mid (100K–500K)", "高曝光 Mid (10萬–50萬)")}</option>
                    <option value="macro">{pick("Macro (500K+)", "頭部頂流 Macro (50萬+)")}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">
                    {pick("Recency Window", "影片時間範圍")}
                  </label>
                  <select
                    value={recencyWindow}
                    onChange={(e) =>
                      setRecencyWindow(e.target.value as RecencyWindow)
                    }
                    className="h-9 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
                  >
                    <option value="30d">{pick("Last 30 days", "近 30 日")}</option>
                    <option value="6m">{pick("Last 6 months", "近半年 (6 個月)")}</option>
                    <option value="12m">{pick("Last 12 months", "近 1 年 (預設)")}</option>
                    <option value="any">{pick("All time", "不限時間")}</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[#8E8E93]">{pick("Try:", "試搜：")}</span>
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.keyword}
                    type="button"
                    onClick={() => {
                      setKeyword(p.keyword);
                      setSector(p.sector);
                      setSelectedSubcategory("");
                      setBudgetHkd(String(p.budget));
                      setProductPriceHkd(String(p.price));
                      setPriceManuallyEdited(false);
                    }}
                    className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1 text-[11px] text-[#52525B] transition hover:border-black/30 hover:text-[#141413] cursor-pointer"
                  >
                    {pick(p.labelEn, p.labelZh)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {report && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={analyzing}
                    onClick={() => void handleAnalyze(undefined, true)}
                    className="rounded-full"
                  >
                    {pick("Fresh Scrape", "強制即時重抓")}
                  </Button>
                )}
                <button
                  type="submit"
                  disabled={analyzing}
                  className="inline-flex items-center gap-2 rounded-full bg-[#141413] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#272725] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                  {analyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {analyzing ? pick("Analyzing…", "分析中…") : pick("Run Discovery", "開始探索分析")}
                </button>
              </div>
            </div>
          </form>
        )}

        {discoveryProgressBanner}

        {analyzeError && !analyzing && (
          <div className="editorial-card flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50/80 px-5 py-4 text-xs text-rose-800">
            <div className="flex items-start gap-2.5">
              {analyzeWallKind === "login_walled" || analyzeWallKind === "captcha_blocked" ? (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <div className="space-y-1">
                {(analyzeWallKind === "login_walled" || analyzeWallKind === "captcha_blocked") && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                    {analyzeWallKind === "captcha_blocked"
                      ? pick("Stopped at CAPTCHA Gate", "已於 CAPTCHA 驗證閘安全停止")
                      : pick("Stopped at Login Wall", "已於登入牆安全停止")}
                  </span>
                )}
                <div>{analyzeError}</div>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void executeAnalyze(undefined, true)}
              className="rounded-full"
            >
              {pick("Retry Discovery", "重試探索")}
            </Button>
          </div>
        )}

        {analyzing && !report && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="editorial-card space-y-3.5 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-2 flex-1">
                    <ShimmerBlock className="h-4 w-36 rounded-full" />
                    <div className="flex gap-1.5">
                      <ShimmerBlock className="h-4 w-14 rounded-full" />
                      <ShimmerBlock className="h-4 w-16 rounded-full" />
                      <ShimmerBlock className="h-4 w-14 rounded-full" />
                    </div>
                  </div>
                  <ShimmerBlock className="h-7 w-16 rounded-full" />
                </div>
                <ShimmerBlock className="h-8 w-full rounded-xl" />
                <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#FAF9F5] p-3">
                  <ShimmerBlock className="h-9 rounded-xl" />
                  <ShimmerBlock className="h-9 rounded-xl" />
                  <ShimmerBlock className="h-9 rounded-xl" />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E7E5E0]">
                  <ShimmerBlock className="h-5 w-24 rounded-full" />
                  <ShimmerBlock className="h-6 w-28 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!analyzing && !report && !analyzeError && (
          <div className="editorial-card flex flex-wrap items-center justify-between gap-4 border-dashed border-[#D6D3CD] bg-white/70 p-6 text-xs text-[#52525B]">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#141413]">
                {pick(
                  "First time running an HK creator campaign?",
                  "首次使用 Harbourline 挑選香港 KOL？"
                )}
              </div>
              <p className="max-w-2xl leading-relaxed text-[#6E6E73]">
                {pick(
                  "Parse your one-sentence brief above or launch a discovery search. Public creator metrics (Track A) never mix into paid budget allocation until you verify a firm quote (Track B).",
                  "在上方輸入一句推廣需求即可拆解條件並搜尋真實公開數據（Track A）。所有估算僅作參考，直到你鎖定核實報價（Track B）才納入正式預算最佳化。"
                )}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Money-First Bento Summary & Creator Editorial Gallery */}
      {report && (
        <div className={`space-y-6 transition-opacity ${analyzing ? "opacity-60 pointer-events-none" : ""}`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="editorial-card p-5">
              <div className="text-xs text-[#6E6E73]">{pick("Allocated Budget", "預計總投放")}</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                <AnimatedNumber value={totalSpend} prefix="HK$" />
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E7E5E0]">
                <motion.div
                  className={`h-full rounded-full ${isOverBudget ? "bg-rose-500" : "bg-[#141413]"}`}
                  animate={{ width: `${utilPct}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
            </div>
            <div className="editorial-card p-5">
              <div className="text-xs text-[#6E6E73]">{pick("Est. Views & Orders", "預計觀看與訂單")}</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                <AnimatedNumber
                  value={
                    activeSim
                      ? activeSim.estimated_impressions
                      : report.executive_summary.expected_impressions
                  }
                />
              </div>
              <div className="mt-1 text-xs text-[#6E6E73]">
                ~
                {(activeSim
                  ? activeBase?.expected_conversions ?? 0
                  : report.executive_summary.expected_conversions
                ).toFixed(1)}{" "}
                {pick("orders", "宗訂單")}
              </div>
            </div>
            <div className="editorial-card p-5">
              <div className="text-xs text-[#6E6E73]">{pick("Est. Revenue", "預計營業額")}</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight text-blue-700 tabular-nums">
                <AnimatedNumber
                  value={
                    activeSim
                      ? activeBase?.attributed_revenue_hkd ?? 0
                      : report.executive_summary.expected_revenue_hkd ?? 0
                  }
                  prefix="HK$"
                />
              </div>
              <div className="mt-1 text-xs text-blue-600 font-medium">
                {activeSim
                  ? activeBase?.roas != null
                    ? `${activeBase.roas}× ROAS`
                    : "— ROAS"
                  : report.executive_summary.expected_roas != null
                    ? `${report.executive_summary.expected_roas}× ROAS`
                    : "— ROAS"}
              </div>
            </div>
            <div className="editorial-card p-5">
              <div className="text-xs text-[#6E6E73]">{pick("Net Profit & Payback", "淨利潤與回本期")}</div>
              <div
                className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${
                  (activeSim
                    ? activeBase?.net_profit_hkd ?? 0
                    : report.executive_summary.net_profit_hkd ?? 0) >= 0
                    ? "text-emerald-600"
                    : "text-rose-600"
                }`}
              >
                {formatSignedHkd(
                  activeSim ? activeBase?.net_profit_hkd : report.executive_summary.net_profit_hkd
                )}
              </div>
              <div className="mt-1 text-xs text-[#6E6E73]">
                {(() => {
                  const pb = activeSim
                    ? activeBase?.payback_days
                    : report.executive_summary.payback_days;
                  if (activeSim && totalSpend === 0) return "—";
                  return pb
                    ? pick(`~${pb}d payback`, `約 ${pb} 日回本`)
                    : pick("> 30d payback", "超過 30 日回本");
                })()}
              </div>
            </div>
          </div>

          {/* Brief Context & Platform Strategy Strip */}
          <div className="editorial-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#141413]">
                {pick("Active Brief:", "目前條件：")}
              </span>
              <span className="rounded-full bg-[#FAF9F5] border border-[#E7E5E0] px-2.5 py-0.5 text-[#52525B]">
                {pick("Goal", "目標")}: <strong className="text-[#141413]">{report.query.goal}</strong>
              </span>
              {report.brief_context?.target_audience && (
                <span className="rounded-full bg-[#FAF9F5] border border-[#E7E5E0] px-2.5 py-0.5 text-[#52525B]">
                  {pick("Audience", "受眾")}: {report.brief_context.target_audience}
                </span>
              )}
              {report.brief_context?.content_format && (
                <span className="rounded-full bg-[#FAF9F5] border border-[#E7E5E0] px-2.5 py-0.5 text-[#52525B]">
                  {pick("Format", "形式")}: {report.brief_context.content_format}
                </span>
              )}
              <span className="rounded-full bg-[#FAF9F5] border border-[#E7E5E0] px-2.5 py-0.5 text-[#52525B]">
                {pick("Tier", "級數")}:{" "}
                <strong className="uppercase text-[#141413]">
                  {report.query.creator_tier || "any"}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {report.platform_matrix.slice(0, 3).map((pm) => (
                <span
                  key={pm.platform}
                  className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700"
                  title={pm.recommended_for}
                >
                  {pm.platform} · Fit {pm.fit_score}
                </span>
              ))}
            </div>
          </div>

          {/* Unit-Economics Diagnostic Callout when Net Profit < 0 or Over Budget */}
          {activeDiagnostics && (activeDiagnostics.netProfit < 0 || isOverBudget) && (
            <div className="editorial-card border-amber-200 bg-amber-50/75 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    {isOverBudget
                      ? pick(
                          `Shortlist exceeds budget by ${formatHkd(activeSim?.over_budget_hkd)}`,
                          `已選名單超出預算 ${formatHkd(activeSim?.over_budget_hkd)}`
                        )
                      : pick(
                          `First-order Net Profit is ${formatSignedHkd(activeDiagnostics.netProfit)} — here are the concrete levers to turn profitable`,
                          `首單淨利潤為 ${formatSignedHkd(activeDiagnostics.netProfit)} — 以下為實際可行嘅轉虧為盈槓桿`
                        )}
                  </div>
                  <p className="text-xs leading-relaxed text-amber-900">
                    {pick(
                      `At AOV HK$${Math.round(activeAssumptions.aov)} (${Math.round(activeAssumptions.margin * 100)}% margin, ${activeAssumptions.ltvMultiplier.toFixed(1)}× LTV), this mix projects ~${activeDiagnostics.expectedOrders.toFixed(1)} orders vs ${activeDiagnostics.breakEvenOrders ?? "—"} orders needed to break even.`,
                      `以客單價 HK$${Math.round(activeAssumptions.aov)}（毛利 ${Math.round(activeAssumptions.margin * 100)}%、LTV ${activeAssumptions.ltvMultiplier.toFixed(1)}×）計算，目前組合預計帶來 ${activeDiagnostics.expectedOrders.toFixed(1)} 宗訂單，需達 ${activeDiagnostics.breakEvenOrders ?? "—"} 單先可回本。`
                    )}
                    {activeDiagnostics.requiredLtv != null &&
                      activeDiagnostics.requiredLtv > 1 && (
                        <>
                          {" "}
                          {pick(
                            `Raising repeat purchases / LTV to ${activeDiagnostics.requiredLtv.toFixed(1)}× (or bundling to AOV HK$${activeDiagnostics.breakEvenAov ?? "—"}) reaches break-even.`,
                            `若提升複購次數 / LTV 至 ${activeDiagnostics.requiredLtv.toFixed(1)}×（或組合套裝提高客單價至 HK$${activeDiagnostics.breakEvenAov ?? "—"}），即可達成收支平衡。`
                          )}
                        </>
                      )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeDiagnostics.requiredLtv != null &&
                    activeDiagnostics.requiredLtv > 1.0 &&
                    activeDiagnostics.requiredLtv <= 4.0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const targetLtv = Math.min(
                            4.0,
                            Math.ceil(activeDiagnostics.requiredLtv! * 10) / 10
                          ).toFixed(1);
                          handleApplySensitivity({ ltv: targetLtv });
                          onNavigate("budget");
                        }}
                        className="rounded-full border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
                      >
                        {pick(
                          `Simulate ${Math.min(4.0, Math.ceil(activeDiagnostics.requiredLtv * 10) / 10).toFixed(1)}× LTV`,
                          `套用 ${Math.min(4.0, Math.ceil(activeDiagnostics.requiredLtv * 10) / 10).toFixed(1)}× 複購 LTV`
                        )}
                      </Button>
                    )}
                  {activeDiagnostics.withinCount > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handlePickUnderBudgetMix}
                      className="rounded-full border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
                    >
                      {pick(
                        `Pick Under-Budget Mix (${activeDiagnostics.microNanoCount || activeDiagnostics.withinCount})`,
                        `自動選取預算內創作者 (${activeDiagnostics.microNanoCount || activeDiagnostics.withinCount})`
                      )}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => onNavigate("budget")}
                    className="rounded-full bg-[#141413] text-white"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    {pick("Open Sensitivity Lab", "開啟敏感度試算")}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Scraped Market Intelligence Strip (Track A Public Evidence Only) */}
          {(() => {
            const mi = report.market_intelligence;
            const videoCount = mi?.scraped_video_count ?? report.provenance.kol_videos_scraped;
            const creatorCount = mi?.scraped_creator_count ?? report.kol_recommendations.length;
            const firstHash = mi?.raw_evidence_hashes?.[0] ?? null;
            const topSponsors = mi?.competitor_radar ?? [];
            const topHooks = mi?.winning_hooks ?? [];
            const cpmVal = mi?.cohort_median_cpm_hkd;

            return (
              <div className="editorial-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-800">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                      {pick(
                        `${videoCount} scraped videos · ${creatorCount} creators · SHA-256 verified`,
                        `已驗證擷取 ${videoCount} 條影片 · ${creatorCount} 位創作者 · SHA-256 存證`
                      )}
                      {firstHash ? ` (${firstHash.slice(0, 8)})` : ""}
                    </span>
                    <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2.5 py-0.5 text-[10px] font-medium text-[#6E6E73]">
                      {pick("Track A Market Intel", "Track A 公開市場情報")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={togglingWatchlist}
                      onClick={() => void handleToggleWatchMarket()}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
                        activeWatchlist
                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border border-[#E7E5E0] bg-white text-[#141413] hover:bg-[#FAF9F5]"
                      }`}
                    >
                      {togglingWatchlist ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : activeWatchlist ? (
                        <BellRing className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Bell className="h-3.5 w-3.5" />
                      )}
                      {activeWatchlist
                        ? pick("Watching Market · Unsubscribe", "已追蹤此市場 · 取消追蹤")
                        : pick("Watch This Market", "追蹤此市場")}
                    </button>
                    {runId && (
                      <>
                        <a
                          href={harbourlineV8Api.getDataPackUrl(runId, "csv")}
                          download
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          {pick("Export Data Pack (CSV)", "匯出情報包 (CSV)")}
                        </a>
                        <a
                          href={harbourlineV8Api.getDataPackUrl(runId, "json")}
                          download
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#272725]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          JSON
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {/* Compact 3-Tile Market Pulse */}
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 space-y-1">
                    <div className="text-[11px] font-medium text-[#6E6E73]">
                      {pick("Cohort Fair CPM", "同類創作者中位 CPM")}
                    </div>
                    <div className="font-mono text-lg font-semibold text-[#141413]">
                      {cpmVal != null ? `HK$${cpmVal.toLocaleString("en-HK")}` : "—"}
                    </div>
                    <div className="text-[11px] text-[#6E6E73]">
                      {mi?.value_summary
                        ? pick(
                            `${mi.value_summary.undervalued_count} undervalued · ${mi.value_summary.fair_count} fair · ${mi.value_summary.overpriced_count} overpriced`,
                            `${mi.value_summary.undervalued_count} 抵買 · ${mi.value_summary.fair_count} 合理 · ${mi.value_summary.overpriced_count} 偏貴`
                          )
                        : "—"}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 space-y-1.5">
                    <div className="text-[11px] font-medium text-[#6E6E73]">
                      {pick("Competitor Sponsors", "偵測競品贊助商")}
                    </div>
                    {topSponsors.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {topSponsors.slice(0, 4).map((sp) => (
                          <span
                            key={sp.brand}
                            title={sp.sample_creators.join(", ")}
                            className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#141413]"
                          >
                            {sp.brand} · {sp.creator_count}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[#8E8E93]">
                        {pick("None detected in scraped sample", "樣本中暫無明顯商業贊助")}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 space-y-1.5">
                    <div className="text-[11px] font-medium text-[#6E6E73]">
                      {pick("Winning Content Hooks", "高流量內容切入點")}
                    </div>
                    {topHooks.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {topHooks.slice(0, 4).map((hk) => (
                          <span
                            key={hk.hook}
                            title={`${hk.video_count} videos · avg ${hk.avg_views.toLocaleString()} views`}
                            className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-medium text-blue-800"
                          >
                            {hk.hook} · {hk.lift_multiplier.toFixed(1)}×
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[#8E8E93]">—</div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Toolbar: Recency / Freshness / Filter / Sort / Compare / Open Shortlist */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-3xl text-[#141413]">
                {pick("Creator Gallery", "精選創作者畫廊")} ({filteredSortedKols.length})
              </h2>

              {/* Recency Window Quick Selector */}
              <div className="inline-flex items-center gap-0.5 rounded-full border border-[#E7E5E0] bg-white p-0.5">
                <Clock className="ml-2 mr-1 h-3 w-3 text-[#6E6E73]" />
                {RECENCY_OPTIONS.map((opt) => {
                  const active = (report.query.recency_window ?? recencyWindow) === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={analyzing}
                      onClick={() => {
                        setRecencyWindow(opt.value);
                        void executeAnalyze(
                          {
                            sector: report.query.sector,
                            keyword: report.query.keyword,
                            budget_hkd: report.query.budget_hkd,
                            goal: report.query.goal,
                            platforms: report.query.platforms ?? selectedPlatforms,
                            product_price_hkd: report.query.product_price_hkd ?? undefined,
                            target_audience: report.query.target_audience ?? undefined,
                            content_format: report.query.content_format ?? undefined,
                            creator_tier: report.query.creator_tier ?? undefined,
                            recency_window: opt.value,
                          },
                          false
                        );
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? "bg-[#141413] text-white"
                          : "text-[#6E6E73] hover:text-[#141413]"
                      }`}
                    >
                      {pick(opt.en, opt.zh)}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8E8E93]" />
                <Input
                  value={kolSearch}
                  onChange={(e) => setKolSearch(e.target.value)}
                  placeholder={pick("Filter creators…", "篩選創作者…")}
                  className="h-8 w-40 rounded-full border-[#E7E5E0] bg-white pl-8 text-xs"
                />
              </div>
              <select
                value={kolPricingFilter}
                onChange={(e) => setKolPricingFilter(e.target.value as KolPricingFilter)}
                className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
              >
                <option value="all">{pick("All Pricing", "所有報價類型")}</option>
                <option value="verified">{pick("Verified Quotes", "核實報價")}</option>
                <option value="estimate">{pick("Market Estimates", "市場估算")}</option>
              </select>
              <select
                value={kolSortBy}
                onChange={(e) => setKolSortBy(e.target.value as KolSortOption)}
                className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
              >
                <option value="best_fit">{pick("Best Fit & Budget", "最佳契合與預算優先")}</option>
                <option value="roi">{pick("Highest Net ROI", "淨投資回報最高")}</option>
                <option value="quote_asc">{pick("Lowest Quote", "報價由低至高")}</option>
                <option value="views">{pick("Highest Views", "最高觀看數")}</option>
                <option value="videos">{pick("Most Active", "影片數量最多")}</option>
              </select>

              <div className="inline-flex items-center gap-0.5 rounded-full border border-[#E7E5E0] bg-white p-0.5 text-[11px]">
                <span className="px-2 text-[#6E6E73]">{pick("DM:", "邀約:")}</span>
                <button
                  type="button"
                  onClick={() => setCardOutreachLang("yue")}
                  className={`rounded-full px-2 py-0.5 font-medium cursor-pointer ${
                    cardOutreachLang === "yue"
                      ? "bg-[#141413] text-white"
                      : "text-[#6E6E73] hover:text-[#141413]"
                  }`}
                >
                  粵
                </button>
                <button
                  type="button"
                  onClick={() => setCardOutreachLang("en")}
                  className={`rounded-full px-2 py-0.5 font-medium cursor-pointer ${
                    cardOutreachLang === "en"
                      ? "bg-[#141413] text-white"
                      : "text-[#6E6E73] hover:text-[#141413]"
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={refreshingStale || analyzing}
                onClick={() => void handleRefreshStale()}
                className="rounded-full"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingStale ? "animate-spin" : ""}`} />
                {refreshingStale
                  ? pick("Refreshing…", "更新中…")
                  : pick("Refresh Stale", "更新過時數據")}
                {(report.provenance.freshness_summary?.stale ?? 0) > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] text-rose-700">
                    {report.provenance.freshness_summary?.stale}
                  </span>
                )}
              </Button>
              {pkCompareNames.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onOpenPkCompare}
                  className="rounded-full"
                >
                  <GitCompare className="h-3.5 w-3.5" />
                  {pick(`Compare (${pkCompareNames.length}/3)`, `PK 對比 (${pkCompareNames.length}/3)`)}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => onNavigate("budget")}
                className="rounded-full bg-[#141413] text-white hover:bg-[#272725]"
              >
                {pick(`Shortlist & ROI (${pickedNames.length})`, `查看預算報告 (${pickedNames.length})`)}
              </Button>
            </div>
          </div>

          {/* Gallery Grid or Empty Filter State */}
          {filteredSortedKols.length === 0 ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <p className="font-editorial text-2xl text-[#141413]">
                {report.kol_recommendations.length === 0
                  ? pick(
                      "No public creators matched this recency window.",
                      "此時間範圍內暫無符合條件的公開創作者。"
                    )
                  : pick(
                      "No creators match your active filter.",
                      "目前篩選條件下沒有符合的創作者。"
                    )}
              </p>
              <p className="text-xs text-[#6E6E73]">
                {pick(
                  "Try clearing your filter or widening the recency window to 12 months.",
                  "可清除篩選關鍵字，或將影片時間範圍放寬至「近 1 年」。"
                )}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {(kolSearch || kolPricingFilter !== "all") && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setKolSearch("");
                      setKolPricingFilter("all");
                    }}
                    className="rounded-full"
                  >
                    {pick("Clear Filters", "清除篩選")}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    setRecencyWindow("12m");
                    void executeAnalyze({ recency_window: "12m" }, true);
                  }}
                  className="rounded-full bg-[#141413] text-white"
                >
                  {pick("Widen to 12m", "放寬至近 1 年重搜")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredSortedKols.map((kol) => {
                const picked = pickedNames.includes(kol.creator_name);
                const inCompare = pkCompareNames.includes(kol.creator_name);
                const estV = Math.max(8000, kol.observed_views ?? 18000);
                const estRev =
                  estV *
                  activeAssumptions.ctr *
                  activeAssumptions.cvr *
                  activeAssumptions.aov *
                  activeAssumptions.ltvMultiplier;
                const estNet = estRev * activeAssumptions.margin - kol.quote_hkd;
                const overBudget = kol.quote_hkd > budgetCap;
                const isCopied = copiedCreatorName === kol.creator_name;
                const socialLinks = getSocialEntries(kol);
                const { status: freshnessStatus, ageShort } = getFreshnessInfo(
                  kol.freshness_status,
                  kol.age_hours
                );
                const hasSocialLoginWall =
                  kol.social_enrichment_status === "login_walled" ||
                  Object.values(kol.social_profiles ?? {}).some(
                    (m) => m.status === "login_walled"
                  );

                return (
                  <motion.div
                    key={kol.record_id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`editorial-card flex flex-col justify-between p-5 transition ${
                      picked ? "ring-2 ring-[#141413]" : ""
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectKol(kol)}
                            className="text-left font-semibold text-base text-[#141413] hover:text-blue-600 cursor-pointer truncate block max-w-full"
                          >
                            {kol.creator_name}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E6E73]">
                            <span>{kol.platform}</span>
                            {kol.creator_tier && (
                              <span className="rounded-full bg-[#FAF9F5] border border-[#E7E5E0] px-2 py-0.5 text-[10px] font-medium uppercase">
                                {kol.creator_tier}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                freshnessStatus === "fresh"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : freshnessStatus === "aging"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {freshnessStatus === "fresh"
                                ? pick(`Fresh${ageShort ? ` · ${ageShort}` : ""}`, `最新${ageShort ? ` · ${ageShort}` : ""}`)
                                : freshnessStatus === "aging"
                                  ? pick(`Aging${ageShort ? ` · ${ageShort}` : ""}`, `稍舊${ageShort ? ` · ${ageShort}` : ""}`)
                                  : pick(`Stale${ageShort ? ` · ${ageShort}` : ""}`, `過時${ageShort ? ` · ${ageShort}` : ""}`)}
                            </span>
                            {kol.aqs_score != null && (
                              <span
                                title={(kol.aqs_factors ?? []).join(" · ")}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${getAqsBadgeClass(kol.aqs_score)}`}
                              >
                                AQS {kol.aqs_score} · {kol.aqs_grade ?? "—"}
                              </span>
                            )}
                            {hasSocialLoginWall && (
                              <span
                                title={pick(
                                  "IG/Threads bio gated behind login wall — private fields stay —",
                                  "IG/Threads 需登入查看 — 私密簡介欄位以 — 如實顯示"
                                )}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                              >
                                <Lock className="h-2.5 w-2.5" />
                                {pick("Login Wall · —", "登入牆 · —")}
                              </span>
                            )}
                            {kol.ai_insight?.hk_relevance_score != null ? (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                {pick("AI Fit", "AI 契合")} {kol.ai_insight.hk_relevance_score}
                              </span>
                            ) : kol.fit_score != null ? (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                {pick("Fit", "契合")} {kol.fit_score}
                              </span>
                            ) : null}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                kol.pricing_basis === "verified_track_b"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {kol.pricing_basis === "verified_track_b"
                                ? pick("Verified", "核實報價")
                                : pick("Est.", "估算")}
                            </span>
                            {overBudget && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                                {pick("Over Budget", "超出預算")}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleKolSelection(kol.creator_name)}
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                            picked
                              ? "bg-[#141413] text-white"
                              : "border border-[#E7E5E0] bg-[#FAF9F5] text-[#141413] hover:border-black/30"
                          }`}
                        >
                          {picked ? pick("Selected", "已選入") : pick("+ Add", "+ 加入")}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={kol.sample_url}
                          target="_blank"
                          rel="noreferrer"
                          className="line-clamp-2 flex-1 text-xs font-medium text-[#52525B] hover:text-[#141413]"
                        >
                          {kol.sample_title}
                        </a>
                        <div className="shrink-0 flex flex-col items-end gap-0.5">
                          <MiniVideoSparkline videos={kol.all_videos} />
                          <span className="font-mono text-[9px] text-[#8E8E93]">
                            {kol.videos_found} {pick("vids", "片")}
                          </span>
                        </div>
                      </div>

                      {kol.contact_emails && kol.contact_emails.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`mailto:${kol.contact_emails[0]}`}
                            className="inline-flex max-w-[210px] items-center gap-1 rounded-full border border-blue-200 bg-blue-50/70 px-2.5 py-0.5 font-mono text-[10px] text-blue-700 hover:bg-blue-100"
                          >
                            <Mail className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{kol.contact_emails[0]}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              void copyTextToClipboard(kol.contact_emails![0]).then((ok) => {
                                if (ok) toast.success(pick("Copied business email", "已複製商務電郵"));
                              });
                            }}
                            className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] text-[#52525B] hover:text-[#141413] cursor-pointer"
                          >
                            {pick("Copy", "複製")}
                          </button>
                        </div>
                      )}

                      {/* Money-First Trio */}
                      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#FAF9F5] p-3 text-xs">
                        <div>
                          <div className="text-[10px] text-[#6E6E73]">{pick("Est. Spend", "預算費用")}</div>
                          <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                            {formatHkd(kol.quote_hkd)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6E6E73]">{pick("Est. Revenue", "預計營業額")}</div>
                          <div className="mt-0.5 font-mono font-semibold text-blue-700">
                            {formatHkd(estRev)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6E6E73]">{pick("Net Profit", "淨利潤")}</div>
                          <div
                            className={`mt-0.5 font-mono font-semibold ${
                              estNet >= 0 ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {formatSignedHkd(estNet)}
                          </div>
                        </div>
                      </div>

                      {kol.ai_insight?.brand_fit_notes && (
                        <p className="line-clamp-2 text-[11px] leading-relaxed text-[#52525B]">
                          {kol.ai_insight.brand_fit_notes}
                        </p>
                      )}

                      {/* v8 Deterministic Track A Market Intel Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {kol.intel ? (
                          <>
                            {kol.intel.momentum_label === "rising_star" ? (
                              <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 font-semibold text-orange-800">
                                🔥{" "}
                                {pick(
                                  `Rising Star (${kol.intel.momentum_pct != null ? `+${kol.intel.momentum_pct}%` : "—"})`,
                                  `急升潛力 (${kol.intel.momentum_pct != null ? `+${kol.intel.momentum_pct}%` : "—"})`
                                )}
                              </span>
                            ) : kol.intel.momentum_label === "declining" ? (
                              <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                                📉{" "}
                                {pick(
                                  `Declining (${kol.intel.momentum_pct != null ? `${kol.intel.momentum_pct}%` : "—"})`,
                                  `熱度回落 (${kol.intel.momentum_pct != null ? `${kol.intel.momentum_pct}%` : "—"})`
                                )}
                              </span>
                            ) : kol.intel.momentum_label === "steady" ? (
                              <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 font-medium text-[#52525B]">
                                {pick(
                                  `Steady (${kol.intel.momentum_pct != null ? `${kol.intel.momentum_pct >= 0 ? "+" : ""}${kol.intel.momentum_pct}%` : "—"})`,
                                  `走勢平穩 (${kol.intel.momentum_pct != null ? `${kol.intel.momentum_pct >= 0 ? "+" : ""}${kol.intel.momentum_pct}%` : "—"})`
                                )}
                              </span>
                            ) : (
                              <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 text-[#8E8E93]">
                                {pick("Momentum: —", "動能: —")}
                              </span>
                            )}

                            {kol.intel.value_tier === "undervalued" ? (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                                🟢{" "}
                                {pick(
                                  `Undervalued (${kol.intel.market_delta_pct != null ? `${kol.intel.market_delta_pct}%` : "—"})`,
                                  `抵買低估 (${kol.intel.market_delta_pct != null ? `${kol.intel.market_delta_pct}%` : "—"})`
                                )}
                              </span>
                            ) : kol.intel.value_tier === "overpriced" ? (
                              <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                                🔴{" "}
                                {pick(
                                  `Overpriced (${kol.intel.market_delta_pct != null ? `+${kol.intel.market_delta_pct}%` : "—"})`,
                                  `高於市價 (${kol.intel.market_delta_pct != null ? `+${kol.intel.market_delta_pct}%` : "—"})`
                                )}
                              </span>
                            ) : kol.intel.value_tier === "fair" ? (
                              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                                {pick("Fair Rate", "合理市價")}
                              </span>
                            ) : (
                              <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 text-[#8E8E93]">
                                {pick("Rate: —", "市價: —")}
                              </span>
                            )}

                            <span
                              title={
                                kol.intel.detected_brands.length > 0
                                  ? `Detected sponsors: ${kol.intel.detected_brands.join(", ")}`
                                  : undefined
                              }
                              className={`rounded-full border px-2 py-0.5 font-mono ${
                                kol.intel.ad_fatigue_tier === "saturated"
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : kol.intel.ad_fatigue_tier === "moderate"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {pick("Ad Fatigue", "廣告飽和")}{" "}
                              {kol.intel.ad_saturation_pct != null
                                ? `${kol.intel.ad_saturation_pct}%`
                                : "—"}
                            </span>
                          </>
                        ) : (
                          <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 text-[#8E8E93]">
                            {pick("Intel: —", "市場指標: —")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E0] pt-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {socialLinks.map(([k, u]) => (
                          <a
                            key={k}
                            href={u}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase transition ${
                              CARD_SOCIAL_BADGE[k] ??
                              "border-[#E7E5E0] bg-white text-[#52525B] hover:border-black/30 hover:text-[#141413]"
                            }`}
                          >
                            {k}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ))}
                        <span className="ml-1 font-mono text-[10px] text-[#6E6E73]">
                          {kol.observed_views != null
                            ? `${formatNumber(kol.observed_views)} views`
                            : "—"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenLookalike(kol)}
                          title={pick("Find similar creators", "尋找相似創作者")}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                        >
                          <Users className="h-3 w-3 text-indigo-600" />
                          {pick("Similar", "相似")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAddCreatorToPipeline(kol)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                            pipelineByCreatorKey.has(kol.creator_name.trim().toLowerCase())
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border border-[#E7E5E0] bg-white text-[#141413] hover:bg-[#FAF9F5]"
                          }`}
                        >
                          {pipelineByCreatorKey.has(kol.creator_name.trim().toLowerCase()) ? (
                            <>
                              <Check className="h-3 w-3" />
                              {pick("In CRM", "已入管線")}
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" />
                              {pick("Pipeline", "跟進")}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyNegotiationScript(kol)}
                          title={pick(
                            "Copy fair-market CPM negotiation script",
                            "一鍵複製市價 CPM 議價話術"
                          )}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                        >
                          {copiedNegotiateCreator === kol.creator_name ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Scale className="h-3 w-3 text-blue-600" />
                          )}
                          {copiedNegotiateCreator === kol.creator_name
                            ? pick("Copied", "已複製")
                            : pick("Negotiate (Copy Script)", "複製議價話術")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyCardOutreach(kol)}
                          title={pick("Copy pre-filled outreach DM", "一鍵複製邀約 DM")}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {isCopied
                            ? pick("Copied", "已複製")
                            : pick(
                                `DM (${cardOutreachLang === "yue" ? "粵" : "EN"})`,
                                `複製 (${cardOutreachLang === "yue" ? "粵" : "EN"})`
                              )}
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePkCompare(kol.creator_name)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                            inCompare
                              ? "bg-blue-600 text-white"
                              : "bg-[#FAF9F5] text-[#52525B] hover:bg-black/5"
                          }`}
                        >
                          {pick("Compare", "對比")}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectKol(kol)}
                          className="rounded-full bg-[#141413] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#272725] cursor-pointer"
                        >
                          {pick("Profile", "詳情")}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
