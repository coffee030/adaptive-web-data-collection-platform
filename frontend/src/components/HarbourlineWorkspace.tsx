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
  BookmarkCheck,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderKanban,
  GitCompare,
  Info,
  Layers,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Wand2,
} from "lucide-react";
import {
  api,
  ApiError,
  type CampaignItem,
  type CatalogCategory,
  type CatalogPlatform,
  type DecisionReport,
  type KolRecommendationItem,
  type ParsedBriefResponse,
  type SavedCampaignPlan,
  type SimulatedPlanResponse,
  type UserProfile,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AnimatedNumber, CreatorProfileView, KolCompareModal } from "./CreatorProfileView";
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

type NavSection = "discover" | "budget" | "plans";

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

  const [keyword, setKeyword] = useState("深水埗點心");
  const [budgetHkd, setBudgetHkd] = useState("20000");
  const [productPriceHkd, setProductPriceHkd] = useState("180");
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
  const [showFitFilters, setShowFitFilters] = useState(true);

  const [kolSearch, setKolSearch] = useState("");
  const [kolPricingFilter, setKolPricingFilter] = useState<"all" | "verified" | "estimate">("all");
  const [kolSortBy, setKolSortBy] = useState<"views" | "quote_asc" | "roi" | "videos">("views");
  const [pkCompareNames, setPkCompareNames] = useState<string[]>([]);
  const [pkCompareOpen, setPkCompareOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [refreshingStale, setRefreshingStale] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [progressIdx, setProgressIdx] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const [report, setReport] = useState<DecisionReport | null>(null);

  const [pickedNames, setPickedNames] = useState<string[]>([]);
  const [aovInput, setAovInput] = useState<string>("280");
  const [marginPctInput, setMarginPctInput] = useState<string>("55");
  const [simulation, setSimulation] = useState<SimulatedPlanResponse | null>(null);
  const [simulating, setSimulating] = useState(false);
  const simSeqRef = useRef(0);
  const adjusterTimerRef = useRef<number | null>(null);

  const [activeKol, setActiveKol] = useState<KolRecommendationItem | null>(null);
  const [showAudit, setShowAudit] = useState(false);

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

  useEffect(() => {
    return () => {
      if (adjusterTimerRef.current !== null) {
        window.clearTimeout(adjusterTimerRef.current);
      }
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [cat, plans] = await Promise.all([
        api.getHarbourlineCatalog(),
        api.listCampaignPlans(),
      ]);
      setCategories(cat.categories);
      setPlatformsCatalog(cat.platforms);
      setSavedPlans(plans);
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
      currentReport: DecisionReport,
      currentBudget: number,
      currentPlatforms: string[],
      overrides?: { aov?: number; margin?: number }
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
        }));
      const seq = ++simSeqRef.current;
      setSimulating(true);
      try {
        const res = await api.simulatePlan({
          sector: currentReport.query.sector,
          budget_hkd: currentBudget,
          platforms: currentPlatforms,
          selected_kols: selectedKols,
          aov_override: overrides?.aov,
          margin_override: overrides?.margin,
        });
        if (seq === simSeqRef.current) {
          setSimulation(res);
        }
      } catch (err) {
        if (seq === simSeqRef.current) {
          onError(err instanceof ApiError ? err.message : pick("Simulation failed", "重新計算失敗"));
        }
      } finally {
        if (seq === simSeqRef.current) {
          setSimulating(false);
        }
      }
    },
    [onError, pick]
  );

  const currentMoneyOverrides = useCallback(() => {
    const aovVal = Number(aovInput);
    const marginVal = Number(marginPctInput);
    return {
      aov: Number.isFinite(aovVal) && aovVal >= 1 ? aovVal : undefined,
      margin:
        Number.isFinite(marginVal) && marginVal >= 5 && marginVal <= 100
          ? marginVal / 100
          : undefined,
    };
  }, [aovInput, marginPctInput]);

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
      setRunId(res.run_id);
      setReport(res.report);
      const defaultAov = res.report.assumptions?.aov_hkd ?? (priceNum || 500);
      const defaultMarginPct = res.report.assumptions?.margin_pct ?? 55;
      setAovInput(String(Math.round(defaultAov)));
      setMarginPctInput(String(Math.round(defaultMarginPct)));
      const optimalNames = res.report.full_plan.selected.map((s) => s.creator_name);
      const initialNames =
        optimalNames.length > 0
          ? optimalNames
          : res.report.kol_recommendations.slice(0, 2).map((k) => k.creator_name);
      setPickedNames(initialNames);
      setPlanNameInput(
        `${res.report.query.keyword} · ${locale === "zh-HK" ? (res.report.query.sector_label_zh ?? effectiveSector) : effectiveSector}`
      );
      await runSimulation(initialNames, res.report, budgetNum, platformsToUse, {
        aov: defaultAov,
        margin: defaultMarginPct / 100,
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
        setReport(res.report);
        const optimalNames = res.report.full_plan.selected.map((s) => s.creator_name);
        const nextNames =
          pickedNames.length > 0
            ? pickedNames
            : optimalNames.length > 0
              ? optimalNames
              : res.report.kol_recommendations.slice(0, 2).map((k) => k.creator_name);
        await runSimulation(
          nextNames,
          res.report,
          res.report.query.budget_hkd,
          res.report.query.platforms ?? selectedPlatforms,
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
    const adding = !pickedNames.includes(creatorName);
    const next = adding
      ? [...pickedNames, creatorName]
      : pickedNames.filter((n) => n !== creatorName);
    setPickedNames(next);
    toast.info(
      adding
        ? pick(`Added ${creatorName} to shortlist`, `已將 ${creatorName} 加入企劃`)
        : pick(`Removed ${creatorName}`, `已從企劃移除 ${creatorName}`)
    );
    void runSimulation(
      next,
      report,
      report.query.budget_hkd,
      report.query.platforms ?? selectedPlatforms,
      currentMoneyOverrides()
    );
  };

  const handleAutoPickOptimal = () => {
    if (!report) return;
    const optimal = report.full_plan.selected.map((s) => s.creator_name);
    setPickedNames(optimal);
    toast.success(pick("Applied optimal mix", "已套用最佳預算組合"));
    void runSimulation(
      optimal,
      report,
      report.query.budget_hkd,
      report.query.platforms ?? selectedPlatforms,
      currentMoneyOverrides()
    );
  };

  const handleApplyMoneyAdjuster = (nextAovStr: string, nextMarginStr: string) => {
    setAovInput(nextAovStr);
    setMarginPctInput(nextMarginStr);
    if (!report) return;
    if (adjusterTimerRef.current !== null) {
      window.clearTimeout(adjusterTimerRef.current);
    }
    const aovVal = Number(nextAovStr);
    const marginVal = Number(nextMarginStr);
    if (!Number.isFinite(aovVal) || aovVal < 1 || !Number.isFinite(marginVal) || marginVal < 5 || marginVal > 100) {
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
        { aov: aovVal, margin: marginVal / 100 }
      );
    }, 250);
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
      setReport(updated.report);
      const refreshedKol =
        updated.report.kol_recommendations.find((k) => k.creator_name === creatorName) ?? null;
      setActiveKol(refreshedKol);
      await runSimulation(
        pickedNames,
        updated.report,
        updated.report.query.budget_hkd,
        updated.report.query.platforms ?? selectedPlatforms,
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
          payback_days: simulation.scenarios.base.payback_days,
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

  const activeSim = simulation;
  const activeBase = activeSim?.scenarios.base ?? report?.scenarios.base ?? null;
  const paybackCurveData = activeSim?.payback_curve ?? report?.payback_curve ?? [];
  const totalSpend = activeSim?.total_spend_hkd ?? report?.executive_summary.allocated_budget_hkd ?? 0;
  const budgetCap = report?.query.budget_hkd ?? (Number(budgetHkd) || 20000);
  const utilPct = Math.min(100, activeSim?.utilization_pct ?? (budgetCap > 0 ? (totalSpend / budgetCap) * 100 : 0));
  const isOverBudget = (activeSim?.over_budget_hkd ?? 0) > 0;

  const activeAssumptions = useMemo(() => {
    const ov = currentMoneyOverrides();
    return {
      aov: ov.aov ?? report?.assumptions?.aov_hkd ?? 280,
      margin: ov.margin ?? (report?.assumptions?.margin_pct ?? 55) / 100,
      ctr: (report?.assumptions?.ctr_pct ?? 1.8) / 100,
      cvr: (report?.assumptions?.cvr_pct ?? 3.0) / 100,
    };
  }, [currentMoneyOverrides, report]);

  const filteredSortedKols = useMemo(() => {
    if (!report) return [];
    const q = kolSearch.trim().toLowerCase();
    const list = report.kol_recommendations.filter((k) => {
      if (kolPricingFilter === "verified" && k.pricing_basis !== "verified_track_b") return false;
      if (kolPricingFilter === "estimate" && k.pricing_basis !== "market_estimate") return false;
      if (q) {
        const hay = `${k.creator_name} ${k.sample_title} ${k.platform} ${k.ai_insight?.summary ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (kolSortBy === "quote_asc") return a.quote_hkd - b.quote_hkd;
      if (kolSortBy === "videos") return b.videos_found - a.videos_found;
      if (kolSortBy === "roi") {
        const roiA = (a.observed_views ?? 10000) / Math.max(1, a.quote_hkd);
        const roiB = (b.observed_views ?? 10000) / Math.max(1, b.quote_hkd);
        return roiB - roiA;
      }
      return (b.observed_views ?? 0) - (a.observed_views ?? 0);
    });
  }, [report, kolSearch, kolPricingFilter, kolSortBy]);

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
  pickedNames.forEach((name) => exportParams.append("kol", name));
  const aovNum = Number(aovInput);
  const marginNum = Number(marginPctInput);
  if (Number.isFinite(aovNum) && aovNum >= 1) exportParams.set("aov", String(aovNum));
  if (Number.isFinite(marginNum) && marginNum >= 5 && marginNum <= 100) {
    exportParams.set("margin", String(Number((marginNum / 100).toFixed(4))));
  }
  const exportQuery = exportParams.toString();

  const progressSteps = locale === "zh-HK" ? PROGRESS_STEPS_ZH : PROGRESS_STEPS_EN;
  const activeSectorDisplay =
    sector === "Custom"
      ? customSectorName.trim() || pick("Custom Industry", "自訂行業")
      : activeCategoryObj
        ? pick(activeCategoryObj.name, activeCategoryObj.label_zh)
        : sector;

  return (
    <div className="space-y-7 pb-12">
      {/* Floating Translucent Top Pill Navigation (Zero SaaS Sidebar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/85 p-1 shadow-xs backdrop-blur-xl">
          {[
            { id: "discover" as const, en: "Discover", zh: "探索創作者", icon: Compass },
            {
              id: "budget" as const,
              en: "Shortlist & ROI",
              zh: "預算與回本報告",
              icon: TrendingUp,
              badge: pickedNames.length > 0 ? String(pickedNames.length) : undefined,
            },
            {
              id: "plans" as const,
              en: "Saved Plans",
              zh: "已存企劃",
              icon: FolderKanban,
              badge: savedPlans.length > 0 ? String(savedPlans.length) : undefined,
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
          <span className="font-mono">
            job={report.provenance.linked_job_id} · records={report.provenance.total_scraped_records} ·
            videos={report.provenance.kol_videos_scraped}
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
              isSelected={pickedNames.includes(activeKol.creator_name)}
              isInCompare={pkCompareNames.includes(activeKol.creator_name)}
              compareFull={pkCompareNames.length >= 3}
              onBack={() => setActiveKol(null)}
              onToggleSelect={() => toggleKolSelection(activeKol.creator_name)}
              onToggleCompare={() => togglePkCompare(activeKol.creator_name)}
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
                          rows={2}
                          value={nlBriefText}
                          onChange={(e) => setNlBriefText(e.target.value)}
                          placeholder={pick(
                            "e.g. Budget HK$20,000 selling $180 dim sum in HK, must be YouTube & IG, prefer micro creators from last 6 months",
                            "例如：預算2萬賣$180深水埗點心，一定要香港YouTube同IG，最好近半年微網紅"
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
                          <span className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 font-mono text-[10px] text-[#6E6E73]">
                            {parsedBrief.parser_mode}
                          </span>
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
                              <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                                <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                                  <span>{pick("Budget", "廣告預算")}</span>
                                  <span>
                                    {parsedBrief.field_sources.budget_hkd === "default"
                                      ? pick("Default", "預設")
                                      : pick("Parsed", "已解析")}
                                  </span>
                                </div>
                                <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                                  {formatHkd(parsedBrief.mandatory_constraints.budget_hkd)}
                                </div>
                              </div>
                              <div className="rounded-xl bg-[#FAF9F5] p-2.5">
                                <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                                  <span>{pick("Product Price", "產品單價")}</span>
                                  <span>
                                    {parsedBrief.field_sources.product_price_hkd === "default"
                                      ? pick("Default", "預設")
                                      : pick("Parsed", "已解析")}
                                  </span>
                                </div>
                                <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                                  {formatHkd(parsedBrief.mandatory_constraints.product_price_hkd)}
                                </div>
                              </div>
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

                    {analyzing && (
                      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 sm:grid-cols-4">
                        {progressSteps.map((step, idx) => (
                          <div
                            key={step}
                            className={`text-[11px] leading-snug ${
                              idx <= progressIdx ? "font-medium text-[#141413]" : "text-[#8E8E93]"
                            }`}
                          >
                            {idx + 1}. {step}
                          </div>
                        ))}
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
                    <div className="relative md:col-span-3 space-y-1.5">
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
                          <Input
                            value={categorySearch}
                            onChange={(e) => setCategorySearch(e.target.value)}
                            placeholder={pick("Filter industries…", "搜尋行業…")}
                            className="mb-2 h-8 text-xs"
                          />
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
                                      if (c.avg_order_hkd) setProductPriceHkd(String(Math.round(c.avg_order_hkd)));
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
                        onChange={(e) => setProductPriceHkd(e.target.value)}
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

                  {analyzing && (
                    <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 sm:grid-cols-4">
                      {progressSteps.map((step, idx) => (
                        <div
                          key={step}
                          className={`text-[11px] leading-snug ${
                            idx <= progressIdx ? "font-medium text-[#141413]" : "text-[#8E8E93]"
                          }`}
                        >
                          {idx + 1}. {step}
                        </div>
                      ))}
                    </div>
                  )}
                </form>
                )}

                {analyzeError && !analyzing && (
                  <div className="editorial-card flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50/80 px-5 py-4 text-xs text-rose-800">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>{analyzeError}</span>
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
                    {[1, 2, 3].map((idx) => (
                      <div key={idx} className="editorial-card animate-pulse space-y-3 p-5">
                        <div className="flex items-center justify-between">
                          <div className="h-4 w-32 rounded-full bg-[#E7E5E0]" />
                          <div className="h-6 w-16 rounded-full bg-[#E7E5E0]" />
                        </div>
                        <div className="h-3 w-full rounded-full bg-[#FAF9F5]" />
                        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#FAF9F5] p-3">
                          <div className="h-8 rounded-lg bg-[#E7E5E0]/70" />
                          <div className="h-8 rounded-lg bg-[#E7E5E0]/70" />
                          <div className="h-8 rounded-lg bg-[#E7E5E0]/70" />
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
                <div className="space-y-6">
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
                        <AnimatedNumber value={activeSim?.estimated_impressions ?? report.executive_summary.expected_impressions} />
                      </div>
                      <div className="mt-1 text-xs text-[#6E6E73]">
                        ~{(activeBase?.expected_conversions ?? report.executive_summary.expected_conversions).toFixed(1)}{" "}
                        {pick("orders", "宗訂單")}
                      </div>
                    </div>
                    <div className="editorial-card p-5">
                      <div className="text-xs text-[#6E6E73]">{pick("Est. Revenue", "預計營業額")}</div>
                      <div className="mt-1.5 text-2xl font-semibold tracking-tight text-blue-700 tabular-nums">
                        <AnimatedNumber value={activeBase?.attributed_revenue_hkd ?? report.executive_summary.expected_revenue_hkd ?? 0} prefix="HK$" />
                      </div>
                      <div className="mt-1 text-xs text-blue-600 font-medium">
                        {activeBase?.roas ?? report.executive_summary.expected_roas ?? "—"}× ROAS
                      </div>
                    </div>
                    <div className="editorial-card p-5">
                      <div className="text-xs text-[#6E6E73]">{pick("Net Profit & Payback", "淨利潤與回本期")}</div>
                      <div
                        className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${
                          (activeBase?.net_profit_hkd ?? report.executive_summary.net_profit_hkd ?? 0) >= 0
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {formatSignedHkd(activeBase?.net_profit_hkd ?? report.executive_summary.net_profit_hkd)}
                      </div>
                      <div className="mt-1 text-xs text-[#6E6E73]">
                        {activeBase?.payback_days
                          ? pick(`~${activeBase.payback_days}d payback`, `約 ${activeBase.payback_days} 日回本`)
                          : pick("> 30d payback", "超過 30 日回本")}
                      </div>
                    </div>
                  </div>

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
                        onChange={(e) => setKolSortBy(e.target.value as "views" | "quote_asc" | "roi" | "videos")}
                        className="h-8 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs text-[#141413]"
                      >
                        <option value="views">{pick("Highest Views", "最高觀看數")}</option>
                        <option value="roi">{pick("Best Efficiency", "性價比最高")}</option>
                        <option value="quote_asc">{pick("Lowest Quote", "報價由低至高")}</option>
                        <option value="videos">{pick("Most Active", "影片數量最多")}</option>
                      </select>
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
                      const estRev = estV * activeAssumptions.ctr * activeAssumptions.cvr * activeAssumptions.aov;
                      const estNet = estRev * activeAssumptions.margin - kol.quote_hkd;
                      const mergedLinks: Record<string, string> = { ...(kol.social_links ?? {}) };
                      if (!mergedLinks.youtube) {
                        if (kol.channel_url && kol.channel_url.startsWith("http")) {
                          mergedLinks.youtube = kol.channel_url;
                        } else if (kol.platform === "YouTube" && kol.sample_url.startsWith("http")) {
                          mergedLinks.youtube = kol.sample_url;
                        }
                      }
                      const socialLinks = Object.entries(mergedLinks).filter(
                        ([, url]) => typeof url === "string" && url.startsWith("http")
                      );
                      const freshnessStatus = kol.freshness_status ?? "fresh";
                      const ageHours = kol.age_hours;
                      const ageShort =
                        ageHours == null
                          ? ""
                          : ageHours < 24
                            ? `${Math.max(0, Math.round(ageHours))}h`
                            : `${Math.round(ageHours / 24)}d`;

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
                                  {kol.ai_insight?.hk_relevance_score != null && (
                                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                      {pick("Fit", "契合")} {kol.ai_insight.hk_relevance_score}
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

                            <a
                              href={kol.sample_url}
                              target="_blank"
                              rel="noreferrer"
                              className="line-clamp-2 text-xs font-medium text-[#52525B] hover:text-[#141413]"
                            >
                              {kol.sample_title}
                            </a>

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

                            <div className="flex items-center gap-1.5">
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

      {/* VIEW 2: SHORTLIST & ROI REPORT */}
      {nav === "budget" && (
        <div className="space-y-6">
          {!report ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <p className="font-editorial text-3xl text-[#141413]">
                {pick("Run a creator discovery first", "請先於「探索創作者」執行搜尋")}
              </p>
              <Button onClick={() => setNav("discover")} className="rounded-full bg-[#141413] text-white">
                {pick("Go to Discovery", "前往探索")}
              </Button>
            </div>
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

              {/* Interactive Product Price / Margin Adjuster + Save Plan */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="editorial-card p-5 lg:col-span-6 flex flex-wrap items-end gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Product Price / AOV (HK$)", "產品平均客單價 (HK$)")}
                    </label>
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      value={aovInput}
                      onChange={(e) => handleApplyMoneyAdjuster(e.target.value, marginPctInput)}
                      className="h-9 w-36 rounded-xl font-mono text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Gross Margin (%)", "毛利率 (%)")}
                    </label>
                    <Input
                      type="number"
                      min={5}
                      max={100}
                      step={1}
                      value={marginPctInput}
                      onChange={(e) => handleApplyMoneyAdjuster(aovInput, e.target.value)}
                      className="h-9 w-28 rounded-xl font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="editorial-card p-5 lg:col-span-6 flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[180px] space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Save Plan to Workspace", "儲存此預算企劃")}
                    </label>
                    <Input
                      value={planNameInput}
                      onChange={(e) => setPlanNameInput(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <Button
                    disabled={savingPlan || pickedNames.length === 0}
                    onClick={() => void handleSavePlan()}
                    className="h-9 rounded-full bg-[#141413] px-5 text-xs text-white"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    {savingPlan ? pick("Saving…", "儲存中…") : pick("Save Plan", "儲存企劃")}
                  </Button>
                </div>
              </div>

              {/* 30-Day Payback Curve + Scenario Matrix */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="editorial-card p-5 lg:col-span-7">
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

                <div className="editorial-card p-5 lg:col-span-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#141413]">
                    {pick("Scenario Sensitivity", "三種情景投資回報預估")}
                  </h3>
                  {(["conservative", "base", "optimistic"] as const).map((tier) => {
                    const sc = activeSim?.scenarios[tier] ?? report.scenarios[tier];
                    return (
                      <div
                        key={tier}
                        className="flex items-center justify-between rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#141413]">
                            {tier === "conservative"
                              ? pick("Conservative Floor", "保守底線")
                              : tier === "base"
                                ? pick("Base Forecast", "基準預測")
                                : pick("Optimistic Upside", "樂觀潛力")}
                          </div>
                          <div className="text-[11px] text-[#6E6E73]">
                            {sc.expected_conversions.toFixed(1)} {pick("orders", "訂單")} · {sc.roas ?? "—"}× ROAS
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-semibold text-[#141413]">
                            {formatHkd(sc.attributed_revenue_hkd)}
                          </div>
                          <div
                            className={`text-[11px] ${
                              (sc.net_profit_hkd ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {formatSignedHkd(sc.net_profit_hkd)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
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

          {comparedPlans.length === 2 && (
            <div className="editorial-card grid gap-4 p-5 sm:grid-cols-2">
              {comparedPlans.map((p) => (
                <div key={p.id} className="rounded-2xl bg-[#FAF9F5] p-4 text-xs space-y-1">
                  <div className="font-semibold text-sm text-[#141413]">{p.name}</div>
                  <div className="text-[#6E6E73]">
                    {pick("Budget", "預算")}: {formatHkd(p.budget_hkd)} · ROAS{" "}
                    {p.predicted_summary.expected_roas ?? "—"}×
                  </div>
                </div>
              ))}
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

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                      <div className="rounded-2xl bg-[#FAF9F5] p-3">
                        <div className="text-[#6E6E73]">{pick("Planned Spend", "預計投放")}</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                          {formatHkd(plan.predicted_summary.total_spend_hkd ?? plan.budget_hkd)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#FAF9F5] p-3">
                        <div className="text-[#6E6E73]">{pick("Predicted ROAS", "預測 ROAS")}</div>
                        <div className="mt-0.5 font-mono font-semibold text-emerald-600">
                          {plan.predicted_summary.expected_roas ?? "—"}×
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#FAF9F5] p-3">
                        <div className="text-[#6E6E73]">{pick("Actual Revenue", "實際營業額")}</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                          {formatHkd(plan.actual_revenue_hkd)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#FAF9F5] p-3">
                        <div className="text-[#6E6E73]">{pick("Actual Clicks / Conv.", "實際點擊 / 轉化")}</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                          {formatNumber(plan.actual_clicks)} / {formatNumber(plan.actual_conversions)}
                        </div>
                      </div>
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
                            <Input
                              type="number"
                              placeholder={pick("Actual Spend (HK$)", "實際花費 (HK$)")}
                              value={actualSpend}
                              onChange={(e) => setActualSpend(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder={pick("Actual Clicks", "實際點擊數")}
                              value={actualClicks}
                              onChange={(e) => setActualClicks(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder={pick("Actual Orders", "實際轉化訂單")}
                              value={actualConversions}
                              onChange={(e) => setActualConversions(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder={pick("Actual Revenue (HK$)", "實際營業額 (HK$)")}
                              value={actualRevenue}
                              onChange={(e) => setActualRevenue(e.target.value)}
                              required
                            />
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

      <KolCompareModal
        open={pkCompareOpen}
        kols={pkCompareKols}
        assumptions={activeAssumptions}
        onRemove={(name) => setPkCompareNames((prev) => prev.filter((n) => n !== name))}
        onClose={() => setPkCompareOpen(false)}
      />
    </div>
  );
}
