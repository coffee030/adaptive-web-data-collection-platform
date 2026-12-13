import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { motion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  GitCompareArrows,
  LayoutGrid,
  Loader2,
  Lock,
  Network,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Table2,
  X,
  Zap,
} from "lucide-react";
import type {
  AIInsightItem,
  CoreTelemetryOverview,
  EvidenceDetailItem,
  JobInspectResponse,
  JobItem,
  ProxyFailoverDemoResponse,
  ProxyItem,
  WorkerControlStatus,
} from "../../lib/api";
import type { JobDiffResponse } from "../../lib/coreV6Api";
import type { JobDriftResponse, JobReplayPayload, JobReplayResponse } from "../../lib/coreV8Api";
import { useI18n } from "../../lib/i18n";
import { classifyAccessWall, ShimmerBlock } from "../CreatorProfileView";
import { Input } from "../ui";
import {
  CHART_COLORS,
  formatBytes,
  formatDuration,
  PIPELINE_STAGES,
  statusPillTone,
  type InspectorTab,
} from "./coreHelpers";

export interface JobsTelemetryTabProps {
  activePipelineStep: number;
  workerCtrl: WorkerControlStatus | null;
  targetConcurrency: number;
  scalingValue: number | null;
  handleScaleConcurrency: (nextVal: number) => Promise<void>;

  proxies: ProxyItem[];
  checkingProxies: boolean;
  handleCheckProxies: () => Promise<void>;
  runningFailover: boolean;
  failoverDemo: ProxyFailoverDemoResponse | null;
  handleProxyFailoverDemo: () => Promise<void>;

  reclaimingLeases: boolean;
  handleReclaimStaleLeases: () => Promise<void>;
  runningAiBatch: boolean;
  handleRunAiBatch: () => Promise<void>;

  jobs: JobItem[];
  selectedJobId: string | null;
  setSelectedJobId: (id: string | null) => void;
  inspectLoading: boolean;
  inspected: JobInspectResponse | null;
  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;
  handleControlJob: (jobId: string, action: "pause" | "resume" | "cancel") => Promise<void>;

  recordSearch: string;
  setRecordSearch: (val: string) => void;
  recordSortKey: "captured_at" | "title";
  setRecordSortKey: Dispatch<SetStateAction<"captured_at" | "title">>;
  setRecordSortDir: Dispatch<SetStateAction<"asc" | "desc">>;
  recordsViewMode: "table" | "cards";
  setRecordsViewMode: Dispatch<SetStateAction<"table" | "cards">>;
  filteredRecords: JobInspectResponse["records"];
  openEvidence: (evidenceId: string) => Promise<void>;

  diffLoading: boolean;
  jobDiff: JobDiffResponse | null;
  notifyingDiff: boolean;
  handleDispatchDiffAlert: () => Promise<void>;

  aiOfflineFallback: boolean;
  aiInsights: AIInsightItem[];

  telemetry: CoreTelemetryOverview | null;
  statusPieData: Array<{ name: string; value: number }>;

  evidenceModal: EvidenceDetailItem | null;
  setEvidenceModal: (ev: EvidenceDetailItem | null) => void;

  jobDrift: JobDriftResponse | null;
  driftLoading: boolean;
  replayingJob: boolean;
  replayResult: JobReplayResponse | null;
  handleReplayJobOffline: (jobId: string, payload: JobReplayPayload) => Promise<void>;
}

