import type { FormEvent } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Sliders,
  Upload,
  X,
} from "lucide-react";
import type { CommercialEvidenceItem } from "../../lib/api";
import {
  type DecisionReportV6,
  SAMPLE_TRACK_B_CSV,
  type SimulatedPlanResponseV6,
} from "../../lib/harbourlineV6Api";
import { computeDiversificationSummary } from "../../lib/harbourlineV8Api";
import { useI18n } from "../../lib/i18n";
import { Button, Input } from "../ui";
import {
  type ActiveDiagnostics,
  type CsvImportResult,
  EmptyReportCard,
  formatHkd,
  formatNumber,
  formatSignedHkd,
  type SensitivityPatch,
} from "./harbourlineHelpers";

export interface BudgetLabTabProps {
  report: DecisionReportV6 | null;
  runId: string | null;
  exportQuery: string;
  pickedNames: string[];
  simulating: boolean;
  activeSim: SimulatedPlanResponseV6 | null;
  activeBase: SimulatedPlanResponseV6["scenarios"]["base"] | null;
  paybackCurveData: SimulatedPlanResponseV6["payback_curve"];
  totalSpend: number;
  budgetCap: number;
  utilPct: number;
  isOverBudget: boolean;
  activeDiagnostics: ActiveDiagnostics | null;
  aovInput: string;
  ltvMultiplierInput: string;
  marginPctInput: string;
  ctrPctInput: string;
  cvrPctInput: string;
  planNameInput: string;
  setPlanNameInput: (val: string) => void;
  savingPlan: boolean;
  showCsvImporter: boolean;
  setShowCsvImporter: (updater: boolean | ((prev: boolean) => boolean)) => void;
  csvText: string;
  setCsvText: (val: string) => void;
  importingCsv: boolean;
  csvImportResult: CsvImportResult | null;
  trackBEvidence: CommercialEvidenceItem[];
  showTrackBRateCard: boolean;
  setShowTrackBRateCard: (updater: boolean | ((prev: boolean) => boolean)) => void;
  handleAutoPickOptimal: () => void;
  handlePickUnderBudgetMix: () => void;
  handleResetSensitivity: () => void;
  handleApplySensitivity: (patch: SensitivityPatch) => void;
  handleSavePlan: () => Promise<void>;
  handleImportCsvQuotes: (e?: FormEvent) => Promise<void>;
  handleWithdrawEvidence: (evidenceId: string) => Promise<void>;
  toggleKolSelection: (creatorName: string) => void;
  onGoDiscover: () => void;
}

/** VIEW 3: Split-Screen ROI & Budget Lab with 5 sensitivity sliders, Track B CSV importer, payback chart, and breakdown table. */
export function BudgetLabTab({
  report,
  runId,
  exportQuery,
  pickedNames,
  simulating,
  activeSim,
  activeBase,
  paybackCurveData,
  totalSpend,
  budgetCap,
  utilPct,
  isOverBudget,
  activeDiagnostics,
  aovInput,
  ltvMultiplierInput,
  marginPctInput,
  ctrPctInput,
  cvrPctInput,
  planNameInput,
  setPlanNameInput,
  savingPlan,
  showCsvImporter,
  setShowCsvImporter,
  csvText,
  setCsvText,
  importingCsv,
  csvImportResult,
  trackBEvidence,
  showTrackBRateCard,
  setShowTrackBRateCard,
  handleAutoPickOptimal,
  handlePickUnderBudgetMix,
  handleResetSensitivity,
  handleApplySensitivity,
  handleSavePlan,
  handleImportCsvQuotes,
  handleWithdrawEvidence,
  toggleKolSelection,
  onGoDiscover,
}: BudgetLabTabProps) {
  const { pick } = useI18n();

  if (!report) {
    return (
      <div className="space-y-6">
        <EmptyReportCard
          title={pick("Run a creator discovery first", "請先於「探索創作者」執行搜尋")}
          ctaLabel={pick("Go to Discover", "前往探索")}
          onGoDiscover={onGoDiscover}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* Risk Diversification Summary (Deterministic Track B Read-Only Check) */}
      {(() => {
        const activeRows = activeSim?.kol_breakdown ?? report.kol_breakdown ?? [];
        const div = computeDiversificationSummary(activeRows);
        if (div.creatorCount === 0) {
          return (
            <div className="editorial-card flex items-center justify-between gap-3 p-4 text-xs text-[#6E6E73]">
              <span className="font-semibold text-[#141413]">
                {pick("Risk Diversification Summary", "預算分散風險摘要")}
              </span>
              <span className="font-mono">—</span>
            </div>
          );
        }
        return (
          <div
            className={`editorial-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs ${
              div.isConcentrated
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-emerald-200 bg-emerald-50/50 text-emerald-950"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {div.isConcentrated ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              ) : (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {div.isConcentrated
                    ? pick(
                        `Concentration Risk: ${div.topCreatorName} takes ${div.topSharePct.toFixed(1)}% of allocated spend (> 40% cap).`,
                        `預算集中風險：${div.topCreatorName} 佔總投放 ${div.topSharePct.toFixed(1)}%（高於 40% 分散上限）。`
                      )
                    : pick(
                        `Balanced Diversification: Top creator (${div.topCreatorName}) is ${div.topSharePct.toFixed(1)}% of spend across ${div.creatorCount} creators.`,
                        `風險分散良好：最大單一創作者（${div.topCreatorName}）僅佔 ${div.topSharePct.toFixed(1)}%，分散於 ${div.creatorCount} 位創作者。`
                      )}
                </div>
                <div className="text-[11px] opacity-85">
                  {div.isConcentrated
                    ? pick(
                        `Suggested split: keep each creator at or below ${formatHkd(div.suggestedMaxPerCreatorHkd)} (40% of ${formatHkd(div.totalSpendHkd)}) across 3+ creators to reduce single-post variance.`,
                        `建議分散配置：將單一創作者預算控制於 ${formatHkd(div.suggestedMaxPerCreatorHkd)}（總額 ${formatHkd(div.totalSpendHkd)} 之 40%）或以下，分配予 3 位以上創作者以降低單片表現波動風險。`
                      )
                    : pick(
                        "No single creator exceeds 40% of total campaign spend.",
                        "沒有任何單一創作者超過總投放預算 40%。"
                      )}
                </div>
              </div>
            </div>
            <span className="rounded-full border border-current/20 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold">
              {pick("Max Share", "最高佔比")}: {div.topSharePct.toFixed(1)}%
            </span>
          </div>
        );
      })()}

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
    </div>
  );
}
