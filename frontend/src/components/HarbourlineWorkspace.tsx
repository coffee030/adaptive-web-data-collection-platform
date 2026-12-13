import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  FolderKanban,
  GitCompare,
  Kanban,
  Presentation,
  TrendingUp,
} from "lucide-react";
import {
  api,
  ApiError,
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
  type CreatorPipelineItem,
  type LookalikeCreator,
  type OutreachLanguage,
  type PipelineStage,
  type SimulatedPlanResponseV6,
} from "../lib/harbourlineV6Api";
import {
  harbourlineV8Api,
  type DecisionReportV8,
  type KolRecommendationV8,
  type MarketWatchlistItem,
} from "../lib/harbourlineV8Api";
import { useI18n } from "../lib/i18n";
import { CreatorProfileView, KolCompareModal } from "./CreatorProfileView";
import { useToast } from "./ToastProvider";
import { BudgetLabTab } from "./harbourline/BudgetLabTab";
import { CrmPipelineTab } from "./harbourline/CrmPipelineTab";
import { DiscoverTab } from "./harbourline/DiscoverTab";
import { ExecutiveDeckTab } from "./harbourline/ExecutiveDeckTab";
import {
  type ActiveAssumptions,
  type ActiveDiagnostics,
  type AddPipelineKolInput,
  type AnalyzeOverrides,
  computeRecommendedMix,
  creatorMatchesPlatform,
  type CsvImportResult,
  formatHkd,
  type KolBudgetFilter,
  type KolPricingFilter,
  type KolSignalFilter,
  type KolSortOption,
  type KolTierFilter,
  type NavSection,
  PROGRESS_STEPS_EN,
  type RecencyWindow,
  type SensitivityPatch,
  type UndoToastEntry,
} from "./harbourline/harbourlineHelpers";
import { CoyoteUndoToast, LookalikeModal } from "./harbourline/LookalikeModal";
import { SavedPlansTab } from "./harbourline/SavedPlansTab";

interface Props {
  user: UserProfile;
  onError: (msg: string | null) => void;
}

