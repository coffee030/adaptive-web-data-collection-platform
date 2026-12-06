import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Ban,
  Building2,
  Calculator,
  CheckCircle2,
  Compass,
  Download,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import {
  api,
  ApiError,
  type CampaignItem,
  type CommercialEvidenceItem,
  type DiscoveryCardItem,
  type ResearchRunItem,
  type ScenarioResult,
  type UserProfile,
} from "../lib/api";

type MktTab = "advisor" | "discovery" | "evidence" | "campaigns";

export function HarbourlineWorkspace({
  user,
  campaigns,
  onCampaignCreated,
  onError,
}: {
  user: UserProfile;
  campaigns: CampaignItem[];
  onCampaignCreated: (c: CampaignItem) => void;
  onError: (msg: string | null) => void;
}) {
  const [tab, setTab] = useState<MktTab>("advisor");
  const [discovery, setDiscovery] = useState<DiscoveryCardItem[]>([]);
  const [evidenceList, setEvidenceList] = useState<CommercialEvidenceItem[]>([]);
  const [runs, setRuns] = useState<ResearchRunItem[]>([]);
  const [activeRun, setActiveRun] = useState<ResearchRunItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [briefText, setBriefText] = useState(
    "Hong Kong Cantonese YouTube dedicated videos reviewing affordable neighbourhood restaurants."
  );
  const [platform, setPlatform] = useState("YouTube");
  const [deliverable, setDeliverable] = useState("Dedicated Video");
  const [fullBudget, setFullBudget] = useState("20000");
  const [testBudget, setTestBudget] = useState("12000");
  const [mode, setMode] = useState<"standard" | "local_agent" | "hybrid">("hybrid");
  const [hybridConsent, setHybridConsent] = useState(false);
  const [running, setRunning] = useState(false);

  const [ctrPct, setCtrPct] = useState("1.5");
  const [cvrPct, setCvrPct] = useState("2.5");
  const [convVal, setConvVal] = useState("350");
  const [marginPct, setMarginPct] = useState("50");
  const [scenario, setScenario] = useState<ScenarioResult | null>(null);

  const [evCreator, setEvCreator] = useState("");
  const [evQuote, setEvQuote] = useState("10000");
  const [evViews, setEvViews] = useState("35000");
  const [evRef, setEvRef] = useState("Partner Rate Card #HK-NEW");
  const [savingEv, setSavingEv] = useState(false);

  const [newCampTitle, setNewCampTitle] = useState("");
  const [newCampBudget, setNewCampBudget] = useState("25000");
  const [creatingCamp, setCreatingCamp] = useState(false);

  const refreshAll = useCallback(async () => {
    try {
      const [d, ev, r] = await Promise.all([
        api.discovery(searchQuery.trim() || undefined),
        api.listCommercialEvidence(),
        api.listResearchRuns(),
      ]);
      setDiscovery(d);
      setEvidenceList(ev);
      setRuns(r);
      if (!activeRun && r.length > 0) {
        setActiveRun(r[0]);
        setScenario(r[0].allocation_result.default_scenario);
      }
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to load Harbourline workspace");
    }
  }, [activeRun, onError, searchQuery]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleRunResearch = async (e: FormEvent) => {
    e.preventDefault();
    onError(null);
    setRunning(true);
    try {
      const created = await api.runResearch({
        brief_text: briefText.trim(),
        market: "Hong Kong",
        platform,
        deliverable,
        full_budget_hkd: Number(fullBudget) || 20000,
        test_budget_hkd: Number(testBudget) || 12000,
        mode,
        hybrid_consent: mode === "hybrid" && hybridConsent,
      });
      setActiveRun(created);
      setScenario(created.allocation_result.default_scenario);
      setRuns((prev) => [created, ...prev]);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Research run failed");
    } finally {
      setRunning(false);
    }
  };

  const handleRecalcScenario = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRun) return;
    onError(null);
    try {
      const res = await api.calculateScenario({
        impressions: activeRun.allocation_result.full_plan.estimated_impressions,
        ctr: (Number(ctrPct) || 0) / 100,
        cvr: (Number(cvrPct) || 0) / 100,
        value_per_conversion_hkd: Number(convVal) || 0,
        spend_hkd: activeRun.allocation_result.full_plan.total_allocated_hkd,
        contribution_margin: (Number(marginPct) || 0) / 100,
      });
      setScenario(res);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Scenario calculation failed");
    }
  };

  const handleIntakeEvidence = async (e: FormEvent) => {
    e.preventDefault();
    if (!evCreator.trim()) return;
    onError(null);
    setSavingEv(true);
    try {
      await api.intakeCommercialEvidence({
        creator_name: evCreator.trim(),
        platform,
        deliverable,
        market: "Hong Kong",
        verified_linkage: true,
        median_views: Number(evViews) || 30000,
        interaction_rate: 0.045,
        hk_audience_share: 0.82,
        quote_hkd: Number(evQuote) || 10000,
        quote_type: "firm",
        source_reference: evRef.trim() || "Authorised Partner Intake",
      });
      setEvCreator("");
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Evidence intake failed");
    } finally {
      setSavingEv(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    onError(null);
    try {
      await api.withdrawCommercialEvidence(id);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Withdrawal failed");
    }
  };

  const handleCreateCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCampTitle.trim()) return;
    setCreatingCamp(true);
    onError(null);
    try {
      const created = await api.createCampaign({
        title: newCampTitle.trim(),
        market: "Hong Kong",
        budget_hkd: Number(newCampBudget) || 20000,
      });
      onCampaignCreated(created);
      setNewCampTitle("");
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not create campaign");
    } finally {
      setCreatingCamp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">Harbourline Workspace</Badge>
          <Badge tone="neutral">
            <Building2 className="h-3 w-3" />
            {user.company_name} ({user.company_id})
          </Badge>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#09090B]">
          Creator Intelligence & Campaign Advisor
        </h1>
        <p className="text-sm text-[#71717A]">
          Observed Track A leads and AI Insights stay strictly separated from Track B commercial quotes and deterministic budget math.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#E4E4E7] pb-2">
        {(
          [
            ["advisor", "Campaign Advisor"],
            ["discovery", `Creator Discovery (${discovery.length})`],
            ["evidence", `Track B Commercial Evidence (${evidenceList.length})`],
            ["campaigns", `Campaigns & Runs (${campaigns.length + runs.length})`],
          ] as [MktTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
              tab === key
                ? "bg-[#2563EB] text-white"
                : "text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#09090B]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "advisor" && (
        <div className="space-y-6">
          <Card className="p-5">
            <form onSubmit={handleRunResearch} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="brief-input">
                  Campaign Brief (Hong Kong Market)
                </label>
                <textarea
                  id="brief-input"
                  rows={2}
                  value={briefText}
                  onChange={(e) => setBriefText(e.target.value)}
                  className="w-full rounded-lg border border-[#E4E4E7] bg-white p-3 text-sm text-[#09090B] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#52525B]">Platform</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-sm"
                  >
                    <option value="YouTube">YouTube</option>
                    <option value="Instagram">Instagram</option>
                    <option value="Any">Any</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#52525B]">Deliverable</label>
                  <select
                    value={deliverable}
                    onChange={(e) => setDeliverable(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-sm"
                  >
                    <option value="Dedicated Video">Dedicated Video</option>
                    <option value="Short Video">Short Video</option>
                    <option value="Any">Any</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#52525B]">Full Budget (HK$)</label>
                  <Input
                    type="number"
                    min={1000}
                    step={1000}
                    value={fullBudget}
                    onChange={(e) => setFullBudget(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#52525B]">Test Budget (HK$)</label>
                  <Input
                    type="number"
                    min={1000}
                    step={1000}
                    value={testBudget}
                    onChange={(e) => setTestBudget(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["standard", "Standard Research", "Catalogue & Track B evaluation"],
                    ["local_agent", "Local Agent", "Bounded local tools, zero scraping"],
                    ["hybrid", "Hybrid Research", "Optional 1 governed Core scrape"],
                  ] as const
                ).map(([m, title, desc]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-lg border p-3 text-left transition-all duration-150 cursor-pointer ${
                      mode === m
                        ? "border-[#2563EB] bg-blue-50/40"
                        : "border-[#E4E4E7] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#09090B]">{title}</div>
                    <div className="text-[11px] text-[#71717A]">{desc}</div>
                  </button>
                ))}
              </div>

              {mode === "hybrid" && (
                <label className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-xs text-[#09090B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hybridConsent}
                    onChange={(e) => setHybridConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Acquisition Consent (UC-12):</strong> Authorise 1 bounded Collection Core job to refresh public Track A discovery leads. Track B paid eligibility remains strictly unchanged.
                  </span>
                </label>
              )}

              <Button type="submit" disabled={running}>
                <Compass className="h-4 w-4" />
                {running ? "Evaluating Evidence…" : "Confirm Criteria & Run Research"}
              </Button>
            </form>
          </Card>

          {activeRun && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="blue">Run {activeRun.id.slice(0, 8)}</Badge>
                  <Badge tone={activeRun.phase === "completed" ? "emerald" : "amber"}>
                    {activeRun.phase}
                  </Badge>
                  <Badge tone="neutral">Mode: {activeRun.mode}</Badge>
                  {activeRun.linked_job_id && (
                    <Badge tone="emerald">
                      Linked Core Job: {activeRun.linked_job_id.slice(0, 8)}
                    </Badge>
                  )}
                </div>
                <a
                  href={`/api/harbourline/research/runs/${activeRun.id}/export`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#09090B] hover:bg-[#F4F4F5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Report (JSON)
                </a>
              </div>

              <p className="rounded-lg border border-[#E4E4E7] bg-white px-4 py-2.5 text-xs text-[#52525B]">
                {activeRun.findings.hybrid_note} · Track A leads available:{" "}
                <strong className="tabular-nums text-[#09090B]">
                  {activeRun.findings.track_a_leads_available}
                </strong>{" "}
                · Eligible Track B placements:{" "}
                <strong className="tabular-nums text-[#09090B]">
                  {activeRun.findings.eligible_commercial_count}
                </strong>
              </p>

              <div className="grid gap-4 md:grid-cols-2">
                {(
                  [
                    ["Full Budget Plan (Deterministic DP)", activeRun.allocation_result.full_plan],
                    ["Test Budget Plan (Deterministic DP)", activeRun.allocation_result.test_plan],
                  ] as const
                ).map(([heading, plan]) => (
                  <Card key={heading} className="space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#09090B]">{heading}</h3>
                      <Badge tone={plan.status === "optimal" ? "emerald" : "amber"}>
                        {plan.status}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#FAFAFA] p-3 text-xs border border-[#F4F4F5]">
                      <div>
                        <div className="text-[#71717A]">Allocated / Cap</div>
                        <div className="font-semibold tabular-nums text-[#09090B]">
                          HK${plan.total_allocated_hkd.toLocaleString()} / HK$
                          {plan.budget_hkd.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#71717A]">Est. Impressions</div>
                        <div className="font-semibold tabular-nums text-[#09090B]">
                          {plan.estimated_impressions.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {plan.selected.length > 0 ? (
                      <div className="divide-y divide-[#F4F4F5]">
                        {plan.selected.map((s) => (
                          <div
                            key={s.evidence_id}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <div>
                              <div className="font-medium text-[#09090B]">{s.creator_name}</div>
                              <div className="text-[11px] text-[#71717A]">
                                {s.platform} · {s.deliverable} · HK share{" "}
                                {Math.round(s.hk_audience_share * 100)}%
                              </div>
                            </div>
                            <span className="font-semibold tabular-nums text-[#09090B]">
                              HK${s.quote_hkd.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#71717A]">
                        No eligible Track B placements fit this budget.
                      </p>
                    )}
                  </Card>
                ))}
              </div>

              {activeRun.findings.excluded_commercial.length > 0 && (
                <Card className="space-y-2 border-amber-200 bg-amber-50/30 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#09090B]">
                    <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                    Excluded from Paid Allocation (Preserved as Research Leads)
                  </div>
                  <div className="space-y-1.5">
                    {activeRun.findings.excluded_commercial.map((ex) => (
                      <div
                        key={ex.evidence_id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-[#09090B]">{ex.creator_name}</span>
                        <div className="flex flex-wrap gap-1">
                          {ex.reasons.map((r, i) => (
                            <Badge key={i} tone="amber">
                              {r}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calculator className="h-4 w-4 text-[#2563EB]" />
                    <h3 className="text-sm font-semibold text-[#09090B]">
                      ROAS & Contribution ROI Scenario Calculator
                    </h3>
                  </div>
                  <Badge tone="neutral">Assumption-Based Scenario (Not a Forecast)</Badge>
                </div>

                <form onSubmit={handleRecalcScenario} className="grid gap-3 sm:grid-cols-5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]">CTR (%)</label>
                    <Input
                      type="number"
                      step="0.1"
                      value={ctrPct}
                      onChange={(e) => setCtrPct(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]">CVR (%)</label>
                    <Input
                      type="number"
                      step="0.1"
                      value={cvrPct}
                      onChange={(e) => setCvrPct(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]">
                      Value / Conv (HK$)
                    </label>
                    <Input
                      type="number"
                      step="10"
                      value={convVal}
                      onChange={(e) => setConvVal(e.target.value)}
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
                      Recalculate
                    </Button>
                  </div>
                </form>

                {scenario && (
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                      <div className="text-[11px] text-[#71717A]">Expected Clicks</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                        {scenario.expected_clicks.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                      <div className="text-[11px] text-[#71717A]">Attributed Revenue</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                        HK${scenario.attributed_revenue_hkd.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                      <div className="text-[11px] text-[#71717A]">ROAS</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                        {scenario.roas != null ? `${scenario.roas.toFixed(2)}×` : "—"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                      <div className="text-[11px] text-[#71717A]">Contribution ROI</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                        {scenario.contribution_roi != null
                          ? `${(scenario.contribution_roi * 100).toFixed(1)}%`
                          : "—"}
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}

      {tab === "discovery" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#A1A1AA]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search creators, topics, or Cantonese titles…"
              className="pl-9"
            />
          </div>

          {discovery.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#71717A]">
              No scraped Track A creator leads yet. Run Collection Core or a Hybrid Research run first.
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {discovery.map((item) => (
                <Card key={item.record_id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="emerald">Observed (Track A)</Badge>
                    {item.ai_insight && (
                      <Badge tone="amber">
                        <Sparkles className="h-3 w-3" />
                        AI Insight ({item.ai_insight.status})
                      </Badge>
                    )}
                    {item.commercial_track_b ? (
                      <Badge tone="blue">
                        Commercial (Track B · {item.commercial_track_b.quote_type})
                      </Badge>
                    ) : (
                      <Badge tone="neutral" title="No authorised Track B quote for this company">
                        Unpriced Lead
                      </Badge>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#09090B]">
                      {item.observed_track_a.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#71717A]">
                      {item.observed_track_a.creator ?? "—"} · Views:{" "}
                      <span className="tabular-nums">
                        {item.observed_track_a.views != null
                          ? item.observed_track_a.views.toLocaleString()
                          : "—"}
                      </span>{" "}
                      · {item.observed_track_a.published_at ?? "—"}
                    </p>
                  </div>

                  {item.ai_insight?.summary && (
                    <p className="rounded-lg bg-amber-50/50 p-2.5 text-xs text-[#52525B]">
                      {item.ai_insight.summary}
                    </p>
                  )}

                  <div className="flex items-center justify-between border-t border-[#F4F4F5] pt-2.5 text-xs">
                    <span className="text-[#71717A]">Track B Quote</span>
                    <span className="font-semibold tabular-nums text-[#09090B]">
                      {item.commercial_track_b?.quote_hkd != null
                        ? `HK$${item.commercial_track_b.quote_hkd.toLocaleString()}`
                        : "—"}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "evidence" && (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-[#09090B]">
              Authorised Partner Evidence Intake (UC-13 · Track B)
            </h2>
            <form onSubmit={handleIntakeEvidence} className="mt-3 grid gap-3 sm:grid-cols-5">
              <Input
                placeholder="Creator name"
                value={evCreator}
                onChange={(e) => setEvCreator(e.target.value)}
                required
              />
              <Input
                type="number"
                placeholder="Firm Quote (HK$)"
                value={evQuote}
                onChange={(e) => setEvQuote(e.target.value)}
                className="tabular-nums"
                required
              />
              <Input
                type="number"
                placeholder="Median Views"
                value={evViews}
                onChange={(e) => setEvViews(e.target.value)}
                className="tabular-nums"
                required
              />
              <Input
                placeholder="Partner source reference"
                value={evRef}
                onChange={(e) => setEvRef(e.target.value)}
                required
              />
              <Button type="submit" disabled={savingEv}>
                <Plus className="h-4 w-4" />
                {savingEv ? "Saving…" : "Add Firm Quote"}
              </Button>
            </form>
          </Card>

          <div className="space-y-2.5">
            {evidenceList.map((ev) => (
              <Card key={ev.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#09090B]">{ev.creator_name}</span>
                    <Badge tone={ev.quote_type === "firm" ? "blue" : "amber"}>
                      {ev.quote_type}
                    </Badge>
                    {ev.verified_linkage ? (
                      <Badge tone="emerald">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified Linkage
                      </Badge>
                    ) : (
                      <Badge tone="rose">Unverified</Badge>
                    )}
                    {ev.withdrawn_at && <Badge tone="rose">Withdrawn</Badge>}
                  </div>
                  <p className="text-xs text-[#71717A]">
                    {ev.platform} · {ev.deliverable} · Quote:{" "}
                    <strong className="tabular-nums text-[#09090B]">
                      {ev.quote_hkd != null ? `HK$${ev.quote_hkd.toLocaleString()}` : "—"}
                    </strong>{" "}
                    · Median views:{" "}
                    <span className="tabular-nums">
                      {ev.median_views != null ? ev.median_views.toLocaleString() : "—"}
                    </span>{" "}
                    · {ev.source_reference}
                  </p>
                </div>

                {!ev.withdrawn_at && (
                  <Button variant="secondary" size="sm" onClick={() => void handleWithdraw(ev.id)}>
                    <Ban className="h-3.5 w-3.5" />
                    Withdraw
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "campaigns" && (
        <div className="space-y-6">
          <Card className="p-5">
            <form onSubmit={handleCreateCampaign} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1 space-y-1">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="campaign-title">
                  New campaign brief title
                </label>
                <Input
                  id="campaign-title"
                  placeholder="e.g. Causeway Bay Ramen Launch — Cantonese YouTube"
                  value={newCampTitle}
                  onChange={(e) => setNewCampTitle(e.target.value)}
                  required
                />
              </div>
              <div className="w-40 space-y-1">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="campaign-budget">
                  Budget (HK$)
                </label>
                <Input
                  id="campaign-budget"
                  type="number"
                  min={1000}
                  step={1000}
                  value={newCampBudget}
                  onChange={(e) => setNewCampBudget(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <Button type="submit" disabled={creatingCamp}>
                <Plus className="h-4 w-4" />
                {creatingCamp ? "Saving…" : "Create Campaign"}
              </Button>
            </form>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {campaigns.map((c) => (
              <Card key={c.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#09090B]">{c.title}</h3>
                    <p className="text-xs text-[#71717A]">
                      {c.market} · <span className="font-mono">{c.company_id}</span>
                    </p>
                  </div>
                  <Badge tone="neutral">{c.status}</Badge>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[#F4F4F5] pt-3 text-xs">
                  <span className="text-[#71717A]">Planned budget</span>
                  <span className="font-semibold tabular-nums text-[#09090B]">
                    HK${c.budget_hkd.toLocaleString()}
                  </span>
                </div>
              </Card>
            ))}
          </div>

          {runs.length > 0 && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-[#09090B]">Saved Research Runs</h2>
              <div className="mt-3 divide-y divide-[#F4F4F5]">
                {runs.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#09090B]">{r.brief_text}</div>
                      <div className="text-[#71717A]">
                        Mode: {r.mode} · Phase: {r.phase} · Full allocated: HK$
                        {r.allocation_result.full_plan.total_allocated_hkd.toLocaleString()}
                      </div>
                    </div>
                    <a
                      href={`/api/harbourline/research/runs/${r.id}/export`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#09090B] hover:bg-[#F4F4F5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export
                    </a>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
