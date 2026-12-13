import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderKanban,
  GitCompare,
  Info,
  Kanban,
  Layers,
  Link2,
  Loader2,
  Lock,
  Mail,
  MessageSquareText,
  Plus,
  Presentation,
  Printer,
  RefreshCw,
  Search,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Undo2,
  Upload,
  Users,
  Wand2,
  X,
} from "lucide-react";
import {
  api,
  ApiError,
  type CampaignItem,
  type CatalogCategory,
  type CatalogPlatform,
  type CommercialEvidenceItem,
  type KolRecommendationItem,
  type ParsedBriefResponse,
  type SavedCampaignPlan,
  type UserProfile,
} from "../lib/api";
import {
  buildOutreachDraft,
  copyTextToClipboard,
  CsvImportApiError,
  harbourlineV6Api,
  SAMPLE_TRACK_B_CSV,
  type CreatorPipelineItem,
  type DecisionReportV6,
  type KolRecommendationV6,
  type LookalikeCreator,
  type OutreachLanguage,
  type PipelineStage,
  type SimulatedPlanResponseV6,
  type TrackBCsvImportError,
} from "../lib/harbourlineV6Api";
import { useI18n } from "../lib/i18n";
import {
  AnimatedNumber,
  classifyAccessWall,
  CreatorProfileView,
  getAqsBadgeClass,
  getFreshnessInfo,
  getSocialEntries,
  KolCompareModal,
  ShimmerBlock,
} from "./CreatorProfileView";
import { useToast } from "./ToastProvider";
import { Button, Input } from "./ui";

interface Props {
  user: UserProfile;
  campaigns: CampaignItem[];
  onCampaignCreated: (item: CampaignItem) => void;
  onError: (msg: string | null) => void;
}

const PROGRESS_STEPS_EN = [
  "Searching public HK creators & channels",
  "Extracting recent video velocity & public social links",
  "Scoring creator commercial fit with AI",
  "Computing optimal budget mix & 30-day payback curve",
];

const PROGRESS_STEPS_ZH = [
  "搜尋香港公開創作者與頻道",
  "即時擷取影片數據與公開跨平台連結",
  "AI 評估創作者與品牌簡報契合度",
  "運算最佳預算配搭與 30 日回本曲線",
];

const QUICK_PRESETS = [
  { labelEn: "SSP Dim Sum", labelZh: "深水埗點心", keyword: "深水埗點心", sector: "Dining", budget: 20000, price: 180 },
  { labelEn: "Hydrating Serum", labelZh: "保濕精華", keyword: "保濕精華", sector: "Skincare", budget: 25000, price: 480 },
  { labelEn: "ANC Headphones", labelZh: "降噪耳機", keyword: "降噪耳機", sector: "Tech", budget: 35000, price: 1800 },
  { labelEn: "HK Credit Cards", labelZh: "信用卡回贈", keyword: "信用卡回贈", sector: "Finance", budget: 40000, price: 900 },
];

const OBJECTIVE_PRESETS = [
  { value: "conversions", en: "Sales & Conversions", zh: "銷售轉化" },
  { value: "awareness", en: "Brand Awareness", zh: "品牌曝光" },
  { value: "store_visits", en: "Store Visits", zh: "門市到店" },
  { value: "product_launch", en: "Product Launch", zh: "新品發佈" },
];

