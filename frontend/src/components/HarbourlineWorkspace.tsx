import { FormEvent, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Layers,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import {
  api,
  ApiError,
  type CampaignItem,
  type DecisionReport,
  type PaybackScenarioItem,
  type UserProfile,
} from "../lib/api";

const SECTORS = [
  { id: "Dining", label: "Dining & F&B", sample: "深水埗點心" },
  { id: "Skincare", label: "Skincare & Beauty", sample: "香港防曬" },
  { id: "Tech", label: "Tech & Gadgets", sample: "藍牙耳機評測" },
  { id: "Fashion", label: "Fashion & Retail", sample: "香港穿搭" },
  { id: "Fitness", label: "Fitness & Wellness", sample: "香港健身" },
  { id: "Travel", label: "Travel & Staycation", sample: "香港Staycation" },
];

const PROGRESS_STEPS = [
  "Discovering live HK KOL channels & trending topics",
  "Collecting public video & editorial data via Scrapling",
  "Running AI commercial fit & risk analysis",
  "Computing optimal budget split, ROAS & payback period",
];

export function HarbourlineWorkspace({
  user,
  onError,
}: {
  user: UserProfile;
  campaigns: CampaignItem[];
  onCampaignCreated: (c: CampaignItem) => void;
  onError: (msg: string | null) => void;
}) {
  const [sector, setSector] = useState("Dining");
  const [keyword, setKeyword] = useState("深水埗點心");
  const [budgetHkd, setBudgetHkd] = useState("20000");
  const [goal, setGoal] = useState<"awareness" | "conversions" | "store_visits">("conversions");
  const [language, setLanguage] = useState<"Cantonese" | "English">("Cantonese");

  const [loading, setLoading] = useState(false);
  const [progressIdx, setProgressIdx] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const [cachedHit, setCachedHit] = useState(false);
  const [report, setReport] = useState<DecisionReport | null>(null);

  const [editingCreator, setEditingCreator] = useState<string | null>(null);
  const [quoteInput, setQuoteInput] = useState("10000");
  const [upgradingQuote, setUpgradingQuote] = useState(false);

  const [ctrPct, setCtrPct] = useState("1.8");
  const [cvrPct, setCvrPct] = useState("3.2");
  const [orderVal, setOrderVal] = useState("280");
  const [marginPct, setMarginPct] = useState("55");
  const [customScenario, setCustomScenario] = useState<PaybackScenarioItem | null>(null);

  useEffect(() => {
    if (!loading) return;
    setProgressIdx(0);
    const id = window.setInterval(() => {
      setProgressIdx((prev) => (prev < PROGRESS_STEPS.length - 1 ? prev + 1 : prev));
    }, 1400);
    return () => window.clearInterval(id);
  }, [loading]);

  const handleAnalyze = async (e: FormEvent, forceRefresh = false) => {
    e.preventDefault();
    if (!keyword.trim()) return;
    onError(null);
    setLoading(true);
    setCustomScenario(null);
    try {
      const res = await api.analyzeCampaign({
        sector,
        keyword: keyword.trim(),
        budget_hkd: Math.max(3000, Number(budgetHkd) || 20000),
        goal,
        language,
        force_refresh: forceRefresh,
      });
      setRunId(res.run_id);
      setCachedHit(res.cached);
      setReport(res.report);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to analyze campaign");
    } finally {
      setLoading(false);
    }
  };

  const handleUpgradeQuote = async (creatorName: string) => {
    if (!runId) return;
    setUpgradingQuote(true);
    onError(null);
    try {
      const res = await api.upgradeKolQuote(runId, creatorName, Math.max(500, Number(quoteInput) || 10000));
      setReport(res.report);
      setEditingCreator(null);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to upgrade quote");
    } finally {
      setUpgradingQuote(false);
    }
  };

  const handleRecalcScenario = async (e: FormEvent) => {
    e.preventDefault();
    if (!report) return;
    onError(null);
    try {
      const res = await api.calculateScenario({
        impressions: report.executive_summary.expected_impressions,
        ctr: (Number(ctrPct) || 0) / 100,
        cvr: (Number(cvrPct) || 0) / 100,
        value_per_conversion_hkd: Number(orderVal) || 0,
        spend_hkd: report.executive_summary.allocated_budget_hkd,
        contribution_margin: (Number(marginPct) || 0) / 100,
      });
      setCustomScenario(res);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Scenario calculation failed");
    }
  };

  return (
    <div className="space-y-8">
      {/* Google Trends-Style Advertiser Hero */}
      <Card className="overflow-hidden border-[#E4E4E7] bg-white p-6 sm:p-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="space-y-2 text-center">
            <div className="inline-flex items-center gap-2">
              <Badge tone="blue">Harbourline Advertiser Intelligence</Badge>
              <Badge tone="neutral">
                <Building2 className="h-3 w-3" />
                {user.company_name}
              </Badge>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#09090B] sm:text-3xl">
              Explore KOLs, Platforms & ROI for Your Next Campaign
            </h1>
            <p className="text-sm text-[#71717A]">
              Pick your sector and product keyword. Harbourline automatically scrapes live HK creators & media, computes your optimal budget split, and estimates payback time.
            </p>
          </div>

          {/* Sector Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {SECTORS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSector(s.id);
                  setKeyword(s.sample);
                }}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  sector === s.id
                    ? "border-[#2563EB] bg-[#2563EB] text-white shadow-xs"
                    : "border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:bg-white"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Main Search Form */}
          <form onSubmit={(e) => void handleAnalyze(e, false)} className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-[#A1A1AA]" />
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Enter product, dish, or topic (e.g. 深水埗點心, 香港防曬, 咖啡機)…"
                  className="h-10 pl-10 text-sm"
                  required
                />
              </div>
              <Button type="submit" disabled={loading} className="h-10 px-6">
                <TrendingUp className="h-4 w-4" />
                {loading ? "Analyzing Live Market…" : "Analyze & Find KOLs"}
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#71717A]">
                  Campaign Budget (HK$)
                </label>
                <Input
                  type="number"
                  min={3000}
                  step={1000}
                  value={budgetHkd}
                  onChange={(e) => setBudgetHkd(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#71717A]">Primary Goal</label>
                <select
                  value={goal}
                  onChange={(e) =>
                    setGoal(e.target.value as "awareness" | "conversions" | "store_visits")
                  }
                  className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-sm text-[#09090B]"
                >
                  <option value="conversions">Sales & Conversions (ROI Focus)</option>
                  <option value="store_visits">Local Store Visits (HK Footfall)</option>
                  <option value="awareness">Brand Awareness & Reach</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#71717A]">Market & Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as "Cantonese" | "English")}
                  className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-sm text-[#09090B]"
                >
                  <option value="Cantonese">Hong Kong · Cantonese (廣東話)</option>
                  <option value="English">Hong Kong · English</option>
                </select>
              </div>
            </div>
          </form>

          {loading && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-[#1D4ED8]">
                <span>{PROGRESS_STEPS[progressIdx]}</span>
                <span className="tabular-nums">
                  Step {progressIdx + 1} / {PROGRESS_STEPS.length}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all duration-500 ease-out"
                  style={{ width: `${((progressIdx + 1) / PROGRESS_STEPS.length) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Full Paid-Grade Decision Report */}
      {report && runId && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="blue">{report.query.sector}</Badge>
              <Badge tone="neutral">Keyword: {report.query.keyword}</Badge>
              <Badge tone="emerald">
                {report.provenance.kol_videos_scraped} live KOL videos ·{" "}
                {report.provenance.hk_editorial_articles_scraped} HK articles
              </Badge>
              {cachedHit && <Badge tone="neutral">Cached (15m)</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={(e) => void handleAnalyze(e, true)}
              >
                Live Refresh
              </Button>
              <a
                href={`/api/harbourline/analyze/${runId}/export?format=html`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-medium text-white hover:bg-[#27272A]"
              >
                <Download className="h-3.5 w-3.5" />
                Printable Proposal
              </a>
              <a
                href={`/api/harbourline/analyze/${runId}/export?format=json`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#09090B] hover:bg-[#F4F4F5]"
              >
                JSON
              </a>
            </div>
          </div>

          {/* 1. Executive KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Best Platform</div>
              <div className="mt-1.5 text-lg font-semibold text-[#09090B]">
                {report.executive_summary.recommended_platform}
              </div>
              <div className="mt-1 text-[11px] text-[#059669]">Highest fit for {report.query.sector}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Optimal Spend</div>
              <div className="mt-1.5 text-lg font-semibold tabular-nums text-[#09090B]">
                HK${report.executive_summary.allocated_budget_hkd.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[#71717A]">
                Across {report.executive_summary.selected_kol_count} KOL placement(s)
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Expected Clicks</div>
              <div className="mt-1.5 text-lg font-semibold tabular-nums text-[#09090B]">
                {report.executive_summary.expected_clicks.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-[#71717A]">
                Est. {report.executive_summary.expected_conversions.toLocaleString()} conversions
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Base ROAS / ROI</div>
              <div className="mt-1.5 text-lg font-semibold tabular-nums text-[#09090B]">
                {report.executive_summary.expected_roas != null
                  ? `${report.executive_summary.expected_roas.toFixed(2)}×`
                  : "—"}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-[#71717A]">
                ROI:{" "}
                {report.executive_summary.expected_roi != null
                  ? `${(report.executive_summary.expected_roi * 100).toFixed(1)}%`
                  : "—"}
              </div>
            </Card>
            <Card className="border-blue-200 bg-blue-50/30 p-4">
              <div className="flex items-center gap-1 text-xs font-medium text-[#1D4ED8]">
                <Clock className="h-3.5 w-3.5" />
                Est. Payback Time
              </div>
              <div className="mt-1.5 text-lg font-semibold tabular-nums text-[#09090B]">
                {report.executive_summary.payback_days != null
                  ? `${report.executive_summary.payback_days} days`
                  : "> 180 days"}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-[#52525B]">
                {report.executive_summary.payback_weeks != null
                  ? `≈ ${report.executive_summary.payback_weeks} weeks to break even`
                  : "Adjust margin / CVR below"}
              </div>
            </Card>
          </div>

          {/* 2. Platform Strategy Matrix + Sector Trend Heat */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-3 p-5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#2563EB]" />
                  <h2 className="text-sm font-semibold text-[#09090B]">
                    Which Social Media Platform to Advertise On
                  </h2>
                </div>
                <Badge tone="neutral">HK Market Benchmark</Badge>
              </div>
              <div className="divide-y divide-[#F4F4F5]">
                {report.platform_matrix.map((p, idx) => (
                  <div key={p.platform} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#09090B]">{p.platform}</span>
                        {idx === 0 && <Badge tone="emerald">Top Pick</Badge>}
                      </div>
                      <p className="text-xs text-[#71717A]">{p.strength}</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <div className="text-right">
                        <div className="text-[11px] text-[#71717A]">Est. CPM</div>
                        <div className="font-semibold tabular-nums">HK${p.est_cpm_hkd}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#71717A]">Est. CTR</div>
                        <div className="font-semibold tabular-nums">{p.est_ctr_pct}%</div>
                      </div>
                      <div className="w-16 text-right">
                        <div className="text-[11px] text-[#71717A]">Fit Score</div>
                        <div className="font-semibold tabular-nums text-[#2563EB]">
                          {p.fit_score}/100
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="space-y-3 p-5">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[#D97706]" />
                <h2 className="text-sm font-semibold text-[#09090B]">Sector Heat & HK Signals</h2>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#F4F4F5] bg-[#FAFAFA] p-3 text-xs">
                <div>
                  <div className="text-[#71717A]">Live Signals</div>
                  <div className="font-semibold tabular-nums text-[#09090B]">
                    {report.sector_trends.signal_count}
                  </div>
                </div>
                <div>
                  <div className="text-[#71717A]">Median KOL Views</div>
                  <div className="font-semibold tabular-nums text-[#09090B]">
                    {report.sector_trends.median_kol_views != null
                      ? report.sector_trends.median_kol_views.toLocaleString()
                      : "—"}
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#71717A]">Winning Formats</div>
                <div className="flex flex-wrap gap-1.5">
                  {report.sector_trends.recommended_formats.map((f) => (
                    <Badge key={f} tone="blue">
                      {f}
                    </Badge>
                  ))}
                </div>
              </div>
              {report.sector_trends.editorial_headlines.length > 0 && (
                <div className="space-y-1.5 border-t border-[#F4F4F5] pt-2.5">
                  <div className="text-[11px] font-medium text-[#71717A]">Live HK Media Buzz</div>
                  {report.sector_trends.editorial_headlines.slice(0, 3).map((h, i) => (
                    <a
                      key={i}
                      href={h.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start justify-between gap-2 text-xs text-[#09090B] hover:text-[#2563EB]"
                    >
                      <span className="line-clamp-1">{h.title}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" />
                    </a>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* 3. Top KOL Recommendations */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#09090B]">
                Recommended KOLs ({report.kol_recommendations.length})
              </h2>
              {!report.provenance.ai_configured && (
                <Badge tone="amber">
                  AI Rationale Unconfigured — add LLM_API_KEY in .env for Gemini insights
                </Badge>
              )}
            </div>

            {report.kol_recommendations.length === 0 ? (
              <Card className="p-6 text-center text-sm text-[#71717A]">
                No live YouTube KOL videos were returned for this query. Try a broader Hong Kong keyword.
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {report.kol_recommendations.map((kol) => (
                  <Card key={kol.record_id} className="space-y-3 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#09090B]">
                            {kol.creator_name}
                          </span>
                          <Badge tone="emerald">Observed · {kol.platform}</Badge>
                          {kol.pricing_basis === "verified_track_b" ? (
                            <Badge tone="blue">
                              <CheckCircle2 className="h-3 w-3" />
                              Verified Quote (Track B)
                            </Badge>
                          ) : (
                            <Badge tone="amber">Market Estimate</Badge>
                          )}
                        </div>
                        <a
                          href={kol.sample_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#52525B] hover:text-[#2563EB]"
                        >
                          <span className="line-clamp-1">{kol.sample_title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold tabular-nums text-[#09090B]">
                          HK${kol.quote_hkd.toLocaleString()}
                        </div>
                        <div className="text-[11px] tabular-nums text-[#71717A]">
                          {kol.observed_views != null
                            ? `${kol.observed_views.toLocaleString()} views`
                            : "— views"}
                        </div>
                      </div>
                    </div>

                    {kol.ai_insight ? (
                      <div className="rounded-lg border border-amber-200/70 bg-amber-50/40 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-medium text-[#92400E]">
                          <Sparkles className="h-3.5 w-3.5" />
                          AI Commercial Fit ({kol.ai_insight.hk_relevance_score ?? "—"}/100)
                        </div>
                        <p className="text-[#52525B]">{kol.ai_insight.summary}</p>
                        {kol.ai_insight.brand_fit_notes && (
                          <p className="text-[#09090B]">{kol.ai_insight.brand_fit_notes}</p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#F4F4F5] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#71717A]">
                        Suggested format: <strong className="text-[#09090B]">{kol.recommended_format}</strong> · AI rationale unconfigured (requires <code className="font-mono">LLM_API_KEY</code>)
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F4F5] pt-2.5 text-xs">
                      <span className="text-[#71717A]">
                        {kol.published_at || "Recent"} · HK share{" "}
                        <span className="tabular-nums">
                          {Math.round(kol.hk_audience_share * 100)}%
                        </span>
                      </span>

                      {editingCreator === kol.creator_name ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            value={quoteInput}
                            onChange={(e) => setQuoteInput(e.target.value)}
                            className="h-7 w-24 text-xs tabular-nums"
                          />
                          <Button
                            size="sm"
                            disabled={upgradingQuote}
                            onClick={() => void handleUpgradeQuote(kol.creator_name)}
                          >
                            Save
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingCreator(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditingCreator(kol.creator_name);
                            setQuoteInput(String(kol.quote_hkd));
                          }}
                        >
                          Enter Actual Quote
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* 4. Sensitivity Scenarios (Conservative / Base / Optimistic) & Payback */}
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#2563EB]" />
                <h2 className="text-sm font-semibold text-[#09090B]">
                  ROI & Payback Period Sensitivity (Conservative / Base / Optimistic)
                </h2>
              </div>
              <Badge tone="neutral">Deterministic Scenario Math</Badge>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  report.scenarios.conservative,
                  report.scenarios.base,
                  report.scenarios.optimistic,
                ] as PaybackScenarioItem[]
              ).map((sc) => (
                <div
                  key={sc.label}
                  className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#09090B]">{sc.label}</span>
                    <Badge tone={sc.breaks_even_in_window ? "emerald" : "amber"}>
                      {sc.payback_days != null ? `${sc.payback_days}d payback` : "No 30d breakeven"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <div className="text-[#71717A]">Clicks / Conv</div>
                      <div className="font-semibold tabular-nums text-[#09090B]">
                        {sc.expected_clicks.toLocaleString()} / {sc.expected_conversions}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Revenue</div>
                      <div className="font-semibold tabular-nums text-[#09090B]">
                        HK${sc.attributed_revenue_hkd.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">ROAS</div>
                      <div className="font-semibold tabular-nums text-[#09090B]">
                        {sc.roas != null ? `${sc.roas.toFixed(2)}×` : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#71717A]">Contribution ROI</div>
                      <div className="font-semibold tabular-nums text-[#09090B]">
                        {sc.contribution_roi != null
                          ? `${(sc.contribution_roi * 100).toFixed(1)}%`
                          : "—"}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleRecalcScenario}
              className="grid gap-3 border-t border-[#F4F4F5] pt-4 sm:grid-cols-5"
            >
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#52525B]">Custom CTR (%)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={ctrPct}
                  onChange={(e) => setCtrPct(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#52525B]">Custom CVR (%)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={cvrPct}
                  onChange={(e) => setCvrPct(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#52525B]">Avg Order (HK$)</label>
                <Input
                  type="number"
                  step="10"
                  value={orderVal}
                  onChange={(e) => setOrderVal(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#52525B]">Margin (%)</label>
                <Input
                  type="number"
                  step="1"
                  value={marginPct}
                  onChange={(e) => setMarginPct(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" variant="secondary" className="w-full">
                  Simulate Custom
                </Button>
              </div>
            </form>

            {customScenario && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/40 px-4 py-2.5 text-xs text-[#09090B]">
                <strong>Custom Simulation:</strong>{" "}
                <span className="tabular-nums">
                  {customScenario.expected_clicks.toLocaleString()} clicks · HK$
                  {customScenario.attributed_revenue_hkd.toLocaleString()} revenue · ROAS{" "}
                  {customScenario.roas != null ? `${customScenario.roas.toFixed(2)}×` : "—"} ·
                  Payback:{" "}
                  {customScenario.payback_days != null
                    ? `${customScenario.payback_days} days (${customScenario.payback_weeks} weeks)`
                    : "> 180 days"}
                </span>
              </div>
            )}
          </Card>

          {/* 5. Phased Execution Timeline (Weeks 1-4) */}
          <Card className="space-y-3 p-5">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#09090B]">
                Phased Campaign Launch & Payback Timeline (Test → Scale)
              </h2>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              {report.launch_timeline.map((step) => (
                <div
                  key={step.week}
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2563EB]">{step.week}</span>
                    {step.budget_share_pct > 0 && (
                      <Badge tone="blue" className="tabular-nums">
                        {step.budget_share_pct}% spend
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-[#09090B]">{step.phase}</div>
                  <p className="text-[11px] text-[#52525B]">{step.action}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Subtle Provenance Footer for FYP Markers */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E7] pt-3 text-[11px] text-[#71717A]">
            <span>
              Evidence Provenance Job ID:{" "}
              <code className="font-mono text-[#09090B]">{report.provenance.linked_job_id}</code>
            </span>
            <span>
              All raw captures & SHA-256 digests are auditable in Collection Core (Operator view).
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
