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
  BookmarkCheck,
  Check,
  ChevronRight,
  Compass,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitCompare,
  Info,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  api,
  ApiError,
  type CampaignItem,
  type CatalogCategory,
  type CatalogPlatform,
  type DecisionReport,
  type KolRecommendationItem,
  type SavedCampaignPlan,
  type SimulatedPlanResponse,
  type UserProfile,
} from "../lib/api";
import { AnimatedNumber, CreatorProfileView, KolCompareModal } from "./CreatorProfileView";
import { Button, Card, Input } from "./ui";

interface Props {
  user: UserProfile;
  campaigns: CampaignItem[];
  onCampaignCreated: (item: CampaignItem) => void;
  onError: (msg: string | null) => void;
}

const PROGRESS_STEPS = [
  "搜尋香港公開創作者與頻道",
  "即時擷取熱門影片與本地媒體趨勢",
  "OpenRouter / Gemini AI 商業契合度分析",
  "運算最佳預算配搭與 30 日回本曲線",
];

const QUICK_PRESETS = [
  { label: "深水埗點心", sector: "Dining", budget: 20000 },
  { label: "保濕精華", sector: "Skincare", budget: 25000 },
  { label: "降噪耳機", sector: "Tech", budget: 35000 },
  { label: "信用卡回贈", sector: "Finance", budget: 40000 },
];