const NL_SAMPLE_BRIEFS = [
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

const RECENCY_OPTIONS: { value: "30d" | "6m" | "12m" | "any"; en: string; zh: string }[] = [
  { value: "30d", en: "30d", zh: "近30日" },
  { value: "6m", en: "6m", zh: "近半年" },
  { value: "12m", en: "12m", zh: "近1年" },
  { value: "any", en: "Any", zh: "不限" },
];

const CARD_SOCIAL_BADGE: Record<string, string> = {
  youtube: "border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100",
  instagram: "border-fuchsia-200 bg-fuchsia-50/70 text-fuchsia-700 hover:bg-fuchsia-100",
  threads: "border-black/15 bg-black/[0.04] text-[#141413] hover:bg-black/[0.08]",
  x: "border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100",
};

type NavSection = "discover" | "pipeline" | "budget" | "plans" | "deck";

interface UndoToastEntry {
  key: string;
  label: string;
  onUndo: () => void;
  onCommit: () => void | Promise<void>;
}

const PIPELINE_STAGES: { id: PipelineStage; en: string; zh: string; accent: string }[] = [
  { id: "shortlisted", en: "Shortlisted", zh: "已入圍", accent: "bg-slate-100 text-slate-700" },
  { id: "contacted", en: "Contacted", zh: "已聯絡", accent: "bg-blue-50 text-blue-700" },
  { id: "negotiating", en: "Negotiating", zh: "議價中", accent: "bg-amber-50 text-amber-700" },
  { id: "booked", en: "Booked", zh: "已落實", accent: "bg-indigo-50 text-indigo-700" },
  { id: "live", en: "Live", zh: "已上線", accent: "bg-emerald-50 text-emerald-700" },
];

function MiniVideoSparkline({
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

function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-HK");
}

function formatHkd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const rounded = Math.round(n);
  return rounded < 0
    ? `-HK$${Math.abs(rounded).toLocaleString("en-HK")}`
    : `HK$${rounded.toLocaleString("en-HK")}`;
}

function formatSignedHkd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const rounded = Math.round(n);
  return rounded >= 0
    ? `+HK$${rounded.toLocaleString("en-HK")}`
    : `-HK$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

export function HarbourlineWorkspace({ user, onError }: Props) {
  const { locale, pick } = useI18n();
  const toast = useToast();

  const [nav, setNav] = useState<NavSection>("discover");
  const [composerMode, setComposerMode] = useState<"nl" | "studio">("nl");
  const [nlBriefText, setNlBriefText] = useState(
    "預算2萬賣$180深水埗點心，一定要香港YouTube同IG，最好近半年微網紅"
  );
  const [parsingBrief, setParsingBrief] = useState(false);
  const [parsedBrief, setParsedBrief] = useState<ParsedBriefResponse | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [platformsCatalog, setPlatformsCatalog] = useState<CatalogPlatform[]>([]);

  const [sector, setSector] = useState("Dining");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("");
  const [customSectorName, setCustomSectorName] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);

  const [keyword, setKeyword] = useState("深水埗點心");
  const [budgetHkd, setBudgetHkd] = useState("20000");
  const [productPriceHkd, setProductPriceHkd] = useState("180");
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);
  const [goal, setGoal] = useState("conversions");
  const [targetAudience, setTargetAudience] = useState("HK Young Professionals 22–38");
  const [contentFormat, setContentFormat] = useState("YouTube Deep Review + Short Clips");
  const [creatorTier, setCreatorTier] = useState("any");
  const [recencyWindow, setRecencyWindow] = useState<"30d" | "6m" | "12m" | "any">("12m");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "YouTube",
    "Instagram",
    "HK Media",
  ]);
  const [showFitFilters, setShowFitFilters] = useState(false);

  const [kolSearch, setKolSearch] = useState("");
  const [kolPricingFilter, setKolPricingFilter] = useState<"all" | "verified" | "estimate">("all");
  const [kolSortBy, setKolSortBy] = useState<
    "best_fit" | "views" | "quote_asc" | "roi" | "videos"
  >("best_fit");
  const [cardOutreachLang, setCardOutreachLang] = useState<OutreachLanguage>(
    locale === "zh-HK" ? "yue" : "en"
  );
  const [copiedCreatorName, setCopiedCreatorName] = useState<string | null>(null);
  const [pkCompareNames, setPkCompareNames] = useState<string[]>([]);
  const [pkCompareOpen, setPkCompareOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [refreshingStale, setRefreshingStale] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [progressIdx, setProgressIdx] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const [report, setReport] = useState<DecisionReportV6 | null>(null);

  const [pickedNames, setPickedNames] = useState<string[]>([]);
  const [aovInput, setAovInput] = useState<string>("280");
  const [ltvMultiplierInput, setLtvMultiplierInput] = useState<string>("1.0");
  const [marginPctInput, setMarginPctInput] = useState<string>("55");
  const [ctrPctInput, setCtrPctInput] = useState<string>("1.8");
  const [cvrPctInput, setCvrPctInput] = useState<string>("3.0");
  const [simulation, setSimulation] = useState<SimulatedPlanResponseV6 | null>(null);
  const [simulating, setSimulating] = useState(false);
  const simSeqRef = useRef(0);
  const adjusterTimerRef = useRef<number | null>(null);

  const [trackBEvidence, setTrackBEvidence] = useState<CommercialEvidenceItem[]>([]);
  const [showCsvImporter, setShowCsvImporter] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvImportResult, setCsvImportResult] = useState<{
    importedCount: number;
    rejectedCount: number;
    errors: TrackBCsvImportError[];
  } | null>(null);

  const [activeKol, setActiveKol] = useState<KolRecommendationV6 | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [showTrackBRateCard, setShowTrackBRateCard] = useState(false);
  const [undoEntries, setUndoEntries] = useState<UndoToastEntry[]>([]);
  const pendingUndoRef = useRef<Map<string, { timer: number; onCommit: () => void | Promise<void> }>>(
    new Map()
  );

  const [savedPlans, setSavedPlans] = useState<SavedCampaignPlan[]>([]);
  const [planNameInput, setPlanNameInput] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [actualsPlanId, setActualsPlanId] = useState<string | null>(null);
  const [actualSpend, setActualSpend] = useState("");
  const [actualClicks, setActualClicks] = useState("");
  const [actualConversions, setActualConversions] = useState("");
  const [actualRevenue, setActualRevenue] = useState("");
  const [actualNotes, setActualNotes] = useState("");

  // v7 CRM Pipeline & Lookalike Creator Finder state
  const [pipelineItems, setPipelineItems] = useState<CreatorPipelineItem[]>([]);
  const [pipelineSavingId, setPipelineSavingId] = useState<string | null>(null);
  const [editingPipelineId, setEditingPipelineId] = useState<string | null>(null);
  const [editAgreedHkd, setEditAgreedHkd] = useState("");
  const [editPipelineNotes, setEditPipelineNotes] = useState("");
  const [lookalikeOpen, setLookalikeOpen] = useState(false);
  const [lookalikeSeed, setLookalikeSeed] = useState<string>("");
  const [lookalikeLoading, setLookalikeLoading] = useState(false);
  const [lookalikeResults, setLookalikeResults] = useState<LookalikeCreator[]>([]);

  useEffect(() => {
    const timersMap = pendingUndoRef.current;
    return () => {
      if (adjusterTimerRef.current !== null) {
        window.clearTimeout(adjusterTimerRef.current);
      }
      for (const [, entry] of timersMap.entries()) {
        window.clearTimeout(entry.timer);
        void entry.onCommit();
      }
      timersMap.clear();
    };
  }, []);

  const scheduleCoyoteUndo = useCallback(
    (entry: UndoToastEntry) => {
      const existing = pendingUndoRef.current.get(entry.key);
      if (existing) {
        window.clearTimeout(existing.timer);
      }
      const timer = window.setTimeout(() => {
        pendingUndoRef.current.delete(entry.key);
        setUndoEntries((prev) => prev.filter((u) => u.key !== entry.key));
        void entry.onCommit();
      }, 5000);
      pendingUndoRef.current.set(entry.key, { timer, onCommit: entry.onCommit });
      setUndoEntries((prev) => [...prev.filter((u) => u.key !== entry.key).slice(-1), entry]);
    },
    []
  );

  const handleTriggerUndo = useCallback((key: string) => {
    const pending = pendingUndoRef.current.get(key);
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingUndoRef.current.delete(key);
    }
    setUndoEntries((prev) => {
      const target = prev.find((u) => u.key === key);
      if (target) target.onUndo();
      return prev.filter((u) => u.key !== key);
    });
  }, []);

  const handleDismissUndo = useCallback((key: string) => {
    const pending = pendingUndoRef.current.get(key);
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingUndoRef.current.delete(key);
      void pending.onCommit();
    }
    setUndoEntries((prev) => prev.filter((u) => u.key !== key));
  }, []);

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

  const loadInitialData = useCallback(async () => {
    try {
      const [cat, plans, evidence, pipeline] = await Promise.all([
        api.getHarbourlineCatalog(),
        api.listCampaignPlans(),
        api.listCommercialEvidence(),
        harbourlineV6Api.listPipeline().catch(() => [] as CreatorPipelineItem[]),
      ]);
      setCategories(cat.categories);
      setPlatformsCatalog(cat.platforms);
      setSavedPlans(plans);
      setTrackBEvidence(evidence);
      setPipelineItems(pipeline);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : pick("Failed to load catalog", "無法載入平台資料"));
    }
  }, [onError, pick]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!analyzing) return;
    setProgressIdx(0);
    const id = window.setInterval(() => {
      setProgressIdx((p) => (p < PROGRESS_STEPS_EN.length - 1 ? p + 1 : p));
    }, 1600);
    return () => window.clearInterval(id);
  }, [analyzing]);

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

  const runSimulation = useCallback(
    async (
      names: string[],
      currentReport: DecisionReportV6,
      currentBudget: number,
      currentPlatforms: string[],
      overrides?: { aov?: number; margin?: number; ctr?: number; cvr?: number; ltv?: number },
      rollbackNames?: string[]
    ) => {
      const selectedKols = currentReport.kol_recommendations
        .filter((k) => names.includes(k.creator_name))
        .map((k) => ({
          creator_name: k.creator_name,
          platform: k.platform,
          quote_hkd: k.quote_hkd,
          observed_views: k.observed_views,
          pricing_basis: k.pricing_basis,
          hk_audience_share: k.hk_audience_share,
          interaction_rate: k.interaction_rate,
          recommended_format: k.recommended_format,
          sample_url: k.sample_url,
          rationale: k.ai_insight?.brand_fit_notes ?? undefined,
          social_links: k.social_links,
        }));
      const seq = ++simSeqRef.current;
      setSimulating(true);
      try {
        const res = await harbourlineV6Api.simulatePlan({
          sector: currentReport.query.sector,
          budget_hkd: currentBudget,
          platforms: currentPlatforms,
          selected_kols: selectedKols,
          aov_override: overrides?.aov,
          margin_override: overrides?.margin,
          ctr_override: overrides?.ctr,
          cvr_override: overrides?.cvr,
          ltv_multiplier: overrides?.ltv ?? 1.0,
        });
        if (seq === simSeqRef.current) {
          setSimulation(res);
        }
      } catch (err) {
        if (seq === simSeqRef.current) {
          if (rollbackNames) {
            setPickedNames(rollbackNames);
          }
          const msg = err instanceof ApiError ? err.message : pick("Simulation failed", "重新計算失敗");
          onError(msg);
          toast.error(msg);
        }
      } finally {
        if (seq === simSeqRef.current) {
          setSimulating(false);
        }
      }
    },
    [onError, pick, toast]
  );

  const currentMoneyOverrides = useCallback(() => {
    const aovVal = Number(aovInput);
    const marginVal = Number(marginPctInput);
    const ctrVal = Number(ctrPctInput);
    const cvrVal = Number(cvrPctInput);
    const ltvVal = Number(ltvMultiplierInput);
    return {
      aov: Number.isFinite(aovVal) && aovVal >= 1 ? aovVal : undefined,
      margin:
        Number.isFinite(marginVal) && marginVal >= 5 && marginVal <= 100
          ? marginVal / 100
          : undefined,
      ctr:
        Number.isFinite(ctrVal) && ctrVal > 0 && ctrVal <= 100
          ? ctrVal / 100
          : undefined,
      cvr:
        Number.isFinite(cvrVal) && cvrVal > 0 && cvrVal <= 100
          ? cvrVal / 100
          : undefined,
      ltv: Number.isFinite(ltvVal) && ltvVal >= 1.0 && ltvVal <= 10.0 ? ltvVal : 1.0,
    };
  }, [aovInput, marginPctInput, ctrPctInput, cvrPctInput, ltvMultiplierInput]);

  const executeAnalyze = async (
    overrides?: {
      sector?: string;
      keyword?: string;
      budget_hkd?: number;
      goal?: string;
      platforms?: string[];
      product_price_hkd?: number;
      target_audience?: string;
      content_format?: string;
      creator_tier?: string;
      recency_window?: "30d" | "6m" | "12m" | "any";
      language?: "Cantonese" | "English";
    },
    forceRefresh = false
  ) => {
    const kw = (overrides?.keyword ?? keyword).trim();
    if (!kw) return;
    onError(null);
    setAnalyzeError(null);
    setActiveKol(null);
    setPkCompareNames([]);
    setPkCompareOpen(false);
    setAnalyzing(true);
    try {
      const budgetNum = Math.max(3000, overrides?.budget_hkd ?? (Number(budgetHkd) || 20000));
      const priceNum = overrides?.product_price_hkd ?? Number(productPriceHkd);
      const platformsToUse =
        overrides?.platforms && overrides.platforms.length > 0
          ? overrides.platforms
          : selectedPlatforms.length > 0
            ? selectedPlatforms
            : ["YouTube"];
      const effectiveSector =
        overrides?.sector ??
        (sector === "Custom"
          ? customSectorName.trim() || "Custom"
          : selectedSubcategory || sector);
      const analysisLang: "Cantonese" | "English" =
        overrides?.language ?? (locale === "zh-HK" ? "Cantonese" : "English");
      const effectiveTier = overrides?.creator_tier ?? creatorTier;
      const effectiveRecency = overrides?.recency_window ?? recencyWindow;

      const res = await api.analyzeCampaign({
        sector: effectiveSector,
        keyword: kw,
        budget_hkd: budgetNum,
        goal: (overrides?.goal ?? goal).trim() || "conversions",
        language: analysisLang,
        platforms: platformsToUse,
        product_price_hkd: Number.isFinite(priceNum) && priceNum >= 1 ? Math.round(priceNum) : undefined,
        target_audience: (overrides?.target_audience ?? targetAudience).trim() || undefined,
        content_format: (overrides?.content_format ?? contentFormat).trim() || undefined,
        creator_tier: effectiveTier !== "any" ? effectiveTier : undefined,
        recency_window: effectiveRecency,
        force_refresh: forceRefresh,
      });
      const v6Report = res.report as DecisionReportV6;
      setRunId(res.run_id);
      setReport(v6Report);
      const defaultAov = v6Report.assumptions?.aov_hkd ?? (priceNum || 500);
      const defaultMarginPct = v6Report.assumptions?.margin_pct ?? 55;
      const defaultCtrPct = v6Report.assumptions?.ctr_pct ?? 1.8;
      const defaultCvrPct = v6Report.assumptions?.cvr_pct ?? 3.0;
      setAovInput(String(Math.round(defaultAov)));
      setMarginPctInput(String(Math.round(defaultMarginPct)));
      setCtrPctInput(defaultCtrPct.toFixed(1));
      setCvrPctInput(defaultCvrPct.toFixed(1));
      setLtvMultiplierInput("1.0");
      const optimalNames = v6Report.full_plan.selected.map((s) => s.creator_name);
      const withinBudgetFallback = v6Report.kol_recommendations
        .filter((k) => k.quote_hkd <= budgetNum)
        .slice(0, 2)
        .map((k) => k.creator_name);
      const initialNames =
        optimalNames.length > 0
          ? optimalNames
          : withinBudgetFallback.length > 0
            ? withinBudgetFallback
            : v6Report.kol_recommendations.slice(0, 1).map((k) => k.creator_name);
      setPickedNames(initialNames);
      setPlanNameInput(
        `${v6Report.query.keyword} · ${locale === "zh-HK" ? (v6Report.query.sector_label_zh ?? effectiveSector) : effectiveSector}`
      );
      await runSimulation(initialNames, v6Report, budgetNum, platformsToUse, {
        aov: defaultAov,
        margin: defaultMarginPct / 100,
        ctr: defaultCtrPct / 100,
        cvr: defaultCvrPct / 100,
        ltv: 1.0,
      });
      toast.success(
        pick(
          `Found ${res.report.kol_recommendations.length} creators`,
          `已完成搜尋：搵到 ${res.report.kol_recommendations.length} 位創作者`
        )
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Discovery failed", "搜尋分析失敗");
      setAnalyzeError(msg);
      onError(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async (e?: FormEvent, forceRefresh = false) => {
    if (e) e.preventDefault();
    await executeAnalyze(undefined, forceRefresh);
  };

  const applyParsedToStudio = (parsed: ParsedBriefResponse) => {
    setKeyword(parsed.keyword);
    setSector(parsed.sector);
    setSelectedSubcategory("");
    setBudgetHkd(String(parsed.mandatory_constraints.budget_hkd));
    setProductPriceHkd(String(parsed.mandatory_constraints.product_price_hkd));
    setSelectedPlatforms(
      parsed.mandatory_constraints.platforms.length > 0
        ? parsed.mandatory_constraints.platforms
        : ["YouTube"]
    );
    setGoal(parsed.goal);
    setCreatorTier(parsed.preferences.creator_tier || "any");
    setContentFormat(parsed.preferences.content_format || "");
    setTargetAudience(parsed.preferences.target_audience || "");
    setRecencyWindow(parsed.preferences.recency_window || "12m");
  };

  const handleParseBrief = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!nlBriefText.trim()) return;
    setParsingBrief(true);
    setParseError(null);
    try {
      const parsed = await api.parseBrief({
        brief_text: nlBriefText.trim(),
      });
      setParsedBrief(parsed);
      applyParsedToStudio(parsed);
      toast.success(
        pick("Brief parsed — review constraints below", "已解析簡報，請核對以下必須條件與偏好")
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Failed to parse brief", "簡報解析失敗");
      setParseError(msg);
      toast.error(msg);
    } finally {
      setParsingBrief(false);
    }
  };

  const handleLaunchFromParsed = async () => {
    if (!parsedBrief) return;
    applyParsedToStudio(parsedBrief);
    await executeAnalyze(
      {
        sector: parsedBrief.sector,
        keyword: parsedBrief.keyword,
        budget_hkd: parsedBrief.mandatory_constraints.budget_hkd,
        product_price_hkd: parsedBrief.mandatory_constraints.product_price_hkd,
        platforms: parsedBrief.mandatory_constraints.platforms,
        goal: parsedBrief.goal,
        creator_tier: parsedBrief.preferences.creator_tier,
        content_format: parsedBrief.preferences.content_format,
        target_audience: parsedBrief.preferences.target_audience,
        recency_window: parsedBrief.preferences.recency_window,
        language: parsedBrief.language,
      },
      false
    );
  };

  const handleRefreshStale = async () => {
    if (!report) return;
    setRefreshingStale(true);
    setAnalyzeError(null);
    try {
      const res = await api.refreshStale({
        run_id: runId ?? undefined,
        keyword: report.query.keyword,
        sector: report.query.sector,
        language: locale === "zh-HK" ? "Cantonese" : "English",
        platforms: report.query.platforms ?? selectedPlatforms,
        recency_window: recencyWindow,
        stale_after_hours: 168,
      });
      if (res.refreshed && res.report) {
        if (res.run_id) setRunId(res.run_id);
        const refreshedReport = res.report as DecisionReportV6;
        setReport(refreshedReport);
        const validCreatorSet = new Set(
          refreshedReport.kol_recommendations.map((k) => k.creator_name)
        );
        const keptNames = pickedNames.filter((n) => validCreatorSet.has(n));
        const optimalNames = refreshedReport.full_plan.selected.map((s) => s.creator_name);
        const nextNames =
          keptNames.length > 0
            ? keptNames
            : optimalNames.length > 0
              ? optimalNames
              : refreshedReport.kol_recommendations.slice(0, 2).map((k) => k.creator_name);
        setPickedNames(nextNames);
        await runSimulation(
          nextNames,
          refreshedReport,
          refreshedReport.query.budget_hkd,
          refreshedReport.query.platforms ?? selectedPlatforms,
          currentMoneyOverrides()
        );
        toast.success(
          pick(
            `Refreshed ${res.stale_count} stale creator(s) with ${res.refreshed_count} live records`,
            `已重新擷取 ${res.stale_count} 位過時創作者（更新 ${res.refreshed_count} 條最新記錄）`
          )
        );
      } else {
        toast.info(
          pick(
            `All ${res.fresh_count + res.aging_count} creators are within 7 days (${res.fresh_count} fresh).`,
            `所有創作者數據均在 7 日內（${res.fresh_count} 位為 24 小時內最新），暫無過時記錄。`
          )
        );
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Refresh stale failed", "更新過時數據失敗");
      setAnalyzeError(msg);
      toast.error(msg);
    } finally {
      setRefreshingStale(false);
    }
  };

  const toggleKolSelection = (creatorName: string) => {
    if (!report) return;
    const prevNames = pickedNames;
    const adding = !prevNames.includes(creatorName);
    const next = adding
      ? [...prevNames, creatorName]
      : prevNames.filter((n) => n !== creatorName);
    setPickedNames(next);
    const targetReport = report;
    const targetBudget = report.query.budget_hkd;
    const targetPlatforms = report.query.platforms ?? selectedPlatforms;
    void runSimulation(
      next,
      targetReport,
      targetBudget,
      targetPlatforms,
      currentMoneyOverrides(),
      prevNames
    );
    if (adding) {
      toast.info(pick(`Added ${creatorName} to shortlist`, `已將 ${creatorName} 加入企劃`));
    } else {
      scheduleCoyoteUndo({
        key: `shortlist:${creatorName}`,
        label: pick(`Removed ${creatorName} from shortlist`, `已從企劃移除 ${creatorName}`),
        onUndo: () => {
          setPickedNames((curr) => {
            const restored = curr.includes(creatorName) ? curr : [...curr, creatorName];
            void runSimulation(
              restored,
              targetReport,
              targetBudget,
              targetPlatforms,
              currentMoneyOverrides(),
              curr
            );
            return restored;
          });
          toast.success(pick(`Restored ${creatorName}`, `已復原 ${creatorName}`));
        },
        onCommit: () => {},
      });
    }
  };

  const handleAutoPickOptimal = () => {
    if (!report) return;
    const prevNames = pickedNames;
    const optimal = report.full_plan.selected.map((s) => s.creator_name);
    setPickedNames(optimal);
    toast.success(pick("Applied optimal mix", "已套用最佳預算組合"));
    void runSimulation(
      optimal,
      report,
      report.query.budget_hkd,
      report.query.platforms ?? selectedPlatforms,
      currentMoneyOverrides(),
      prevNames
    );
  };

  const handleApplySensitivity = (patch: {
    aov?: string;
    ltv?: string;
    margin?: string;
    ctr?: string;
    cvr?: string;
  }) => {
    const nextAovStr = patch.aov ?? aovInput;
    const nextLtvStr = patch.ltv ?? ltvMultiplierInput;
    const nextMarginStr = patch.margin ?? marginPctInput;
    const nextCtrStr = patch.ctr ?? ctrPctInput;
    const nextCvrStr = patch.cvr ?? cvrPctInput;

    if (patch.aov !== undefined) setAovInput(nextAovStr);
    if (patch.ltv !== undefined) setLtvMultiplierInput(nextLtvStr);
    if (patch.margin !== undefined) setMarginPctInput(nextMarginStr);
    if (patch.ctr !== undefined) setCtrPctInput(nextCtrStr);
    if (patch.cvr !== undefined) setCvrPctInput(nextCvrStr);

    if (!report) return;
    if (adjusterTimerRef.current !== null) {
      window.clearTimeout(adjusterTimerRef.current);
    }
    const aovVal = Number(nextAovStr);
    const ltvVal = Number(nextLtvStr);
    const marginVal = Number(nextMarginStr);
    const ctrVal = Number(nextCtrStr);
    const cvrVal = Number(nextCvrStr);

    if (
      !Number.isFinite(aovVal) ||
      aovVal < 1 ||
      !Number.isFinite(ltvVal) ||
      ltvVal < 1 ||
      ltvVal > 10 ||
      !Number.isFinite(marginVal) ||
      marginVal < 5 ||
      marginVal > 100 ||
      !Number.isFinite(ctrVal) ||
      ctrVal <= 0 ||
      ctrVal > 100 ||
      !Number.isFinite(cvrVal) ||
      cvrVal <= 0 ||
      cvrVal > 100
    ) {
      return;
    }

    const targetReport = report;
    const targetNames = pickedNames;
    const targetPlatforms = targetReport.query.platforms ?? selectedPlatforms;
    adjusterTimerRef.current = window.setTimeout(() => {
      void runSimulation(
        targetNames,
        targetReport,
        targetReport.query.budget_hkd,
        targetPlatforms,
        {
          aov: aovVal,
          margin: marginVal / 100,
          ctr: ctrVal / 100,
          cvr: cvrVal / 100,
          ltv: ltvVal,
        }
      );
    }, 180);
  };

  const handleResetSensitivity = () => {
    if (!report) return;
    const defAov = String(Math.round(report.assumptions?.aov_hkd ?? 280));
    const defMargin = String(Math.round(report.assumptions?.margin_pct ?? 55));
    const defCtr = (report.assumptions?.ctr_pct ?? 1.8).toFixed(1);
    const defCvr = (report.assumptions?.cvr_pct ?? 3.0).toFixed(1);
    handleApplySensitivity({
      aov: defAov,
      ltv: "1.0",
      margin: defMargin,
      ctr: defCtr,
      cvr: defCvr,
    });
    toast.info(pick("Reset to sector benchmark assumptions", "已重設為行業基準假設"));
  };

  const handlePickUnderBudgetMix = () => {
    if (!report) return;
    const budgetCapVal = report.query.budget_hkd;
    const pool = report.kol_recommendations.filter(
      (k) =>
        k.quote_hkd <= budgetCapVal &&
        (k.creator_tier === "nano" || k.creator_tier === "micro")
    );
    const sourcePool =
      pool.length > 0
        ? pool
        : report.kol_recommendations.filter((k) => k.quote_hkd <= budgetCapVal);
    const chosen: string[] = [];
    let running = 0;
    for (const k of sourcePool) {
      if (running + k.quote_hkd <= budgetCapVal) {
        chosen.push(k.creator_name);
        running += k.quote_hkd;
      }
      if (chosen.length >= 5) break;
    }
    if (chosen.length === 0) {
      toast.info(
        pick(
          "No creators fit under this budget cap at current rates — try importing firm agency quotes.",
          "目前估算報價均高於預算上限，建議以 CSV 匯入正式代理商報價。"
        )
      );
      return;
    }
    const prevNames = pickedNames;
    setPickedNames(chosen);
    void runSimulation(
      chosen,
      report,
      budgetCapVal,
      report.query.platforms ?? selectedPlatforms,
      currentMoneyOverrides(),
      prevNames
    );
    toast.success(
      pick(
        `Selected ${chosen.length} under-budget creators (HK$${running.toLocaleString()})`,
        `已選入 ${chosen.length} 位預算內創作者（HK$${running.toLocaleString()}）`
      )
    );
  };

  const handleCopyCardOutreach = async (kol: KolRecommendationV6) => {
    if (!report) return;
    const draft = buildOutreachDraft(
      {
        creatorName: kol.creator_name,
        platform: kol.platform,
        recentVideoTitle: kol.sample_title,
        recommendedFormat: kol.recommended_format,
        creatorQuoteHkd: kol.quote_hkd,
        brandName: user.company_name,
        productKeyword: report.query.keyword,
        productPriceHkd: report.query.product_price_hkd ?? Number(aovInput) ?? null,
        campaignGoal: report.query.goal,
        campaignBudgetHkd: report.query.budget_hkd,
      },
      cardOutreachLang,
      "dm"
    );
    const ok = await copyTextToClipboard(draft.body);
    if (ok) {
      setCopiedCreatorName(kol.creator_name);
      window.setTimeout(() => {
        setCopiedCreatorName((prev) => (prev === kol.creator_name ? null : prev));
      }, 1800);
      toast.success(
        pick(
          `Copied ${cardOutreachLang === "yue" ? "Cantonese" : "English"} DM for ${kol.creator_name}`,
          `已複製 ${kol.creator_name} 嘅${cardOutreachLang === "yue" ? "廣東話" : "英文"}邀約 DM`
        )
      );
    } else {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
    }
  };

  const handleImportCsvQuotes = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!csvText.trim()) return;
    setImportingCsv(true);
    setCsvImportResult(null);
    try {
      const res = await harbourlineV6Api.importTrackBCsv({
        csv_text: csvText.trim(),
        run_id: runId,
      });
      setCsvImportResult({
        importedCount: res.imported_count,
        rejectedCount: res.rejected_count,
        errors: res.errors,
      });
      const updatedEvidence = await api.listCommercialEvidence();
      setTrackBEvidence(updatedEvidence);
      if (res.report) {
        setReport(res.report);
        const optNames = res.report.full_plan.selected.map((s) => s.creator_name);
        if (optNames.length > 0) {
          setPickedNames(optNames);
          await runSimulation(
            optNames,
            res.report,
            res.report.query.budget_hkd,
            res.report.query.platforms ?? selectedPlatforms,
            currentMoneyOverrides()
          );
        }
      }
      toast.success(
        pick(
          `Imported ${res.imported_count} firm Track B quote(s)`,
          `已匯入 ${res.imported_count} 筆 Track B 核實報價`
        )
      );
    } catch (err) {
      if (err instanceof CsvImportApiError) {
        setCsvImportResult({
          importedCount: 0,
          rejectedCount: err.errors.length || 1,
          errors: err.errors,
        });
        toast.error(err.message);
      } else {
        toast.error(err instanceof ApiError ? err.message : pick("CSV import failed", "CSV 匯入失敗"));
      }
    } finally {
      setImportingCsv(false);
    }
  };

  const handleWithdrawEvidence = async (evidenceId: string) => {
    try {
      await api.withdrawCommercialEvidence(evidenceId);
      const updated = await api.listCommercialEvidence();
      setTrackBEvidence(updated);
      toast.info(pick("Quote withdrawn from Track B", "已撤回該核實報價"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Withdraw failed", "撤回失敗"));
    }
  };

  const togglePlatform = (pid: string) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(pid)) {
        return prev.length > 1 ? prev.filter((p) => p !== pid) : prev;
      }
      return [...prev, pid];
    });
  };

  const handleUpgradeQuoteForCreator = async (creatorName: string, val: number) => {
    if (!runId || !val || val < 500) return;
    try {
      const updated = await api.upgradeKolQuote(runId, creatorName, val);
      const updatedReport = updated.report as DecisionReportV6;
      setReport(updatedReport);
      const refreshedKol =
        updatedReport.kol_recommendations.find((k) => k.creator_name === creatorName) ?? null;
      setActiveKol(refreshedKol);
      const evidence = await api.listCommercialEvidence();
      setTrackBEvidence(evidence);
      await runSimulation(
        pickedNames,
        updatedReport,
        updatedReport.query.budget_hkd,
        updatedReport.query.platforms ?? selectedPlatforms,
        currentMoneyOverrides()
      );
    } catch (err) {
      onError(err instanceof ApiError ? err.message : pick("Quote update failed", "更新報價失敗"));
    }
  };

  const togglePkCompare = (creatorName: string) => {
    setPkCompareNames((prev) => {
      if (prev.includes(creatorName)) return prev.filter((n) => n !== creatorName);
      if (prev.length >= 3) return prev;
      return [...prev, creatorName];
    });
  };

  const handleCreatorInsightUpdated = (
    creatorName: string,
    insight: KolRecommendationItem["ai_insight"]
  ) => {
    setReport((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        kol_recommendations: prev.kol_recommendations.map((k) =>
          k.creator_name === creatorName
            ? {
                ...k,
                ai_insight: insight,
                brand_safety:
                  insight && insight.risk_flags.length > 0 ? "review_recommended" : "low_risk",
              }
            : k
        ),
      };
    });
    setActiveKol((prev) =>
      prev && prev.creator_name === creatorName
        ? {
            ...prev,
            ai_insight: insight,
            brand_safety:
              insight && insight.risk_flags.length > 0 ? "review_recommended" : "low_risk",
          }
        : prev
    );
  };

  const handleSavePlan = async () => {
    if (!report || !simulation) return;
    const title = planNameInput.trim() || `${report.query.keyword} Plan`;
    setSavingPlan(true);
    try {
      const selectedKols = report.kol_recommendations.filter((k) =>
        pickedNames.includes(k.creator_name)
      );
      const created = await api.createCampaignPlan({
        name: title,
        sector: report.query.sector,
        keyword: report.query.keyword,
        platforms: report.query.platforms ?? selectedPlatforms,
        budget_hkd: report.query.budget_hkd,
        goal: report.query.goal,
        linked_run_id: runId,
        selected_kols: selectedKols.map((k) => ({
          creator_name: k.creator_name,
          platform: k.platform,
          quote_hkd: k.quote_hkd,
          observed_views: k.observed_views,
          pricing_basis: k.pricing_basis,
        })),
        predicted_summary: {
          total_spend_hkd: simulation.total_spend_hkd,
          expected_impressions: simulation.estimated_impressions,
          expected_clicks: simulation.scenarios.base.expected_clicks,
          expected_conversions: simulation.scenarios.base.expected_conversions,
          expected_roas: simulation.scenarios.base.roas,
          net_profit_hkd: simulation.scenarios.base.net_profit_hkd,
          payback_days: simulation.scenarios.base.payback_days,
          ltv_multiplier: simulation.assumptions?.ltv_multiplier ?? 1.0,
        },
      });
      setSavedPlans((prev) => [created, ...prev]);
      toast.success(pick(`Saved "${created.name}"`, `已儲存企劃「${created.name}」`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Save failed", "儲存失敗"));
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveActuals = async (e: FormEvent) => {
    e.preventDefault();
    if (!actualsPlanId) return;
    try {
      const updated = await api.updatePlanActuals(actualsPlanId, {
        actual_spend_hkd: Number(actualSpend) || 0,
        actual_clicks: Number(actualClicks) || 0,
        actual_conversions: Number(actualConversions) || 0,
        actual_revenue_hkd: Number(actualRevenue) || 0,
        actual_notes: actualNotes.trim() || undefined,
      });
      setSavedPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setActualsPlanId(null);
      toast.success(pick("Actuals recorded", "已更新實際成效"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Update failed", "更新失敗"));
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await api.deleteCampaignPlan(planId);
      setSavedPlans((prev) => prev.filter((p) => p.id !== planId));
      setCompareIds((prev) => prev.filter((id) => id !== planId));
      toast.info(pick("Plan deleted", "已刪除企劃"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Delete failed", "刪除失敗"));
    }
  };

  const pipelineByCreatorKey = useMemo(() => {
    const map = new Map<string, CreatorPipelineItem>();
    for (const item of pipelineItems) {
      map.set(item.creator_name.trim().toLowerCase(), item);
    }
    return map;
  }, [pipelineItems]);

  const handleAddCreatorToPipeline = async (kol: {
    creator_name: string;
    platform: string;
    quote_hkd?: number | null;
    contact_emails?: string[];
    recommended_format?: string;
  }) => {
    const key = kol.creator_name.trim().toLowerCase();
    const existing = pipelineByCreatorKey.get(key);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!existing) {
      const optimistic: CreatorPipelineItem = {
        id: tempId,
        company_id: user.company_id ?? "",
        creator_name: kol.creator_name,
        platform: kol.platform || "YouTube",
        stage: "shortlisted",
        quoted_hkd: kol.quote_hkd ?? null,
        agreed_hkd: null,
        contact_email: kol.contact_emails?.[0] ?? null,
        utm_code: "pending",
        promo_code: "HL-SYNC",
        tracking_url: "",
        notes: null,
        deliverables: kol.recommended_format ? [kol.recommended_format] : [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setPipelineItems((prev) => [optimistic, ...prev]);
    }
    try {
      const created = await harbourlineV6Api.addToPipeline({
        creator_name: kol.creator_name,
        platform: kol.platform || "YouTube",
        stage: "shortlisted",
        quoted_hkd: kol.quote_hkd ?? null,
        contact_email: kol.contact_emails?.[0] ?? null,
        deliverables: kol.recommended_format ? [kol.recommended_format] : [],
      });
      setPipelineItems((prev) => [
        created,
        ...prev.filter((p) => p.id !== created.id && p.id !== tempId),
      ]);
      toast.success(
        pick(
          `Added ${kol.creator_name} to CRM Pipeline (${created.promo_code})`,
          `已將 ${kol.creator_name} 加入 CRM 合作管線（優惠碼 ${created.promo_code}）`
        )
      );
    } catch (err) {
      if (!existing) {
        setPipelineItems((prev) => prev.filter((p) => p.id !== tempId));
      }
      toast.error(err instanceof ApiError ? err.message : pick("Failed to add to pipeline", "加入管線失敗"));
    }
  };

  const handleAdvancePipelineStage = async (item: CreatorPipelineItem, nextStage: PipelineStage) => {
    if (item.id.startsWith("temp-")) return;
    const previousStage = item.stage;
    // 0ms optimistic stage transition
    setPipelineItems((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, stage: nextStage } : p))
    );
    try {
      const updated = await harbourlineV6Api.updatePipelineItem(item.id, { stage: nextStage });
      setPipelineItems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast.success(
        pick(`Moved ${item.creator_name} to ${nextStage}`, `已將 ${item.creator_name} 移至 ${nextStage}`)
      );
    } catch (err) {
      setPipelineItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, stage: previousStage } : p))
      );
      toast.error(err instanceof ApiError ? err.message : pick("Stage update failed", "更新階段失敗"));
    }
  };

  const handleSavePipelineEdit = async (itemId: string) => {
    setPipelineSavingId(itemId);
    try {
      const agreedVal = editAgreedHkd.trim() ? Number(editAgreedHkd) : undefined;
      const updated = await harbourlineV6Api.updatePipelineItem(itemId, {
        agreed_hkd: agreedVal !== undefined && Number.isFinite(agreedVal) && agreedVal >= 0 ? Math.round(agreedVal) : undefined,
        notes: editPipelineNotes.trim() || undefined,
      });
      setPipelineItems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingPipelineId(null);
      toast.success(pick("CRM card updated", "已更新 CRM 跟進資料"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Update failed", "更新失敗"));
    } finally {
      setPipelineSavingId(null);
    }
  };

  const handleDeletePipelineItem = (itemId: string) => {
    const targetItem = pipelineItems.find((p) => p.id === itemId);
    if (!targetItem || targetItem.id.startsWith("temp-")) return;
    setPipelineItems((prev) => prev.filter((p) => p.id !== itemId));
    scheduleCoyoteUndo({
      key: `pipeline:${itemId}`,
      label: pick(
        `Removed ${targetItem.creator_name} from CRM pipeline`,
        `已從 CRM 管線移除 ${targetItem.creator_name}`
      ),
      onUndo: () => {
        setPipelineItems((prev) =>
          prev.some((p) => p.id === targetItem.id) ? prev : [targetItem, ...prev]
        );
        toast.success(
          pick(`Restored ${targetItem.creator_name}`, `已復原 ${targetItem.creator_name}`)
        );
      },
      onCommit: async () => {
        try {
          await harbourlineV6Api.deletePipelineItem(targetItem.id);
        } catch (err) {
          setPipelineItems((prev) =>
            prev.some((p) => p.id === targetItem.id) ? prev : [targetItem, ...prev]
          );
          toast.error(err instanceof ApiError ? err.message : pick("Delete failed", "刪除失敗"));
        }
      },
    });
  };

  const handleOpenLookalike = async (kol: KolRecommendationV6) => {
    setLookalikeSeed(kol.creator_name);
    setLookalikeResults([]);
    setLookalikeOpen(true);
    setLookalikeLoading(true);
    try {
      const res = await harbourlineV6Api.findLookalikes({
        creator_name: kol.creator_name,
        run_id: runId,
        platform: kol.platform,
        creator_tier: kol.creator_tier,
        observed_views: kol.observed_views,
        sample_title: kol.sample_title,
        topics: kol.ai_insight?.topics ?? [],
        social_links: kol.social_links ?? {},
        limit: 5,
      });
      setLookalikeResults(res.lookalikes);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Lookalike search failed", "相似創作者搜尋失敗"));
    } finally {
      setLookalikeLoading(false);
    }
  };

  const activeSim = simulation;
  const activeBase = activeSim ? activeSim.scenarios.base : report?.scenarios.base ?? null;
  const paybackCurveData = activeSim ? activeSim.payback_curve : report?.payback_curve ?? [];
  const totalSpend = activeSim ? activeSim.total_spend_hkd : report?.executive_summary.allocated_budget_hkd ?? 0;
  const budgetCap = report?.query.budget_hkd ?? (Number(budgetHkd) || 20000);
  const utilPct = Math.min(100, activeSim?.utilization_pct ?? (budgetCap > 0 ? (totalSpend / budgetCap) * 100 : 0));
  const isOverBudget = (activeSim?.over_budget_hkd ?? 0) > 0;

  const activeAssumptions = useMemo(() => {
    const ov = currentMoneyOverrides();
    return {
      aov: ov.aov ?? report?.assumptions?.aov_hkd ?? 280,
      margin: ov.margin ?? (report?.assumptions?.margin_pct ?? 55) / 100,
      ctr: ov.ctr ?? (report?.assumptions?.ctr_pct ?? 1.8) / 100,
      cvr: ov.cvr ?? (report?.assumptions?.cvr_pct ?? 3.0) / 100,
      ltvMultiplier: ov.ltv ?? report?.assumptions?.ltv_multiplier ?? 1.0,
    };
  }, [currentMoneyOverrides, report]);

  const activeDiagnostics = useMemo(() => {
    if (!report) return null;
    const baseDiag = activeSim?.diagnostics ?? report.diagnostics;
    const netProfit = activeBase?.net_profit_hkd ?? report.executive_summary.net_profit_hkd ?? 0;
    const expectedOrders = activeBase?.expected_conversions ?? report.executive_summary.expected_conversions ?? 0;
    const breakEvenOrders = activeBase?.break_even_orders ?? report.executive_summary.break_even_orders ?? null;
    const withinCount = report.kol_recommendations.filter((k) => k.quote_hkd <= budgetCap).length;
    const microNanoCount = report.kol_recommendations.filter(
      (k) => k.quote_hkd <= budgetCap && (k.creator_tier === "nano" || k.creator_tier === "micro")
    ).length;
    return {
      status: baseDiag?.status ?? (netProfit < 0 ? "negative_margin" : "profitable"),
      netProfit,
      expectedOrders,
      breakEvenOrders,
      requiredLtv: baseDiag?.required_ltv_multiplier ?? null,
      breakEvenAov: baseDiag?.break_even_aov_hkd ?? null,
      withinCount,
      microNanoCount,
    };
  }, [report, activeSim, activeBase, budgetCap]);

  const filteredSortedKols = useMemo(() => {
    if (!report) return [];
    const q = kolSearch.trim().toLowerCase();
    const reqTier = (report.query.creator_tier || "").toLowerCase();
    const hasReqTier = Boolean(reqTier && reqTier !== "any" && reqTier !== "all");
    const list = report.kol_recommendations.filter((k) => {
      if (kolPricingFilter === "verified" && k.pricing_basis !== "verified_track_b") return false;
      if (kolPricingFilter === "estimate" && k.pricing_basis !== "market_estimate") return false;
      if (q) {
        const hay = `${k.creator_name} ${k.sample_title} ${k.platform} ${k.ai_insight?.summary ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const calcNetProfit = (k: KolRecommendationV6) => {
      const views = Math.max(8000, k.observed_views ?? 18000);
      const rev =
        views *
        activeAssumptions.ctr *
        activeAssumptions.cvr *
        activeAssumptions.aov *
        activeAssumptions.ltvMultiplier;
      return rev * activeAssumptions.margin - k.quote_hkd;
    };

    return [...list].sort((a, b) => {
      if (kolSortBy === "best_fit") {
        const fitBudgetA = a.quote_hkd <= budgetCap ? 1 : 0;
        const fitBudgetB = b.quote_hkd <= budgetCap ? 1 : 0;
        if (fitBudgetA !== fitBudgetB) return fitBudgetB - fitBudgetA;

        if (hasReqTier) {
          const tierA = (a.creator_tier || "").toLowerCase() === reqTier ? 1 : 0;
          const tierB = (b.creator_tier || "").toLowerCase() === reqTier ? 1 : 0;
          if (tierA !== tierB) return tierB - tierA;
        }

        const verA = a.pricing_basis === "verified_track_b" ? 1 : 0;
        const verB = b.pricing_basis === "verified_track_b" ? 1 : 0;
        if (verA !== verB) return verB - verA;

        const scoreA = a.fit_score ?? 50;
        const scoreB = b.fit_score ?? 50;
        if (scoreA !== scoreB) return scoreB - scoreA;

        const netDiff = calcNetProfit(b) - calcNetProfit(a);
        if (Math.abs(netDiff) > 1) return netDiff;
        return (b.observed_views ?? 0) - (a.observed_views ?? 0);
      }
      if (kolSortBy === "quote_asc") return a.quote_hkd - b.quote_hkd;
      if (kolSortBy === "videos") return b.videos_found - a.videos_found;
      if (kolSortBy === "roi") {
        const hasViewsA = a.observed_views != null ? 1 : 0;
        const hasViewsB = b.observed_views != null ? 1 : 0;
        if (hasViewsA !== hasViewsB) return hasViewsB - hasViewsA;
        const roiA = calcNetProfit(a) / Math.max(1, a.quote_hkd);
        const roiB = calcNetProfit(b) / Math.max(1, b.quote_hkd);
        return roiB - roiA;
      }
      return (b.observed_views ?? 0) - (a.observed_views ?? 0);
    });
  }, [report, kolSearch, kolPricingFilter, kolSortBy, budgetCap, activeAssumptions]);

  const pkCompareKols = useMemo(
    () =>
      (report?.kol_recommendations ?? []).filter((k) =>
        pkCompareNames.includes(k.creator_name)
      ),
    [report, pkCompareNames]
  );

  const comparedPlans = useMemo(
    () => savedPlans.filter((p) => compareIds.includes(p.id)).slice(0, 2),
    [savedPlans, compareIds]
  );

  const roiComparisonData = useMemo(() => {
    return savedPlans
      .filter((p) => p.actual_roas !== null)
      .slice(0, 6)
      .map((p) => ({
        name: p.name.length > 14 ? `${p.name.slice(0, 14)}…` : p.name,
        predicted: p.predicted_summary.expected_roas ?? 0,
        actual: p.actual_roas ?? 0,
      }));
  }, [savedPlans]);

  const exportParams = new URLSearchParams();
  if (pickedNames.length === 0) {
    exportParams.set("empty", "1");
  } else {
    pickedNames.forEach((name) => exportParams.append("kol", name));
  }
  const aovNum = Number(aovInput);
  const marginNum = Number(marginPctInput);
  const ltvNum = Number(ltvMultiplierInput);
  const ctrNum = Number(ctrPctInput);
  const cvrNum = Number(cvrPctInput);
  if (Number.isFinite(aovNum) && aovNum >= 1) exportParams.set("aov", String(aovNum));
  if (Number.isFinite(marginNum) && marginNum >= 5 && marginNum <= 100) {
    exportParams.set("margin", String(Number((marginNum / 100).toFixed(4))));
  }
  if (Number.isFinite(ltvNum) && ltvNum >= 1 && ltvNum <= 10) {
    exportParams.set("ltv_multiplier", String(Number(ltvNum.toFixed(2))));
  }
  if (Number.isFinite(ctrNum) && ctrNum > 0 && ctrNum <= 100) {
    exportParams.set("ctr", String(Number((ctrNum / 100).toFixed(4))));
  }
  if (Number.isFinite(cvrNum) && cvrNum > 0 && cvrNum <= 100) {
    exportParams.set("cvr", String(Number((cvrNum / 100).toFixed(4))));
  }
  const exportQuery = exportParams.toString();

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

  const renderEmptyReportCta = (enTitle: string, zhTitle: string) => (
    <div className="editorial-card p-10 text-center space-y-3">
      <p className="font-editorial text-3xl text-[#141413]">{pick(enTitle, zhTitle)}</p>
      <Button onClick={() => setNav("discover")} className="rounded-full bg-[#141413] text-white">
        {pick("Go to Discover", "前往探索")}
      </Button>
    </div>
  );

  return (
    <div className="space-y-7 pb-12">
      {/* Floating Translucent Top Pill Navigation (Zero SaaS Sidebar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-black/10 bg-white/85 p-1 shadow-xs backdrop-blur-xl">
          {[
            {
              id: "discover" as const,
              en: "Discover",
              zh: "探索創作者",
              icon: Compass,
              badge: String(report?.kol_recommendations.length ?? 0),
            },
            {
              id: "pipeline" as const,
              en: "CRM Pipeline",
              zh: "合作管線",
              icon: Kanban,
              badge: String(pipelineItems.length),
            },
            {
              id: "budget" as const,
              en: "ROI & Budget Lab",
              zh: "預算與回本試算",
              icon: TrendingUp,
              badge: String(pickedNames.length),
            },
            {
              id: "plans" as const,
              en: "Saved Plans",
              zh: "已存企劃",
              icon: FolderKanban,
              badge: String(savedPlans.length),
            },
            {
              id: "deck" as const,
              en: "Executive Deck",
              zh: "行政提案簡報",
              icon: Presentation,
              badge: report ? "✓" : undefined,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = nav === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setNav(tab.id);
                  setActiveKol(null);
                }}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#141413] text-white shadow-xs"
                    : "text-[#6E6E73] hover:text-[#141413]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{pick(tab.en, tab.zh)}</span>
                {tab.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      isActive ? "bg-white/20 text-white" : "bg-black/[0.06] text-[#141413]"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
          <span>{user.company_name}</span>
          {runId && (
            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/80 px-3 py-1 text-[11px] font-medium text-[#141413] transition hover:bg-white cursor-pointer"
            >
              <Info className="h-3 w-3" />
              {pick("Provenance", "數據溯源")}
            </button>
          )}
        </div>
      </div>

      {showAudit && report && (
        <div className="editorial-card flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs text-[#6E6E73]">
          <span>
            {pick(
              `Public Discovery Snapshot · ${report.provenance.total_scraped_records} public items scanned · ${report.provenance.kol_videos_scraped} creator videos · ${report.provenance.hk_editorial_articles_scraped} HK media articles`,
              `公開數據擷取摘要 · 已掃描 ${report.provenance.total_scraped_records} 筆公開資料 · ${report.provenance.kol_videos_scraped} 條創作者影片 · ${report.provenance.hk_editorial_articles_scraped} 篇本地媒體報導`
            )}
          </span>
          <button
            type="button"
            onClick={() => setShowAudit(false)}
            className="text-[#141413] underline cursor-pointer"
          >
            {pick("Hide", "收起")}
          </button>
        </div>
      )}

      {/* VIEW 1: DISCOVER (Editorial Command Canvas + Gallery) */}
      {nav === "discover" && (
        <div className="space-y-8">
          {activeKol ? (
            <CreatorProfileView
              kol={activeKol}
              runId={runId}
              assumptions={activeAssumptions}
              campaignContext={
                report
                  ? {
                      brandName: user.company_name,
                      keyword: report.query.keyword,
                      goal: report.query.goal,
                      budgetHkd: report.query.budget_hkd,
                      productPriceHkd: report.query.product_price_hkd ?? activeAssumptions.aov,
                    }
                  : undefined
              }
              isSelected={pickedNames.includes(activeKol.creator_name)}
              isInCompare={pkCompareNames.includes(activeKol.creator_name)}
              isInPipeline={pipelineByCreatorKey.has(activeKol.creator_name.trim().toLowerCase())}
              compareFull={pkCompareNames.length >= 3}
              onBack={() => setActiveKol(null)}
              onToggleSelect={() => toggleKolSelection(activeKol.creator_name)}
              onToggleCompare={() => togglePkCompare(activeKol.creator_name)}
              onAddToPipeline={() => void handleAddCreatorToPipeline(activeKol)}
              onFindSimilar={() => void handleOpenLookalike(activeKol)}
              onUpgradeQuote={handleUpgradeQuoteForCreator}
              onInsightUpdated={handleCreatorInsightUpdated}
            />
          ) : (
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
                            setRecencyWindow(e.target.value as "30d" | "6m" | "12m" | "any")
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
                                  setNav("budget");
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
                            onClick={() => setNav("budget")}
                            className="rounded-full bg-[#141413] text-white"
                          >
                            <Sliders className="h-3.5 w-3.5" />
                            {pick("Open Sensitivity Lab", "開啟敏感度試算")}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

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
                        onChange={(e) => setKolPricingFilter(e.target.value as "all" | "verified" | "estimate")}
                        className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
                      >
                        <option value="all">{pick("All Pricing", "所有報價類型")}</option>
                        <option value="verified">{pick("Verified Quotes", "核實報價")}</option>
                        <option value="estimate">{pick("Market Estimates", "市場估算")}</option>
                      </select>
                      <select
                        value={kolSortBy}
                        onChange={(e) =>
                          setKolSortBy(
                            e.target.value as "best_fit" | "views" | "quote_asc" | "roi" | "videos"
                          )
                        }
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
                          onClick={() => setPkCompareOpen(true)}
                          className="rounded-full"
                        >
                          <GitCompare className="h-3.5 w-3.5" />
                          {pick(`Compare (${pkCompareNames.length}/3)`, `PK 對比 (${pkCompareNames.length}/3)`)}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => setNav("budget")}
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
                                  onClick={() => setActiveKol(kol)}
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
                                onClick={() => setActiveKol(kol)}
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
          )}
        </div>
      )}

      {/* VIEW 2: CRM PIPELINE (5-Column Interactive Kanban) */}
      {nav === "pipeline" && (
        <div className="space-y-6">
          <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <h2 className="font-editorial text-3xl text-[#141413]">
                {pick("Creator CRM Pipeline", "創作者合作跟進管線")}
              </h2>
              <p className="mt-1 text-xs text-[#6E6E73]">
                {pick(
                  "Track outreach stages, negotiated fees, auto-generated UTM links & promo codes — strictly scoped to your company workspace.",
                  "一站式追蹤邀約進度、落實報價、自動生成 UTM 追蹤連結及專屬優惠碼，嚴格隔離貴公司數據。"
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {[
                { label: pick("In Pipeline", "跟進中"), val: pipelineItems.length, cls: "text-[#141413]" },
                {
                  label: pick("Booked / Live", "已落實 / 上線"),
                  val: pipelineItems.filter((p) => p.stage === "booked" || p.stage === "live").length,
                  cls: "text-emerald-700",
                },
                {
                  label: pick("Agreed Spend", "已落實預算"),
                  val: formatHkd(pipelineItems.reduce((acc, p) => acc + (p.agreed_hkd ?? p.quoted_hkd ?? 0), 0)),
                  cls: "text-[#141413]",
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] px-4 py-2">
                  <div className="text-[10px] text-[#6E6E73]">{stat.label}</div>
                  <div className={`font-mono text-base font-semibold ${stat.cls}`}>{stat.val}</div>
                </div>
              ))}
              <Button
                size="sm"
                onClick={() => setNav("discover")}
                className="rounded-full bg-[#141413] text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                {pick("Add Creators", "探索並加入")}
              </Button>
            </div>
          </div>

          {pipelineItems.length === 0 ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <p className="font-editorial text-2xl text-[#141413]">
                {pick("Your CRM pipeline is empty", "合作管線暫未加入創作者")}
              </p>
              <p className="text-xs text-[#6E6E73]">
                {pick(
                  "Click '+ Pipeline' on any creator card in Discover to auto-generate their UTM link, promo code, and start tracking.",
                  "於「探索創作者」卡片點擊「+ 跟進」，即可自動產生專屬 UTM 連結與優惠碼並開始追蹤。"
                )}
              </p>
              <Button
                size="sm"
                onClick={() => setNav("discover")}
                className="rounded-full bg-[#141413] text-white"
              >
                {pick("Go to Discover", "前往探索創作者")}
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
              {PIPELINE_STAGES.map((col, colIdx) => {
                const colItems = pipelineItems.filter((p) => p.stage === col.id);
                const nextCol = PIPELINE_STAGES[colIdx + 1] ?? null;
                const prevCol = PIPELINE_STAGES[colIdx - 1] ?? null;
                return (
                  <div
                    key={col.id}
                    className="flex flex-col rounded-3xl border border-[#E7E5E0] bg-[#FAF9F5]/80 p-3 space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${col.accent}`}>
                        {pick(col.en, col.zh)}
                      </span>
                      <span className="font-mono text-[11px] text-[#6E6E73]">{colItems.length}</span>
                    </div>

                    <div className="space-y-2.5">
                      {colItems.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-[#E7E5E0] px-3 py-6 text-center text-[11px] text-[#8E8E93]">
                          {pick("No creators", "暫無項目")}
                        </div>
                      ) : (
                        colItems.map((item) => {
                          const isEditing = editingPipelineId === item.id;
                          const isBusy = pipelineSavingId === item.id;
                          return (
                            <div
                              key={item.id}
                              className="rounded-2xl border border-[#E7E5E0] bg-white p-3.5 shadow-2xs space-y-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-[#141413]">
                                    {item.creator_name}
                                  </div>
                                  <div className="text-[10px] text-[#6E6E73]">
                                    {item.platform}
                                    {item.contact_email ? ` · ${item.contact_email}` : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePipelineItem(item.id)}
                                  className="rounded-full p-1 text-[#8E8E93] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                  title={pick("Remove (5s Undo)", "移除（5秒內可復原）")}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#FAF9F5] p-2 font-mono text-[11px]">
                                <div>
                                  <div className="font-sans text-[9px] text-[#6E6E73]">
                                    {pick("Quoted", "初步報價")}
                                  </div>
                                  <div className="font-semibold text-[#141413]">
                                    {formatHkd(item.quoted_hkd)}
                                  </div>
                                </div>
                                <div>
                                  <div className="font-sans text-[9px] text-[#6E6E73]">
                                    {pick("Agreed", "落實價")}
                                  </div>
                                  <div className="font-semibold text-emerald-700">
                                    {formatHkd(item.agreed_hkd)}
                                  </div>
                                </div>
                              </div>

                              {/* Auto-generated UTM & Promo Code quick copy */}
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void copyTextToClipboard(item.promo_code).then((ok) => {
                                      if (ok) toast.success(pick(`Copied ${item.promo_code}`, `已複製優惠碼 ${item.promo_code}`));
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-medium text-[#141413] hover:bg-black/[0.06] cursor-pointer"
                                  title={pick("Copy Promo Code", "複製優惠碼")}
                                >
                                  <Tag className="h-2.5 w-2.5 text-indigo-600" />
                                  {item.promo_code}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void copyTextToClipboard(item.tracking_url).then((ok) => {
                                      if (ok) toast.success(pick("Copied UTM Tracking Link", "已複製 UTM 追蹤連結"));
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                                  title={item.tracking_url}
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  UTM
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const draft = buildOutreachDraft(
                                      {
                                        creatorName: item.creator_name,
                                        platform: item.platform,
                                        recentVideoTitle: item.deliverables[0] || "your recent video",
                                        recommendedFormat: item.deliverables[0] || "Dedicated Integration",
                                        creatorQuoteHkd: item.agreed_hkd ?? item.quoted_hkd ?? 8000,
                                        brandName: user.company_name,
                                        productKeyword: report?.query.keyword || keyword,
                                        productPriceHkd: report?.query.product_price_hkd ?? Number(productPriceHkd) ?? null,
                                        campaignGoal: report?.query.goal || goal,
                                        campaignBudgetHkd: report?.query.budget_hkd ?? (Number(budgetHkd) || 20000),
                                      },
                                      cardOutreachLang,
                                      "dm"
                                    );
                                    const bodyWithPromo = `${draft.body}\n\nPromo Code: ${item.promo_code}\nTracking Link: ${item.tracking_url}`;
                                    void copyTextToClipboard(bodyWithPromo).then((ok) => {
                                      if (ok) toast.success(pick("Copied Outreach DM + UTM", "已複製邀約 DM 及 UTM"));
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                                >
                                  <Copy className="h-2.5 w-2.5" />
                                  DM
                                </button>
                              </div>

                              {item.notes && !isEditing && (
                                <p className="line-clamp-2 text-[11px] text-[#6E6E73]">{item.notes}</p>
                              )}

                              {isEditing ? (
                                <div className="space-y-1.5 rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] p-2">
                                  <Input
                                    type="number"
                                    min={0}
                                    value={editAgreedHkd}
                                    onChange={(e) => setEditAgreedHkd(e.target.value)}
                                    placeholder={pick("Agreed HK$", "落實價 HK$")}
                                    className="h-7 rounded-lg bg-white font-mono text-[11px]"
                                  />
                                  <Input
                                    value={editPipelineNotes}
                                    onChange={(e) => setEditPipelineNotes(e.target.value)}
                                    placeholder={pick("Notes…", "備註…")}
                                    className="h-7 rounded-lg bg-white text-[11px]"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingPipelineId(null)}
                                      className="rounded-full px-2 py-0.5 text-[10px] text-[#6E6E73] hover:text-[#141413] cursor-pointer"
                                    >
                                      {pick("Cancel", "取消")}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleSavePipelineEdit(item.id)}
                                      className="rounded-full bg-[#141413] px-2.5 py-0.5 text-[10px] font-medium text-white cursor-pointer"
                                    >
                                      {pick("Save", "儲存")}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-1 border-t border-[#E7E5E0] pt-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPipelineId(item.id);
                                      setEditAgreedHkd(
                                        item.agreed_hkd != null
                                          ? String(item.agreed_hkd)
                                          : item.quoted_hkd != null
                                            ? String(item.quoted_hkd)
                                            : ""
                                      );
                                      setEditPipelineNotes(item.notes ?? "");
                                    }}
                                    className="text-[10px] font-medium text-[#6E6E73] underline hover:text-[#141413] cursor-pointer"
                                  >
                                    {pick("Edit Fee/Notes", "編輯價錢/備註")}
                                  </button>
                                  <div className="flex items-center gap-1">
                                    {prevCol && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleAdvancePipelineStage(item, prevCol.id)}
                                        className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] text-[#52525B] hover:text-[#141413] cursor-pointer"
                                        title={pick(`Back to ${prevCol.en}`, `退回 ${prevCol.zh}`)}
                                      >
                                        ←
                                      </button>
                                    )}
                                    {nextCol && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleAdvancePipelineStage(item, nextCol.id)}
                                        className="inline-flex items-center gap-0.5 rounded-full bg-[#141413] px-2 py-0.5 text-[10px] font-medium text-white hover:bg-[#272725] cursor-pointer"
                                      >
                                        {pick(nextCol.en, nextCol.zh)}
                                        <ArrowRight className="h-2.5 w-2.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: ROI & BUDGET LAB (Split-Screen Layout) */}
      {nav === "budget" && (
        <div className="space-y-6">
          {!report ? (
            renderEmptyReportCta(
              "Run a creator discovery first",
              "請先於「探索創作者」執行搜尋"
            )
          ) : (
            <>
              <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
                <div>
                  <h2 className="font-editorial text-3xl text-[#141413]">
                    {report.query.keyword} · {pick("Campaign Budget & ROI Report", "預算配置與回本決策報告")}
                  </h2>
                  <p className="mt-1 text-xs text-[#6E6E73]">
                    {pick("Objective", "目標")}: {report.query.goal} · {pick("Budget", "預算")}{" "}
                    {formatHkd(report.query.budget_hkd)} · {pickedNames.length}{" "}
                    {pick("creators selected", "位創作者")}
                    {simulating ? ` · ${pick("Recalculating…", "重算中…")}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowCsvImporter((v) => !v)}
                    className="rounded-full"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {pick("Import Quotes CSV", "匯入報價 CSV")}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleAutoPickOptimal} className="rounded-full">
                    {pick("Auto-Pick Optimal", "套用最佳組合")}
                  </Button>
                  {runId && (
                    <>
                      <a
                        href={`/api/harbourline/analyze/${runId}/export?format=html${
                          exportQuery ? `&${exportQuery}` : ""
                        }`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {pick("Printable HTML", "列印報告")}
                      </a>
                      <a
                        href={`/api/harbourline/analyze/${runId}/export?format=csv${
                          exportQuery ? `&${exportQuery}` : ""
                        }`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#272725]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        CSV
                      </a>
                    </>
                  )}
                </div>
              </div>

              {/* Over-budget warning & Unit-Economics Diagnostic */}
              {(isOverBudget || (activeDiagnostics && activeDiagnostics.netProfit < 0)) && (
                <div
                  className={`editorial-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs ${
                    isOverBudget
                      ? "border-rose-200 bg-rose-50/80 text-rose-900"
                      : "border-amber-200 bg-amber-50/75 text-amber-900"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isOverBudget ? "text-rose-600" : "text-amber-600"
                      }`}
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {isOverBudget
                          ? pick(
                              `Budget Cap Exceeded: Selected spend (${formatHkd(totalSpend)}) exceeds your ${formatHkd(budgetCap)} cap by ${formatHkd(activeSim?.over_budget_hkd)}.`,
                              `超出預算上限：已選報價總額 (${formatHkd(totalSpend)}) 超出預算 ${formatHkd(budgetCap)} 達 ${formatHkd(activeSim?.over_budget_hkd)}。`
                            )
                          : pick(
                              `Negative Unit Economics (${formatSignedHkd(activeDiagnostics?.netProfit)}): Need ${activeBase?.break_even_orders ?? "—"} orders to break even (currently ~${(activeBase?.expected_conversions ?? 0).toFixed(1)}).`,
                              `目前單位經濟淨利為負 (${formatSignedHkd(activeDiagnostics?.netProfit)})：需 ${activeBase?.break_even_orders ?? "—"} 宗訂單先回本（現預計 ~${(activeBase?.expected_conversions ?? 0).toFixed(1)} 單）。`
                            )}
                      </div>
                      {activeDiagnostics?.requiredLtv != null && activeDiagnostics.requiredLtv > 1 && (
                        <div>
                          {pick(
                            `Try adjusting Repeat Orders / LTV to ${activeDiagnostics.requiredLtv.toFixed(1)}× below or pick lower-cost Micro/Nano creators.`,
                            `建議於下方敏感度實驗室調校「複購 / LTV 倍數」至 ${activeDiagnostics.requiredLtv.toFixed(1)}×，或改選預算內 Micro/Nano 創作者。`
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handlePickUnderBudgetMix}
                      className="rounded-full bg-white"
                    >
                      {pick("Trim to Under-Budget Mix", "自動選取預算內組合")}
                    </Button>
                  </div>
                </div>
              )}

              {/* Split-Screen ROI & Budget Lab: Left = 5 Sliders + Track B CSV Importer + Save Plan; Right = Sticky DP KPIs + 30-Day Payback Chart */}
              <div className="grid gap-5 lg:grid-cols-12 items-start">
                <div className="space-y-5 lg:col-span-5">
                  <div className="editorial-card p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                          <Sliders className="h-4 w-4 text-blue-600" />
                          {pick("Unit-Economics Sensitivity Lab", "單位經濟敏感度實驗室")}
                        </h3>
                        <p className="text-[11px] text-[#6E6E73]">
                          {pick(
                            "Drag sliders to stress-test AOV, repeat orders (LTV), margin, CTR & CVR live.",
                            "即時拖動滑桿測試客單價、複購 LTV、毛利率、點擊率及轉化率。"
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleResetSensitivity}
                        className="text-[11px] font-medium text-[#6E6E73] underline hover:text-[#141413] cursor-pointer"
                      >
                        {pick("Reset", "重設")}
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        {
                          key: "aov" as const,
                          id: "lab-aov",
                          label: pick("Product Price AOV", "產品客單價 (AOV)"),
                          display: `HK$${Math.round(Number(aovInput) || 0)}`,
                          value: aovInput,
                          rangeMin: 50,
                          rangeMax: 5000,
                          rangeStep: 10,
                          numMin: 1,
                          numMax: undefined,
                          numStep: 1,
                          fallback: 280,
                        },
                        {
                          key: "margin" as const,
                          id: "lab-margin",
                          label: pick("Gross Margin %", "產品毛利率 (%)"),
                          display: `${marginPctInput}%`,
                          value: marginPctInput,
                          rangeMin: 10,
                          rangeMax: 90,
                          rangeStep: 1,
                          numMin: 5,
                          numMax: 100,
                          numStep: 1,
                          fallback: 55,
                        },
                        {
                          key: "ctr" as const,
                          id: "lab-ctr",
                          label: pick("Click-Through Rate (CTR)", "點擊率 CTR (%)"),
                          display: `${ctrPctInput}%`,
                          value: ctrPctInput,
                          rangeMin: 0.3,
                          rangeMax: 6.0,
                          rangeStep: 0.1,
                          numMin: 0.1,
                          numMax: 50,
                          numStep: 0.1,
                          fallback: 1.8,
                        },
                        {
                          key: "cvr" as const,
                          id: "lab-cvr",
                          label: pick("Conversion Rate (CVR)", "購買轉化率 CVR (%)"),
                          display: `${cvrPctInput}%`,
                          value: cvrPctInput,
                          rangeMin: 0.5,
                          rangeMax: 10.0,
                          rangeStep: 0.1,
                          numMin: 0.1,
                          numMax: 50,
                          numStep: 0.1,
                          fallback: 3.0,
                        },
                      ].map((slider) => (
                        <div key={slider.key} className="space-y-1.5 rounded-2xl bg-[#FAF9F5] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor={slider.id} className="font-medium text-[#52525B]">
                              {slider.label}
                            </label>
                            <span className="font-mono font-semibold text-[#141413]">
                              {slider.display}
                            </span>
                          </div>
                          <input
                            id={`${slider.id}-range`}
                            type="range"
                            min={slider.rangeMin}
                            max={slider.rangeMax}
                            step={slider.rangeStep}
                            value={Math.min(
                              slider.rangeMax,
                              Math.max(slider.rangeMin, Number(slider.value) || slider.fallback)
                            )}
                            onChange={(e) =>
                              handleApplySensitivity({ [slider.key]: e.target.value })
                            }
                            className="w-full accent-[#141413] cursor-pointer"
                          />
                          <Input
                            id={slider.id}
                            type="number"
                            min={slider.numMin}
                            max={slider.numMax}
                            step={slider.numStep}
                            value={slider.value}
                            onChange={(e) =>
                              handleApplySensitivity({ [slider.key]: e.target.value })
                            }
                            className="h-8 rounded-xl bg-white font-mono text-xs"
                          />
                        </div>
                      ))}

                      {/* Repeat Orders / LTV Multiplier */}
                      <div className="space-y-1.5 rounded-2xl bg-[#FAF9F5] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <label htmlFor="lab-ltv" className="font-medium text-[#52525B]">
                            {pick("Repeat Orders / LTV", "複購次數 / LTV 倍數")}
                          </label>
                          <span className="font-mono font-semibold text-blue-700">
                            {Number(ltvMultiplierInput || 1).toFixed(1)}×
                          </span>
                        </div>
                        <input
                          id="lab-ltv"
                          type="range"
                          min={1.0}
                          max={4.0}
                          step={0.1}
                          value={Number(ltvMultiplierInput) || 1.0}
                          onChange={(e) => handleApplySensitivity({ ltv: e.target.value })}
                          className="w-full accent-[#141413] cursor-pointer"
                        />
                        <div className="flex justify-between text-[10px] text-[#8E8E93] font-mono">
                          <span>1.0× ({pick("1st order", "首單")})</span>
                          <span>2.5×</span>
                          <span>4.0×</span>
                        </div>
                      </div>

                      {/* Quick Break-Even Summary Tile */}
                      <div className="flex flex-col justify-between rounded-2xl border border-[#E7E5E0] bg-white p-3 text-xs">
                        <div className="text-[11px] font-medium text-[#6E6E73]">
                          {pick("30-Day Payback Status", "30 日回本狀態")}
                        </div>
                        <div className="font-mono text-base font-bold text-[#141413]">
                          {activeBase?.payback_days != null
                            ? pick(`${activeBase.payback_days} days`, `${activeBase.payback_days} 日回本`)
                            : pick("> 30 days", "超過 30 日")}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">
                          {pick("Effective AOV:", "折算 LTV 客單:")}{" "}
                          <strong className="font-mono text-[#141413]">
                            HK${Math.round((Number(aovInput) || 0) * (Number(ltvMultiplierInput) || 1))}
                          </strong>
                        </div>
                      </div>
                    </div>
                </div>

                <div className="editorial-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="hl-plan-name" className="text-xs font-semibold text-[#141413]">
                        {pick("Save Plan to Workspace", "儲存此預算企劃")}
                      </label>
                      <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                        {pick(
                          "Snapshot your creator mix & sensitivity assumptions to track actual ROI later.",
                          "保存現有創作者組合及參數假設，日後可於「已存企劃」錄入真實銷售成效。"
                        )}
                      </p>
                    </div>
                    <Input
                      id="hl-plan-name"
                      value={planNameInput}
                      onChange={(e) => setPlanNameInput(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <Button
                    disabled={savingPlan || pickedNames.length === 0}
                    onClick={() => void handleSavePlan()}
                    className="h-9 w-full rounded-full bg-[#141413] px-5 text-xs text-white"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    {savingPlan ? pick("Saving…", "儲存中…") : pick("Save Plan", "儲存企劃")}
                  </Button>
                </div>

              {/* Track B Bulk Quote CSV Import Panel */}
              {showCsvImporter && (
                <div className="editorial-card p-5 space-y-4 border-blue-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                        <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                        {pick(
                          "Track B Verified Rate Card Bulk CSV Import",
                          "Track B 代理商正式報價單批次匯入 (CSV)"
                        )}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                        {pick(
                          "Strictly validates firm quotes (quote_type=firm, verified_linkage=true, positive quote/views/HK share) before feeding Track B budget optimization.",
                          "嚴格驗證正式報價（需為 firm 報價、已核實帳戶綁定、正數報價及香港受眾佔比）後方可納入 Track B 預算最佳化。"
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setCsvText(SAMPLE_TRACK_B_CSV)}
                        className="rounded-full"
                      >
                        {pick("Load Sample CSV", "載入範例 CSV")}
                      </Button>
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]">
                        <Upload className="h-3.5 w-3.5" />
                        {pick("Upload .csv", "上載 .csv 檔案")}
                        <input
                          type="file"
                          accept=".csv,text/csv"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            void file.text().then((txt) => setCsvText(txt));
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowCsvImporter(false)}
                        className="rounded-full p-1 text-[#6E6E73] hover:bg-[#FAF9F5] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <form onSubmit={(e) => void handleImportCsvQuotes(e)} className="space-y-3">
                    <div className="rounded-xl bg-[#FAF9F5] px-3 py-2 font-mono text-[11px] text-[#52525B]">
                      creator_name, platform, deliverable, quote_hkd, median_views, hk_audience_share, verified_linkage, quote_type
                    </div>
                    <textarea
                      rows={4}
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                      placeholder={SAMPLE_TRACK_B_CSV}
                      className="w-full rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3 font-mono text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#6E6E73]">
                        {pick(
                          `${trackBEvidence.filter((ev) => !ev.withdrawn_at).length} active Track B firm quote(s) in your company workspace`,
                          `貴公司目前有 ${trackBEvidence.filter((ev) => !ev.withdrawn_at).length} 筆有效 Track B 正式報價`
                        )}
                      </span>
                      <Button
                        type="submit"
                        disabled={importingCsv || !csvText.trim()}
                        className="rounded-full bg-[#141413] text-white"
                      >
                        {importingCsv ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {importingCsv
                          ? pick("Validating & Importing…", "驗證並匯入中…")
                          : pick("Import Firm Quotes", "驗證並匯入報價")}
                      </Button>
                    </div>
                  </form>

                  {csvImportResult && (
                    <div className="space-y-2 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-3 font-medium">
                        <span className="text-emerald-700">
                          {pick(
                            `Imported: ${csvImportResult.importedCount}`,
                            `成功匯入：${csvImportResult.importedCount} 筆`
                          )}
                        </span>
                        {csvImportResult.rejectedCount > 0 && (
                          <span className="text-rose-700">
                            {pick(
                              `Rejected: ${csvImportResult.rejectedCount}`,
                              `已拒絕無效列：${csvImportResult.rejectedCount} 筆`
                            )}
                          </span>
                        )}
                      </div>
                      {csvImportResult.errors.length > 0 && (
                        <ul className="space-y-1 text-[11px] text-rose-700">
                          {csvImportResult.errors.map((err, i) => (
                            <li key={`${err.row}-${i}`}>
                              Row {err.row} ({err.creator_name}): {err.reasons.join("; ")}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {trackBEvidence.filter((ev) => !ev.withdrawn_at).length > 0 && (
                    <div className="space-y-2 border-t border-[#E7E5E0] pt-3">
                      <button
                        type="button"
                        onClick={() => setShowTrackBRateCard((v) => !v)}
                        className="flex w-full items-center justify-between text-xs font-semibold text-[#141413] cursor-pointer"
                      >
                        <span>
                          {pick("Active Company Rate Card (Track B)", "公司現有核實報價庫 (Track B)")} (
                          {trackBEvidence.filter((ev) => !ev.withdrawn_at).length})
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E6E73]">
                          {showTrackBRateCard ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5" />
                              {pick("Hide", "收起")}
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5" />
                              {pick("Inspect", "展開")}
                            </>
                          )}
                        </span>
                      </button>
                      {showTrackBRateCard && (
                        <div className="max-h-40 overflow-y-auto divide-y divide-[#E7E5E0] text-xs">
                          {trackBEvidence
                            .filter((ev) => !ev.withdrawn_at)
                            .slice(0, 12)
                            .map((ev) => (
                              <div
                                key={ev.id}
                                className="flex flex-wrap items-center justify-between gap-2 py-2"
                              >
                                <div>
                                  <span className="font-medium text-[#141413]">{ev.creator_name}</span>{" "}
                                  <span className="text-[#6E6E73]">
                                    · {ev.platform} · {ev.deliverable} · {ev.source_reference}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 font-mono">
                                  <span className="font-semibold text-emerald-700">
                                    HK${(ev.quote_hkd ?? 0).toLocaleString()}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleWithdrawEvidence(ev.id)}
                                    className="text-[11px] font-sans text-rose-600 hover:underline cursor-pointer"
                                  >
                                    {pick("Withdraw", "撤回")}
                                  </button>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
                </div>

                {/* Right Sticky Pane: DP Optimizer KPIs + 30-Day Payback Area Chart + Scenario Sensitivity */}
                <div className="space-y-5 lg:col-span-7 lg:sticky lg:top-6">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      {
                        label: pick("Allocated Spend", "預計總投放"),
                        val: formatHkd(totalSpend),
                        cls: "text-[#141413]",
                        sub: `${utilPct.toFixed(0)}% ${pick("of cap", "預算佔比")}`,
                      },
                      {
                        label: pick("Projected ROAS", "預計 ROAS"),
                        val: activeBase?.roas != null ? `${activeBase.roas}×` : "—",
                        cls: "text-blue-700",
                        sub: formatHkd(activeBase?.attributed_revenue_hkd),
                      },
                      {
                        label: pick("Net Profit", "預計淨利潤"),
                        val: formatSignedHkd(activeBase?.net_profit_hkd),
                        cls: (activeBase?.net_profit_hkd ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600",
                        sub:
                          activeBase?.payback_days != null
                            ? pick(`~${activeBase.payback_days}d payback`, `約 ${activeBase.payback_days} 日回本`)
                            : pick("> 30d payback", "> 30 日回本"),
                      },
                      {
                        label: pick("Orders / Break-Even", "訂單 / 回本單數"),
                        val: (activeBase?.expected_conversions ?? 0).toFixed(1),
                        cls: "text-[#141413]",
                        sub: `${pick("Need", "需")} ${activeBase?.break_even_orders ?? "—"} ${pick("orders", "單")}`,
                      },
                    ].map((kpi) => (
                      <div key={kpi.label} className="editorial-card p-4">
                        <div className="text-[11px] text-[#6E6E73]">{kpi.label}</div>
                        <div className={`mt-1 font-mono text-lg font-semibold ${kpi.cls}`}>{kpi.val}</div>
                        <div className="text-[10px] text-[#6E6E73]">{kpi.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div className="editorial-card p-5">
                    <h3 className="mb-3 text-sm font-semibold text-[#141413]">
                      {pick("30-Day Cumulative Payback Curve", "30 日累計毛利回本曲線")}
                    </h3>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={paybackCurveData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#6E6E73" }} />
                          <Tooltip />
                          <ReferenceLine y={0} stroke="#141413" strokeDasharray="4 4" />
                          <Area
                            type="monotone"
                            dataKey="net_position_hkd"
                            stroke="#141413"
                            fill="#E7E5E0"
                            name={pick("Net Position (HK$)", "淨回本水位 (HK$)")}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="editorial-card p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-[#141413]">
                      {pick("Scenario Sensitivity", "三種情景投資回報預估")}
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {(["conservative", "base", "optimistic"] as const).map((tier) => {
                        const sc = activeSim?.scenarios[tier] ?? report.scenarios[tier];
                        return (
                          <div
                            key={tier}
                            className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs space-y-1"
                          >
                            <div className="font-semibold text-[#141413]">
                              {tier === "conservative"
                                ? pick("Conservative", "保守底線")
                                : tier === "base"
                                  ? pick("Base Forecast", "基準預測")
                                  : pick("Optimistic", "樂觀潛力")}
                            </div>
                            <div className="font-mono text-sm font-bold text-[#141413]">
                              {formatHkd(sc.attributed_revenue_hkd)}
                            </div>
                            <div
                              className={`font-mono text-[11px] font-semibold ${
                                (sc.net_profit_hkd ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"
                              }`}
                            >
                              {formatSignedHkd(sc.net_profit_hkd)}
                            </div>
                            <div className="text-[10px] text-[#6E6E73]">
                              {sc.expected_conversions.toFixed(1)} {pick("orders", "單")} · {sc.roas ?? "—"}×
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Per-KOL Contribution Table */}
              <div className="editorial-card overflow-hidden">
                <div className="border-b border-[#E7E5E0] px-5 py-4">
                  <h3 className="text-sm font-semibold text-[#141413]">
                    {pick("Creator Spend, Reach & Profit Breakdown", "已選創作者費用與回報明細")}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF9F5] text-[#6E6E73]">
                      <tr>
                        <th className="px-4 py-3 font-medium">{pick("Creator", "創作者")}</th>
                        <th className="px-4 py-3 font-medium">{pick("Media", "活躍媒體")}</th>
                        <th className="px-4 py-3 text-right font-medium">{pick("Quote", "報價")}</th>
                        <th className="px-4 py-3 text-right font-medium">{pick("Views / CPM", "觀看 / CPM")}</th>
                        <th className="px-4 py-3 text-right font-medium">{pick("Orders", "預計訂單")}</th>
                        <th className="px-4 py-3 text-right font-medium">{pick("Revenue", "營業額")}</th>
                        <th className="px-4 py-3 text-right font-medium">{pick("Net Profit", "淨利潤")}</th>
                        <th className="px-4 py-3 text-right font-medium" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E5E0]">
                      {(activeSim?.kol_breakdown ?? report.kol_breakdown ?? []).map((k) => (
                        <tr key={k.creator_name} className="hover:bg-[#FAF9F5]/60">
                          <td className="px-4 py-3 font-medium text-[#141413]">{k.creator_name}</td>
                          <td className="px-4 py-3 text-[#6E6E73]">{k.active_media.join(" · ")}</td>
                          <td className="px-4 py-3 text-right font-mono">{formatHkd(k.quote_hkd)}</td>
                          <td className="px-4 py-3 text-right font-mono">
                            {formatNumber(k.expected_views)} · HK${k.cpm_hkd ?? "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono">{k.expected_orders.toFixed(1)}</td>
                          <td className="px-4 py-3 text-right font-mono text-blue-700">
                            {formatHkd(k.expected_revenue_hkd)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono font-semibold ${
                              k.net_profit_hkd >= 0 ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {formatSignedHkd(k.net_profit_hkd)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleKolSelection(k.creator_name)}
                              className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                            >
                              {pick("Remove", "移除")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* VIEW 3: SAVED PLANS & ACTUALS */}
      {nav === "plans" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-3xl text-[#141413]">
              {pick("Saved Plans & Post-Campaign ROI", "已儲存企劃與實際成效追蹤")}
            </h2>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setNav("discover")}
              className="rounded-full"
            >
              <Plus className="h-3.5 w-3.5" />
              {pick("New Discovery", "建立新企劃")}
            </Button>
          </div>

          {roiComparisonData.length > 0 && (
            <div className="editorial-card p-5">
              <h3 className="mb-3 text-sm font-semibold text-[#141413]">
                {pick("Predicted vs Actual ROAS", "預測 vs 實際 ROAS 對比")}
              </h3>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={roiComparisonData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#6E6E73" }} />
                    <Tooltip />
                    <Bar dataKey="predicted" fill="#94A3B8" name={pick("Predicted ROAS", "預測 ROAS")} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="actual" fill="#141413" name={pick("Actual ROAS", "實際 ROAS")} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {compareIds.length === 1 && (
            <div className="editorial-card flex items-center justify-between px-5 py-3 text-xs text-[#6E6E73]">
              <span>
                {pick(
                  "1 plan selected for comparison — click 'Compare' on one more plan to view them side-by-side.",
                  "已選 1 個企劃作對比 — 請再於另一企劃按「加入對比」即可並排比較。"
                )}
              </span>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-[#141413] underline cursor-pointer"
              >
                {pick("Clear", "清除")}
              </button>
            </div>
          )}

          {comparedPlans.length === 2 && (
            <div className="editorial-card space-y-3 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#141413]">
                  {pick("Side-by-Side Plan Comparison", "已儲存企劃並排對比")}
                </h3>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="text-xs text-[#6E6E73] hover:text-[#141413] underline cursor-pointer"
                >
                  {pick("Clear Comparison", "清除對比")}
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {comparedPlans.map((p) => (
                  <div key={p.id} className="rounded-2xl bg-[#FAF9F5] p-4 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#141413]">{p.name}</span>
                      <span className="rounded-full bg-white border border-[#E7E5E0] px-2 py-0.5 font-mono text-[10px]">
                        {p.selected_kols.length} {pick("KOLs", "位")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[#52525B]">
                      <div>
                        {pick("Budget Cap", "預算上限")}:{" "}
                        <strong className="font-mono text-[#141413]">{formatHkd(p.budget_hkd)}</strong>
                      </div>
                      <div>
                        {pick("Planned Spend", "預計投放")}:{" "}
                        <strong className="font-mono text-[#141413]">
                          {formatHkd(p.predicted_summary.total_spend_hkd ?? p.budget_hkd)}
                        </strong>
                      </div>
                      <div>
                        {pick("Predicted ROAS", "預測 ROAS")}:{" "}
                        <strong className="font-mono text-blue-700">
                          {p.predicted_summary.expected_roas ?? "—"}×
                        </strong>
                      </div>
                      <div>
                        {pick("Pred. Orders", "預計訂單")}:{" "}
                        <strong className="font-mono text-[#141413]">
                          {p.predicted_summary.expected_conversions != null
                            ? p.predicted_summary.expected_conversions.toFixed(1)
                            : "—"}
                        </strong>
                      </div>
                      <div>
                        {pick("Actual Spend", "實際花費")}:{" "}
                        <strong className="font-mono text-[#141413]">
                          {formatHkd(p.actual_spend_hkd)}
                        </strong>
                      </div>
                      <div>
                        {pick("Actual ROAS", "實際 ROAS")}:{" "}
                        <strong className="font-mono text-emerald-700">
                          {p.actual_roas != null ? `${p.actual_roas}×` : "—"}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {savedPlans.length === 0 ? (
            <div className="editorial-card p-10 text-center text-sm text-[#6E6E73]">
              {pick("No saved campaign plans yet.", "暫未儲存任何廣告企劃。")}
            </div>
          ) : (
            <div className="space-y-4">
              {savedPlans.map((plan) => {
                const isComparing = compareIds.includes(plan.id);
                const isEditingActuals = actualsPlanId === plan.id;
                return (
                  <div key={plan.id} className="editorial-card p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-base text-[#141413]">{plan.name}</div>
                        <div className="text-xs text-[#6E6E73]">
                          {plan.keyword} · {plan.platforms.join(", ")} · {plan.selected_kols.length}{" "}
                          {pick("creators", "位 KOL")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant={isComparing ? "primary" : "secondary"}
                          className="rounded-full"
                          onClick={() =>
                            setCompareIds((prev) =>
                              prev.includes(plan.id)
                                ? prev.filter((id) => id !== plan.id)
                                : [...prev.slice(-1), plan.id]
                            )
                          }
                        >
                          <Layers className="h-3.5 w-3.5" />
                          {isComparing ? pick("Comparing", "已選對比") : pick("Compare", "加入對比")}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="rounded-full"
                          onClick={() => {
                            setActualsPlanId(isEditingActuals ? null : plan.id);
                            setActualSpend(
                              String(
                                plan.actual_spend_hkd ??
                                  plan.predicted_summary.total_spend_hkd ??
                                  plan.budget_hkd
                              )
                            );
                            setActualClicks(String(plan.actual_clicks ?? ""));
                            setActualConversions(String(plan.actual_conversions ?? ""));
                            setActualRevenue(String(plan.actual_revenue_hkd ?? ""));
                            setActualNotes(plan.actual_notes ?? "");
                          }}
                        >
                          {pick("Record Actuals", "錄入實際成效")}
                        </Button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePlan(plan.id)}
                          className="rounded-full p-1.5 text-[#8E8E93] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          title={pick("Delete plan", "刪除企劃")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
                      {(() => {
                        const predRoas = plan.predicted_summary.expected_roas;
                        const actRoas = plan.actual_roas;
                        const roasDelta =
                          predRoas != null && actRoas != null
                            ? `${actRoas - predRoas >= 0 ? "+" : ""}${(actRoas - predRoas).toFixed(2)}×`
                            : "—";
                        const actCpa =
                          plan.actual_spend_hkd != null &&
                          plan.actual_conversions != null &&
                          plan.actual_conversions > 0
                            ? `HK$${Math.round(plan.actual_spend_hkd / plan.actual_conversions)}`
                            : "—";
                        return [
                          {
                            label: pick("Planned Spend", "預計投放"),
                            val: formatHkd(plan.predicted_summary.total_spend_hkd ?? plan.budget_hkd),
                            cls: "text-[#141413]",
                          },
                          {
                            label: pick("Predicted ROAS", "預測 ROAS"),
                            val: `${predRoas ?? "—"}×`,
                            cls: "text-blue-700",
                          },
                          {
                            label: pick("Actual Spend", "實際花費"),
                            val: formatHkd(plan.actual_spend_hkd),
                            cls: "text-[#141413]",
                          },
                          {
                            label: pick("Actual Revenue / ROAS", "實際營業額 / ROAS"),
                            val: `${formatHkd(plan.actual_revenue_hkd)}${actRoas != null ? ` (${actRoas}×)` : ""}`,
                            cls: "text-emerald-700",
                          },
                          {
                            label: pick("Variance (ROAS / Orders / CPA)", "預測 vs 實際差異"),
                            val: `${roasDelta} · CPA ${actCpa}`,
                            cls: "text-[#141413]",
                          },
                        ].map((m) => (
                          <div key={m.label} className="rounded-2xl bg-[#FAF9F5] p-3">
                            <div className="text-[#6E6E73]">{m.label}</div>
                            <div className={`mt-0.5 font-mono font-semibold ${m.cls}`}>{m.val}</div>
                          </div>
                        ));
                      })()}
                    </div>

                    <AnimatePresence>
                      {isEditingActuals && (
                        <motion.form
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          onSubmit={handleSaveActuals}
                          className="space-y-3 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-4"
                        >
                          <div className="grid gap-2.5 sm:grid-cols-4">
                            {[
                              {
                                label: pick("Actual Spend (HK$)", "實際花費 (HK$)"),
                                value: actualSpend,
                                onChange: setActualSpend,
                                step: undefined,
                              },
                              {
                                label: pick("Actual Clicks", "實際點擊數"),
                                value: actualClicks,
                                onChange: setActualClicks,
                                step: undefined,
                              },
                              {
                                label: pick("Actual Orders", "實際轉化訂單"),
                                value: actualConversions,
                                onChange: setActualConversions,
                                step: undefined,
                              },
                              {
                                label: pick("Actual Revenue (HK$)", "實際營業額 (HK$)"),
                                value: actualRevenue,
                                onChange: setActualRevenue,
                                step: "any",
                              },
                            ].map((field) => (
                              <div key={field.label} className="space-y-1">
                                <label className="text-[11px] font-medium text-[#52525B]">
                                  {field.label}
                                </label>
                                <Input
                                  type="number"
                                  min={0}
                                  step={field.step}
                                  placeholder={field.label}
                                  value={field.value}
                                  onChange={(e) => field.onChange(e.target.value)}
                                  required
                                />
                              </div>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <Input
                              placeholder={pick("Notes…", "備註…")}
                              value={actualNotes}
                              onChange={(e) => setActualNotes(e.target.value)}
                            />
                            <Button type="submit" size="sm" className="rounded-full bg-[#141413] text-white">
                              {pick("Save", "儲存")}
                            </Button>
                          </div>
                        </motion.form>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: EXECUTIVE DECK (Magazine-Grade Client Proposal) */}
      {nav === "deck" && (
        <div className="space-y-6">
          {!report ? (
            renderEmptyReportCta(
              "Generate a campaign discovery first",
              "請先於「探索創作者」執行搜尋"
            )
          ) : (
            <div className="space-y-6">
              {/* Action Bar (hidden when printing) */}
              <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div>
                  <h2 className="font-editorial text-3xl text-[#141413]">
                    {pick("Executive Client Proposal Deck", "行政級客戶提案簡報")}
                  </h2>
                  <p className="text-xs text-[#6E6E73]">
                    {pick(
                      "Boardroom-ready editorial layout synced live with your sensitivity assumptions & shortlisted creators.",
                      "雜誌級提案排版，即時同步敏感度假設與已選創作者名單，支援一鍵列印或存為 PDF。"
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => window.print()}
                    className="rounded-full bg-[#141413] text-white"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {pick("Print / Save PDF", "列印 / 儲存 PDF")}
                  </Button>
                  {runId && (
                    <a
                      href={`/api/harbourline/analyze/${runId}/export?format=html${
                        exportQuery ? `&${exportQuery}` : ""
                      }`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium text-[#141413] hover:bg-[#FAF9F5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {pick("Export Standalone HTML", "匯出獨立 HTML")}
                    </a>
                  )}
                </div>
              </div>

              {/* Magazine Editorial Cover + Thesis */}
              <div className="editorial-card overflow-hidden bg-white">
                <div className="border-b border-[#E7E5E0] bg-[#FAF9F5] p-8 sm:p-10">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-widest text-[#6E6E73]">
                    <span>{user.company_name || "Harbourline Client"} · HK Creator Strategy</span>
                    <span>{new Date().toLocaleDateString("en-HK", { year: "numeric", month: "long", day: "numeric" })}</span>
                  </div>
                  <h1 className="mt-4 font-editorial text-4xl sm:text-5xl tracking-tight text-[#141413]">
                    {report.query.keyword}
                  </h1>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#52525B]">
                    {pick(
                      `Prepared for ${user.company_name || "Brand Team"} · Sector: ${report.query.sector} · Objective: ${report.query.goal} · Budget Cap: ${formatHkd(report.query.budget_hkd)}. Deterministic ROI modeling with strict Track A / Track B commercial separation.`,
                      `專為 ${user.company_name || "品牌團隊"} 擬定 · 行業：${report.query.sector_label_zh ?? report.query.sector} · 目標：${report.query.goal} · 預算上限：${formatHkd(report.query.budget_hkd)}。採用純確定性財務模型與嚴格 Track A / Track B 商業核實隔離。`
                    )}
                  </p>
                </div>

                {/* Executive KPI Strip */}
                <div className="grid grid-cols-2 divide-x divide-y divide-[#E7E5E0] border-b border-[#E7E5E0] sm:grid-cols-4 sm:divide-y-0">
                  {[
                    {
                      label: pick("Planned Allocation", "建議總投放"),
                      val: formatHkd(totalSpend),
                      cls: "text-[#141413]",
                      sub: `${pickedNames.length} ${pick("selected creators", "位精選創作者")}`,
                      subCls: "text-[#6E6E73]",
                    },
                    {
                      label: pick("Projected Reach", "預計總觀看"),
                      val: formatNumber(activeSim?.estimated_impressions ?? report.executive_summary.expected_impressions),
                      cls: "text-[#141413]",
                      sub: `~${(activeBase?.expected_conversions ?? 0).toFixed(1)} ${pick("projected orders", "宗預計訂單")}`,
                      subCls: "text-[#6E6E73]",
                    },
                    {
                      label: pick("Attributed Revenue", "預計歸因營業額"),
                      val: formatHkd(activeBase?.attributed_revenue_hkd),
                      cls: "text-blue-700",
                      sub: activeBase?.roas != null ? `${activeBase.roas}× ROAS` : "— ROAS",
                      subCls: "font-medium text-blue-600",
                    },
                    {
                      label: pick("Net Profit & Payback", "淨利潤與回本期"),
                      val: formatSignedHkd(activeBase?.net_profit_hkd),
                      cls: (activeBase?.net_profit_hkd ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600",
                      sub:
                        activeBase?.payback_days != null
                          ? pick(`Break-even in ~${activeBase.payback_days} days`, `約 ${activeBase.payback_days} 日回本`)
                          : pick("> 30 days", "超過 30 日"),
                      subCls: "text-[#6E6E73]",
                    },
                  ].map((item) => (
                    <div key={item.label} className="p-6">
                      <div className="text-[11px] uppercase tracking-wider text-[#6E6E73]">{item.label}</div>
                      <div className={`mt-1 font-mono text-2xl font-bold ${item.cls}`}>{item.val}</div>
                      <div className={`mt-1 text-xs ${item.subCls}`}>{item.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Shortlisted Creator Roster */}
                <div className="p-8 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-editorial text-2xl text-[#141413]">
                      {pick("Recommended Creator Roster", "建議合作創作者名單")}
                    </h3>
                    <span className="text-xs text-[#6E6E73]">
                      AOV HK${Math.round(activeAssumptions.aov)} · LTV {activeAssumptions.ltvMultiplier.toFixed(1)}× ·{" "}
                      {pick("Margin", "毛利")} {Math.round(activeAssumptions.margin * 100)}%
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-2xl border border-[#E7E5E0]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF9F5] text-[#6E6E73]">
                        <tr>
                          <th className="px-4 py-3 font-medium">{pick("Creator", "創作者")}</th>
                          <th className="px-4 py-3 font-medium">{pick("Deliverable", "建議內容")}</th>
                          <th className="px-4 py-3 text-right font-medium">{pick("Quote", "報價")}</th>
                          <th className="px-4 py-3 text-right font-medium">{pick("Est. Views", "預計觀看")}</th>
                          <th className="px-4 py-3 text-right font-medium">{pick("Revenue", "預計營業額")}</th>
                          <th className="px-4 py-3 text-right font-medium">{pick("Net Profit", "淨利潤")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E5E0]">
                        {(activeSim?.kol_breakdown ?? report.kol_breakdown ?? []).map((row) => (
                          <tr key={row.creator_name}>
                            <td className="px-4 py-3 font-semibold text-[#141413]">
                              {row.creator_name}
                              <div className="text-[10px] font-normal text-[#6E6E73]">
                                {row.active_media.join(" · ")} ·{" "}
                                {row.pricing_basis === "verified_track_b"
                                  ? pick("Verified Firm Quote", "已核實正式報價")
                                  : pick("Market Estimate", "市場估算")}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#52525B]">{row.recommended_format}</td>
                            <td className="px-4 py-3 text-right font-mono">{formatHkd(row.quote_hkd)}</td>
                            <td className="px-4 py-3 text-right font-mono">{formatNumber(row.expected_views)}</td>
                            <td className="px-4 py-3 text-right font-mono text-blue-700">
                              {formatHkd(row.expected_revenue_hkd)}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-semibold ${
                                row.net_profit_hkd >= 0 ? "text-emerald-600" : "text-rose-600"
                              }`}
                            >
                              {formatSignedHkd(row.net_profit_hkd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lookalike Creators Modal */}
      {lookalikeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setLookalikeOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-3xl border border-[#E7E5E0] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#141413]">
                  <Users className="h-5 w-5 text-indigo-600" />
                  {pick(`Creators Similar to ${lookalikeSeed}`, `與「${lookalikeSeed}」相似的創作者`)}
                </h3>
                <p className="text-xs text-[#6E6E73]">
                  {pick(
                    "Ranked by tier proximity, view-band similarity, platform overlap & topic match.",
                    "根據體量級數、觀看區間、跨平台重疊度及主題相關性精準排序。"
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLookalikeOpen(false)}
                className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lookalikeLoading ? (
              <div className="space-y-2.5 py-2">
                <div className="text-[11px] font-medium text-[#6E6E73]">
                  {pick("Ranking lookalike peers by view band & topic similarity…", "正按觀看區間與主題相似度配對相似創作者…")}
                </div>
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5"
                  >
                    <div className="flex-1 space-y-2">
                      <div className="flex gap-2">
                        <ShimmerBlock className="h-4 w-32 rounded-full" />
                        <ShimmerBlock className="h-4 w-16 rounded-full" />
                      </div>
                      <ShimmerBlock className="h-3 w-3/4 rounded-full" />
                    </div>
                    <ShimmerBlock className="h-8 w-20 rounded-full" />
                  </div>
                ))}
              </div>
            ) : lookalikeResults.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E7E5E0] p-8 text-center text-xs text-[#6E6E73]">
                {pick(
                  "No other creators in the current pool yet — run another discovery to expand the pool.",
                  "目前搜尋池暫無其他相似創作者，可執行更多關鍵字搜尋以擴充名單。"
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {lookalikeResults.map((peer) => {
                  const inCrm = pipelineByCreatorKey.has(peer.creator_name.trim().toLowerCase());
                  return (
                    <div
                      key={peer.creator_name}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#141413]">{peer.creator_name}</span>
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                            {peer.similarity_score}% {pick("match", "相似")}
                          </span>
                          {peer.aqs_score != null && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                              AQS {peer.aqs_score}
                            </span>
                          )}
                          <span className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] uppercase text-[#52525B]">
                            {peer.creator_tier}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#52525B]">{peer.similarity_reason}</div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#6E6E73] font-mono">
                          <span>
                            {peer.observed_views != null ? `${formatNumber(peer.observed_views)} views` : "—"}
                          </span>
                          <span>· Est. {formatHkd(peer.quote_hkd)}</span>
                          {peer.contact_emails[0] && (
                            <a
                              href={`mailto:${peer.contact_emails[0]}`}
                              className="text-blue-700 hover:underline"
                            >
                              · {peer.contact_emails[0]}
                            </a>
                          )}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={inCrm ? "secondary" : "primary"}
                        onClick={() => void handleAddCreatorToPipeline(peer)}
                        className="rounded-full"
                      >
                        {inCrm ? pick("In CRM", "已入管線") : pick("+ Pipeline", "+ 加入管線")}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <KolCompareModal
        open={pkCompareOpen}
        kols={pkCompareKols}
        assumptions={activeAssumptions}
        onRemove={(name) => setPkCompareNames((prev) => prev.filter((n) => n !== name))}
        onClose={() => setPkCompareOpen(false)}
      />

      {/* Coyote Time Floating 5-Second Undo Grace Toast */}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[110] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4">
        <AnimatePresence>
          {undoEntries.map((entry) => (
            <motion.div
              key={entry.key}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto overflow-hidden rounded-2xl border border-black/15 bg-[#141413]/95 text-white shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <span className="min-w-0 truncate font-medium text-white">{entry.label}</span>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTriggerUndo(entry.key)}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#141413] transition hover:bg-zinc-200 active:scale-[0.97] cursor-pointer"
                  >
                    <Undo2 className="h-3 w-3" />
                    {pick("Undo", "復原")}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissUndo(entry.key)}
                    aria-label={pick("Dismiss undo", "關閉復原提示")}
                    className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 5, ease: "linear" }}
                style={{ transformOrigin: "left" }}
                className="h-0.5 w-full bg-amber-400"
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
