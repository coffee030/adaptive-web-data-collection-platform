import type { FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, Plus, Trash2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SavedCampaignPlan } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { Button, Input } from "../ui";
import { formatHkd } from "./harbourlineHelpers";

export interface SavedPlansTabProps {
  savedPlans: SavedCampaignPlan[];
  roiComparisonData: { name: string; predicted: number; actual: number }[];
  compareIds: string[];
  setCompareIds: (updater: string[] | ((prev: string[]) => string[])) => void;
  comparedPlans: SavedCampaignPlan[];
  actualsPlanId: string | null;
  setActualsPlanId: (id: string | null) => void;
  actualSpend: string;
  setActualSpend: (val: string) => void;
  actualClicks: string;
  setActualClicks: (val: string) => void;
  actualConversions: string;
  setActualConversions: (val: string) => void;
  actualRevenue: string;
  setActualRevenue: (val: string) => void;
  actualNotes: string;
  setActualNotes: (val: string) => void;
  handleSaveActuals: (e: FormEvent) => Promise<void>;
  handleDeletePlan: (planId: string) => Promise<void>;
  onGoDiscover: () => void;
}

/** VIEW 4: Saved campaign plans, predicted-vs-actual return chart, side-by-side comparison, and actuals entry. */
export function SavedPlansTab({
  savedPlans,
  roiComparisonData,
  compareIds,
  setCompareIds,
  comparedPlans,
  actualsPlanId,
  setActualsPlanId,
  actualSpend,
  setActualSpend,
  actualClicks,
  setActualClicks,
  actualConversions,
  setActualConversions,
  actualRevenue,
  setActualRevenue,
  actualNotes,
  setActualNotes,
  handleSaveActuals,
  handleDeletePlan,
  onGoDiscover,
}: SavedPlansTabProps) {
  const { pick } = useI18n();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-editorial text-3xl text-[#141413]">
          {pick("Saved Plans & Actual Results", "已儲存企劃與實際成效追蹤")}
        </h2>
        <Button
          size="sm"
          variant="secondary"
          onClick={onGoDiscover}
          className="rounded-full"
        >
          <Plus className="h-3.5 w-3.5" />
          {pick("New Campaign Search", "建立新企劃")}
        </Button>
      </div>

      {roiComparisonData.length > 0 && (
        <div className="editorial-card p-5">
          <h3 className="mb-3 text-sm font-semibold text-[#141413]">
            {pick("Estimated vs Actual Return", "預計 vs 實際回報倍數對比")}
          </h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roiComparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6E6E73" }} />
                <Tooltip />
                <Bar dataKey="predicted" fill="#94A3B8" name={pick("Est. Return (×)", "預計回報 (×)")} radius={[6, 6, 0, 0]} />
                <Bar dataKey="actual" fill="#141413" name={pick("Actual Return (×)", "實際回報 (×)")} radius={[6, 6, 0, 0]} />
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
                    {p.selected_kols.length} {pick("creators", "位")}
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
                    {pick("Est. Return", "預計回報")}:{" "}
                    <strong className="font-mono text-blue-700">
                      {p.predicted_summary.expected_roas != null
                        ? `${p.predicted_summary.expected_roas}×`
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    {pick("Est. Orders", "預計訂單")}:{" "}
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
                    {pick("Actual Return", "實際回報")}:{" "}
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
                      {pick("creators", "位創作者")}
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
                    const actCostPerOrder =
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
                        label: pick("Est. Return", "預計回報"),
                        val: predRoas != null ? `${predRoas}×` : "—",
                        cls: "text-blue-700",
                      },
                      {
                        label: pick("Actual Spend", "實際花費"),
                        val: formatHkd(plan.actual_spend_hkd),
                        cls: "text-[#141413]",
                      },
                      {
                        label: pick("Actual Sales / Return", "實際營業額 / 回報"),
                        val: `${formatHkd(plan.actual_revenue_hkd)}${actRoas != null ? ` (${actRoas}×)` : ""}`,
                        cls: "text-emerald-700",
                      },
                      {
                        label: pick("Return Diff / Cost per Order", "回報差異 / 每單成本"),
                        val: `${roasDelta} · ${actCostPerOrder}`,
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
                      onSubmit={(e) => void handleSaveActuals(e)}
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
  );
}
