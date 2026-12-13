import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitCompare,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  Video,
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
} from "../../lib/harbourlineV6Api";
import {
  harbourlineV8Api,
  type DecisionReportV8,
  type KolRecommendationV8,
  type MarketWatchlistItem,
} from "../../lib/harbourlineV8Api";
import { useI18n } from "../../lib/i18n";
import {
  classifyAccessWall,
  getFreshnessInfo,
  getSocialEntries,
  ShimmerBlock,
} from "../CreatorProfileView";
import { useToast } from "../ToastProvider";
import { Button, Input } from "../ui";
import {
  type AddPipelineKolInput,
  type AnalyzeOverrides,
  buildCreatorVerdict,
  formatCompactViews,
  formatGoalLabel,
  formatHkd,
  formatNumber,
  formatTierLabel,
  formatVideoDate,
  type KolBudgetFilter,
  type KolPricingFilter,
  type KolSignalFilter,
  type KolSortOption,
  type KolTierFilter,
  MiniVideoSparkline,
  NL_SAMPLE_BRIEFS,
  OBJECTIVE_PRESETS,
  PROGRESS_STEPS_EN,
  PROGRESS_STEPS_ZH,
  QUICK_PRESETS,
  RECENCY_OPTIONS,
  type RecencyWindow,
  type RecommendedMixResult,
} from "./harbourlineHelpers";

const PLATFORM_PILLS = ["all", "YouTube", "Instagram", "Threads", "X", "HK Media"] as const;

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
  editingBrief: boolean;
  setEditingBrief: (updater: boolean | ((prev: boolean) => boolean)) => void;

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

  budgetCap: number;
  recommendedMix: RecommendedMixResult | null;
  onSelectRecommendedMix: (names: string[]) => void;
  onCompareTopRecommended: (names: string[]) => void;

  filteredSortedKols: KolRecommendationV8[];
  platformCounts: Record<string, number>;
  kolSearch: string;
  setKolSearch: (q: string) => void;
  kolPlatformFilter: string;
  setKolPlatformFilter: (p: string) => void;
  kolBudgetFilter: KolBudgetFilter;
  setKolBudgetFilter: (f: KolBudgetFilter) => void;
  kolTierFilter: KolTierFilter;
  setKolTierFilter: (t: KolTierFilter) => void;
  kolSignals: KolSignalFilter[];
  toggleKolSignal: (s: KolSignalFilter) => void;
  kolPricingFilter: KolPricingFilter;
  setKolPricingFilter: (f: KolPricingFilter) => void;
  kolSortBy: KolSortOption;
  setKolSortBy: (s: KolSortOption) => void;
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;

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
}