type NavSection = "discover" | "plans" | "report";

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
  const [nav, setNav] = useState<NavSection>("discover");
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [platformsCatalog, setPlatformsCatalog] = useState<CatalogPlatform[]>([]);

  const [sector, setSector] = useState("Dining");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("");
  const [customSectorName, setCustomSectorName] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);

  // Discovery Filtering, Sorting & Side-by-Side PK Compare
  const [kolSearch, setKolSearch] = useState("");
  const [kolPricingFilter, setKolPricingFilter] = useState<"all" | "verified" | "estimate">("all");
  const [kolSortBy, setKolSortBy] = useState<"views" | "quote_asc" | "roi" | "videos">("views");
  const [pkCompareNames, setPkCompareNames] = useState<string[]>([]);
  const [pkCompareOpen, setPkCompareOpen] = useState(false);
  const [keyword, setKeyword] = useState("深水埗點心");
  const [budgetHkd, setBudgetHkd] = useState("20000");
  const [goal, setGoal] = useState<"awareness" | "conversions" | "store_visits">("conversions");
  const [language, setLanguage] = useState<"Cantonese" | "English">("Cantonese");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "YouTube",
    "Instagram",
    "HK Media",
  ]);

  const [analyzing, setAnalyzing] = useState(false);
  const [progressIdx, setProgressIdx] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const [report, setReport] = useState<DecisionReport | null>(null);

  // Interactive Single / Multi-KOL Plan Builder & Report Money Adjuster state
  const [pickedNames, setPickedNames] = useState<string[]>([]);
  const [aovInput, setAovInput] = useState<string>("280");
  const [marginPctInput, setMarginPctInput] = useState<string>("55");
  const [simulation, setSimulation] = useState<SimulatedPlanResponse | null>(null);
  const [simulating, setSimulating] = useState(false);
  const simSeqRef = useRef(0);
  const adjusterTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (adjusterTimerRef.current !== null) {
        window.clearTimeout(adjusterTimerRef.current);
      }
    };
  }, []);

  // KOL Dedicated Profile View
  const [activeKol, setActiveKol] = useState<KolRecommendationItem | null>(null);

  // Subtle Audit Details popover
  const [showAudit, setShowAudit] = useState(false);

  // Save Plan & Post-Campaign ROI Tracking state
  const [savedPlans, setSavedPlans] = useState<SavedCampaignPlan[]>([]);
  const [planNameInput, setPlanNameInput] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [actualsPlanId, setActualsPlanId] = useState<string | null>(null);
  const [actualSpend, setActualSpend] = useState("");
  const [actualClicks, setActualClicks] = useState("");
  const [actualConversions, setActualConversions] = useState("");
  const [actualRevenue, setActualRevenue] = useState("");
  const [actualNotes, setActualNotes] = useState("");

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
      onError(err instanceof ApiError ? err.message : "無法載入平台資料");
    }
  }, [onError]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!analyzing) return;
    setProgressIdx(0);
    const id = window.setInterval(() => {
      setProgressIdx((p) => (p < PROGRESS_STEPS.length - 1 ? p + 1 : p));
    }, 1700);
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
          onError(err instanceof ApiError ? err.message : "無法重新計算企劃回報");
        }
      } finally {
        if (seq === simSeqRef.current) {
          setSimulating(false);
        }
      }
    },
    [onError]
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

  const handleAnalyze = async (e?: FormEvent, forceRefresh = false) => {
    if (e) e.preventDefault();
    if (!keyword.trim()) return;
    onError(null);
    setSaveSuccess(null);
    setAnalyzing(true);
    try {
      const budgetNum = Math.max(3000, Number(budgetHkd) || 20000);
      const platformsToUse = selectedPlatforms.length > 0 ? selectedPlatforms : ["YouTube"];
      const effectiveSector =
        sector === "Custom"
          ? customSectorName.trim() || "Custom"
          : selectedSubcategory || sector;
      const res = await api.analyzeCampaign({
        sector: effectiveSector,
        keyword: keyword.trim(),
        budget_hkd: budgetNum,
        goal,
        language,
        platforms: platformsToUse,
        force_refresh: forceRefresh,
      });
      setRunId(res.run_id);
      setReport(res.report);
      const defaultAov = res.report.assumptions?.aov_hkd ?? 500;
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
        `${res.report.query.keyword} · ${res.report.query.sector_label_zh ?? effectiveSector}`
      );
      await runSimulation(initialNames, res.report, budgetNum, platformsToUse, {
        aov: defaultAov,
        margin: defaultMarginPct / 100,
      });
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "搜尋與分析失敗，請稍後再試");
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleKolSelection = (creatorName: string) => {
    if (!report) return;
    const next = pickedNames.includes(creatorName)
      ? pickedNames.filter((n) => n !== creatorName)
      : [...pickedNames, creatorName];
    setPickedNames(next);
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
      onError(err instanceof ApiError ? err.message : "更新報價失敗");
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
    const title = planNameInput.trim() || `${report.query.keyword} 廣告企劃`;
    setSavingPlan(true);
    setSaveSuccess(null);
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
      setSaveSuccess(`已儲存企劃「${created.name}」`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "儲存企劃失敗");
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
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "儲存實際成效失敗");
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await api.deleteCampaignPlan(planId);
      setSavedPlans((prev) => prev.filter((p) => p.id !== planId));
      setCompareIds((prev) => prev.filter((id) => id !== planId));
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "刪除企劃失敗");
    }
  };

  const activeSim = simulation;
  const activeBase = activeSim?.scenarios.base ?? report?.scenarios.base ?? null;
  const paybackCurveData = activeSim?.payback_curve ?? report?.payback_curve ?? [];
  const totalSpend = activeSim?.total_spend_hkd ?? report?.executive_summary.allocated_budget_hkd ?? 0;
  const budgetCap = report?.query.budget_hkd ?? (Number(budgetHkd) || 20000);
  const utilPct = Math.min(100, activeSim?.utilization_pct ?? (budgetCap > 0 ? (totalSpend / budgetCap) * 100 : 0));
  const isOverBudget = (activeSim?.over_budget_hkd ?? 0) > 0;

  const comparedPlans = useMemo(
    () => savedPlans.filter((p) => compareIds.includes(p.id)).slice(0, 2),
    [savedPlans, compareIds]
  );

  const activeAssumptions = useMemo(() => {
    const ov = currentMoneyOverrides();
    return {
      aov: ov.aov ?? report?.assumptions?.aov_hkd ?? 350,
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

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      {/* Left Fixed SaaS Sidebar */}
      <aside className="w-full shrink-0 lg:w-60">
        <div className="sticky top-20 space-y-5">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#0F172A]">Harbourline</div>
                <div className="truncate text-[11px] text-[#64748B]">
                  {user.company_name ?? "廣告主決策平台"}
                </div>
              </div>
            </div>

            <nav className="space-y-1">
              {[
                { id: "discover" as const, label: "探索與企劃配搭", icon: Compass },
                {
                  id: "plans" as const,
                  label: "已儲存企劃 & ROI",
                  icon: FolderKanban,
                  badge: savedPlans.length > 0 ? String(savedPlans.length) : undefined,
                },
                { id: "report" as const, label: "商業決策報告", icon: FileText },
              ].map((item) => {
                const Icon = item.icon;
                const active = nav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNav(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150 cursor-pointer ${
                      active
                        ? "bg-[#EFF6FF] text-[#1D4ED8]"
                        : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? "text-[#2563EB]" : "text-[#94A3B8]"}`} />
                      {item.label}
                    </span>
                    {item.badge && (
                      <span className="rounded-full bg-[#2563EB]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#2563EB]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {report && (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  目前企劃摘要
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  {pickedNames.length} 位 KOL
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">已選花費</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      isOverBudget ? "text-[#E11D48]" : "text-[#0F172A]"
                    }`}
                  >
                    {formatHkd(totalSpend)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
                  <motion.div
                    className={`h-full rounded-full ${
                      isOverBudget ? "bg-[#E11D48]" : "bg-[#2563EB]"
                    }`}
                    initial={false}
                    animate={{ width: `${utilPct}%` }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-[#64748B] tabular-nums">
                  <span>上限 {formatHkd(budgetCap)}</span>
                  <span>
                    {isOverBudget
                      ? `超出 ${formatHkd(activeSim?.over_budget_hkd)}`
                      : `餘額 ${formatHkd(activeSim?.remaining_budget_hkd ?? Math.max(0, budgetCap - totalSpend))}`}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                className="w-full"
                onClick={() => setNav("report")}
                disabled={pickedNames.length === 0}
              >
                查看完整報告
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 space-y-6">
        {nav === "discover" && activeKol && (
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
        )}

        {nav === "discover" && !activeKol && (
          <>
            {/* Google Trends–Style Search Hero */}
            <Card className="overflow-visible border-slate-200/80 bg-white/85 p-6 shadow-[0_8px_30px_rgb(15,23,42,0.04)] backdrop-blur-md">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
                    廣告企劃與 KOL 探索引擎
                  </h1>
                  <p className="mt-1 text-sm text-[#64748B]">
                    選擇行業分類與投放平台，即時探索香港創作者、模擬多 KOL 預算組合與 30 日回本曲線。
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setKeyword(p.label);
                        setSector(p.sector);
                        setCustomSectorName("");
                        setBudgetHkd(String(p.budget));
                      }}
                      className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#475569] transition-colors hover:border-[#2563EB]/40 hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={(e) => void handleAnalyze(e, false)} className="space-y-4">
                <div className="grid gap-3 md:grid-cols-12">
                  {/* Searchable 26+ Google Trends Category Selector + Custom Category */}
                  <div className="relative md:col-span-4">
                    <label className="mb-1.5 block text-xs font-medium text-[#475569]">
                      行業分類（26+ 類別或自訂行業）
                    </label>
                    <button
                      type="button"
                      onClick={() => setCategoryOpen((o) => !o)}
                      className="flex h-10 w-full items-center justify-between rounded-xl border border-[#CBD5E1] bg-white px-3 text-left text-sm text-[#0F172A] transition-colors hover:border-[#94A3B8] cursor-pointer"
                    >
                      <span className="truncate">
                        {sector === "Custom"
                          ? `自訂行業：${customSectorName.trim() || "其他"}`
                          : activeCategoryObj
                            ? `${activeCategoryObj.label_zh} · ${activeCategoryObj.name}`
                            : sector}
                      </span>
                      <Search className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                    </button>

                    {sector === "Custom" && (
                      <div className="mt-2">
                        <Input
                          value={customSectorName}
                          onChange={(e) => setCustomSectorName(e.target.value)}
                          placeholder="輸入你的行業名稱，例如：手作蠟燭、室內攀石、寵物美容"
                          className="h-9 rounded-xl text-xs"
                        />
                      </div>
                    )}

                    <AnimatePresence>
                      {categoryOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 4 }}
                          transition={{ duration: 0.15 }}
                          className="absolute left-0 right-0 top-[72px] z-30 rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-xl"
                        >
                          <Input
                            placeholder="搜尋分類，找不到可直接輸入自訂行業…"
                            value={categorySearch}
                            onChange={(e) => setCategorySearch(e.target.value)}
                            autoFocus
                            className="mb-2 h-8 text-xs"
                          />
                          <div className="max-h-60 overflow-y-auto space-y-0.5">
                            {filteredCategories.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setSector(c.id);
                                  setSelectedSubcategory("");
                                  if (c.id !== "Custom") setCustomSectorName("");
                                  setCategoryOpen(false);
                                  setCategorySearch("");
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                  sector === c.id
                                    ? "bg-[#EFF6FF] font-semibold text-[#1D4ED8]"
                                    : "text-[#334155] hover:bg-[#F8FAFC]"
                                }`}
                              >
                                <span className="truncate">
                                  {c.label_zh}{" "}
                                  <span className="text-[#94A3B8]">({c.name})</span>
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                                  CPM ${c.cpm_hkd}
                                </span>
                              </button>
                            ))}
                            {filteredCategories.length === 0 && categorySearch.trim() && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSector("Custom");
                                  setCustomSectorName(categorySearch.trim());
                                  setCategoryOpen(false);
                                  setCategorySearch("");
                                }}
                                className="flex w-full items-center justify-between rounded-lg bg-[#EFF6FF] px-3 py-2.5 text-left text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] cursor-pointer"
                              >
                                <span>使用自訂行業：「{categorySearch.trim()}」</span>
                                <Plus className="h-3.5 w-3.5 shrink-0" />
                              </button>
                            )}
                            <div className="mt-1 border-t border-[#F1F5F9] pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSector("Custom");
                                  if (categorySearch.trim()) {
                                    setCustomSectorName(categorySearch.trim());
                                  }
                                  setCategoryOpen(false);
                                  setCategorySearch("");
                                }}
                                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
                              >
                                <span>自訂行業 / 其他 (Custom)</span>
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Keyword Input */}
                  <div className="md:col-span-5">
                    <label className="mb-1.5 block text-xs font-medium text-[#475569]">
                      產品或推廣關鍵字
                    </label>
                    <Input
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      placeholder="輸入產品、地區或主題，例如：深水埗點心、敏感肌精華"
                      className="h-10 rounded-xl"
                      required
                    />
                  </div>

                  {/* Budget HKD */}
                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-xs font-medium text-[#475569]">
                      目標預算 (HK$)
                    </label>
                    <Input
                      type="number"
                      min={3000}
                      step={1000}
                      value={budgetHkd}
                      onChange={(e) => setBudgetHkd(e.target.value)}
                      className="h-10 rounded-xl tabular-nums"
                      required
                    />
                  </div>
                </div>

                {/* 2-Level Sub-Category Tree Pills */}
                {sector !== "Custom" &&
                  activeCategoryObj?.subcategories &&
                  activeCategoryObj.subcategories.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                      <span className="mr-1 text-[11px] font-medium text-slate-500">
                        細分子分類 ({activeCategoryObj.label_zh})：
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSubcategory("")}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                          selectedSubcategory === ""
                            ? "bg-blue-600 text-white shadow-2xs"
                            : "bg-white text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        全部子類
                      </button>
                      {activeCategoryObj.subcategories.map((sub) => {
                        const isSubActive = selectedSubcategory === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => {
                              setSelectedSubcategory(sub.id);
                              if (sub.suggested_keyword) setKeyword(sub.suggested_keyword);
                            }}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                              isSubActive
                                ? "bg-blue-600 text-white shadow-2xs"
                                : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                            }`}
                          >
                            {sub.label_zh}
                          </button>
                        );
                      })}
                    </div>
                  )}

                {/* Multi-Platform Selector + Goal + Language */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F1F5F9] pt-4">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#475569]">
                      投放平台組合（可多選）
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {(platformsCatalog.length > 0
                        ? platformsCatalog
                        : [
                            { id: "YouTube", name: "YouTube", badge: "即時公開數據" },
                            { id: "Instagram", name: "Instagram", badge: "跨平台策略" },
                            { id: "Threads", name: "Threads", badge: "跨平台策略" },
                            { id: "X", name: "X", badge: "跨平台策略" },
                            { id: "HK Media", name: "HK Media", badge: "即時公開數據" },
                          ]
                      ).map((plat) => {
                        const active = selectedPlatforms.includes(plat.id);
                        return (
                          <button
                            key={plat.id}
                            type="button"
                            onClick={() => togglePlatform(plat.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer ${
                              active
                                ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] shadow-2xs"
                                : "border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#CBD5E1]"
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" />}
                            <span>{plat.name}</span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                                plat.badge.includes("即時")
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {plat.badge}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                        營銷目標
                      </label>
                      <select
                        value={goal}
                        onChange={(e) =>
                          setGoal(e.target.value as "awareness" | "conversions" | "store_visits")
                        }
                        className="h-9 rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
                      >
                        <option value="conversions">銷售與網上轉化</option>
                        <option value="store_visits">門市探店引流</option>
                        <option value="awareness">品牌曝光聲量</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                        受眾語言
                      </label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as "Cantonese" | "English")}
                        className="h-9 rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A]"
                      >
                        <option value="Cantonese">香港廣東話</option>
                        <option value="English">English (HK)</option>
                      </select>
                    </div>
                    <Button type="submit" disabled={analyzing} className="h-9 rounded-xl px-5">
                      <Sparkles className="h-4 w-4" />
                      {analyzing ? "分析中…" : "開始即時分析"}
                    </Button>
                  </div>
                </div>
              </form>

              {/* Smooth 4-Step Progress Bar */}
              <AnimatePresence>
                {analyzing && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-5 overflow-hidden rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/60 p-4"
                  >
                    <div className="grid gap-2 sm:grid-cols-4">
                      {PROGRESS_STEPS.map((label, idx) => {
                        const done = idx < progressIdx;
                        const active = idx === progressIdx;
                        return (
                          <div
                            key={label}
                            className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                              active
                                ? "bg-white font-semibold text-[#1D4ED8] shadow-2xs"
                                : done
                                  ? "text-emerald-700"
                                  : "text-[#94A3B8]"
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                done
                                  ? "bg-emerald-600 text-white"
                                  : active
                                    ? "bg-[#2563EB] text-white animate-pulse"
                                    : "bg-slate-200 text-slate-500"
                              }`}
                            >
                              {done ? "✓" : idx + 1}
                            </span>
                            <span className="leading-snug">{label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </Card>

            {/* Results & Interactive Plan Builder */}
            {report && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* Live Interactive KPI Strip + Payback Curve */}
                <div className="grid gap-4 xl:grid-cols-12">
                  <Card className="border-[#E2E8F0] bg-white p-5 xl:col-span-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-semibold text-[#0F172A]">
                          自訂 KOL 企劃即時試算
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          點選下方 KOL 卡即時重算預算、ROAS 與回本期
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAutoPickOptimal}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#EFF6FF] px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE] cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        AI 最佳組合
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                        <div className="text-[11px] text-[#64748B]">已選投放預算</div>
                        <div
                          className={`mt-1 text-lg font-bold tabular-nums ${
                            isOverBudget ? "text-[#E11D48]" : "text-[#0F172A]"
                          }`}
                        >
                          <AnimatedNumber value={totalSpend} prefix="HK$" />
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {pickedNames.length} 位 KOL · 佔預算 {Math.round(utilPct)}%
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                        <div className="text-[11px] text-[#64748B]">基準預測 ROAS</div>
                        <div className="mt-1 text-lg font-bold text-[#059669] tabular-nums">
                          {activeBase?.roas !== null && activeBase?.roas !== undefined ? (
                            <AnimatedNumber value={activeBase.roas} suffix="×" decimals={2} />
                          ) : (
                            "—"
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          預估營業額 {formatHkd(activeBase?.attributed_revenue_hkd)}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                        <div className="text-[11px] text-[#64748B]">預計回本期</div>
                        <div className="mt-1 text-lg font-bold text-[#2563EB] tabular-nums">
                          {activeBase?.payback_days !== null && activeBase?.payback_days !== undefined ? (
                            <AnimatedNumber value={activeBase.payback_days} suffix=" 日" />
                          ) : (
                            "—"
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {activeBase?.payback_weeks
                            ? `約 ${activeBase.payback_weeks} 星期回本`
                            : "需調整預算或報價"}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                        <div className="text-[11px] text-[#64748B]">預估點擊 / 轉化</div>
                        <div className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
                          {activeBase?.expected_clicks !== undefined ? (
                            <AnimatedNumber value={activeBase.expected_clicks} />
                          ) : (
                            "—"
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          約 {formatNumber(activeBase?.expected_conversions)} 宗轉化
                        </div>
                      </div>
                    </div>

                    {/* Save Custom Plan Bar */}
                    <div className="flex gap-2 border-t border-[#F1F5F9] pt-3">
                      <Input
                        value={planNameInput}
                        onChange={(e) => setPlanNameInput(e.target.value)}
                        placeholder="為呢個企劃命名以作儲存…"
                        className="h-9 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => void handleSavePlan()}
                        disabled={savingPlan || pickedNames.length === 0}
                        className="shrink-0"
                      >
                        <BookmarkCheck className="h-3.5 w-3.5" />
                        {savingPlan ? "儲存中" : "儲存企劃"}
                      </Button>
                    </div>
                    {saveSuccess && (
                      <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                        <span>{saveSuccess}</span>
                        <button
                          type="button"
                          onClick={() => setNav("plans")}
                          className="font-semibold underline cursor-pointer"
                        >
                          前往追蹤 →
                        </button>
                      </div>
                    )}
                  </Card>

                  {/* 30-Day Cumulative Payback Curve (Recharts) */}
                  <Card className="border-[#E2E8F0] bg-white p-5 xl:col-span-7 flex flex-col justify-between">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#0F172A]">
                          30 日累計毛利回本曲線
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          藍線超越紅色虛線即代表廣告投放正式回本
                          {simulating ? " · 重算中…" : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-[#2563EB]">
                          <span className="h-2 w-2 rounded-full bg-[#2563EB]" /> 累計毛利 (HK$)
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#E11D48]">
                          <span className="h-2 w-2 rounded-full bg-[#E11D48]" /> 投放成本線
                        </span>
                      </div>
                    </div>

                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={paybackCurveData}
                          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                          <XAxis
                            dataKey="day"
                            tickFormatter={(d) => `D${d}`}
                            tick={{ fontSize: 11, fill: "#64748B" }}
                            interval={4}
                          />
                          <YAxis
                            tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                            tick={{ fontSize: 11, fill: "#64748B" }}
                            width={48}
                          />
                          <Tooltip
                            formatter={(val: unknown) => [formatHkd(Number(val)), "金額"]}
                            labelFormatter={(d) => `第 ${d} 日`}
                            contentStyle={{
                              borderRadius: "10px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                          {totalSpend > 0 && (
                            <ReferenceLine
                              y={totalSpend}
                              stroke="#E11D48"
                              strokeDasharray="4 4"
                              label={{
                                value: `回本線 ${formatHkd(totalSpend)}`,
                                position: "insideTopRight",
                                fill: "#E11D48",
                                fontSize: 11,
                              }}
                            />
                          )}
                          <Area
                            type="monotone"
                            dataKey="cumulative_profit_hkd"
                            stroke="#2563EB"
                            strokeWidth={2.5}
                            fill="url(#profitGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    {/* 3 Sensitivity Pills */}
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#F1F5F9] pt-3 text-xs">
                      {(["conservative", "base", "optimistic"] as const).map((k) => {
                        const sc = (activeSim?.scenarios ?? report.scenarios)[k];
                        return (
                          <div key={k} className="rounded-lg bg-[#F8FAFC] px-3 py-2">
                            <div className="text-[11px] text-[#64748B]">{sc.label}</div>
                            <div className="mt-0.5 flex items-baseline justify-between">
                              <span className="font-semibold text-[#0F172A] tabular-nums">
                                {sc.roas !== null && sc.roas !== undefined ? `${sc.roas}× ROAS` : "—"}
                              </span>
                              <span className="text-[11px] text-[#2563EB] tabular-nums">
                                {sc.payback_days ? `${sc.payback_days}日回本` : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                </div>

                {/* Interactive KOL Recommendation Cards + Filter/Sort + PK Compare */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-[#0F172A]">
                        探索到的香港創作者（顯示 {filteredSortedKols.length} / {report.kol_recommendations.length} 位）
                      </h2>
                      <p className="text-xs text-[#64748B]">
                        支援即時搜尋、按觀看／報價／性價比排序、1 鍵加入 PK 對比，或點擊「完整檔案」檢視影片走勢與跨平台連結。
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {pkCompareNames.length > 0 && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => setPkCompareOpen(true)}
                          className="rounded-xl bg-indigo-600 hover:bg-indigo-700"
                        >
                          <GitCompare className="h-3.5 w-3.5" />
                          開始 PK 對比 ({pkCompareNames.length}/3)
                        </Button>
                      )}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowAudit((v) => !v)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                        >
                          <Info className="h-3.5 w-3.5" />
                          審計詳情
                        </button>
                        {showAudit && (
                          <div className="absolute right-0 top-9 z-20 w-72 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs shadow-lg space-y-1.5">
                            <div className="font-semibold text-[#0F172A]">公開數據擷取溯源</div>
                            <div className="flex justify-between text-[#64748B]">
                              <span>影片證據數</span>
                              <span className="font-mono text-[#0F172A]">
                                {report.provenance.kol_videos_scraped}
                              </span>
                            </div>
                            <div className="flex justify-between text-[#64748B]">
                              <span>香港媒體文章</span>
                              <span className="font-mono text-[#0F172A]">
                                {report.provenance.hk_editorial_articles_scraped}
                              </span>
                            </div>
                            <div className="flex justify-between text-[#64748B]">
                              <span>溯源編號</span>
                              <span className="font-mono text-[11px] text-[#0F172A]">
                                {report.provenance.linked_job_id.slice(0, 12)}…
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Discovery Search, Pricing Filter & Sort Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-white/80 p-3 backdrop-blur-md">
                    <div className="relative min-w-[200px] flex-1">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                      <input
                        value={kolSearch}
                        onChange={(e) => setKolSearch(e.target.value)}
                        placeholder="搜尋創作者名稱、影片標題或 AI 標籤…"
                        className="h-8 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: "全部" },
                          { id: "verified", label: "已核實 Track B" },
                          { id: "estimate", label: "市場基準估算" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setKolPricingFilter(f.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                            kolPricingFilter === f.id
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                      <select
                        value={kolSortBy}
                        onChange={(e) =>
                          setKolSortBy(e.target.value as "views" | "quote_asc" | "roi" | "videos")
                        }
                        className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                      >
                        <option value="views">排序：最高觀看次數</option>
                        <option value="roi">排序：最高性價比 (Views/HK$)</option>
                        <option value="quote_asc">排序：最低報價優先</option>
                        <option value="videos">排序：最多相關影片</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredSortedKols.map((kol) => {
                      const picked = pickedNames.includes(kol.creator_name);
                      const isVerified = kol.pricing_basis === "verified_track_b";
                      const inPk = pkCompareNames.includes(kol.creator_name);
                      return (
                        <motion.div
                          key={kol.creator_name}
                          layout
                          whileHover={{ y: -2 }}
                          transition={{ duration: 0.16 }}
                          className={`rounded-2xl border bg-white p-4 transition-shadow ${
                            picked
                              ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-sm"
                              : "border-[#E2E8F0] hover:border-[#CBD5E1] hover:shadow-xs"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-sm font-semibold text-[#0F172A]">
                                  {kol.creator_name}
                                </h3>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                  {kol.platform}
                                </span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                    isVerified
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {isVerified ? "已核實報價" : "市場基準估算"}
                                </span>
                              </div>
                              <p className="mt-1 line-clamp-1 text-xs text-[#64748B]">
                                {kol.sample_title}
                              </p>
                            </div>

                            <div className="shrink-0 text-right">
                              <div className="text-sm font-bold text-[#0F172A] tabular-nums">
                                {formatHkd(kol.quote_hkd)}
                              </div>
                              <div className="text-[11px] text-[#64748B] tabular-nums">
                                {formatNumber(kol.observed_views)} 次觀看
                              </div>
                            </div>
                          </div>

                          {/* AI Insight snippet if available */}
                          {kol.ai_insight?.brand_fit_notes && (
                            <div className="mt-3 rounded-xl bg-[#F8FAFC] px-3 py-2 text-xs text-[#334155]">
                              <span className="mr-1.5 inline-flex items-center gap-1 font-semibold text-[#2563EB]">
                                <Sparkles className="h-3 w-3" />
                                AI 商業點評：
                              </span>
                              <span className="line-clamp-2">{kol.ai_insight.brand_fit_notes}</span>
                            </div>
                          )}

                          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
                            <div className="flex items-center gap-3 text-[11px] text-[#64748B] tabular-nums">
                              <span>香港受眾 ~{Math.round(kol.hk_audience_share * 100)}%</span>
                              <span>·</span>
                              <span>互動率 {(kol.interaction_rate * 100).toFixed(1)}%</span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => togglePkCompare(kol.creator_name)}
                                disabled={!inPk && pkCompareNames.length >= 3}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                                  inPk
                                    ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                    : "border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]"
                                }`}
                                title="加入 2-3 位 KOL 並排 PK 對比"
                              >
                                <GitCompare className="h-3 w-3" />
                                {inPk ? "已PK" : "PK"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveKol(kol)}
                                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] cursor-pointer"
                              >
                                完整檔案
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleKolSelection(kol.creator_name)}
                                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                  picked
                                    ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                                    : "bg-[#0F172A] text-white hover:bg-[#1E293B]"
                                }`}
                              >
                                {picked ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    已加入企劃
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3.5 w-3.5" />
                                    加入企劃
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {!report && !analyzing && (
              <Card className="border-dashed border-[#CBD5E1] bg-white/70 p-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <TrendingUp className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                  輸入關鍵字開始探索香港 KOL 與回本試算
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#64748B]">
                  點擊上方快捷範例（例如「深水埗點心」或「保濕精華」）並按「開始即時分析」，即可體驗全自動公開數據擷取與互動企劃配搭。
                </p>
              </Card>
            )}
          </>
        )}

        {/* SAVED PLANS & POST-CAMPAIGN ROI TRACKING VIEW */}
        {nav === "plans" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
                  已儲存企劃與投放成效追蹤
                </h1>
                <p className="mt-1 text-sm text-[#64748B]">
                  對比不同 KOL 企劃方案，並於投放完成後錄入實際數據，檢視預測與實際 ROAS 差異。
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setNav("discover")}>
                <Plus className="h-3.5 w-3.5" />
                建立新企劃
              </Button>
            </div>

            {roiComparisonData.length > 0 && (
              <Card className="border-[#E2E8F0] bg-white p-5">
                <h2 className="mb-3 text-sm font-semibold text-[#0F172A]">
                  預測 ROAS vs 實際 ROAS 表現對比
                </h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={roiComparisonData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} />
                      <YAxis tickFormatter={(v) => `${v}×`} tick={{ fontSize: 11, fill: "#64748B" }} />
                      <Tooltip />
                      <Bar dataKey="predicted" name="預測 ROAS" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="actual" name="實際 ROAS" fill="#10B981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}

            {/* Side-by-Side Comparison Panel when 2 plans selected */}
            {comparedPlans.length === 2 && (
              <Card className="border-[#BFDBFE] bg-[#EFF6FF]/40 p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#1D4ED8]">
                    雙方案並排對比
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCompareIds([])}
                    className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    清除對比
                  </button>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {comparedPlans.map((p) => (
                    <div key={p.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2">
                      <div className="font-semibold text-sm text-[#0F172A]">{p.name}</div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[#64748B]">預算：</span>
                          <strong className="tabular-nums">{formatHkd(p.budget_hkd)}</strong>
                        </div>
                        <div>
                          <span className="text-[#64748B]">KOL 數：</span>
                          <strong className="tabular-nums">{p.selected_kols.length} 位</strong>
                        </div>
                        <div>
                          <span className="text-[#64748B]">預測 ROAS：</span>
                          <strong className="text-[#059669] tabular-nums">
                            {p.predicted_summary.expected_roas !== null &&
                            p.predicted_summary.expected_roas !== undefined
                              ? `${p.predicted_summary.expected_roas}×`
                              : "—"}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#64748B]">實際 ROAS：</span>
                          <strong className="text-[#2563EB] tabular-nums">
                            {p.actual_roas !== null ? `${p.actual_roas}×` : "未錄入"}
                          </strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {savedPlans.length === 0 ? (
              <Card className="p-10 text-center text-sm text-[#64748B]">
                暫未有已儲存嘅企劃。請先喺「探索與企劃配搭」挑選 KOL 並按「儲存企劃」。
              </Card>
            ) : (
              <div className="grid gap-4">
                {savedPlans.map((plan) => {
                  const isComparing = compareIds.includes(plan.id);
                  const isEditingActuals = actualsPlanId === plan.id;
                  return (
                    <Card key={plan.id} className="border-[#E2E8F0] bg-white p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#0F172A]">{plan.name}</h3>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                              {plan.sector}
                            </span>
                            {plan.actual_roas !== null && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                已錄入實際成效 · {plan.actual_roas}× ROAS
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#64748B]">
                            關鍵字：{plan.keyword} · 平台：{plan.platforms.join(", ")} ·{" "}
                            {plan.selected_kols.length} 位 KOL
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant={isComparing ? "primary" : "secondary"}
                            onClick={() =>
                              setCompareIds((prev) =>
                                prev.includes(plan.id)
                                  ? prev.filter((id) => id !== plan.id)
                                  : [...prev.slice(-1), plan.id]
                              )
                            }
                          >
                            <Layers className="h-3.5 w-3.5" />
                            {isComparing ? "已選對比" : "加入對比"}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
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
                            錄入實際成效
                          </Button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePlan(plan.id)}
                            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-rose-50 hover:text-[#E11D48] cursor-pointer"
                            title="刪除企劃"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                        <div className="rounded-xl bg-[#F8FAFC] p-3">
                          <div className="text-[#64748B]">預計投放</div>
                          <div className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                            {formatHkd(plan.predicted_summary.total_spend_hkd ?? plan.budget_hkd)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8FAFC] p-3">
                          <div className="text-[#64748B]">預測 ROAS / 回本</div>
                          <div className="mt-0.5 font-semibold text-[#059669] tabular-nums">
                            {plan.predicted_summary.expected_roas !== null &&
                            plan.predicted_summary.expected_roas !== undefined
                              ? `${plan.predicted_summary.expected_roas}×`
                              : "—"}{" "}
                            /{" "}
                            {plan.predicted_summary.payback_days
                              ? `${plan.predicted_summary.payback_days}日`
                              : "—"}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8FAFC] p-3">
                          <div className="text-[#64748B]">實際營業額</div>
                          <div className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                            {formatHkd(plan.actual_revenue_hkd)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8FAFC] p-3">
                          <div className="text-[#64748B]">實際點擊 / 轉化</div>
                          <div className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                            {formatNumber(plan.actual_clicks)} / {formatNumber(plan.actual_conversions)}
                          </div>
                        </div>
                      </div>

                      {isEditingActuals && (
                        <form
                          onSubmit={handleSaveActuals}
                          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
                        >
                          <div className="text-xs font-semibold text-[#0F172A]">
                            錄入投放後實際結果（對比預測表現）
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-4">
                            <Input
                              type="number"
                              placeholder="實際花費 (HK$)"
                              value={actualSpend}
                              onChange={(e) => setActualSpend(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder="實際點擊數"
                              value={actualClicks}
                              onChange={(e) => setActualClicks(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder="實際轉化數"
                              value={actualConversions}
                              onChange={(e) => setActualConversions(e.target.value)}
                              required
                            />
                            <Input
                              type="number"
                              placeholder="實際營業額 (HK$)"
                              value={actualRevenue}
                              onChange={(e) => setActualRevenue(e.target.value)}
                              required
                            />
                          </div>
                          <div className="flex gap-2">
                            <Input
                              placeholder="備註（例如：週末門市人流明顯上升）"
                              value={actualNotes}
                              onChange={(e) => setActualNotes(e.target.value)}
                            />
                            <Button type="submit" size="sm">
                              儲存成效
                            </Button>
                          </div>
                        </form>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* EXECUTIVE ADVERTISER MONEY & DECISION REPORT VIEW */}
        {nav === "report" && (
          <div className="space-y-6">
            {!report ? (
              <Card className="p-10 text-center text-sm text-[#64748B]">
                請先於「探索與企劃配搭」執行一次分析，系統即會自動生成完整商業決策與投資回報報告。
              </Card>
            ) : (
              (() => {
                const reportScenarios = activeSim?.scenarios ?? report.scenarios;
                const repBase = reportScenarios.base;
                const repCons = reportScenarios.conservative;
                const repOpt = reportScenarios.optimistic;
                const repKolBreakdown = activeSim?.kol_breakdown ?? report.kol_breakdown ?? [];
                const repViews =
                  activeSim?.estimated_impressions ?? report.executive_summary.expected_impressions;
                const repNetProfit =
                  repBase.net_profit_hkd ?? repBase.contribution_profit_hkd - totalSpend;
                const repRoiPct =
                  repBase.contribution_roi !== null && repBase.contribution_roi !== undefined
                    ? `${(repBase.contribution_roi * 100).toFixed(1)}%`
                    : "—";
                const exportParams = new URLSearchParams();
                pickedNames.forEach((name) => exportParams.append("kol", name));
                const aovNum = Number(aovInput);
                const marginNum = Number(marginPctInput);
                if (Number.isFinite(aovNum) && aovNum >= 1) exportParams.set("aov", String(aovNum));
                if (Number.isFinite(marginNum) && marginNum >= 5 && marginNum <= 100) {
                  exportParams.set("margin", String(Number((marginNum / 100).toFixed(4))));
                }
                const exportQuery = exportParams.toString();

                return (
                  <>
                    <Card className="border-[#E2E8F0] bg-white p-6 space-y-6">
                      {/* Report Header + Export Buttons */}
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <span className="rounded-full bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                            廣告主投資回報與決策報告
                          </span>
                          <h1 className="mt-2 text-xl font-bold tracking-tight text-[#0F172A]">
                            {report.query.keyword} · 商業回報與 KOL 貢獻分析
                          </h1>
                          <p className="mt-1 text-xs text-[#64748B]">
                            行業：{report.query.sector_label_zh ?? report.query.sector} · 預算上限：
                            {formatHkd(report.query.budget_hkd)} · 已選{" "}
                            <strong className="text-[#0F172A]">{pickedNames.length}</strong> 位 KOL
                            {simulating ? " · 確定性重算中…" : ""}
                          </p>
                        </div>

                        {runId && (
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={`/api/harbourline/analyze/${runId}/export?format=html${
                                exportQuery ? `&${exportQuery}` : ""
                              }`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E293B]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              列印 / 儲存 PDF 報告
                            </a>
                            <a
                              href={`/api/harbourline/analyze/${runId}/export?format=csv${
                                exportQuery ? `&${exportQuery}` : ""
                              }`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5" />
                              匯出明細 CSV
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Interactive Product Price (AOV) & Gross Margin % Adjuster */}
                      <div className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF]/50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="text-xs font-bold text-[#1E3A8A]">
                              產品定價與毛利假設（即時重算利潤與匯出報告）
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#3B82F6]">
                              按你嘅實際產品售價 (AOV) 及毛利率調整，所有金額以純確定性 Python 財務公式計算。
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-medium text-[#1E3A8A] whitespace-nowrap">
                                產品單價 AOV (HK$)
                              </label>
                              <Input
                                type="number"
                                min={10}
                                step={10}
                                value={aovInput}
                                onChange={(e) =>
                                  handleApplyMoneyAdjuster(e.target.value, marginPctInput)
                                }
                                className="h-8 w-28 bg-white text-xs font-semibold tabular-nums"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-medium text-[#1E3A8A] whitespace-nowrap">
                                毛利率 (%)
                              </label>
                              <Input
                                type="number"
                                min={5}
                                max={100}
                                step={5}
                                value={marginPctInput}
                                onChange={(e) =>
                                  handleApplyMoneyAdjuster(aovInput, e.target.value)
                                }
                                className="h-8 w-20 bg-white text-xs font-semibold tabular-nums"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Core Advertiser Money KPI Cards */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                          <div className="text-[11px] font-medium text-[#64748B]">
                            投放總成本 (Spend)
                          </div>
                          <div
                            className={`mt-1 text-lg font-bold tabular-nums ${
                              isOverBudget ? "text-[#E11D48]" : "text-[#0F172A]"
                            }`}
                          >
                            {formatHkd(totalSpend)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            預算使用率 {Math.round(utilPct)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                          <div className="text-[11px] font-medium text-[#64748B]">
                            預計總觀看 / 點擊
                          </div>
                          <div className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
                            {formatNumber(repViews)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            約 {formatNumber(Math.round(repBase.expected_clicks))} 點擊 ·{" "}
                            {repBase.expected_conversions.toFixed(1)} 單
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                          <div className="text-[11px] font-medium text-[#64748B]">
                            預計帶動營業額 (Revenue)
                          </div>
                          <div className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
                            {formatHkd(repBase.attributed_revenue_hkd)}
                          </div>
                          <div className="mt-0.5 text-[11px] font-medium text-[#059669] tabular-nums">
                            預期 ROAS {repBase.roas !== null ? `${repBase.roas}×` : "—"}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                          <div className="text-[11px] font-medium text-[#64748B]">
                            扣除廣告費淨利潤
                          </div>
                          <div
                            className={`mt-1 text-lg font-bold tabular-nums ${
                              repNetProfit >= 0 ? "text-[#059669]" : "text-[#E11D48]"
                            }`}
                          >
                            {formatSignedHkd(repNetProfit)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            淨 ROI {repRoiPct}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                          <div className="text-[11px] font-medium text-[#64748B]">
                            回本門檻 / 回本期
                          </div>
                          <div className="mt-1 text-lg font-bold text-[#2563EB] tabular-nums">
                            {repBase.break_even_orders !== null &&
                            repBase.break_even_orders !== undefined
                              ? `${repBase.break_even_orders} 單回本`
                              : "—"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            {repBase.payback_days
                              ? `預計 ${repBase.payback_days} 日回本`
                              : "30 日內未回本"}
                          </div>
                        </div>
                      </div>

                      {/* Upside Potential (Optimistic) vs Conservative Floor Table */}
                      <div className="space-y-2.5">
                        <div>
                          <h2 className="text-sm font-bold text-[#0F172A]">
                            收益潛力區間（保守底線 vs 基準預測 vs 樂觀潛力）
                          </h2>
                          <p className="text-xs text-[#64748B]">
                            讓廣告主清楚掌握最差防守底線、預期常態表現與爆片上升空間。
                          </p>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                              <tr>
                                <th className="px-3.5 py-2.5 font-semibold">情境</th>
                                <th className="px-3 py-2.5 text-right font-semibold">預計觀看</th>
                                <th className="px-3 py-2.5 text-right font-semibold">預計點擊</th>
                                <th className="px-3 py-2.5 text-right font-semibold">預計訂單</th>
                                <th className="px-3 py-2.5 text-right font-semibold">帶動營業額</th>
                                <th className="px-3 py-2.5 text-right font-semibold">
                                  扣除廣告費淨利潤
                                </th>
                                <th className="px-3 py-2.5 text-right font-semibold">ROAS</th>
                                <th className="px-3 py-2.5 text-right font-semibold">回本期</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {[
                                { item: repCons, highlight: false },
                                { item: repBase, highlight: true },
                                { item: repOpt, highlight: false },
                              ].map(({ item, highlight }) => {
                                const np =
                                  item.net_profit_hkd ??
                                  item.contribution_profit_hkd - totalSpend;
                                return (
                                  <tr
                                    key={item.label}
                                    className={highlight ? "bg-[#EFF6FF]/40 font-medium" : "bg-white"}
                                  >
                                    <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">
                                      {item.label}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {formatNumber(item.expected_views ?? repViews)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {formatNumber(Math.round(item.expected_clicks))}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {item.expected_conversions.toFixed(1)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {formatHkd(item.attributed_revenue_hkd)}
                                    </td>
                                    <td
                                      className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                                        np >= 0 ? "text-[#059669]" : "text-[#E11D48]"
                                      }`}
                                    >
                                      {formatSignedHkd(np)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {item.roas !== null ? `${item.roas}×` : "—"}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                      {item.payback_days ? `${item.payback_days} 日` : "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Per-KOL Contribution & Active Media Breakdown Table */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-bold text-[#0F172A]">
                              已選 KOL 收益貢獻與活躍媒體明細（{repKolBreakdown.length} 位）
                            </h2>
                            <p className="text-xs text-[#64748B]">
                              每位創作者嘅媒體渠道、單次成本 (CPM / CPC)、預期帶動營業額、淨利潤及推薦理由。
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setNav("discover")}
                          >
                            調整已選 KOL
                          </Button>
                        </div>

                        {repKolBreakdown.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#64748B]">
                            尚未挑選任何 KOL。請返回「探索與企劃配搭」點選至少一位創作者。
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                                <tr>
                                  <th className="px-3.5 py-2.5 font-semibold">創作者 / 內容形式</th>
                                  <th className="px-3 py-2.5 font-semibold">使用媒體與平台</th>
                                  <th className="px-3 py-2.5 text-right font-semibold">報價</th>
                                  <th className="px-3 py-2.5 text-right font-semibold">
                                    預計觀看 / CPM
                                  </th>
                                  <th className="px-3 py-2.5 text-right font-semibold">
                                    點擊 / CPC
                                  </th>
                                  <th className="px-3 py-2.5 text-right font-semibold">帶動營業額</th>
                                  <th className="px-3 py-2.5 text-right font-semibold">
                                    淨利潤 / ROI
                                  </th>
                                  <th className="px-3.5 py-2.5 font-semibold">選擇理由</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#F1F5F9]">
                                {repKolBreakdown.map((row) => (
                                  <tr key={row.creator_name} className="bg-white align-top">
                                    <td className="px-3.5 py-3">
                                      <div className="font-semibold text-[#0F172A]">
                                        {row.sample_url ? (
                                          <a
                                            href={row.sample_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 hover:text-[#2563EB]"
                                          >
                                            {row.creator_name}
                                            <ExternalLink className="h-3 w-3 text-[#94A3B8]" />
                                          </a>
                                        ) : (
                                          row.creator_name
                                        )}
                                      </div>
                                      <div className="mt-0.5 text-[11px] text-[#64748B]">
                                        {row.recommended_format}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3">
                                      <div className="flex flex-wrap gap-1">
                                        {row.active_media.map((m) => (
                                          <span
                                            key={m}
                                            className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                                          >
                                            {m}
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                                      <div className="font-semibold text-[#0F172A]">
                                        {formatHkd(row.quote_hkd)}
                                      </div>
                                      <div className="text-[10px] text-[#64748B]">
                                        {row.pricing_basis === "verified_track_b"
                                          ? "已核實報價"
                                          : "市場估算價"}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                                      <div>{formatNumber(row.expected_views)}</div>
                                      <div className="text-[10px] text-[#64748B]">
                                        CPM {row.cpm_hkd ? `HK$${Math.round(row.cpm_hkd)}` : "—"}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                                      <div>{formatNumber(Math.round(row.expected_clicks))}</div>
                                      <div className="text-[10px] text-[#64748B]">
                                        CPC {row.cpc_hkd ? `HK$${row.cpc_hkd.toFixed(1)}` : "—"}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                                      <div className="font-semibold text-[#0F172A]">
                                        {formatHkd(row.expected_revenue_hkd)}
                                      </div>
                                      <div className="text-[10px] text-[#64748B]">
                                        約 {row.expected_orders.toFixed(1)} 單
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                                      <div
                                        className={`font-bold ${
                                          row.net_profit_hkd >= 0
                                            ? "text-[#059669]"
                                            : "text-[#E11D48]"
                                        }`}
                                      >
                                        {formatSignedHkd(row.net_profit_hkd)}
                                      </div>
                                      <div className="text-[10px] text-[#64748B]">
                                        ROI{" "}
                                        {row.individual_roi_pct !== null
                                          ? `${row.individual_roi_pct}%`
                                          : "—"}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-3 max-w-[240px] text-[11px] leading-relaxed text-[#475569]">
                                      {row.rationale}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* HK Editorial Headlines */}
                      {report.sector_trends.editorial_headlines.length > 0 && (
                        <div className="space-y-2">
                          <h2 className="text-sm font-semibold text-[#0F172A]">
                            同期香港媒體熱話參考
                          </h2>
                          <div className="divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0]">
                            {report.sector_trends.editorial_headlines.map((h, idx) => (
                              <a
                                key={`${h.url}-${idx}`}
                                href={h.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-[#F8FAFC]"
                              >
                                <span className="truncate font-medium text-[#0F172A]">
                                  {h.title}
                                </span>
                                <span className="flex shrink-0 items-center gap-1 text-[#64748B]">
                                  {h.publisher}
                                  <ExternalLink className="h-3 w-3" />
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </Card>
                  </>
                );
              })()
            )}
          </div>
        )}
      </div>

      {/* Side-by-Side PK Compare Modal */}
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