/** Harbourline Studio orchestrator: guided 3-step workflow, balanced recommendations, instant filtering, and tab dispatch. */
export function HarbourlineWorkspace({ user, onError }: Props) {
  const { locale, pick } = useI18n();
  const toast = useToast();
  const pickRef = useRef(pick);
  pickRef.current = pick;

  const [nav, setNav] = useState<NavSection>("discover");
  const [composerMode, setComposerMode] = useState<"nl" | "studio">("nl");
  const [editingBrief, setEditingBrief] = useState(false);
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

  const [keyword, setKeyword] = useState("深水埗點心");
  const [budgetHkd, setBudgetHkd] = useState("20000");
  const [productPriceHkd, setProductPriceHkd] = useState("180");
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);
  const [goal, setGoal] = useState("conversions");
  const [targetAudience, setTargetAudience] = useState("HK Young Professionals 22–38");
  const [contentFormat, setContentFormat] = useState("YouTube Deep Review + Short Clips");
  const [creatorTier, setCreatorTier] = useState("any");
  const [recencyWindow, setRecencyWindow] = useState<RecencyWindow>("12m");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "YouTube",
    "Instagram",
    "HK Media",
  ]);
  const [showFitFilters, setShowFitFilters] = useState(false);

  const [kolSearch, setKolSearch] = useState("");
  const [kolPlatformFilter, setKolPlatformFilter] = useState<string>("all");
  const [kolBudgetFilter, setKolBudgetFilter] = useState<KolBudgetFilter>("all");
  const [kolTierFilter, setKolTierFilter] = useState<KolTierFilter>("all");
  const [kolSignals, setKolSignals] = useState<KolSignalFilter[]>([]);
  const [kolPricingFilter, setKolPricingFilter] = useState<KolPricingFilter>("all");
  const [kolSortBy, setKolSortBy] = useState<KolSortOption>("best_fit");

  const [cardOutreachLang, setCardOutreachLang] = useState<OutreachLanguage>(
    locale === "zh-HK" ? "yue" : "en"
  );
  const [copiedCreatorName, setCopiedCreatorName] = useState<string | null>(null);
  const [copiedNegotiateCreator, setCopiedNegotiateCreator] = useState<string | null>(null);
  const [pkCompareNames, setPkCompareNames] = useState<string[]>([]);
  const [pkCompareOpen, setPkCompareOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [refreshingStale, setRefreshingStale] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [progressIdx, setProgressIdx] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const [report, setReport] = useState<DecisionReportV8 | null>(null);
  const [watchlists, setWatchlists] = useState<MarketWatchlistItem[]>([]);
  const [togglingWatchlist, setTogglingWatchlist] = useState(false);

  const [pickedNames, setPickedNames] = useState<string[]>([]);
  const pickedNamesRef = useRef(pickedNames);
  pickedNamesRef.current = pickedNames;
  const analyzeSeqRef = useRef(0);
  const lookalikeSeqRef = useRef(0);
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
  const [csvImportResult, setCsvImportResult] = useState<CsvImportResult | null>(null);

  const [activeKol, setActiveKol] = useState<KolRecommendationV8 | null>(null);
  const [showTrackBRateCard, setShowTrackBRateCard] = useState(false);
  const [undoEntries, setUndoEntries] = useState<UndoToastEntry[]>([]);
  const pendingUndoRef = useRef<
    Map<string, { timer: number; onCommit: () => void | Promise<void>; onUndo: () => void }>
  >(new Map());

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

  // Outreach Tracker & Lookalike state
  const [pipelineItems, setPipelineItems] = useState<CreatorPipelineItem[]>([]);
  const [pipelineSavingId, setPipelineSavingId] = useState<string | null>(null);
  const [syncingShortlist, setSyncingShortlist] = useState(false);
  const [editingPipelineId, setEditingPipelineId] = useState<string | null>(null);
  const [editAgreedHkd, setEditAgreedHkd] = useState("");
  const [editPipelineNotes, setEditPipelineNotes] = useState("");
  const [lookalikeOpen, setLookalikeOpen] = useState(false);
  const [lookalikeSeed, setLookalikeSeed] = useState<string>("");
  const [lookalikeLoading, setLookalikeLoading] = useState(false);
  const [lookalikeResults, setLookalikeResults] = useState<LookalikeCreator[]>([]);
  const [showStickyPickBar, setShowStickyPickBar] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowStickyPickBar(window.scrollY > 260);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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

  const scheduleCoyoteUndo = useCallback((entry: UndoToastEntry) => {
    const existing = pendingUndoRef.current.get(entry.key);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const timer = window.setTimeout(() => {
      pendingUndoRef.current.delete(entry.key);
      setUndoEntries((prev) => prev.filter((u) => u.key !== entry.key));
      void entry.onCommit();
    }, 5000);
    pendingUndoRef.current.set(entry.key, {
      timer,
      onCommit: entry.onCommit,
      onUndo: entry.onUndo,
    });
    setUndoEntries((prev) => [...prev.filter((u) => u.key !== entry.key), entry]);
  }, []);

  const handleTriggerUndo = useCallback((key: string) => {
    const pending = pendingUndoRef.current.get(key);
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingUndoRef.current.delete(key);
    }
    setUndoEntries((prev) => prev.filter((u) => u.key !== key));
    pending?.onUndo();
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

  const loadInitialData = useCallback(async () => {
    try {
      const [cat, plans, evidence, pipeline, wl] = await Promise.all([
        api.getHarbourlineCatalog(),
        api.listCampaignPlans(),
        api.listCommercialEvidence(),
        harbourlineV6Api.listPipeline().catch(() => [] as CreatorPipelineItem[]),
        harbourlineV8Api.listWatchlists().catch(() => [] as MarketWatchlistItem[]),
      ]);
      setCategories(cat.categories);
      setPlatformsCatalog(cat.platforms);
      setSavedPlans(plans);
      setTrackBEvidence(evidence);
      setPipelineItems(pipeline);
      setWatchlists(wl);
    } catch (err) {
      onError(
        err instanceof ApiError
          ? err.message
          : pickRef.current("Failed to load catalog", "無法載入平台資料")
      );
    }
  }, [onError]);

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

  const runSimulation = useCallback(
    async (
      names: string[],
      currentReport: DecisionReportV8,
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
            pickedNamesRef.current = rollbackNames;
            setPickedNames(rollbackNames);
          }
          const msg =
            err instanceof ApiError
              ? err.message
              : pickRef.current("Simulation failed", "重新計算失敗");
          onError(msg);
          toast.error(msg);
        }
      } finally {
        if (seq === simSeqRef.current) {
          setSimulating(false);
        }
      }
    },
    [onError, toast]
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

  const clearAllDiscoverFilters = useCallback(() => {
    setKolSearch("");
    setKolPlatformFilter("all");
    setKolBudgetFilter("all");
    setKolTierFilter("all");
    setKolSignals([]);
    setKolPricingFilter("all");
  }, []);

  const executeAnalyze = async (overrides?: AnalyzeOverrides, forceRefresh = false) => {
    const kw = (overrides?.keyword ?? keyword).trim();
    if (!kw) return;
    const seq = ++analyzeSeqRef.current;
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
      if (seq !== analyzeSeqRef.current) return;
      const v8Report = res.report as DecisionReportV8;
      setRunId(res.run_id);
      setReport(v8Report);
      setEditingBrief(false);
      clearAllDiscoverFilters();

      const defaultAov = v8Report.assumptions?.aov_hkd ?? (priceNum || 500);
      const defaultMarginPct = v8Report.assumptions?.margin_pct ?? 55;
      const defaultCtrPct = v8Report.assumptions?.ctr_pct ?? 1.8;
      const defaultCvrPct = v8Report.assumptions?.cvr_pct ?? 3.0;
      setAovInput(String(Math.round(defaultAov)));
      setMarginPctInput(String(Math.round(defaultMarginPct)));
      setCtrPctInput(defaultCtrPct.toFixed(1));
      setCvrPctInput(defaultCvrPct.toFixed(1));
      setLtvMultiplierInput("1.0");

      const reportAssumptions: ActiveAssumptions = {
        aov: defaultAov,
        margin: defaultMarginPct / 100,
        ctr: defaultCtrPct / 100,
        cvr: defaultCvrPct / 100,
        ltvMultiplier: 1.0,
      };
      const recMix = computeRecommendedMix(
        v8Report.kol_recommendations,
        budgetNum,
        reportAssumptions,
        3
      );
      const optimalSelected = v8Report.full_plan.selected;
      const optimalNames = optimalSelected.map((s) => s.creator_name);
      const hasTrackBSelected = optimalSelected.some((s) =>
        v8Report.kol_recommendations.some(
          (k) => k.creator_name === s.creator_name && k.pricing_basis === "verified_track_b"
        )
      );
      const optimalSpend = optimalSelected.reduce((sum, s) => sum + s.quote_hkd, 0);
      const optimalTopShare =
        optimalSpend > 0 && optimalSelected.length > 0
          ? Math.max(...optimalSelected.map((s) => s.quote_hkd)) / optimalSpend
          : 1;

      const withinBudgetFallback = v8Report.kol_recommendations
        .filter((k) => k.quote_hkd <= budgetNum)
        .slice(0, 2)
        .map((k) => k.creator_name);

      const initialNames =
        hasTrackBSelected && optimalNames.length > 0
          ? optimalNames
          : recMix && recMix.items.length >= 2 && (optimalTopShare > 0.48 || optimalNames.length < 2)
            ? recMix.items.map((item) => item.kol.creator_name)
            : optimalNames.length > 0
              ? optimalNames
              : recMix && recMix.items.length > 0
                ? recMix.items.map((item) => item.kol.creator_name)
                : withinBudgetFallback.length > 0
                  ? withinBudgetFallback
                  : v8Report.kol_recommendations.slice(0, 1).map((k) => k.creator_name);

      pickedNamesRef.current = initialNames;
      setPickedNames(initialNames);
      setPlanNameInput(
        `${v8Report.query.keyword} · ${locale === "zh-HK" ? (v8Report.query.sector_label_zh ?? effectiveSector) : effectiveSector}`
      );
      await runSimulation(initialNames, v8Report, budgetNum, platformsToUse, {
        aov: defaultAov,
        margin: defaultMarginPct / 100,
        ctr: defaultCtrPct / 100,
        cvr: defaultCvrPct / 100,
        ltv: 1.0,
      });
      if (seq !== analyzeSeqRef.current) return;
      toast.success(
        pickRef.current(
          `Found ${res.report.kol_recommendations.length} creators`,
          `已完成搜尋：搵到 ${res.report.kol_recommendations.length} 位創作者`
        )
      );
    } catch (err) {
      if (seq !== analyzeSeqRef.current) return;
      const msg =
        err instanceof ApiError
          ? err.message
          : pickRef.current("Discovery failed", "搜尋分析失敗");
      setAnalyzeError(msg);
      onError(msg);
      toast.error(msg);
    } finally {
      if (seq === analyzeSeqRef.current) {
        setAnalyzing(false);
      }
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
        pick("Brief preview ready — review conditions below", "已拆解簡報，請核對以下條件")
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
    const seq = ++analyzeSeqRef.current;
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
      if (seq !== analyzeSeqRef.current) return;
      if (res.refreshed && res.report) {
        if (res.run_id) setRunId(res.run_id);
        const refreshedReport = res.report as DecisionReportV8;
        setReport(refreshedReport);
        const validCreatorSet = new Set(
          refreshedReport.kol_recommendations.map((k) => k.creator_name)
        );
        const keptNames = pickedNamesRef.current.filter((n) => validCreatorSet.has(n));
        const optimalNames = refreshedReport.full_plan.selected.map((s) => s.creator_name);
        const nextNames =
          keptNames.length > 0
            ? keptNames
            : optimalNames.length > 0
              ? optimalNames
              : refreshedReport.kol_recommendations.slice(0, 2).map((k) => k.creator_name);
        pickedNamesRef.current = nextNames;
        setPickedNames(nextNames);
        await runSimulation(
          nextNames,
          refreshedReport,
          refreshedReport.query.budget_hkd,
          refreshedReport.query.platforms ?? selectedPlatforms,
          currentMoneyOverrides()
        );
        if (seq !== analyzeSeqRef.current) return;
        toast.success(
          pickRef.current(
            `Refreshed ${res.stale_count} creator(s) with ${res.refreshed_count} live records`,
            `已重新擷取 ${res.stale_count} 位創作者（更新 ${res.refreshed_count} 條最新記錄）`
          )
        );
      } else {
        toast.info(
          pickRef.current(
            `All ${res.fresh_count + res.aging_count} creators are within 7 days (${res.fresh_count} updated today).`,
            `所有創作者數據均在 7 日內（${res.fresh_count} 位為 24 小時內最新），暫無過時記錄。`
          )
        );
      }
    } catch (err) {
      if (seq !== analyzeSeqRef.current) return;
      const msg =
        err instanceof ApiError
          ? err.message
          : pickRef.current("Refresh failed", "更新較舊數據失敗");
      setAnalyzeError(msg);
      toast.error(msg);
    } finally {
      if (seq === analyzeSeqRef.current) {
        setRefreshingStale(false);
      }
    }
  };

  const toggleKolSelection = (creatorName: string) => {
    if (!report) return;
    const prevNames = pickedNamesRef.current;
    const adding = !prevNames.includes(creatorName);
    const next = adding
      ? [...prevNames, creatorName]
      : prevNames.filter((n) => n !== creatorName);
    pickedNamesRef.current = next;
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
      toast.info(pick(`Picked ${creatorName}`, `已挑選 ${creatorName}`));
    } else {
      scheduleCoyoteUndo({
        key: `shortlist:${creatorName}`,
        label: pick(`Removed ${creatorName} from picks`, `已從名單移除 ${creatorName}`),
        onUndo: () => {
          const curr = pickedNamesRef.current;
          const restored = curr.includes(creatorName) ? curr : [...curr, creatorName];
          pickedNamesRef.current = restored;
          setPickedNames(restored);
          void runSimulation(
            restored,
            targetReport,
            targetBudget,
            targetPlatforms,
            currentMoneyOverrides(),
            curr
          );
          toast.success(pickRef.current(`Restored ${creatorName}`, `已復原 ${creatorName}`));
        },
        onCommit: () => {},
      });
    }
  };

  const applyCreatorMixWithUndo = (nextNames: string[], labelEn: string, labelZh: string) => {
    if (!report || nextNames.length === 0) return;
    const prevNames = pickedNamesRef.current;
    const sameSet =
      prevNames.length === nextNames.length &&
      prevNames.every((n) => nextNames.includes(n));
    if (sameSet) {
      toast.info(pick("Already using this creator mix", "目前已選用此創作者組合"));
      return;
    }

    const targetReport = report;
    const targetBudget = report.query.budget_hkd;
    const targetPlatforms = report.query.platforms ?? selectedPlatforms;

    pickedNamesRef.current = nextNames;
    setPickedNames(nextNames);
    void runSimulation(
      nextNames,
      targetReport,
      targetBudget,
      targetPlatforms,
      currentMoneyOverrides(),
      prevNames
    );

    if (prevNames.length > 0) {
      scheduleCoyoteUndo({
        key: "mix:replace",
        label: pick(
          `Replaced ${prevNames.length} pick(s) with ${nextNames.length} balanced creators`,
          `已將原選 ${prevNames.length} 位換成 ${nextNames.length} 位均衡組合`
        ),
        onUndo: () => {
          pickedNamesRef.current = prevNames;
          setPickedNames(prevNames);
          void runSimulation(
            prevNames,
            targetReport,
            targetBudget,
            targetPlatforms,
            currentMoneyOverrides(),
            nextNames
          );
          toast.success(pick("Restored your previous picks", "已復原你原本挑選的名單"));
        },
        onCommit: () => {},
      });
    } else {
      toast.success(pick(labelEn, labelZh));
    }
  };

  const activeSim = simulation;
  const activeBase = activeSim ? activeSim.scenarios.base : report?.scenarios.base ?? null;
  const paybackCurveData = activeSim ? activeSim.payback_curve : report?.payback_curve ?? [];
  const totalSpend = activeSim ? activeSim.total_spend_hkd : report?.executive_summary.allocated_budget_hkd ?? 0;
  const budgetCap = report?.query.budget_hkd ?? (Number(budgetHkd) || 20000);
  const utilPct = budgetCap > 0 ? Math.round((totalSpend / budgetCap) * 100) : 0;
  const isOverBudget = (activeSim?.over_budget_hkd ?? 0) > 0;

  const activeAssumptions: ActiveAssumptions = useMemo(() => {
    const ov = currentMoneyOverrides();
    return {
      aov: ov.aov ?? report?.assumptions?.aov_hkd ?? 280,
      margin: ov.margin ?? (report?.assumptions?.margin_pct ?? 55) / 100,
      ctr: ov.ctr ?? (report?.assumptions?.ctr_pct ?? 1.8) / 100,
      cvr: ov.cvr ?? (report?.assumptions?.cvr_pct ?? 3.0) / 100,
      ltvMultiplier: ov.ltv ?? report?.assumptions?.ltv_multiplier ?? 1.0,
    };
  }, [currentMoneyOverrides, report]);

  const recommendedMix = useMemo(
    () =>
      computeRecommendedMix(
        report?.kol_recommendations ?? [],
        budgetCap,
        activeAssumptions,
        3
      ),
    [report, budgetCap, activeAssumptions]
  );

  const handleSelectRecommendedMix = (names: string[]) => {
    applyCreatorMixWithUndo(
      names,
      `Selected ${names.length} recommended creators`,
      `已選用 ${names.length} 位推薦創作者`
    );
  };

  const handleCompareTopRecommended = (names: string[]) => {
    const top3 = names.slice(0, 3);
    if (top3.length === 0) return;
    setPkCompareNames(top3);
    setPkCompareOpen(true);
  };

  const handleAutoPickOptimal = () => {
    if (!report) return;
    const optimalSelected = report.full_plan.selected;
    const hasTrackB = optimalSelected.some((s) =>
      report.kol_recommendations.some(
        (k) => k.creator_name === s.creator_name && k.pricing_basis === "verified_track_b"
      )
    );
    if (hasTrackB && optimalSelected.length > 0) {
      applyCreatorMixWithUndo(
        optimalSelected.map((s) => s.creator_name),
        "Applied verified partner quote mix",
        "已套用核實報價最佳組合"
      );
      return;
    }
    if (recommendedMix && recommendedMix.items.length > 0) {
      applyCreatorMixWithUndo(
        recommendedMix.items.map((item) => item.kol.creator_name),
        "Applied balanced creator mix",
        "已套用均衡推薦組合"
      );
      return;
    }
    const fallback = report.kol_recommendations
      .filter((k) => k.quote_hkd <= report.query.budget_hkd)
      .slice(0, 3)
      .map((k) => k.creator_name);
    if (fallback.length > 0) {
      applyCreatorMixWithUndo(fallback, "Applied under-budget mix", "已套用預算內組合");
    }
  };

  const handlePickUnderBudgetMix = () => {
    if (!report) return;
    const balanced4 = computeRecommendedMix(
      report.kol_recommendations,
      report.query.budget_hkd,
      activeAssumptions,
      4
    );
    if (!balanced4 || balanced4.items.length === 0) {
      toast.info(
        pick(
          "No creators fit under this budget cap at current rates — try importing Verified Partner Quotes.",
          "目前估算報價均高於預算上限，建議匯入正式合作報價單。"
        )
      );
      return;
    }
    const chosen = balanced4.items.map((i) => i.kol.creator_name);
    applyCreatorMixWithUndo(
      chosen,
      `Selected ${chosen.length} balanced creators (${formatHkd(balanced4.totalFeeHkd)})`,
      `已選入 ${chosen.length} 位均衡預算內創作者（${formatHkd(balanced4.totalFeeHkd)}）`
    );
  };

  const handleApplySensitivity = (patch: SensitivityPatch) => {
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
    const targetPlatforms = targetReport.query.platforms ?? selectedPlatforms;
    adjusterTimerRef.current = window.setTimeout(() => {
      void runSimulation(
        pickedNamesRef.current,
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

  const handleCopyCardOutreach = async (kol: KolRecommendationV8) => {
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
        productPriceHkd:
          report.query.product_price_hkd ?? (Number(aovInput) > 0 ? Number(aovInput) : null),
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

  const handleCopyNegotiationScript = async (kol: KolRecommendationV8) => {
    const script = kol.intel?.negotiation_script;
    if (!script) {
      toast.info(pick("No rate benchmark available for this creator", "暫無該創作者的市價對比數據"));
      return;
    }
    const text = cardOutreachLang === "yue" ? script.zh : script.en;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedNegotiateCreator(kol.creator_name);
      window.setTimeout(() => {
        setCopiedNegotiateCreator((prev) => (prev === kol.creator_name ? null : prev));
      }, 1800);
      toast.success(
        pick(
          `Copied fair-rate negotiation script for ${kol.creator_name}`,
          `已複製 ${kol.creator_name} 嘅市價議價話術`
        )
      );
    } else {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
    }
  };

  const activeWatchlist = useMemo(() => {
    const kw = (report?.query.keyword ?? keyword).trim().toLowerCase();
    const sec = (report?.query.sector ?? sector).trim().toLowerCase();
    if (!kw) return null;
    return (
      watchlists.find(
        (w) =>
          w.is_enabled &&
          w.keyword.trim().toLowerCase() === kw &&
          w.sector.trim().toLowerCase() === sec
      ) ?? null
    );
  }, [watchlists, report, keyword, sector]);

  const handleToggleWatchMarket = async () => {
    const targetKw = (report?.query.keyword ?? keyword).trim();
    const targetSec = (report?.query.sector ?? sector).trim() || "Dining";
    if (!targetKw || togglingWatchlist) return;
    setTogglingWatchlist(true);
    try {
      if (activeWatchlist) {
        await harbourlineV8Api.deleteWatchlist(activeWatchlist.id);
        setWatchlists((prev) => prev.filter((w) => w.id !== activeWatchlist.id));
        toast.info(
          pick(
            `Stopped watching "${targetKw}"`,
            `已取消追蹤市場關鍵字「${targetKw}」`
          )
        );
      } else {
        const created = await harbourlineV8Api.createWatchlist({
          keyword: targetKw,
          sector: targetSec,
          interval_minutes: 1440,
        });
        setWatchlists((prev) => [created, ...prev]);
        toast.success(
          pick(
            `Watching "${targetKw}" (daily alert enabled)`,
            `已開啟每日追蹤「${targetKw}」市場異動`
          )
        );
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Watchlist update failed", "市場追蹤設定失敗"));
    } finally {
      setTogglingWatchlist(false);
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
          `Locked ${res.imported_count} Verified Partner Quote(s)`,
          `已鎖定匯入 ${res.imported_count} 筆已核實合作報價`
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
      toast.info(pick("Partner quote withdrawn", "已撤回該核實報價"));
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

  const toggleKolSignal = (sig: KolSignalFilter) => {
    setKolSignals((prev) =>
      prev.includes(sig) ? prev.filter((s) => s !== sig) : [...prev, sig]
    );
  };

  const handleUpgradeQuoteForCreator = async (
    creatorName: string,
    val: number
  ): Promise<boolean> => {
    if (!runId || !val || val < 500) return false;
    try {
      const updated = await api.upgradeKolQuote(runId, creatorName, val);
      const updatedReport = updated.report as DecisionReportV8;
      setReport(updatedReport);
      const refreshedKol =
        updatedReport.kol_recommendations.find((k) => k.creator_name === creatorName) ?? null;
      setActiveKol(refreshedKol);
      const evidence = await api.listCommercialEvidence();
      setTrackBEvidence(evidence);
      await runSimulation(
        pickedNamesRef.current,
        updatedReport,
        updatedReport.query.budget_hkd,
        updatedReport.query.platforms ?? selectedPlatforms,
        currentMoneyOverrides()
      );
      return true;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Quote update failed", "更新報價失敗");
      onError(msg);
      toast.error(msg);
      return false;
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

  const handleAddCreatorToPipeline = async (kol: AddPipelineKolInput) => {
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
          `Saved ${kol.creator_name} to Outreach Tracker (${created.promo_code})`,
          `已將 ${kol.creator_name} 加入邀約追蹤（優惠碼 ${created.promo_code}）`
        )
      );
    } catch (err) {
      if (!existing) {
        setPipelineItems((prev) => prev.filter((p) => p.id !== tempId));
      }
      toast.error(err instanceof ApiError ? err.message : pick("Failed to save to outreach", "加入追蹤失敗"));
    }
  };

  const unsyncedShortlistKols = useMemo(() => {
    if (!report) return [];
    const pickedSet = new Set(pickedNames);
    return report.kol_recommendations.filter(
      (k) =>
        pickedSet.has(k.creator_name) &&
        !pipelineByCreatorKey.has(k.creator_name.trim().toLowerCase())
    );
  }, [report, pickedNames, pipelineByCreatorKey]);

  const handleSyncShortlistToPipeline = async () => {
    if (unsyncedShortlistKols.length === 0 || syncingShortlist) return;
    setSyncingShortlist(true);
    let added = 0;
    try {
      for (const kol of unsyncedShortlistKols) {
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
          ...prev.filter((p) => p.id !== created.id),
        ]);
        added += 1;
      }
      toast.success(
        pick(
          `Synced ${added} creator(s) to Outreach Tracker`,
          `已同步 ${added} 位已選創作者至邀約追蹤`
        )
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Sync failed", "同步失敗"));
    } finally {
      setSyncingShortlist(false);
    }
  };

  const handleAdvancePipelineStage = async (item: CreatorPipelineItem, nextStage: PipelineStage) => {
    if (item.id.startsWith("temp-")) return;
    const previousStage = item.stage;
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
    if (itemId.startsWith("temp-")) return;
    setPipelineSavingId(itemId);
    try {
      const trimmedAgreed = editAgreedHkd.trim();
      const agreedNum = trimmedAgreed ? Number(trimmedAgreed) : null;
      const agreedPayload =
        agreedNum !== null && Number.isFinite(agreedNum) && agreedNum >= 0
          ? Math.round(agreedNum)
          : null;
      const notesPayload = editPipelineNotes.trim() || null;
      const updated = await harbourlineV6Api.updatePipelineItem(itemId, {
        agreed_hkd: agreedPayload,
        notes: notesPayload,
      });
      setPipelineItems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingPipelineId(null);
      toast.success(pick("Outreach card updated", "已更新跟進資料"));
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
        `Removed ${targetItem.creator_name} from Outreach Tracker`,
        `已從邀約追蹤移除 ${targetItem.creator_name}`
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

  const handleOpenLookalike = async (kol: KolRecommendationV8) => {
    const seq = ++lookalikeSeqRef.current;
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
      if (seq !== lookalikeSeqRef.current) return;
      setLookalikeResults(res.lookalikes);
    } catch (err) {
      if (seq !== lookalikeSeqRef.current) return;
      toast.error(
        err instanceof ApiError
          ? err.message
          : pickRef.current("Lookalike search failed", "相似創作者搜尋失敗")
      );
    } finally {
      if (seq === lookalikeSeqRef.current) {
        setLookalikeLoading(false);
      }
    }
  };

  const activeDiagnostics: ActiveDiagnostics | null = useMemo(() => {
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

  const platformCounts = useMemo(() => {
    const all = report?.kol_recommendations ?? [];
    return {
      all: all.length,
      YouTube: all.filter((k) => creatorMatchesPlatform(k, "YouTube")).length,
      Instagram: all.filter((k) => creatorMatchesPlatform(k, "Instagram")).length,
      Threads: all.filter((k) => creatorMatchesPlatform(k, "Threads")).length,
      X: all.filter((k) => creatorMatchesPlatform(k, "X")).length,
      "HK Media": all.filter((k) => creatorMatchesPlatform(k, "HK Media")).length,
    };
  }, [report]);

  const hasActiveFilters = Boolean(
    kolSearch.trim() ||
      kolPlatformFilter !== "all" ||
      kolBudgetFilter !== "all" ||
      kolTierFilter !== "all" ||
      kolSignals.length > 0 ||
      kolPricingFilter !== "all"
  );

  const filteredSortedKols = useMemo(() => {
    if (!report) return [];
    const q = kolSearch.trim().toLowerCase();
    const reqTier = (report.query.creator_tier || "").toLowerCase();
    const hasReqTier = Boolean(reqTier && reqTier !== "any" && reqTier !== "all");

    const list = report.kol_recommendations.filter((k) => {
      if (kolPlatformFilter !== "all" && !creatorMatchesPlatform(k, kolPlatformFilter)) {
        return false;
      }
      if (kolBudgetFilter === "fits_budget" && k.quote_hkd > budgetCap) return false;
      if (kolBudgetFilter === "under_5k" && k.quote_hkd >= 5000) return false;
      if (kolBudgetFilter === "5k_15k" && (k.quote_hkd < 5000 || k.quote_hkd > 15000)) return false;
      if (kolBudgetFilter === "15k_plus" && k.quote_hkd <= 15000) return false;

      if (kolTierFilter !== "all" && (k.creator_tier || "").toLowerCase() !== kolTierFilter) {
        return false;
      }

      if (kolSignals.includes("rising") && k.intel?.momentum_label !== "rising_star") return false;
      if (
        kolSignals.includes("good_value") &&
        k.intel?.value_tier !== "undervalued" &&
        k.intel?.value_tier !== "fair"
      ) {
        return false;
      }
      if (
        kolSignals.includes("low_clutter") &&
        k.intel?.ad_fatigue_tier !== "clean" &&
        (k.intel?.ad_saturation_pct ?? 100) > 20
      ) {
        return false;
      }
      if (kolSignals.includes("has_email") && (k.contact_emails?.length ?? 0) === 0) return false;

      if (kolPricingFilter === "verified" && k.pricing_basis !== "verified_track_b") return false;
      if (kolPricingFilter === "estimate" && k.pricing_basis !== "market_estimate") return false;

      if (q) {
        const videoTitles = (k.all_videos ?? []).map((v) => v.title).join(" ");
        const topics = (k.ai_insight?.topics ?? []).join(" ");
        const sponsors = (k.intel?.detected_brands ?? []).join(" ");
        const hay =
          `${k.creator_name} ${k.sample_title} ${k.platform} ${k.ai_insight?.summary ?? ""} ${videoTitles} ${topics} ${sponsors}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const calcNetProfit = (k: KolRecommendationV8) => {
      const views = Math.max(8000, k.observed_views ?? 18000);
      const rev =
        views *
        activeAssumptions.ctr *
        activeAssumptions.cvr *
        activeAssumptions.aov *
        activeAssumptions.ltvMultiplier;
      return rev * activeAssumptions.margin - k.quote_hkd;
    };

    const effectiveCpm = (k: KolRecommendationV8) => {
      if (k.intel?.creator_cpm_hkd != null) return k.intel.creator_cpm_hkd;
      if (k.observed_views != null && k.observed_views > 0) {
        return (k.quote_hkd / k.observed_views) * 1000;
      }
      return Number.POSITIVE_INFINITY;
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
      if (kolSortBy === "lowest_cpm") {
        return effectiveCpm(a) - effectiveCpm(b);
      }
      if (kolSortBy === "quote_asc") return a.quote_hkd - b.quote_hkd;
      if (kolSortBy === "videos") return b.videos_found - a.videos_found;
      return (b.observed_views ?? 0) - (a.observed_views ?? 0);
    });
  }, [
    report,
    kolSearch,
    kolPlatformFilter,
    kolBudgetFilter,
    kolTierFilter,
    kolSignals,
    kolPricingFilter,
    kolSortBy,
    budgetCap,
    activeAssumptions,
  ]);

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

  // Guided 3-step workflow state
  const step1Done = Boolean(report) && !editingBrief;
  const step2Done = Boolean(report) && pickedNames.length > 0 && nav !== "discover";
  const currentStep = !report || editingBrief ? 1 : nav === "discover" ? 2 : 3;

  return (
    <div className="space-y-6 pb-20">
      {/* Top Pill Navigation + Clean Workspace Badge (No Provenance Clutter) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-black/10 bg-white/85 p-1 shadow-xs backdrop-blur-xl">
          {[
            {
              id: "discover" as const,
              en: "Find Creators",
              zh: "尋找創作者",
              icon: Compass,
              badge: report ? String(report.kol_recommendations.length) : undefined,
            },
            {
              id: "budget" as const,
              en: "Budget & ROI",
              zh: "預算與回本",
              icon: TrendingUp,
              badge: pickedNames.length > 0 ? String(pickedNames.length) : undefined,
            },
            {
              id: "pipeline" as const,
              en: "Outreach Tracker",
              zh: "邀約追蹤",
              icon: Kanban,
              badge: pipelineItems.length > 0 ? String(pipelineItems.length) : undefined,
            },
            {
              id: "plans" as const,
              en: "Saved Plans",
              zh: "已存企劃",
              icon: FolderKanban,
              badge: savedPlans.length > 0 ? String(savedPlans.length) : undefined,
            },
            {
              id: "deck" as const,
              en: "Client Proposal",
              zh: "客戶提案簡報",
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

        <div className="text-xs text-[#6E6E73]">{user.company_name}</div>
      </div>

      {/* Calm Top 3-Step Guide Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E7E5E0] bg-white/80 px-4 py-2.5 text-xs">
        {[
          {
            num: 1,
            en: "1. Describe Campaign",
            zh: "1. 描述推廣目標",
            done: step1Done,
            active: currentStep === 1,
            onClick: () => {
              setNav("discover");
              setActiveKol(null);
              if (report) setEditingBrief(true);
            },
          },
          {
            num: 2,
            en: "2. Pick 2–3 Creators",
            zh: "2. 挑選 2–3 位創作者",
            done: step2Done,
            active: currentStep === 2,
            onClick: () => {
              setNav("discover");
              setActiveKol(null);
              setEditingBrief(false);
            },
          },
          {
            num: 3,
            en: "3. Review Plan & Outreach",
            zh: "3. 檢視預算及邀約",
            done: false,
            active: currentStep === 3,
            onClick: () => {
              setNav("budget");
              setActiveKol(null);
            },
          },
        ].map((step, idx) => (
          <div key={step.num} className="flex items-center gap-2">
            {idx > 0 && <span className="text-[#D6D3CD]">→</span>}
            <button
              type="button"
              onClick={step.onClick}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                step.active
                  ? "bg-[#141413] text-white"
                  : step.done
                    ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "text-[#6E6E73] hover:text-[#141413]"
              }`}
            >
              {step.done && !step.active && <Check className="h-3 w-3 text-emerald-600" />}
              <span>{pick(step.en, step.zh)}</span>
            </button>
          </div>
        ))}
      </div>

      {/* VIEW 1: FIND CREATORS */}
      {nav === "discover" && (
        <div className="space-y-6">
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
            <DiscoverTab
              composerMode={composerMode}
              setComposerMode={setComposerMode}
              nlBriefText={nlBriefText}
              setNlBriefText={setNlBriefText}
              parsingBrief={parsingBrief}
              parsedBrief={parsedBrief}
              setParsedBrief={setParsedBrief}
              parseError={parseError}
              setParseError={setParseError}
              handleParseBrief={handleParseBrief}
              handleLaunchFromParsed={handleLaunchFromParsed}
              editingBrief={editingBrief}
              setEditingBrief={setEditingBrief}
              categories={categories}
              platformsCatalog={platformsCatalog}
              sector={sector}
              setSector={setSector}
              selectedSubcategory={selectedSubcategory}
              setSelectedSubcategory={setSelectedSubcategory}
              customSectorName={customSectorName}
              setCustomSectorName={setCustomSectorName}
              keyword={keyword}
              setKeyword={setKeyword}
              budgetHkd={budgetHkd}
              setBudgetHkd={setBudgetHkd}
              productPriceHkd={productPriceHkd}
              setProductPriceHkd={setProductPriceHkd}
              priceManuallyEdited={priceManuallyEdited}
              setPriceManuallyEdited={setPriceManuallyEdited}
              goal={goal}
              setGoal={setGoal}
              targetAudience={targetAudience}
              setTargetAudience={setTargetAudience}
              contentFormat={contentFormat}
              setContentFormat={setContentFormat}
              creatorTier={creatorTier}
              setCreatorTier={setCreatorTier}
              recencyWindow={recencyWindow}
              setRecencyWindow={setRecencyWindow}
              selectedPlatforms={selectedPlatforms}
              togglePlatform={togglePlatform}
              showFitFilters={showFitFilters}
              setShowFitFilters={setShowFitFilters}
              analyzing={analyzing}
              refreshingStale={refreshingStale}
              analyzeError={analyzeError}
              progressIdx={progressIdx}
              runId={runId}
              report={report}
              activeWatchlist={activeWatchlist}
              togglingWatchlist={togglingWatchlist}
              handleToggleWatchMarket={handleToggleWatchMarket}
              copiedNegotiateCreator={copiedNegotiateCreator}
              handleCopyNegotiationScript={handleCopyNegotiationScript}
              executeAnalyze={executeAnalyze}
              handleAnalyze={handleAnalyze}
              handleRefreshStale={handleRefreshStale}
              budgetCap={budgetCap}
              recommendedMix={recommendedMix}
              onSelectRecommendedMix={handleSelectRecommendedMix}
              onCompareTopRecommended={handleCompareTopRecommended}
              filteredSortedKols={filteredSortedKols}
              platformCounts={platformCounts}
              kolSearch={kolSearch}
              setKolSearch={setKolSearch}
              kolPlatformFilter={kolPlatformFilter}
              setKolPlatformFilter={setKolPlatformFilter}
              kolBudgetFilter={kolBudgetFilter}
              setKolBudgetFilter={setKolBudgetFilter}
              kolTierFilter={kolTierFilter}
              setKolTierFilter={setKolTierFilter}
              kolSignals={kolSignals}
              toggleKolSignal={toggleKolSignal}
              kolPricingFilter={kolPricingFilter}
              setKolPricingFilter={setKolPricingFilter}
              kolSortBy={kolSortBy}
              setKolSortBy={setKolSortBy}
              hasActiveFilters={hasActiveFilters}
              onClearAllFilters={clearAllDiscoverFilters}
              cardOutreachLang={cardOutreachLang}
              setCardOutreachLang={setCardOutreachLang}
              copiedCreatorName={copiedCreatorName}
              pickedNames={pickedNames}
              pkCompareNames={pkCompareNames}
              pipelineByCreatorKey={pipelineByCreatorKey}
              toggleKolSelection={toggleKolSelection}
              togglePkCompare={togglePkCompare}
              handleCopyCardOutreach={handleCopyCardOutreach}
              handleOpenLookalike={handleOpenLookalike}
              handleAddCreatorToPipeline={handleAddCreatorToPipeline}
              onSelectKol={setActiveKol}
              onOpenPkCompare={() => setPkCompareOpen(true)}
            />
          )}
        </div>
      )}

      {/* VIEW 2: BUDGET & ROI */}
      {nav === "budget" && (
        <BudgetLabTab
          report={report}
          runId={runId}
          exportQuery={exportQuery}
          pickedNames={pickedNames}
          simulating={simulating}
          activeSim={activeSim}
          activeBase={activeBase}
          paybackCurveData={paybackCurveData}
          totalSpend={totalSpend}
          budgetCap={budgetCap}
          utilPct={utilPct}
          isOverBudget={isOverBudget}
          activeDiagnostics={activeDiagnostics}
          aovInput={aovInput}
          ltvMultiplierInput={ltvMultiplierInput}
          marginPctInput={marginPctInput}
          ctrPctInput={ctrPctInput}
          cvrPctInput={cvrPctInput}
          planNameInput={planNameInput}
          setPlanNameInput={setPlanNameInput}
          savingPlan={savingPlan}
          showCsvImporter={showCsvImporter}
          setShowCsvImporter={setShowCsvImporter}
          csvText={csvText}
          setCsvText={setCsvText}
          importingCsv={importingCsv}
          csvImportResult={csvImportResult}
          trackBEvidence={trackBEvidence}
          showTrackBRateCard={showTrackBRateCard}
          setShowTrackBRateCard={setShowTrackBRateCard}
          unsyncedShortlistCount={unsyncedShortlistKols.length}
          syncingShortlist={syncingShortlist}
          onSyncShortlist={handleSyncShortlistToPipeline}
          handleAutoPickOptimal={handleAutoPickOptimal}
          handlePickUnderBudgetMix={handlePickUnderBudgetMix}
          handleResetSensitivity={handleResetSensitivity}
          handleApplySensitivity={handleApplySensitivity}
          handleSavePlan={handleSavePlan}
          handleImportCsvQuotes={handleImportCsvQuotes}
          handleWithdrawEvidence={handleWithdrawEvidence}
          toggleKolSelection={toggleKolSelection}
          onGoDiscover={() => setNav("discover")}
          onGoPipeline={() => setNav("pipeline")}
        />
      )}

      {/* VIEW 3: OUTREACH TRACKER */}
      {nav === "pipeline" && (
        <CrmPipelineTab
          pipelineItems={pipelineItems}
          pipelineSavingId={pipelineSavingId}
          editingPipelineId={editingPipelineId}
          setEditingPipelineId={setEditingPipelineId}
          editAgreedHkd={editAgreedHkd}
          setEditAgreedHkd={setEditAgreedHkd}
          editPipelineNotes={editPipelineNotes}
          setEditPipelineNotes={setEditPipelineNotes}
          companyName={user.company_name}
          keyword={keyword}
          productPriceHkd={productPriceHkd}
          goal={goal}
          budgetHkd={budgetHkd}
          report={report}
          cardOutreachLang={cardOutreachLang}
          pickedCount={pickedNames.length}
          unsyncedShortlistCount={unsyncedShortlistKols.length}
          syncingShortlist={syncingShortlist}
          onSyncShortlist={handleSyncShortlistToPipeline}
          handleDeletePipelineItem={handleDeletePipelineItem}
          handleSavePipelineEdit={handleSavePipelineEdit}
          handleAdvancePipelineStage={handleAdvancePipelineStage}
          onGoDiscover={() => setNav("discover")}
        />
      )}

      {/* VIEW 4: SAVED PLANS */}
      {nav === "plans" && (
        <SavedPlansTab
          savedPlans={savedPlans}
          roiComparisonData={roiComparisonData}
          compareIds={compareIds}
          setCompareIds={setCompareIds}
          comparedPlans={comparedPlans}
          actualsPlanId={actualsPlanId}
          setActualsPlanId={setActualsPlanId}
          actualSpend={actualSpend}
          setActualSpend={setActualSpend}
          actualClicks={actualClicks}
          setActualClicks={setActualClicks}
          actualConversions={actualConversions}
          setActualConversions={setActualConversions}
          actualRevenue={actualRevenue}
          setActualRevenue={setActualRevenue}
          actualNotes={actualNotes}
          setActualNotes={setActualNotes}
          handleSaveActuals={handleSaveActuals}
          handleDeletePlan={handleDeletePlan}
          onGoDiscover={() => setNav("discover")}
        />
      )}

      {/* VIEW 5: CLIENT PROPOSAL */}
      {nav === "deck" && (
        <ExecutiveDeckTab
          report={report}
          runId={runId}
          exportQuery={exportQuery}
          companyName={user.company_name}
          totalSpend={totalSpend}
          pickedNames={pickedNames}
          activeSim={activeSim}
          activeBase={activeBase}
          activeAssumptions={activeAssumptions}
          onGoDiscover={() => setNav("discover")}
        />
      )}

      {/* Sticky Floating Bottom Action Bar (appears once scrolled into cards) */}
      {report && pickedNames.length > 0 && nav === "discover" && !activeKol && showStickyPickBar && (
        <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl sm:rounded-full border border-black/15 bg-[#141413]/95 px-5 py-3 text-xs text-white shadow-2xl backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                {pick(
                  `Step 2: ${pickedNames.length} Creator${pickedNames.length === 1 ? "" : "s"} Picked`,
                  `步驟 2：已選 ${pickedNames.length} 位創作者`
                )}
              </span>
              <span className="text-white/40">·</span>
              <span className={`font-mono ${isOverBudget ? "text-amber-300" : "text-white/90"}`}>
                {formatHkd(totalSpend)} / {formatHkd(budgetCap)} ({utilPct}%)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (pkCompareNames.length >= 2) {
                    setPkCompareOpen(true);
                  } else {
                    setPkCompareNames(pickedNames.slice(0, 3));
                    setPkCompareOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 font-medium text-white hover:bg-white/20 cursor-pointer"
              >
                <GitCompare className="h-3.5 w-3.5" />
                {pick("Compare", "並排比較")}
              </button>
              <button
                type="button"
                onClick={() => setNav("budget")}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 font-semibold text-[#141413] hover:bg-zinc-200 cursor-pointer"
              >
                {pick("Review Budget & ROI", "前往預算與回本")}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lookalike Creators Modal */}
      <LookalikeModal
        open={lookalikeOpen}
        seedCreator={lookalikeSeed}
        loading={lookalikeLoading}
        results={lookalikeResults}
        pipelineByCreatorKey={pipelineByCreatorKey}
        onClose={() => setLookalikeOpen(false)}
        onAddToPipeline={handleAddCreatorToPipeline}
      />

      <KolCompareModal
        open={pkCompareOpen}
        kols={pkCompareKols}
        assumptions={activeAssumptions}
        onRemove={(name) => setPkCompareNames((prev) => prev.filter((n) => n !== name))}
        onClose={() => setPkCompareOpen(false)}
      />

      {/* Coyote Time Floating 5-Second Undo Grace Toast */}
      <CoyoteUndoToast
        entries={undoEntries}
        onTriggerUndo={handleTriggerUndo}
        onDismissUndo={handleDismissUndo}
      />
    </div>
  );
}
