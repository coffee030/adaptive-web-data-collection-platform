import { ArrowRight, Check, Copy, Link2, Loader2, Plus, RefreshCw, Tag, Trash2 } from "lucide-react";
import {
  buildOutreachDraft,
  copyTextToClipboard,
  type CreatorPipelineItem,
  type DecisionReportV6,
  type OutreachLanguage,
  type PipelineStage,
} from "../../lib/harbourlineV6Api";
import { useI18n } from "../../lib/i18n";
import { useToast } from "../ToastProvider";
import { Button, Input } from "../ui";
import { formatHkd, PIPELINE_STAGES } from "./harbourlineHelpers";

export interface CrmPipelineTabProps {
  pipelineItems: CreatorPipelineItem[];
  pipelineSavingId: string | null;
  editingPipelineId: string | null;
  setEditingPipelineId: (id: string | null) => void;
  editAgreedHkd: string;
  setEditAgreedHkd: (val: string) => void;
  editPipelineNotes: string;
  setEditPipelineNotes: (val: string) => void;
  companyName: string | null;
  keyword: string;
  productPriceHkd: string;
  goal: string;
  budgetHkd: string;
  report: DecisionReportV6 | null;
  cardOutreachLang: OutreachLanguage;
  pickedCount: number;
  unsyncedShortlistCount: number;
  syncingShortlist: boolean;
  onSyncShortlist: () => Promise<void>;
  handleDeletePipelineItem: (itemId: string) => void;
  handleSavePipelineEdit: (itemId: string) => Promise<void>;
  handleAdvancePipelineStage: (item: CreatorPipelineItem, nextStage: PipelineStage) => Promise<void>;
  onGoDiscover: () => void;
}