export function JobsTelemetryTab(props: JobsTelemetryTabProps) {
  const { pick } = useI18n();

  const {
    activePipelineStep,
    workerCtrl,
    targetConcurrency,
    scalingValue,
    handleScaleConcurrency,
    proxies,
    checkingProxies,
    handleCheckProxies,
    runningFailover,
    failoverDemo,
    handleProxyFailoverDemo,
    reclaimingLeases,
    handleReclaimStaleLeases,
    runningAiBatch,
    handleRunAiBatch,
    jobs,
    selectedJobId,
    setSelectedJobId,
    inspectLoading,
    inspected,
    inspectorTab,
    setInspectorTab,
    handleControlJob,
    recordSearch,
    setRecordSearch,
    recordSortKey,
    setRecordSortKey,
    setRecordSortDir,
    recordsViewMode,
    setRecordsViewMode,
    filteredRecords,
    openEvidence,
    diffLoading,
    jobDiff,
    notifyingDiff,
    handleDispatchDiffAlert,
    aiOfflineFallback,
    aiInsights,
    telemetry,
    statusPieData,
    evidenceModal,
    setEvidenceModal,
    jobDrift,
    driftLoading,
    replayingJob,
    replayResult,
    handleReplayJobOffline,
  } = props;

  const [replayItemSelector, setReplayItemSelector] = useState("");
  const [replayTitleSelector, setReplayTitleSelector] = useState("");
  const [replayLinkSelector, setReplayLinkSelector] = useState("");
  const [replayExtraSelectors, setReplayExtraSelectors] = useState("");
  const [showHealthyReplay, setShowHealthyReplay] = useState(false);

  useEffect(() => {
    setShowHealthyReplay(false);
  }, [inspected?.job.id]);

  useEffect(() => {
    const suggested = jobDrift?.suggested_recipe;
    const currentCfg = (jobDrift?.current_configuration || inspected?.profile_configuration || {}) as {
      item_selector?: string;
      fields?: Record<string, string>;
    };
    const fields = suggested?.fields || currentCfg.fields || {};
    setReplayItemSelector(suggested?.item_selector || currentCfg.item_selector || "");
    setReplayTitleSelector(fields.title || "");
    setReplayLinkSelector(fields.url || "");
    const extras = Object.entries(fields)
      .filter(([k]) => k !== "title" && k !== "url")
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    setReplayExtraSelectors(extras);
  }, [jobDrift, inspected?.job.id, inspected?.profile_configuration]);

  const submitOfflineReplay = () => {
    if (!inspected || !replayItemSelector.trim()) return;
    const extraMap: Record<string, string> = {};
    for (const pair of replayExtraSelectors.split(",")) {
      const idx = pair.indexOf("=");
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (k && v) extraMap[k] = v;
      }
    }
    void handleReplayJobOffline(inspected.job.id, {
      item_selector: replayItemSelector.trim(),
      title_selector: replayTitleSelector.trim(),
      link_selector: replayLinkSelector.trim(),
      extra_selectors: Object.keys(extraMap).length > 0 ? extraMap : undefined,
    });
  };

  return (
    <div className="space-y-5">
      {/* 5-Stage Pipeline Bar */}
      <div className="rounded-[26px] border border-black/[0.06] bg-white/95 p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {PIPELINE_STAGES.map((st, idx) => {
            const completed = activePipelineStep >= idx + 1;
            return (
              <div
                key={st.key}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-medium transition ${
                  completed
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                    : "border-black/[0.06] bg-[#F5F5F7]/70 text-[#6E6E73]"
                }`}
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${completed ? "text-emerald-600" : "text-[#A1A1AA]"}`}
                />
                <span className="truncate">{pick(st.en, st.zh)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Operational Control Bento: 1x–8x Concurrency + Proxy A/B Failover + Reclaim Stale Leases */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Worker Concurrency 1x-8x */}
        <div className="rounded-[26px] border border-black/[0.06] bg-white/95 p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113]">
              <Cpu className="h-4 w-4" />
              {pick("Worker Pool Concurrency (1x–8x)", "Worker 併發擴縮 (1x–8x)")}
            </span>
            <span className="font-mono text-xs text-[#6E6E73] tabular-nums">
              {workerCtrl ? `${workerCtrl.total_concurrency}x live` : "—"}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-8 gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button
                key={n}
                type="button"
                disabled={scalingValue !== null}
                onClick={() => void handleScaleConcurrency(n)}
                className={`flex h-9 cursor-pointer items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition active:scale-95 ${
                  targetConcurrency === n
                    ? "bg-[#111113] text-white shadow-sm"
                    : "border border-black/[0.08] bg-[#F5F5F7] text-[#111113] hover:bg-black/[0.08]"
                }`}
              >
                {scalingValue === n ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : `${n}x`}
              </button>
            ))}
          </div>
        </div>

        {/* Proxy A/B Failover */}
        <div className="rounded-[26px] border border-black/[0.06] bg-white/95 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113]">
              <Network className="h-4 w-4" />
              {pick("Proxy A/B Failover Pool", "Proxy A/B 容錯池")}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCheckProxies()}
                disabled={checkingProxies}
                className="cursor-pointer rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113]"
              >
                {checkingProxies ? <Loader2 className="h-3 w-3 animate-spin" /> : pick("Check", "檢測")}
              </button>
              <button
                type="button"
                onClick={() => void handleProxyFailoverDemo()}
                disabled={runningFailover}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-2.5 py-1 text-[11px] font-medium text-white"
              >
                {runningFailover && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{pick("Failover Demo", "容錯演練")}</span>
              </button>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {proxies.map((p) => (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusPillTone(p.health_status)}`}
              >
                <span>{p.name}</span>
                {p.last_latency_ms !== null && (
                  <span className="font-mono text-[10px]">{p.last_latency_ms}ms</span>
                )}
              </span>
            ))}
          </div>
          {failoverDemo && (
            <div className="mt-2 truncate text-[11px] text-emerald-700">
              {pick("Active Route:", "啟用路由:")} {failoverDemo.active_route}
            </div>
          )}
        </div>

        {/* Lease Reclaim & AI Batch */}
        <div className="flex flex-col justify-between rounded-[26px] border border-black/[0.06] bg-white/95 p-4 lg:col-span-3">
          <span className="text-xs font-semibold text-[#111113]">
            {pick("Resilience & AI Queue", "租約回收與 AI 富化")}
          </span>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleReclaimStaleLeases()}
              disabled={reclaimingLeases}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/[0.1] bg-[#F5F5F7] px-3 py-2 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08] active:scale-[0.98]"
            >
              {reclaimingLeases ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
              <span>{pick("Reclaim Stale Leases", "回收逾時租約")}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRunAiBatch()}
              disabled={runningAiBatch}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#111113] px-3 py-2 text-xs font-medium text-white transition hover:bg-black/85 active:scale-[0.98]"
            >
              {runningAiBatch ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>AI</span>
            </button>
          </div>
        </div>
      </div>

      {/* Jobs List + Clickable Inspector */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Jobs List */}
        <div className="min-w-0 rounded-[28px] border border-black/[0.06] bg-white/95 p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#111113]">
              {pick("Recent Collection Jobs", "近期採集任務")}
            </h2>
            <span className="text-xs text-[#6E6E73] tabular-nums">{jobs.length}</span>
          </div>
          <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {jobs.map((j) => {
              const selected = selectedJobId === j.id;
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setSelectedJobId(j.id)}
                  className={`w-full cursor-pointer rounded-2xl border p-3 text-left transition ${
                    selected
                      ? "border-[#111113] bg-[#F5F5F7]"
                      : "border-black/[0.06] bg-white hover:bg-[#F5F5F7]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[#111113]">
                      {j.source_name || j.id.slice(0, 8)}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillTone(j.status)}`}>
                      {j.status}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#6E6E73]">{j.target_label || "—"}</div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#86868B] tabular-nums">
                    <span>
                      {j.accepted_count} ok · {j.quarantined_count} quar · {j.pages_fetched}p
                    </span>
                    <span>{formatDuration(j.duration_ms)}</span>
                  </div>
                </button>
              );
            })}
            {jobs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                {pick("No live jobs yet. Run a crawl from the Playground.", "尚無任務，請由互動工作室啟動採集。")}
              </div>
            )}
          </div>
        </div>

        {/* Job Inspector */}
        <div className="min-w-0 rounded-[28px] border border-black/[0.06] bg-white/95 p-5 lg:col-span-8">
          {inspectLoading && !inspected ? (
            <div className="space-y-4 py-4">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <ShimmerBlock tone="ceramic" className="h-4 w-48 rounded-full" />
                  <ShimmerBlock tone="ceramic" className="h-3 w-64 rounded-full" />
                </div>
                <ShimmerBlock tone="ceramic" className="h-8 w-28 rounded-full" />
              </div>
              <div className="space-y-2.5 pt-2">
                {[1, 2, 3, 4].map((idx) => (
                  <ShimmerBlock key={idx} tone="ceramic" className="h-9 w-full rounded-xl" />
                ))}
              </div>
            </div>
          ) : inspected ? (
            <div className="space-y-4">
              {inspected.job.error_message && (
                <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <div>
                    <span className="font-semibold">
                      {classifyAccessWall(inspected.job.error_message) === "captcha_blocked"
                        ? pick("CAPTCHA Gate Stopped · ", "CAPTCHA 驗證閘安全停止 · ")
                        : classifyAccessWall(inspected.job.error_message) === "login_walled"
                          ? pick("Login Wall Stopped · ", "登入牆安全停止 · ")
                          : pick("Job Notice · ", "任務狀態說明 · ")}
                    </span>
                    <span>{inspected.job.error_message}</span>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-[#111113]">
                      {inspected.job.source_name || inspected.job.id}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillTone(inspected.job.status)}`}>
                      {inspected.job.status}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#86868B]">
                    {inspected.job.id} · hash {inspected.job.config_hash.slice(0, 12)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(inspected.job.status === "running" || inspected.job.status === "queued") && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(inspected.job.id, "pause")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-xs font-medium"
                    >
                      <Pause className="h-3 w-3" /> {pick("Pause", "暫停")}
                    </button>
                  )}
                  {(inspected.job.status === "paused" || inspected.job.status === "partial") && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(inspected.job.id, "resume")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 text-xs font-medium text-white"
                    >
                      <Play className="h-3 w-3" /> {pick("Resume", "續傳")}
                    </button>
                  )}
                  {["queued", "running", "paused"].includes(inspected.job.status) && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(inspected.job.id, "cancel")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-xs font-medium text-rose-700"
                    >
                      <Square className="h-3 w-3" /> {pick("Cancel", "取消")}
                    </button>
                  )}
                  <a
                    href={`/api/core/records/export?format=csv&job_id=${inspected.job.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-3 text-xs font-medium text-[#111113]"
                  >
                    <Download className="h-3 w-3" /> CSV
                  </a>
                  <a
                    href={`/api/core/records/export?format=json&job_id=${inspected.job.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-3 text-xs font-medium text-[#111113]"
                  >
                    <Download className="h-3 w-3" /> JSON
                  </a>
                </div>
              </div>

              {/* Structural Drift Monitor & 0-Network Offline Replay */}
              {jobDrift && jobDrift.job_id === inspected.job.id && (() => {
                const isDriftOrQuarantine = jobDrift.drift_detected || jobDrift.quarantined_count > 0;
                const expanded = isDriftOrQuarantine || showHealthyReplay;
                return (
                  <div
                    className={`space-y-3 rounded-2xl border p-4 text-xs ${
                      isDriftOrQuarantine
                        ? "border-amber-200 bg-amber-50/75"
                        : "border-black/[0.07] bg-[#F5F5F7]/75"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {isDriftOrQuarantine ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                        )}
                        <div>
                          <div className={`flex items-center gap-1.5 font-semibold ${isDriftOrQuarantine ? "text-amber-950" : "text-[#111113]"}`}>
                            <span>
                              {jobDrift.drift_detected
                                ? pick("Structural Drift / Quarantine Alert", "結構漂移 / 資料隔離警報")
                                : jobDrift.quarantined_count > 0
                                  ? pick("Quarantined Records Ready for Offline Repair", "發現隔離異常資料（可離線修復）")
                                  : pick("Drift Monitor: Healthy · Offline Replay Ready", "結構監控：正常 · 支援離線重放")}
                            </span>
                            {driftLoading && <Loader2 className="h-3 w-3 animate-spin text-[#86868B]" />}
                          </div>
                          <p className={`mt-0.5 text-[11px] ${isDriftOrQuarantine ? "text-amber-900" : "text-[#6E6E73]"}`}>
                            {jobDrift.reason ||
                              pick(
                                `${jobDrift.accepted_count} accepted · ${jobDrift.quarantined_count} quarantined across ${jobDrift.evidence_count} snapshot(s).`,
                                `${jobDrift.accepted_count} 筆通過 · ${jobDrift.quarantined_count} 筆隔離（共 ${jobDrift.evidence_count} 份快照）。`
                              )}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                            isDriftOrQuarantine
                              ? "border-amber-300 bg-white text-amber-900"
                              : "border-black/10 bg-white text-[#111113]"
                          }`}
                        >
                          {jobDrift.has_saved_html
                            ? pick("Saved HTML Ready", "已存檔 HTML 可重放")
                            : pick("No Snapshot On Disk", "磁碟無快照")}
                        </span>
                        {!isDriftOrQuarantine && jobDrift.has_saved_html && (
                          <button
                            type="button"
                            onClick={() => setShowHealthyReplay((v) => !v)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 py-1 text-[11px] font-medium text-white transition hover:bg-black/85"
                          >
                            <Zap className="h-3 w-3 text-amber-300" />
                            <span>
                              {showHealthyReplay
                                ? pick("Hide Offline Replay", "收起離線重放")
                                : pick("⚡ Offline Replay (0 Network Calls)", "⚡ 離線重放（0 次網路請求）")}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {expanded && jobDrift.has_saved_html && (
                      <>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[#111113]">
                              {pick("Repaired Item Selector", "修復後項目選擇器")}
                            </label>
                            <Input
                              value={replayItemSelector}
                              onChange={(e) => setReplayItemSelector(e.target.value)}
                              placeholder="article.product_pod"
                              className="h-8 bg-white font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[#111113]">
                              {pick("Repaired Title Selector", "修復後標題選擇器")}
                            </label>
                            <Input
                              value={replayTitleSelector}
                              onChange={(e) => setReplayTitleSelector(e.target.value)}
                              placeholder="h3 > a::attr(title)"
                              className="h-8 bg-white font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[#111113]">
                              {pick("Repaired Link Selector", "修復後連結選擇器")}
                            </label>
                            <Input
                              value={replayLinkSelector}
                              onChange={(e) => setReplayLinkSelector(e.target.value)}
                              placeholder="h3 > a::attr(href)"
                              className="h-8 bg-white font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[#111113]">
                              {pick("Extra Selectors (k=sel)", "額外欄位 (鍵=選擇器)")}
                            </label>
                            <Input
                              value={replayExtraSelectors}
                              onChange={(e) => setReplayExtraSelectors(e.target.value)}
                              placeholder="price=p.price_color"
                              className="h-8 bg-white font-mono text-[11px]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={submitOfflineReplay}
                            disabled={replayingJob || !replayItemSelector.trim()}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-4 py-1.5 text-[11px] font-medium text-white shadow-xs transition hover:bg-black/85 disabled:opacity-50"
                          >
                            {replayingJob ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Zap className="h-3.5 w-3.5 text-amber-300" />
                            )}
                            <span>
                              {pick(
                                "⚡ Replay Saved HTML Offline (0 Network Calls)",
                                "⚡ 離線重放已存證 HTML（0 次網路請求）"
                              )}
                            </span>
                          </button>
                          {jobDrift.suggested_recipe && (
                            <span className="font-mono text-[10px] text-emerald-800">
                              {pick("Auto-suggested:", "自動建議：")} {jobDrift.suggested_recipe.item_selector} (
                              {jobDrift.suggested_recipe.valid_count}/{jobDrift.suggested_recipe.sample_count})
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}

              {replayResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950">
                  <span className="font-medium">
                    {pick(
                      `Offline replay finished: +${replayResult.newly_accepted_count} rescued, ${replayResult.remaining_quarantined_count} remaining quarantined.`,
                      `離線重放完成：救回 +${replayResult.newly_accepted_count} 筆，剩餘隔離 ${replayResult.remaining_quarantined_count} 筆。`
                    )}
                  </span>
                  <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    network_requests_made: {replayResult.network_requests_made}
                  </span>
                </div>
              )}

              {/* Inspector Sub-Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "records", label: `${pick("Records", "紀錄")} (${inspected.records.length})` },
                    {
                      id: "diff",
                      label: `${pick("Diff", "差異比對")}${
                        jobDiff?.has_previous
                          ? ` (+${jobDiff.summary.added_count}/~${jobDiff.summary.changed_count})`
                          : ""
                      }`,
                    },
                    { id: "quarantined", label: `${pick("Quarantined", "隔離")} (${inspected.quarantined.length})` },
                    { id: "events", label: `${pick("Events", "事件")} (${inspected.events.length})` },
                    { id: "evidences", label: `${pick("SHA-256", "存證")} (${inspected.evidences.length})` },
                    { id: "ai", label: `AI (${aiInsights.length})` },
                  ] as const
                ).map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setInspectorTab(it.id)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition ${
                      inspectorTab === it.id
                        ? "bg-[#111113] text-white"
                        : "bg-[#F5F5F7] text-[#6E6E73] hover:text-[#111113]"
                    }`}
                  >
                    {it.label}
                  </button>
                ))}
              </div>

              {/* RECORDS TAB */}
              {inspectorTab === "records" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Input
                      value={recordSearch}
                      onChange={(e) => setRecordSearch(e.target.value)}
                      placeholder={pick("Filter records…", "搜尋紀錄…")}
                      className="h-8 max-w-xs text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRecordSortKey((k) => (k === "title" ? "captured_at" : "title"));
                          setRecordSortDir((d) => (d === "asc" ? "desc" : "asc"));
                        }}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 text-[11px] font-medium"
                      >
                        <ArrowUpDown className="h-3 w-3" /> {recordSortKey}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecordsViewMode((m) => (m === "table" ? "cards" : "table"))}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 text-[11px] font-medium"
                      >
                        {recordsViewMode === "table" ? <LayoutGrid className="h-3 w-3" /> : <Table2 className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>

                  {recordsViewMode === "table" ? (
                    <div className="max-h-[380px] overflow-auto rounded-2xl border border-black/[0.07]">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                          <tr>
                            <th className="px-3 py-2 font-medium">{pick("Title", "標題")}</th>
                            <th className="px-3 py-2 font-medium">{pick("Details", "欄位")}</th>
                            <th className="px-3 py-2 text-right font-medium">{pick("Proof", "存證")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05]">
                          {filteredRecords.map((r) => (
                            <tr key={r.id} className="hover:bg-[#F5F5F7]/60">
                              <td className="max-w-[240px] truncate px-3 py-2 font-medium text-[#111113]">
                                <a href={r.url} target="_blank" rel="noreferrer" className="hover:underline">
                                  {String(r.payload.title || r.url)}
                                </a>
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-[#6E6E73]">
                                {Object.entries(r.payload)
                                  .filter(([k, v]) => k !== "title" && k !== "url" && v !== null && v !== "")
                                  .slice(0, 3)
                                  .map(([k, v]) => `${k}=${String(v)}`)
                                  .join(" · ") || "—"}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => void openEvidence(r.raw_evidence_id)}
                                  className="cursor-pointer rounded-full border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] text-[#111113]"
                                >
                                  HTML
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="grid max-h-[380px] grid-cols-1 gap-2.5 overflow-auto sm:grid-cols-2">
                      {filteredRecords.map((r) => (
                        <div key={r.id} className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/50 p-3">
                          <div className="truncate text-xs font-semibold text-[#111113]">
                            {String(r.payload.title || r.url)}
                          </div>
                          <div className="mt-1 truncate font-mono text-[10px] text-[#6E6E73]">{r.url}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* DIFF TAB */}
              {inspectorTab === "diff" && (
                <div className="space-y-3">
                  {diffLoading ? (
                    <div className="py-8 text-center text-xs text-[#6E6E73]">
                      <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                    </div>
                  ) : jobDiff?.has_previous ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2 tabular-nums">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                            +{jobDiff.summary.added_count} {pick("Added", "新增")}
                          </span>
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                            ~{jobDiff.summary.changed_count} {pick("Changed", "異動")}
                          </span>
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700">
                            -{jobDiff.summary.removed_count} {pick("Removed", "移除")}
                          </span>
                        </div>
                        {(jobDiff.summary.added_count > 0 || jobDiff.summary.changed_count > 0) && (
                          <button
                            type="button"
                            onClick={() => void handleDispatchDiffAlert()}
                            disabled={notifyingDiff}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 py-1 text-[11px] font-medium text-white"
                          >
                            {notifyingDiff ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                            <span>{pick("Notify Webhooks", "通知 Webhook")}</span>
                          </button>
                        )}
                      </div>
                      {jobDiff.changed.map((ch) => (
                        <div key={ch.record_id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-xs">
                          <div className="font-semibold text-[#111113]">{ch.title || ch.url}</div>
                          <div className="mt-1 space-y-0.5 font-mono text-[11px]">
                            {Object.entries(ch.changes).map(([k, delta]) => (
                              <div key={k}>
                                <span className="text-[#6E6E73]">{k}:</span>{" "}
                                <span className="text-rose-600 line-through">{String(delta.old)}</span> →{" "}
                                <span className="text-emerald-700">{String(delta.new)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73]">
                      <GitCompareArrows className="mx-auto mb-2 h-5 w-5 text-[#86868B]" />
                      {pick("No previous run for this source yet to compute a diff.", "此來源尚無前次執行紀錄可供差異比對。")}
                    </div>
                  )}
                </div>
              )}

              {/* QUARANTINED TAB */}
              {inspectorTab === "quarantined" && (
                <div className="max-h-[360px] space-y-2 overflow-auto">
                  {inspected.quarantined.map((q) => (
                    <div key={q.id} className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3 text-xs">
                      <div className="font-mono text-[11px] text-rose-800">
                        {q.problems.map((p) => `${p.field}: ${p.reason}`).join(" · ")}
                      </div>
                    </div>
                  ))}
                  {inspected.quarantined.length === 0 && (
                    <div className="py-8 text-center text-xs text-[#6E6E73]">
                      {pick("Zero quarantined rows.", "無隔離異常資料。")}
                    </div>
                  )}
                </div>
              )}

              {/* EVENTS TAB */}
              {inspectorTab === "events" && (
                <div className="max-h-[360px] space-y-1.5 overflow-auto">
                  {inspected.events.map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 rounded-xl bg-[#F5F5F7]/70 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="mr-2 font-mono text-[10px] font-semibold uppercase text-[#6E6E73]">
                          [{ev.stage}]
                        </span>
                        <span className="text-[#111113]">{ev.message}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[#86868B]">
                        <Clock className="mr-0.5 inline h-2.5 w-2.5" />
                        {new Date(ev.occurred_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* EVIDENCES TAB */}
              {inspectorTab === "evidences" && (
                <div className="max-h-[360px] space-y-2 overflow-auto">
                  {inspected.evidences.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] text-[#111113]">{ev.url}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#86868B]">
                          SHA-256: {ev.content_hash.slice(0, 24)}… · {formatBytes(ev.byte_size)} · HTTP {ev.http_status}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openEvidence(ev.id)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 py-1 text-[11px] font-medium text-white"
                      >
                        <FileCode2 className="h-3 w-3" /> {pick("Inspect HTML", "檢視原碼")}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* AI INSIGHTS TAB */}
              {inspectorTab === "ai" && (
                <div className="max-h-[360px] space-y-2 overflow-auto">
                  {aiOfflineFallback && (
                    <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>
                        {pick(
                          "LLM Offline Fallback active — unconfigured AI scores display honestly as — while deterministic capture/SHA-256 runs normally.",
                          "目前為 LLM 離線備援模式 — 未啟用 AI 評分將以 — 如實顯示，確定性採集與 SHA-256 存證照常運作。"
                        )}
                      </span>
                    </div>
                  )}
                  {aiInsights.map((ins) => (
                    <div key={ins.id} className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#111113]">{ins.model}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium">
                          HK Fit: {ins.hk_relevance_score ?? "—"}
                        </span>
                      </div>
                      <p className="mt-1 text-[#6E6E73]">{ins.summary || "—"}</p>
                    </div>
                  ))}
                  {aiInsights.length === 0 && (
                    <div className="py-8 text-center text-xs text-[#6E6E73]">
                      {pick("No AI insights for this job yet.", "此任務尚無 AI 分析結果。")}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-[#6E6E73]">
              {pick("Select a job from the left to inspect records, diffs, and SHA-256 proofs.", "請於左側點選任務以檢視紀錄、差異與 SHA-256 存證。")}
            </div>
          )}
        </div>
      </div>

      {/* Telemetry Charts */}
      {telemetry && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 lg:col-span-7">
            <h3 className="mb-3 text-xs font-semibold text-[#111113]">
              {pick("Recent Job Throughput (Accepted vs Quarantined)", "近期任務吞吐量（有效 vs 隔離）")}
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry.job_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" />
                  <XAxis dataKey="job" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="accepted" fill="#111113" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="quarantined" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 lg:col-span-5">
            <h3 className="mb-3 text-xs font-semibold text-[#111113]">
              {pick("Job Status Breakdown", "任務狀態分佈")}
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusPieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {statusPieData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Raw HTML Evidence Modal */}
      {evidenceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#111113]">
                  {pick("Raw HTML Capture Proof", "原始 HTML 採集存證")}
                </div>
                <div className="truncate font-mono text-[11px] text-[#6E6E73]">
                  SHA-256: {evidenceModal.content_hash}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F5F5F7] text-[#111113]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-[#6E6E73]">
                <a
                  href={evidenceModal.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[#111113] hover:underline"
                >
                  {evidenceModal.url} <ExternalLink className="h-3 w-3" />
                </a>
                <span>HTTP {evidenceModal.http_status}</span>
                <span>{formatBytes(evidenceModal.byte_size)}</span>
              </div>
              <pre className="max-h-[55vh] overflow-auto rounded-2xl bg-[#111113] p-4 font-mono text-[11px] text-[#E5E5EA]">
                {evidenceModal.raw_html_preview}
              </pre>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