/** VIEW 1: Calm Editorial Studio — Brief Composer, Slim Active Summary, Recommended Mix, Quick Filters & 2-Column Creator Dossiers. */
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
  editingBrief,
  setEditingBrief,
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
  budgetCap,
  recommendedMix,
  onSelectRecommendedMix,
  onCompareTopRecommended,
  filteredSortedKols,
  platformCounts,
  kolSearch,
  setKolSearch,
  kolPlatformFilter,
  setKolPlatformFilter,
  kolBudgetFilter,
  setKolBudgetFilter,
  kolTierFilter,
  setKolTierFilter,
  kolSignals,
  toggleKolSignal,
  kolPricingFilter,
  setKolPricingFilter,
  kolSortBy,
  setKolSortBy,
  hasActiveFilters,
  onClearAllFilters,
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
}: DiscoverTabProps) {
  const { locale, pick } = useI18n();
  const toast = useToast();

  const [categorySearch, setCategorySearch] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);

  const [showHowEstimatesWork, setShowHowEstimatesWork] = useState(false);
  const [showMarketDetails, setShowMarketDetails] = useState(false);
  const [showVerificationDrawer, setShowVerificationDrawer] = useState(false);
  const [openMenuCreator, setOpenMenuCreator] = useState<string | null>(null);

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

  useEffect(() => {
    if (!openMenuCreator) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("[data-card-more-menu]")) return;
      setOpenMenuCreator(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuCreator(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuCreator]);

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
  const showBriefComposer = !report || editingBrief;

  const isRecommendedAlreadySelected = useMemo(() => {
    if (!recommendedMix || recommendedMix.items.length === 0) return false;
    const recSet = new Set(recommendedMix.items.map((i) => i.kol.creator_name));
    return (
      pickedNames.length === recSet.size && pickedNames.every((name) => recSet.has(name))
    );
  }, [recommendedMix, pickedNames]);

  const discoveryProgressBanner = analyzing ? (
    <div className="editorial-card space-y-3 p-5">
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
    <div className="space-y-6">
      {/* Slim Editable Summary Bar once report is active */}
      {report && !editingBrief && (
        <div className="editorial-card flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-editorial text-2xl tracking-tight text-[#141413]">
              {report.query.keyword}
            </span>
            <span className="text-[#D6D3CD]">·</span>
            <span className="font-mono text-sm font-semibold text-[#141413]">
              {formatHkd(report.query.budget_hkd)}
            </span>
            <span className="text-[#D6D3CD]">·</span>
            <span className="text-xs text-[#52525B]">
              {(report.query.platforms ?? selectedPlatforms).join(", ")}
            </span>
            <span className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2.5 py-0.5 text-[11px] font-medium text-[#52525B]">
              {formatGoalLabel(report.query.goal, pick)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setEditingBrief(true)}
              className="rounded-full"
            >
              <Pencil className="h-3.5 w-3.5" />
              {pick("Edit Brief", "修改簡報")}
            </Button>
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
                ? pick("Watching", "已追蹤市場")
                : pick("Watch Market", "追蹤市場")}
            </button>
            {runId && (
              <>
                <a
                  href={harbourlineV8Api.getDataPackUrl(runId, "csv")}
                  download
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV
                </a>
                <a
                  href={harbourlineV8Api.getDataPackUrl(runId, "json")}
                  download
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </a>
              </>
            )}
          </div>
        </div>
      )}

      {/* Brief Composer (Full Hero when no report, or collapsible editor when Edit Brief clicked) */}
      {showBriefComposer && (
        <div className="mx-auto max-w-5xl space-y-6">
          {!report ? (
            <div className="text-center space-y-2 pt-2">
              <h1 className="font-editorial text-4xl sm:text-5xl tracking-tight text-[#141413]">
                {pick(
                  "Find the right HK creators for your budget.",
                  "按真實預算與成效，挑選最適合的香港創作者。"
                )}
              </h1>
              <p className="text-sm text-[#6E6E73]">
                {pick(
                  "Describe your campaign in one sentence or tune every parameter in the structured form.",
                  "用一句話描述推廣目標即可自動拆解條件，或切換至進階表單精準微調。"
                )}
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#141413]">
                {pick("Edit Campaign Brief", "修改推廣簡報條件")}
              </h2>
              <button
                type="button"
                onClick={() => setEditingBrief(false)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                {pick("Done Editing", "收起簡報")}
              </button>
            </div>
          )}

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
                {pick("Detailed Brief Form", "進階結構化表單")}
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
                    <button
                      type="button"
                      onClick={() => setShowHowEstimatesWork((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73] hover:text-[#141413] cursor-pointer"
                    >
                      <HelpCircle className="h-3 w-3" />
                      {pick("How estimates work", "估算方式說明")}
                    </button>
                  </div>
                  {showHowEstimatesWork && (
                    <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] px-4 py-3 text-[11px] leading-relaxed text-[#52525B]">
                      {pick(
                        "Your brief is parsed using deterministic rules so budgets and product prices are never guessed or altered. Creator fees start as public market estimates until you lock a Verified Partner Quote.",
                        "簡報採用確定性規則解析，絕不虛構或改動你的預算與售價。創作者報價初期為公開市場估算，直到你鎖定「已核實合作報價」為止。"
                      )}
                    </div>
                  )}
                  <textarea
                    id="hl-nl-brief"
                    rows={3}
                    value={nlBriefText}
                    onChange={(e) => setNlBriefText(e.target.value)}
                    placeholder={pick(
                      "Paste a 1-sentence brief OR a full campaign plan — we extract your search keyword, budget, price & platforms automatically.",
                      "輸入一句簡報，或直接貼上完整推廣計劃——系統自動提取精準關鍵字、預算、定價及平台。"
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
                    {parsingBrief ? pick("Reviewing Brief…", "解析中…") : pick("Preview Campaign Brief", "拆解並預覽簡報")}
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
                        {pick("Campaign Brief Summary", "簡報拆解確認卡")}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                        {pick("Keyword", "關鍵字")}: <strong className="text-[#141413]">{parsedBrief.keyword}</strong> ·{" "}
                        {pick("Industry", "行業")}:{" "}
                        <strong className="text-[#141413]">
                          {pick(parsedBrief.sector, parsedBrief.sector_label_zh)}
                        </strong>{" "}
                        · {pick("Goal", "目標")}:{" "}
                        <strong className="text-[#141413]">{formatGoalLabel(parsedBrief.goal, pick)}</strong>
                      </div>
                    </div>
                    <span
                      title={pick(
                        "Extracted directly from your brief with verified defaults.",
                        "直接從你的簡報抽出條件並套用預設值。"
                      )}
                      className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#6E6E73]"
                    >
                      {pick("Ready to search", "準備就緒")}
                    </span>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-white p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#141413]">
                          {pick("Required Constraints", "必須條件")}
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
                                : pick("From brief", "已提取"),
                            value: formatHkd(parsedBrief.mandatory_constraints.budget_hkd),
                          },
                          {
                            label: pick("Avg Order / Price", "產品單價"),
                            tag:
                              parsedBrief.field_sources.product_price_hkd === "default"
                                ? pick("Default", "預設")
                                : pick("From brief", "已提取"),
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
                            <span>{pick("Target Platforms & Market", "必選平台與市場")}</span>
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

                    <div className="space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-white p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#141413]">
                          {pick("Preferences", "偏好設定")}
                        </span>
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                          {pick("Flexible", "可調校")}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                            <span>{pick("Creator Size", "創作者規模")}</span>
                            <span>
                              {parsedBrief.field_sources.creator_tier === "default"
                                ? pick("Default", "預設")
                                : pick("Pref", "偏好")}
                            </span>
                          </div>
                          <div className="mt-0.5 font-semibold text-[#141413]">
                            {formatTierLabel(parsedBrief.preferences.creator_tier, pick)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                            <span>{pick("Video Recency", "影片時間範圍")}</span>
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
                      {pick("Adjust Details", "切換至表單微調")}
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
                        ? pick("Finding Creators…", "正在尋找創作者…")
                        : pick("Find Matching Creators", "確認並尋找創作者")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleAnalyze(e, false)} className="editorial-card p-6 space-y-5">
              <div className="grid gap-4 md:grid-cols-12">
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
                                <span className="font-mono text-[10px] opacity-70">HK${c.cpm_hkd}/1K</span>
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

              <div className="grid gap-4 border-t border-[#E7E5E0] pt-4 md:grid-cols-12">
                <div className="md:col-span-6 space-y-2">
                  <span className="text-xs font-medium text-[#52525B]">
                    {pick("Campaign Goal", "推廣目標")}
                  </span>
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
                        ? pick("Hide Audience & Size Options", "收起受眾與創作者規模")
                        : pick("Audience, Format & Creator Size", "設定受眾、內容形式及規模")}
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
                      {pick("Creator Size", "創作者規模")}
                    </label>
                    <select
                      value={creatorTier}
                      onChange={(e) => setCreatorTier(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
                    >
                      <option value="any">{pick("All Sizes", "不限規模")}</option>
                      <option value="nano">{pick("Nano (<10K views)", "微小型 Nano (<1萬觀看)")}</option>
                      <option value="micro">{pick("Micro (10K–100K)", "成長型 Micro (1萬–10萬)")}</option>
                      <option value="mid">{pick("Mid (100K–500K)", "中型 Mid (10萬–50萬)")}</option>
                      <option value="macro">{pick("Macro (500K+)", "大型 Macro (50萬+)")}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]">
                      {pick("Video Recency", "影片時間範圍")}
                    </label>
                    <select
                      value={recencyWindow}
                      onChange={(e) => setRecencyWindow(e.target.value as RecencyWindow)}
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
                      {pick("Fresh Search", "強制即時重抓")}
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
                    {analyzing ? pick("Searching…", "搜尋分析中…") : pick("Find Creators", "開始尋找創作者")}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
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
            {pick("Retry Search", "重試搜尋")}
          </Button>
        </div>
      )}

      {analyzing && !report && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="editorial-card space-y-4 p-6">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-2 flex-1">
                  <ShimmerBlock className="h-5 w-44 rounded-full" />
                  <ShimmerBlock className="h-3.5 w-60 rounded-full" />
                </div>
                <ShimmerBlock className="h-8 w-20 rounded-full" />
              </div>
              <ShimmerBlock className="h-12 w-full rounded-2xl" />
              <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#FAF9F5] p-3.5">
                <ShimmerBlock className="h-10 rounded-xl" />
                <ShimmerBlock className="h-10 rounded-xl" />
                <ShimmerBlock className="h-10 rounded-xl" />
              </div>
              <ShimmerBlock className="h-24 w-full rounded-2xl" />
            </div>
          ))}
        </div>
      )}

      {!analyzing && !report && !analyzeError && (
        <div className="mx-auto max-w-5xl editorial-card flex flex-wrap items-center justify-between gap-4 border-dashed border-[#D6D3CD] bg-white/70 p-6 text-xs text-[#52525B]">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[#141413]">
              {pick(
                "First time running an HK creator campaign?",
                "首次使用 Harbourline 挑選香港創作者？"
              )}
            </div>
            <p className="max-w-2xl leading-relaxed text-[#6E6E73]">
              {pick(
                "Enter one sentence above or fill out the brief form to inspect real HK channels and their latest videos. Public creator estimates stay separate from paid budget allocation until you lock a Verified Partner Quote.",
                "在上方輸入一句推廣需求或填寫表單，即可查看真實香港頻道及近期影片數據。公開市場估算會獨立顯示，直到你鎖定「已核實合作報價」才納入正式預算配置。"
              )}
            </p>
          </div>
        </div>
      )}

      {/* Active Results Workspace */}
      {report && (
        <div className={`space-y-6 transition-opacity ${analyzing ? "opacity-60 pointer-events-none" : ""}`}>
          {/* Slim Horizontal Live Market Insights Strip + Optional Expandable Verification & Pulse */}
          {(() => {
            const mi = report.market_intelligence;
            const videoCount = mi?.scraped_video_count ?? report.provenance.kol_videos_scraped;
            const creatorCount = mi?.scraped_creator_count ?? report.kol_recommendations.length;
            const firstHash = mi?.raw_evidence_hashes?.[0] ?? null;
            const topSponsors = mi?.competitor_radar ?? [];
            const topHooks = mi?.winning_hooks ?? [];
            const cpmVal = mi?.cohort_median_cpm_hkd;

            return (
              <div className="editorial-card px-5 py-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#141413]">
                      <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                      {pick("Live Market Insights", "即時市場洞察")}
                    </span>
                    <span className="text-[#52525B]">
                      {pick("Market Avg Cost / 1K Views:", "市場平均千次觀看成本：")}{" "}
                      <strong className="font-mono text-[#141413]">
                        {cpmVal != null ? `HK$${cpmVal.toLocaleString("en-HK")}` : "—"}
                      </strong>
                    </span>
                    {topSponsors.length > 0 && (
                      <span className="hidden sm:inline text-[#6E6E73]">
                        · {pick("Active sponsors:", "近期品牌投放：")}{" "}
                        {topSponsors.slice(0, 2).map((s) => s.brand).join(", ")}
                      </span>
                    )}
                    {topHooks.length > 0 && (
                      <span className="hidden md:inline text-[#6E6E73]">
                        · {pick("Top hook:", "熱門題材：")}{" "}
                        <strong className="text-[#141413]">
                          {topHooks[0].hook} ({topHooks[0].lift_multiplier.toFixed(1)}×)
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMarketDetails((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1 text-[11px] font-medium text-[#141413] hover:bg-black/[0.04] cursor-pointer"
                    >
                      {showMarketDetails ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      {pick("Market Details", "市場詳情")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowVerificationDrawer((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-3 py-1 text-[11px] font-medium text-[#6E6E73] hover:text-[#141413] cursor-pointer"
                    >
                      <ShieldCheck className="h-3 w-3 text-emerald-600" />
                      {pick("Data Verification", "數據核實")}
                    </button>
                  </div>
                </div>

                {showMarketDetails && (
                  <div className="grid gap-3 border-t border-[#E7E5E0] pt-3 md:grid-cols-3">
                    <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 space-y-1">
                      <div className="text-[11px] font-medium text-[#6E6E73]">
                        {pick("Market Avg Cost / 1K Views", "市場平均千次觀看成本")}
                      </div>
                      <div className="font-mono text-lg font-semibold text-[#141413]">
                        {cpmVal != null ? `HK$${cpmVal.toLocaleString("en-HK")}` : "—"}
                      </div>
                      <div className="text-[11px] text-[#6E6E73]">
                        {mi?.value_summary
                          ? pick(
                              `${mi.value_summary.undervalued_count} good value · ${mi.value_summary.fair_count} fair · ${mi.value_summary.overpriced_count} above avg`,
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
                          {pick("None detected in recent sample", "樣本中暫無明顯商業贊助")}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 space-y-1.5">
                      <div className="text-[11px] font-medium text-[#6E6E73]">
                        {pick("Winning Content Angles", "高流量內容切入點")}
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
                )}

                {showVerificationDrawer && (
                  <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-4 text-xs text-[#52525B] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#141413]">
                        <Info className="h-3.5 w-3.5 text-emerald-700" />
                        {pick("Verification & Proof", "數據驗證與存證")}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowVerificationDrawer(false)}
                        className="text-[11px] text-[#6E6E73] underline hover:text-[#141413] cursor-pointer"
                      >
                        {pick("Hide", "收起")}
                      </button>
                    </div>
                    <p>
                      {pick(
                        `Public Discovery Snapshot: ${report.provenance.total_scraped_records} public items scanned · ${videoCount} creator videos across ${creatorCount} creators · ${report.provenance.hk_editorial_articles_scraped} HK media articles.`,
                        `公開數據擷取摘要：已掃描 ${report.provenance.total_scraped_records} 筆公開資料 · ${creatorCount} 位創作者共 ${videoCount} 條影片 · ${report.provenance.hk_editorial_articles_scraped} 篇香港本地媒體報導。`
                      )}
                    </p>
                    <p className="text-[11px] text-[#6E6E73]">
                      {pick(
                        "How estimates work: Public creator views and estimated fees come directly from observed channel history and sector benchmarks. Paid budget optimization only treats a quote as firm once you lock a Verified Partner Quote.",
                        "估算方式說明：創作者觀看數與市場參考價源自真實公開頻道數據與行業基準；僅當你鎖定「已核實合作報價」後，報價才會視為正式核實價格。"
                      )}
                    </p>
                    {firstHash && (
                      <div className="font-mono text-[11px] text-[#6E6E73]">
                        {pick("SHA-256 Evidence Proof:", "SHA-256 存證指紋：")} {firstHash}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Actionable Recommended 2-3 Creator Mix Hero Decision Card */}
          {recommendedMix && recommendedMix.items.length > 0 && (
            <div className="editorial-card border-[#D6D3CD] bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <Sparkles className="h-3 w-3" />
                    {pick("Recommended Decision", "推薦決策方案")}
                  </div>
                  <h2 className="font-editorial text-2xl sm:text-3xl tracking-tight text-[#141413]">
                    {pick(
                      `Recommended ${recommendedMix.items.length}-Creator Mix for Your ${formatHkd(budgetCap)} Budget`,
                      `為你 ${formatHkd(budgetCap)} 預算精選 ${recommendedMix.items.length} 位創作者組合`
                    )}
                  </h2>
                  <p className="text-xs text-[#6E6E73]">
                    {recommendedMix.isBalanced
                      ? pick(
                          `Balanced across ${recommendedMix.items.length} creators (no single creator exceeds ${recommendedMix.maxSharePct}% of total fees).`,
                          `均衡分散於 ${recommendedMix.items.length} 位創作者（單一創作者佔比不超過 ${recommendedMix.maxSharePct}%）。`
                        )
                      : pick(
                          "Selected for strongest audience fit, fair pricing, and recent channel momentum within your budget.",
                          "根據品牌契合度、性價比與近期頻道動能精選之預算內組合。"
                        )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      onSelectRecommendedMix(
                        recommendedMix.items.map((item) => item.kol.creator_name)
                      )
                    }
                    className={`rounded-full px-5 ${
                      isRecommendedAlreadySelected
                        ? "bg-emerald-700 text-white hover:bg-emerald-800"
                        : "bg-[#141413] text-white hover:bg-[#272725]"
                    }`}
                  >
                    {isRecommendedAlreadySelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {pick("Recommended Mix Selected", "已選用推薦組合")}
                      </>
                    ) : (
                      pick("Select Recommended Mix", "選用此推薦組合")
                    )}
                  </Button>
                  {recommendedMix.items.length >= 2 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onCompareTopRecommended(
                          recommendedMix.items.slice(0, 3).map((item) => item.kol.creator_name)
                        )
                      }
                      className="rounded-full"
                    >
                      <GitCompare className="h-3.5 w-3.5" />
                      {pick(
                        `Compare Top ${Math.min(3, recommendedMix.items.length)}`,
                        `並排比較 Top ${Math.min(3, recommendedMix.items.length)}`
                      )}
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 rounded-2xl bg-[#FAF9F5] p-4">
                <div>
                  <div className="text-[11px] text-[#6E6E73]">
                    {pick("Total Est. Fee vs Budget", "預計總費用 / 預算上限")}
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-[#141413]">
                    {formatHkd(recommendedMix.totalFeeHkd)}{" "}
                    <span className="text-xs font-normal text-[#6E6E73]">
                      / {formatHkd(budgetCap)}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E6E73]">
                    {pick("Total Est. Views", "預計總觀看次數")}
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-[#141413]">
                    {formatNumber(recommendedMix.totalEstViews)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E6E73]">
                    {pick("Est. Orders (Baseline)", "預計訂單（基準假設）")}
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-blue-700">
                    ~{recommendedMix.totalEstOrders.toFixed(1)} {pick("orders", "單")}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {recommendedMix.items.map((item, idx) => (
                  <div
                    key={item.kol.record_id}
                    className="flex flex-col justify-between rounded-2xl border border-[#E7E5E0] bg-white p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectKol(item.kol)}
                          className="text-left text-sm font-semibold text-[#141413] hover:text-blue-700 truncate block max-w-full cursor-pointer"
                        >
                          {idx + 1}. {item.kol.creator_name}
                        </button>
                        <div className="text-[11px] text-[#6E6E73]">
                          {item.kol.platform} · {formatTierLabel(item.kol.creator_tier, pick)}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#141413]">
                        {formatHkd(item.kol.quote_hkd)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#52525B]">
                      {pick(item.reasonEn, item.reasonZh)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Instant Client-Side Quick Filters & Toolbar */}
          <div className="editorial-card p-5 space-y-4">
            {/* Platform Pills with live counts */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {PLATFORM_PILLS.map((plat) => {
                  const count = platformCounts[plat] ?? 0;
                  const active = kolPlatformFilter === plat;
                  const disabled = plat !== "all" && count === 0 && !active;
                  return (
                    <button
                      key={plat}
                      type="button"
                      disabled={disabled}
                      onClick={() => setKolPlatformFilter(plat)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? "bg-[#141413] text-white shadow-xs"
                          : "border border-[#E7E5E0] bg-[#FAF9F5] text-[#52525B] hover:border-black/30 hover:text-[#141413]"
                      }`}
                    >
                      <span>
                        {plat === "all"
                          ? pick("All", "全部")
                          : plat === "HK Media"
                            ? pick("HK Media", "香港媒體")
                            : plat}
                      </span>
                      <span
                        className={`font-mono text-[10px] ${
                          active ? "text-white/80" : "text-[#8E8E93]"
                        }`}
                      >
                        ({count})
                      </span>
                    </button>
                  );
                })}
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
                    : pick("Refresh Older Data", "更新較舊數據")}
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
                    {pick(`Compare (${pkCompareNames.length}/3)`, `對比 (${pkCompareNames.length}/3)`)}
                  </Button>
                )}
              </div>
            </div>

            {/* Search, Sort, Recency, DM Language */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8E8E93]" />
                <Input
                  value={kolSearch}
                  onChange={(e) => setKolSearch(e.target.value)}
                  placeholder={pick(
                    "Search creators, video titles, topics, or sponsors…",
                    "搜尋創作者、影片標題、主題或贊助品牌…"
                  )}
                  className="h-8 w-full rounded-full border-[#E7E5E0] bg-[#FAF9F5] pl-8 text-xs focus:bg-white"
                />
              </div>

              <select
                value={kolSortBy}
                onChange={(e) => setKolSortBy(e.target.value as KolSortOption)}
                className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
              >
                <option value="best_fit">{pick("Sort: Best Match", "排序：最佳匹配")}</option>
                <option value="lowest_cpm">{pick("Sort: Best Value (Lowest Cost/1K)", "排序：最高性價比 (最低千次成本)")}</option>
                <option value="quote_asc">{pick("Sort: Lowest Cost", "排序：報價由低至高")}</option>
                <option value="views">{pick("Sort: Most Views", "排序：最多觀看")}</option>
                <option value="videos">{pick("Sort: Most Videos", "排序：最多影片")}</option>
              </select>

              <select
                value={kolPricingFilter}
                onChange={(e) => setKolPricingFilter(e.target.value as KolPricingFilter)}
                className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
              >
                <option value="all">{pick("All Pricing", "所有報價")}</option>
                <option value="verified">{pick("Verified Partner Quotes", "已核實合作報價")}</option>
                <option value="estimate">{pick("Public Estimates", "公開市場估算")}</option>
              </select>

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

            {/* Budget / Size / Signal Quick Filter Pills */}
            <div className="flex flex-wrap items-center gap-4 border-t border-[#E7E5E0] pt-3 text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 font-medium text-[#6E6E73]">{pick("Price:", "預算:")}</span>
                {[
                  { id: "all" as const, en: "Any Price", zh: "不限" },
                  { id: "fits_budget" as const, en: `Fits Budget (≤${formatHkd(budgetCap)})`, zh: "預算內" },
                  { id: "under_5k" as const, en: "Under HK$5k", zh: "$5k 以下" },
                  { id: "5k_15k" as const, en: "HK$5k–$15k", zh: "$5k–$15k" },
                  { id: "15k_plus" as const, en: "HK$15k+", zh: "$15k 以上" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setKolBudgetFilter(opt.id)}
                    className={`rounded-full px-2.5 py-1 font-medium transition cursor-pointer ${
                      kolBudgetFilter === opt.id
                        ? "bg-[#141413] text-white"
                        : "border border-[#E7E5E0] bg-white text-[#52525B] hover:border-black/30"
                    }`}
                  >
                    {pick(opt.en, opt.zh)}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 font-medium text-[#6E6E73]">{pick("Size:", "規模:")}</span>
                {[
                  { id: "all" as const, en: "All Sizes", zh: "全部" },
                  { id: "nano" as const, en: "Nano", zh: "奈米" },
                  { id: "micro" as const, en: "Micro", zh: "微網紅" },
                  { id: "mid" as const, en: "Mid", zh: "中型" },
                  { id: "macro" as const, en: "Macro", zh: "大型" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setKolTierFilter(opt.id)}
                    className={`rounded-full px-2.5 py-1 font-medium transition cursor-pointer ${
                      kolTierFilter === opt.id
                        ? "bg-[#141413] text-white"
                        : "border border-[#E7E5E0] bg-white text-[#52525B] hover:border-black/30"
                    }`}
                  >
                    {pick(opt.en, opt.zh)}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 font-medium text-[#6E6E73]">{pick("Signals:", "篩選標籤:")}</span>
                {[
                  { id: "rising" as const, en: "Rising", zh: "急升潛力" },
                  { id: "good_value" as const, en: "Good Value", zh: "性價比高" },
                  { id: "low_clutter" as const, en: "Low Ad Clutter", zh: "低廣告比例" },
                  { id: "has_email" as const, en: "Has Email", zh: "有聯絡電郵" },
                ].map((sig) => {
                  const active = kolSignals.includes(sig.id);
                  return (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={() => toggleKolSignal(sig.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition cursor-pointer ${
                        active
                          ? "bg-blue-700 text-white"
                          : "border border-[#E7E5E0] bg-white text-[#52525B] hover:border-black/30"
                      }`}
                    >
                      {active && <Check className="h-2.5 w-2.5" />}
                      {pick(sig.en, sig.zh)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Filter Counter */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6E73]">
              <span>
                {pick(
                  `Showing ${filteredSortedKols.length} of ${report.kol_recommendations.length} creators`,
                  `顯示 ${filteredSortedKols.length} / ${report.kol_recommendations.length} 位創作者`
                )}
                {hasActiveFilters && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      onClick={onClearAllFilters}
                      className="font-medium text-[#141413] underline hover:text-blue-700 cursor-pointer"
                    >
                      {pick("Clear all filters", "清除全部篩選")}
                    </button>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Spacious 2-Column Creator Dossier Grid */}
          {filteredSortedKols.length === 0 ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <p className="font-editorial text-2xl text-[#141413]">
                {report.kol_recommendations.length === 0
                  ? pick(
                      "No public creators matched this recency window.",
                      "此時間範圍內暫無符合條件的公開創作者。"
                    )
                  : pick(
                      "No creators match your active filters.",
                      "目前篩選條件下沒有符合的創作者。"
                    )}
              </p>
              <p className="text-xs text-[#6E6E73]">
                {pick(
                  "Try clearing your filters or widening the video recency window to 12 months.",
                  "可清除篩選條件，或將影片時間範圍放寬至「近 1 年」。"
                )}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onClearAllFilters}
                    className="rounded-full"
                  >
                    {pick("Clear All Filters", "清除全部篩選")}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    setRecencyWindow("12m");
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
                        recency_window: "12m",
                      },
                      true
                    );
                  }}
                  className="rounded-full bg-[#141413] text-white"
                >
                  {pick("Widen to 12m", "放寬至近 1 年重搜")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredSortedKols.map((kol) => {
                const picked = pickedNames.includes(kol.creator_name);
                const inCompare = pkCompareNames.includes(kol.creator_name);
                const overBudget = kol.quote_hkd > budgetCap;
                const isCopied = copiedCreatorName === kol.creator_name;
                const inPipeline = pipelineByCreatorKey.has(kol.creator_name.trim().toLowerCase());
                const socialLinks = getSocialEntries(kol);
                const { status: freshnessStatus, ageShort } = getFreshnessInfo(
                  kol.freshness_status,
                  kol.age_hours
                );
                const freshnessLabel =
                  freshnessStatus === "fresh"
                    ? pick(`Updated today${ageShort ? ` (${ageShort})` : ""}`, `今日更新${ageShort ? ` (${ageShort})` : ""}`)
                    : freshnessStatus === "aging"
                      ? pick(`Updated ${ageShort || "recently"} ago`, `${ageShort || "數日"}前更新`)
                      : pick(`Updated ${ageShort || "7d+"} ago`, `${ageShort || "7日+"}前更新`);

                // At most 2 calm header badges
                const calmBadges: { label: string; cls: string }[] = [];
                if (kol.pricing_basis === "verified_track_b") {
                  calmBadges.push({
                    label: pick("Verified Quote", "已核實報價"),
                    cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
                  });
                }
                if (kol.intel?.momentum_label === "rising_star") {
                  calmBadges.push({
                    label: pick("Rising", "急升潛力"),
                    cls: "border-orange-200 bg-orange-50 text-orange-800",
                  });
                }
                if (kol.intel?.value_tier === "undervalued") {
                  calmBadges.push({
                    label: pick("Good Value", "性價比高"),
                    cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
                  });
                } else if (kol.intel?.value_tier === "fair") {
                  calmBadges.push({
                    label: pick("Fair Rate", "市價合理"),
                    cls: "border-blue-200 bg-blue-50 text-blue-800",
                  });
                }
                if (overBudget && calmBadges.length < 2) {
                  calmBadges.push({
                    label: pick("Above Budget", "高於預算"),
                    cls: "border-amber-200 bg-amber-50 text-amber-800",
                  });
                }
                const headerBadges = calmBadges.slice(0, 2);

                const verdict = buildCreatorVerdict(kol, pick);
                const fitScore = kol.ai_insight?.hk_relevance_score ?? kol.fit_score;
                const recentVideos =
                  kol.all_videos && kol.all_videos.length > 0
                    ? kol.all_videos.slice(0, 3)
                    : kol.sample_title
                      ? [
                          {
                            title: kol.sample_title,
                            url: kol.sample_url,
                            views: kol.observed_views,
                            published_at: kol.published_at,
                          },
                        ]
                      : [];
                const menuOpen = openMenuCreator === kol.creator_name;

                return (
                  <motion.div
                    key={kol.record_id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`editorial-card flex flex-col justify-between p-6 transition ${
                      picked ? "ring-2 ring-[#141413]" : ""
                    }`}
                  >
                    <div className="space-y-4">
                      {/* Calm Card Header (Name + 1 Subtitle Line + Max 2 Badges + Prominent Pick CTA) */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectKol(kol)}
                            className="block max-w-full truncate text-left text-lg font-semibold text-[#141413] hover:text-blue-700 cursor-pointer"
                          >
                            {kol.creator_name}
                          </button>
                          <div className="text-xs text-[#6E6E73]">
                            {kol.platform} · {formatTierLabel(kol.creator_tier, pick)} ·{" "}
                            {kol.videos_found} {pick("videos", "條影片")} · {freshnessLabel}
                          </div>
                          {headerBadges.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {headerBadges.map((b) => (
                                <span
                                  key={b.label}
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${b.cls}`}
                                >
                                  {b.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleKolSelection(kol.creator_name)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                            picked
                              ? "bg-[#141413] text-white shadow-xs"
                              : "border border-[#D6D3CD] bg-[#FAF9F5] text-[#141413] hover:border-[#141413] hover:bg-white"
                          }`}
                        >
                          {picked ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              {pick("Picked", "已選入")}
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              {pick("Pick", "挑選")}
                            </>
                          )}
                        </button>
                      </div>

                      {/* Plain-English "Why Pick / Watch Out" Verdict Box */}
                      <div
                        className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                          verdict.tone === "caution"
                            ? "border-amber-200/80 bg-amber-50/60 text-amber-950"
                            : verdict.tone === "positive"
                              ? "border-emerald-200/70 bg-emerald-50/40 text-[#141413]"
                              : "border-[#E7E5E0] bg-[#FAF9F5] text-[#52525B]"
                        }`}
                      >
                        <p className="line-clamp-2">{verdict.text}</p>
                      </div>

                      {/* Crystal-Clear 3-Stat Decision Strip (No Red Negative Net Profit) */}
                      <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#FAF9F5] p-3.5 text-xs">
                        <div>
                          <div className="text-[11px] text-[#6E6E73]">
                            {kol.pricing_basis === "verified_track_b"
                              ? pick("Partner Quote", "核實報價")
                              : pick("Est. Fee", "預計費用")}
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-[#141413]">
                            {formatHkd(kol.quote_hkd)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#6E6E73] truncate">
                            {kol.intel?.fair_value_min_hkd != null && kol.intel?.fair_value_max_hkd != null
                              ? `${pick("Fair:", "合理:")} ${formatHkd(kol.intel.fair_value_min_hkd)}–${formatHkd(kol.intel.fair_value_max_hkd)}`
                              : kol.pricing_basis === "verified_track_b"
                                ? pick("Locked quote", "已鎖定報價")
                                : pick("Market estimate", "市場估算")}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] text-[#6E6E73]">
                            {pick("Avg Views / Video", "平均每片觀看")}
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-[#141413]">
                            {formatNumber(kol.observed_views)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#6E6E73] truncate">
                            {kol.intel?.creator_cpm_hkd != null
                              ? `~HK$${Math.round(kol.intel.creator_cpm_hkd)} / ${pick("1K views", "千次觀看")}`
                              : <MiniVideoSparkline videos={kol.all_videos} />}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] text-[#6E6E73]">
                            {pick("Audience Match", "品牌契合度")}
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-blue-700">
                            {fitScore != null ? `${pick("Fit", "契合")} ${fitScore}` : "—"}
                          </div>
                          <div
                            className="mt-0.5 text-[10px] text-[#6E6E73] truncate"
                            title={(kol.aqs_factors ?? []).join(" · ")}
                          >
                            {kol.aqs_score != null
                              ? `${pick("Channel Score", "頻道評分")} ${kol.aqs_score}`
                              : kol.intel?.ad_saturation_pct != null
                                ? `${pick("Sponsored Posts", "業配比例")} ${kol.intel.ad_saturation_pct}%`
                                : "—"}
                          </div>
                        </div>
                      </div>

                      {/* Past Videos Front & Center */}
                      <div className="rounded-2xl border border-[#E7E5E0] bg-white p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#141413]">
                            <Video className="h-3.5 w-3.5 text-[#6E6E73]" />
                            {pick("Recent Videos & Posts", "近期影片與帖文")}
                          </span>
                          {recentVideos.length === 1 ? (
                            <span className="text-[10px] text-[#8E8E93]">
                              {pick("1 recent sample scraped", "僅擷取到 1 條近期樣本")}
                            </span>
                          ) : recentVideos.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => onSelectKol(kol)}
                              className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                            >
                              {pick(`View all ${kol.videos_found} videos →`, `查看全部 ${kol.videos_found} 條影片 →`)}
                            </button>
                          ) : null}
                        </div>

                        {recentVideos.length === 0 ? (
                          <div className="text-[11px] text-[#8E8E93]">
                            {pick("No recent video titles captured.", "暫無近期影片標題記錄。")}
                          </div>
                        ) : (
                          <ul className="divide-y divide-[#F0EEE9]">
                            {recentVideos.map((vid, vIdx) => (
                              <li key={`${vid.url}-${vIdx}`} className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0 text-xs">
                                <a
                                  href={vid.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="line-clamp-1 flex-1 font-medium text-[#141413] hover:text-blue-700"
                                  title={vid.title}
                                >
                                  {vid.title}
                                </a>
                                <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-[#6E6E73]">
                                  <span>{formatCompactViews(vid.views, pick)}</span>
                                  <span className="text-[#D6D3CD]">·</span>
                                  <span>{formatVideoDate(vid.published_at, pick)}</span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Quiet Card Footer */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E0] pt-4">
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6E6E73]">
                        {socialLinks.slice(0, 4).map(([platKey, url]) => (
                          <a
                            key={platKey}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 capitalize hover:text-[#141413]"
                          >
                            {platKey}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ))}
                        {kol.intel?.ad_saturation_pct != null && (
                          <span className="text-[10px] text-[#8E8E93]">
                            {pick("Sponsored Posts", "業配比例")} {kol.intel.ad_saturation_pct}%
                          </span>
                        )}
                      </div>

                      <div className="relative flex items-center gap-1.5" data-card-more-menu>
                        <button
                          type="button"
                          onClick={() => onSelectKol(kol)}
                          className="rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-[11px] font-medium text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                        >
                          {pick("Inspect All Videos", "查看詳情及影片")}
                        </button>
                        <button
                          type="button"
                          disabled={!inCompare && pkCompareNames.length >= 3}
                          onClick={() => togglePkCompare(kol.creator_name)}
                          className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            inCompare
                              ? "bg-blue-700 text-white"
                              : "border border-[#E7E5E0] bg-white text-[#52525B] hover:text-[#141413]"
                          }`}
                        >
                          {inCompare ? pick("Comparing", "已選對比") : pick("Compare", "比較")}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuCreator((prev) =>
                              prev === kol.creator_name ? null : kol.creator_name
                            )
                          }
                          aria-label={pick("More actions", "更多操作")}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                          <span>{pick("More", "更多")}</span>
                          <ChevronDown className="h-3 w-3 opacity-70" />
                        </button>

                        {menuOpen && (
                          <div className="absolute bottom-10 right-0 z-30 w-56 rounded-2xl border border-[#E7E5E0] bg-white p-1.5 shadow-xl text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                void handleCopyCardOutreach(kol);
                                setOpenMenuCreator(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-[#6E6E73]" />
                              )}
                              {pick(
                                `Copy Outreach DM (${cardOutreachLang === "yue" ? "粵" : "EN"})`,
                                `複製邀約 DM (${cardOutreachLang === "yue" ? "粵" : "EN"})`
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void handleCopyNegotiationScript(kol);
                                setOpenMenuCreator(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                            >
                              {copiedNegotiateCreator === kol.creator_name ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Scale className="h-3.5 w-3.5 text-[#6E6E73]" />
                              )}
                              {pick("Copy Negotiation Script", "複製議價話術")}
                            </button>
                            <button
                              type="button"
                              disabled={inPipeline}
                              onClick={() => {
                                if (inPipeline) return;
                                void handleAddCreatorToPipeline(kol);
                                setOpenMenuCreator(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[#141413] hover:bg-[#FAF9F5] disabled:opacity-60 disabled:cursor-default cursor-pointer"
                            >
                              {inPipeline ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Plus className="h-3.5 w-3.5 text-[#6E6E73]" />
                              )}
                              {inPipeline
                                ? pick("Saved in Outreach Tracker", "已於邀約追蹤中")
                                : pick("Save to Outreach", "加入邀約追蹤")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void handleOpenLookalike(kol);
                                setOpenMenuCreator(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                            >
                              <Users className="h-3.5 w-3.5 text-[#6E6E73]" />
                              {pick("Find Similar Creators", "尋找相似創作者")}
                            </button>
                            {kol.contact_emails && kol.contact_emails.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  void copyTextToClipboard(kol.contact_emails![0]).then((ok) => {
                                    if (ok) toast.success(pick("Copied business email", "已複製商務電郵"));
                                  });
                                  setOpenMenuCreator(null);
                                }}
                                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                              >
                                <Mail className="h-3.5 w-3.5 text-[#6E6E73]" />
                                <span className="truncate">
                                  {pick("Copy Email", "複製電郵")}: {kol.contact_emails[0]}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
