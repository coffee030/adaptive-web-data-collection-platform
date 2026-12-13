import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  FolderKanban,
  Info,
  Kanban,
  Presentation,
  TrendingUp,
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
  type CsvImportResult,
  type KolPricingFilter,
  type KolSortOption,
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
  campaigns: CampaignItem[];
  onCampaignCreated: (item: CampaignItem) => void;
  onError: (msg: string | null) => void;
}

/** Harbourline v7 workspace orchestrator: owns shared state, optimistic handlers, top navigation, and tab dispatch. */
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
    pendingUndoRef.current.set(entry.key, { timer, onCommit: entry.onCommit });
    setUndoEntries((prev) => [...prev.filter((u) => u.key !== entry.key).slice(-1), entry]);
  }, []);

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

  const executeAnalyze = async (overrides?: AnalyzeOverrides, forceRefresh = false) => {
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
      const v6Report = res.report as DecisionReportV8;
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
        const refreshedReport = res.report as DecisionReportV8;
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
      const updatedReport = updated.report as DecisionReportV8;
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

  const handleOpenLookalike = async (kol: KolRecommendationV8) => {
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
              activeSim={activeSim}
              activeBase={activeBase}
              totalSpend={totalSpend}
              budgetCap={budgetCap}
              utilPct={utilPct}
              isOverBudget={isOverBudget}
              activeAssumptions={activeAssumptions}
              activeDiagnostics={activeDiagnostics}
              handleApplySensitivity={handleApplySensitivity}
              handlePickUnderBudgetMix={handlePickUnderBudgetMix}
              filteredSortedKols={filteredSortedKols}
              kolSearch={kolSearch}
              setKolSearch={setKolSearch}
              kolPricingFilter={kolPricingFilter}
              setKolPricingFilter={setKolPricingFilter}
              kolSortBy={kolSortBy}
              setKolSortBy={setKolSortBy}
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
              onNavigate={setNav}
            />
          )}
        </div>
      )}

      {/* VIEW 2: CRM PIPELINE (5-Column Interactive Kanban) */}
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
          handleDeletePipelineItem={handleDeletePipelineItem}
          handleSavePipelineEdit={handleSavePipelineEdit}
          handleAdvancePipelineStage={handleAdvancePipelineStage}
          onGoDiscover={() => setNav("discover")}
        />
      )}

      {/* VIEW 3: ROI & BUDGET LAB (Split-Screen Layout) */}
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
          handleAutoPickOptimal={handleAutoPickOptimal}
          handlePickUnderBudgetMix={handlePickUnderBudgetMix}
          handleResetSensitivity={handleResetSensitivity}
          handleApplySensitivity={handleApplySensitivity}
          handleSavePlan={handleSavePlan}
          handleImportCsvQuotes={handleImportCsvQuotes}
          handleWithdrawEvidence={handleWithdrawEvidence}
          toggleKolSelection={toggleKolSelection}
          onGoDiscover={() => setNav("discover")}
        />
      )}

      {/* VIEW 4: SAVED PLANS & ACTUALS */}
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

      {/* VIEW 5: EXECUTIVE DECK (Magazine-Grade Client Proposal) */}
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
