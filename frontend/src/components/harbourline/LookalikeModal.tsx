import { AnimatePresence, motion } from "framer-motion";
import { Undo2, Users, X } from "lucide-react";
import type { CreatorPipelineItem, LookalikeCreator } from "../../lib/harbourlineV6Api";
import { useI18n } from "../../lib/i18n";
import { ShimmerBlock } from "../CreatorProfileView";
import { Button } from "../ui";
import {
  type AddPipelineKolInput,
  formatHkd,
  formatNumber,
  type UndoToastEntry,
} from "./harbourlineHelpers";

export interface LookalikeModalProps {
  open: boolean;
  seedCreator: string;
  loading: boolean;
  results: LookalikeCreator[];
  pipelineByCreatorKey: Map<string, CreatorPipelineItem>;
  onClose: () => void;
  onAddToPipeline: (kol: AddPipelineKolInput) => Promise<void>;
}

/** Modal displaying lookalike creator candidates ranked by view band, tier, and topic match. */
export function LookalikeModal({
  open,
  seedCreator,
  loading,
  results,
  pipelineByCreatorKey,
  onClose,
  onAddToPipeline,
}: LookalikeModalProps) {
  const { pick } = useI18n();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-3xl border border-[#E7E5E0] bg-white p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#141413]">
              <Users className="h-5 w-5 text-indigo-600" />
              {pick(`Creators Similar to ${seedCreator}`, `與「${seedCreator}」相似的創作者`)}
            </h3>
            <p className="text-xs text-[#6E6E73]">
              {pick(
                "Ranked by creator size, view range, platform overlap & topic match.",
                "根據體量級數、觀看區間、跨平台重疊度及主題相關性精準排序。"
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="space-y-2.5 py-2">
            <div className="text-[11px] font-medium text-[#6E6E73]">
              {pick("Finding similar creators by view range & topic match…", "正按觀看區間與主題相似度配對相似創作者…")}
            </div>
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5"
              >
                <div className="flex-1 space-y-2">
                  <div className="flex gap-2">
                    <ShimmerBlock className="h-4 w-32 rounded-full" />
                    <ShimmerBlock className="h-4 w-16 rounded-full" />
                  </div>
                  <ShimmerBlock className="h-3 w-3/4 rounded-full" />
                </div>
                <ShimmerBlock className="h-8 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E7E5E0] p-8 text-center text-xs text-[#6E6E73]">
            {pick(
              "No other creators in the current pool yet — run another search to expand the pool.",
              "目前搜尋池暫無其他相似創作者，可執行更多關鍵字搜尋以擴充名單。"
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {results.map((peer) => {
              const inCrm = pipelineByCreatorKey.has(peer.creator_name.trim().toLowerCase());
              return (
                <div
                  key={peer.creator_name}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#141413]">{peer.creator_name}</span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                        {peer.similarity_score}% {pick("match", "相似")}
                      </span>
                      {peer.aqs_score != null && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                          {pick("Channel Score", "頻道評分")} {peer.aqs_score}
                        </span>
                      )}
                      <span className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] uppercase text-[#52525B]">
                        {peer.creator_tier}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#52525B]">{peer.similarity_reason}</div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#6E6E73] font-mono">
                      <span>
                        {peer.observed_views != null ? `${formatNumber(peer.observed_views)} views` : "—"}
                      </span>
                      <span>· Est. {formatHkd(peer.quote_hkd)}</span>
                      {peer.contact_emails[0] && (
                        <a
                          href={`mailto:${peer.contact_emails[0]}`}
                          className="text-blue-700 hover:underline"
                        >
                          · {peer.contact_emails[0]}
                        </a>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={inCrm ? "secondary" : "primary"}
                    disabled={inCrm}
                    onClick={() => void onAddToPipeline(peer)}
                    className="rounded-full"
                  >
                    {inCrm ? pick("Tracking", "追蹤中") : pick("+ Save to Outreach", "+ 加入邀約追蹤")}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export interface CoyoteUndoToastProps {
  entries: UndoToastEntry[];
  onTriggerUndo: (key: string) => void;
  onDismissUndo: (key: string) => void;
}

/** Floating 5-second Coyote Time undo grace toast overlay. */
export function CoyoteUndoToast({
  entries,
  onTriggerUndo,
  onDismissUndo,
}: CoyoteUndoToastProps) {
  const { pick } = useI18n();

  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-[110] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4">
      <AnimatePresence>
        {entries.map((entry) => (
          <motion.div
            key={entry.key}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto overflow-hidden rounded-2xl border border-black/15 bg-[#141413]/95 text-white shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <span className="min-w-0 truncate font-medium text-white">{entry.label}</span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onTriggerUndo(entry.key)}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#141413] transition hover:bg-zinc-200 active:scale-[0.97] cursor-pointer"
                >
                  <Undo2 className="h-3 w-3" />
                  {pick("Undo", "復原")}
                </button>
                <button
                  type="button"
                  onClick={() => onDismissUndo(entry.key)}
                  aria-label={pick("Dismiss undo", "關閉復原提示")}
                  className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 5, ease: "linear" }}
              style={{ transformOrigin: "left" }}
              className="h-0.5 w-full bg-amber-400"
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
