import { Download, Printer } from "lucide-react";
import type {
  DecisionReportV6,
  SimulatedPlanResponseV6,
} from "../../lib/harbourlineV6Api";
import { useI18n } from "../../lib/i18n";
import { Button } from "../ui";
import {
  type ActiveAssumptions,
  EmptyReportCard,
  formatGoalLabel,
  formatHkd,
  formatNumber,
  formatSignedHkd,
} from "./harbourlineHelpers";

export interface ExecutiveDeckTabProps {
  report: DecisionReportV6 | null;
  runId: string | null;
  exportQuery: string;
  companyName: string | null;
  totalSpend: number;
  pickedNames: string[];
  activeSim: SimulatedPlanResponseV6 | null;
  activeBase: SimulatedPlanResponseV6["scenarios"]["base"] | null;
  activeAssumptions: ActiveAssumptions;
  onGoDiscover: () => void;
}

/** VIEW 5: Magazine-Grade Printable Client Proposal Deck synced live with campaign assumptions. */
export function ExecutiveDeckTab({
  report,
  runId,
  exportQuery,
  companyName,
  totalSpend,
  pickedNames,
  activeSim,
  activeBase,
  activeAssumptions,
  onGoDiscover,
}: ExecutiveDeckTabProps) {
  const { pick } = useI18n();

  if (!report) {
    return (
      <div className="space-y-6">
        <EmptyReportCard
          title={pick("Find creators for your campaign first", "請先於「尋找創作者」執行搜尋")}
          ctaLabel={pick("Go to Find Creators", "前往尋找創作者")}
          onGoDiscover={onGoDiscover}
        />
      </div>
    );
  }

  const goalLabel = formatGoalLabel(report.query.goal, pick);

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        {/* Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h2 className="font-editorial text-3xl text-[#141413]">
              {pick("Client Proposal", "客戶提案簡報")}
            </h2>
            <p className="text-xs text-[#6E6E73]">
              {pick(
                "Clean client-ready proposal synced live with your chosen creators and campaign assumptions.",
                "雜誌級客戶提案排版，即時同步已選創作者名單與預算假設，支援一鍵列印或存為 PDF。"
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
              <span>{companyName || "Harbourline Client"} · HK Creator Proposal</span>
              <span>{new Date().toLocaleDateString("en-HK", { year: "numeric", month: "long", day: "numeric" })}</span>
            </div>
            <h1 className="mt-4 font-editorial text-4xl sm:text-5xl tracking-tight text-[#141413]">
              {report.query.keyword}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#52525B]">
              {pick(
                `Prepared for ${companyName || "Brand Team"} · Industry: ${report.query.sector} · Goal: ${goalLabel} · Budget Cap: ${formatHkd(report.query.budget_hkd)}. Built from observed creator performance and verified partner quotes where locked.`,
                `專為 ${companyName || "品牌團隊"} 擬定 · 行業：${report.query.sector_label_zh ?? report.query.sector} · 目標：${goalLabel} · 預算上限：${formatHkd(report.query.budget_hkd)}。結合公開頻道實測數據與已核實合作報價估算成效。`
              )}
            </p>
          </div>

          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 divide-x divide-y divide-[#E7E5E0] border-b border-[#E7E5E0] sm:grid-cols-4 sm:divide-y-0">
            {[
              {
                label: pick("Planned Spend", "建議總投放"),
                val: formatHkd(totalSpend),
                cls: "text-[#141413]",
                sub: `${pickedNames.length} ${pick("selected creators", "位精選創作者")}`,
                subCls: "text-[#6E6E73]",
              },
              {
                label: pick("Projected Views", "預計總觀看"),
                val: formatNumber(activeSim?.estimated_impressions ?? report.executive_summary.expected_impressions),
                cls: "text-[#141413]",
                sub: `~${(activeBase?.expected_conversions ?? 0).toFixed(1)} ${pick("projected orders", "宗預計訂單")}`,
                subCls: "text-[#6E6E73]",
              },
              {
                label: pick("Est. Sales Revenue", "預計帶來營業額"),
                val: formatHkd(activeBase?.attributed_revenue_hkd),
                cls: "text-blue-700",
                sub:
                  activeBase?.roas != null
                    ? `${activeBase.roas}× ${pick("Est. Return", "預計回報")}`
                    : `— ${pick("Est. Return", "預計回報")}`,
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-2xl text-[#141413]">
                {pick("Recommended Creator Roster", "建議合作創作者名單")}
              </h3>
              <span className="text-xs text-[#6E6E73]">
                {pick("Avg Order", "平均訂單")} HK${Math.round(activeAssumptions.aov)} ·{" "}
                {pick("Repeat Orders", "回購倍數")} {activeAssumptions.ltvMultiplier.toFixed(1)}× ·{" "}
                {pick("Margin", "毛利")} {Math.round(activeAssumptions.margin * 100)}%
              </span>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E7E5E0]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F5] text-[#6E6E73]">
                  <tr>
                    <th className="px-4 py-3 font-medium">{pick("Creator", "創作者")}</th>
                    <th className="px-4 py-3 font-medium">{pick("Deliverable", "建議內容")}</th>
                    <th className="px-4 py-3 text-right font-medium">{pick("Est. / Firm Fee", "報價")}</th>
                    <th className="px-4 py-3 text-right font-medium">{pick("Est. Views", "預計觀看")}</th>
                    <th className="px-4 py-3 text-right font-medium">{pick("Est. Revenue", "預計營業額")}</th>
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
                            ? pick("Verified Partner Quote", "已核實合作報價")
                            : pick("Public Estimate", "公開市場估算")}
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
    </div>
  );
}