/** VIEW 2: 5-Column Interactive Kanban Outreach Tracker with UTM/Promo copy, shortlist sync, and 5s Undo. */
export function CrmPipelineTab({
  pipelineItems,
  pipelineSavingId,
  editingPipelineId,
  setEditingPipelineId,
  editAgreedHkd,
  setEditAgreedHkd,
  editPipelineNotes,
  setEditPipelineNotes,
  companyName,
  keyword,
  productPriceHkd,
  goal,
  budgetHkd,
  report,
  cardOutreachLang,
  pickedCount,
  unsyncedShortlistCount,
  syncingShortlist,
  onSyncShortlist,
  handleDeletePipelineItem,
  handleSavePipelineEdit,
  handleAdvancePipelineStage,
  onGoDiscover,
}: CrmPipelineTabProps) {
  const { pick } = useI18n();
  const toast = useToast();

  return (
    <div className="space-y-6">
      <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="font-editorial text-3xl text-[#141413]">
            {pick("Outreach Tracker", "創作者邀約追蹤")}
          </h2>
          <p className="mt-1 text-xs text-[#6E6E73]">
            {pick(
              "Track outreach stages, agreed fees, auto-generated tracking links & promo codes — private to your company workspace.",
              "一站式追蹤邀約進度、落實報價、自動生成專屬追蹤連結及優惠碼，嚴格隔離貴公司數據。"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {[
            { label: pick("Tracking", "跟進中"), val: pipelineItems.length, cls: "text-[#141413]" },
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
          {pickedCount > 0 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={syncingShortlist || unsyncedShortlistCount === 0}
              onClick={() => void onSyncShortlist()}
              className="rounded-full"
            >
              {syncingShortlist ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : unsyncedShortlistCount === 0 ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {unsyncedShortlistCount > 0
                ? pick(
                    `Sync Shortlist → Outreach (${unsyncedShortlistCount})`,
                    `同步已選名單至此 (${unsyncedShortlistCount})`
                  )
                : pick("Shortlist Synced", "已選名單已全部同步")}
            </Button>
          )}
          <Button
            size="sm"
            onClick={onGoDiscover}
            className="rounded-full bg-[#141413] text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {pick("Find Creators", "尋找創作者")}
          </Button>
        </div>
      </div>

      {pipelineItems.length === 0 ? (
        <div className="editorial-card p-10 text-center space-y-3">
          <p className="font-editorial text-2xl text-[#141413]">
            {pick("Your outreach tracker is empty", "暫未有追蹤中的創作者")}
          </p>
          <p className="text-xs text-[#6E6E73]">
            {pick(
              "Pick creators in Find Creators and click 'Save to Outreach' (or sync your shortlist above) to generate their tracking link & promo code.",
              "於「尋找創作者」挑選創作者並按「加入邀約追蹤」（或點擊上方一鍵同步已選名單），即可自動產生專屬追蹤連結與優惠碼。"
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {unsyncedShortlistCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                disabled={syncingShortlist}
                onClick={() => void onSyncShortlist()}
                className="rounded-full"
              >
                {pick(
                  `Sync ${unsyncedShortlistCount} Shortlisted Creator(s)`,
                  `同步 ${unsyncedShortlistCount} 位已選創作者`
                )}
              </Button>
            )}
            <Button
              size="sm"
              onClick={onGoDiscover}
              className="rounded-full bg-[#141413] text-white"
            >
              {pick("Go to Find Creators", "前往尋找創作者")}
            </Button>
          </div>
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
                      const isTemp = item.id.startsWith("temp-");
                      const isEditing = editingPipelineId === item.id;
                      const isBusy = pipelineSavingId === item.id;
                      const matchedKol = report?.kol_recommendations.find(
                        (k) =>
                          k.creator_name.trim().toLowerCase() ===
                          item.creator_name.trim().toLowerCase()
                      );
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
                              disabled={isTemp}
                              onClick={() => handleDeletePipelineItem(item.id)}
                              className="rounded-full p-1 text-[#8E8E93] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              title={pick("Remove (5s Undo)", "移除（5秒內可復原）")}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#FAF9F5] p-2 font-mono text-[11px]">
                            <div>
                              <div className="font-sans text-[9px] text-[#6E6E73]">
                                {pick("Est. Quote", "初步報價")}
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

                          {/* Auto-generated Tracking Link & Promo Code quick copy */}
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={isTemp}
                              onClick={() => {
                                if (isTemp) return;
                                void copyTextToClipboard(item.promo_code).then((ok) => {
                                  if (ok) toast.success(pick(`Copied ${item.promo_code}`, `已複製優惠碼 ${item.promo_code}`));
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-medium text-[#141413] hover:bg-black/[0.06] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              title={pick("Copy Promo Code", "複製優惠碼")}
                            >
                              <Tag className="h-2.5 w-2.5 text-indigo-600" />
                              {item.promo_code}
                            </button>
                            <button
                              type="button"
                              disabled={isTemp}
                              onClick={() => {
                                if (isTemp) return;
                                void copyTextToClipboard(item.tracking_url).then((ok) => {
                                  if (ok) toast.success(pick("Copied Tracking Link", "已複製追蹤連結"));
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#52525B] hover:text-[#141413] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              title={item.tracking_url}
                            >
                              <Link2 className="h-2.5 w-2.5" />
                              {pick("Link", "連結")}
                            </button>
                            <button
                              type="button"
                              disabled={isTemp}
                              onClick={() => {
                                if (isTemp) return;
                                const priceVal = Number(productPriceHkd);
                                const draft = buildOutreachDraft(
                                  {
                                    creatorName: item.creator_name,
                                    platform: item.platform,
                                    recentVideoTitle: matchedKol?.sample_title ?? "",
                                    recommendedFormat: item.deliverables[0] || "Dedicated Integration",
                                    creatorQuoteHkd: item.agreed_hkd ?? item.quoted_hkd ?? 8000,
                                    brandName: companyName,
                                    productKeyword: report?.query.keyword || keyword,
                                    productPriceHkd:
                                      report?.query.product_price_hkd ??
                                      (Number.isFinite(priceVal) && priceVal > 0 ? priceVal : null),
                                    campaignGoal: report?.query.goal || goal,
                                    campaignBudgetHkd: report?.query.budget_hkd ?? (Number(budgetHkd) || 20000),
                                  },
                                  cardOutreachLang,
                                  "dm"
                                );
                                const bodyWithPromo = `${draft.body}\n\nPromo Code: ${item.promo_code}\nTracking Link: ${item.tracking_url}`;
                                void copyTextToClipboard(bodyWithPromo).then((ok) => {
                                  if (ok) toast.success(pick("Copied Outreach DM + Tracking Link", "已複製邀約 DM 及追蹤連結"));
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#52525B] hover:text-[#141413] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              DM
                            </button>
                          </div>

                          {item.notes && !isEditing && (
                            <p className="line-clamp-2 text-[11px] text-[#6E6E73]">{item.notes}</p>
                          )}

                          {isEditing && !isTemp ? (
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
                                disabled={isTemp}
                                onClick={() => {
                                  if (isTemp) return;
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
                                className="text-[10px] font-medium text-[#6E6E73] underline hover:text-[#141413] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              >
                                {pick("Edit Fee/Notes", "編輯價錢/備註")}
                              </button>
                              <div className="flex items-center gap-1">
                                {prevCol && (
                                  <button
                                    type="button"
                                    disabled={isBusy || isTemp}
                                    onClick={() => void handleAdvancePipelineStage(item, prevCol.id)}
                                    className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] text-[#52525B] hover:text-[#141413] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    title={pick(`Back to ${prevCol.en}`, `退回 ${prevCol.zh}`)}
                                  >
                                    ←
                                  </button>
                                )}
                                {nextCol && (
                                  <button
                                    type="button"
                                    disabled={isBusy || isTemp}
                                    onClick={() => void handleAdvancePipelineStage(item, nextCol.id)}
                                    className="inline-flex items-center gap-0.5 rounded-full bg-[#141413] px-2 py-0.5 text-[10px] font-medium text-white hover:bg-[#272725] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
  );
}
