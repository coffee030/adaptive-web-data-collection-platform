import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  GitCompareArrows,
  Info,
  LayoutGrid,
  Loader2,
  Lock,
  Network,
  Pause,
  Play,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Table2,
  X,
  Zap,
} from "lucide-react";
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
import type {
  AIInsightItem,
  CoreOverview,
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
  formatBytes,
  formatDisplayUrl,
  formatDuration,
  statusChartColor,
  statusPillTone,
  type InspectorTab,
  type JobQueueFilter,
} from "./coreHelpers";

export interface JobsTelemetryTabProps {
  overview: CoreOverview | null;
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
  inspectError: string | null;
  onRetryInspect: () => void;
  inspected: JobInspectResponse | null;
  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;
  handleControlJob: (jobId: string, action: "pause" | "resume" | "cancel") => Promise<void>;

  recordSearch: string;
  setRecordSearch: (val: string) => void;
  recordSortKey: "captured_at" | "title";
  setRecordSortKey: Dispatch<SetStateAction<"captured_at" | "title">>;
  recordSortDir: "asc" | "desc";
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

function isNeedsAttention(j: JobItem): boolean {
  return j.status === "failed" || j.status === "partial" || j.quarantined_count > 0;
}

function formatJobStatusLabel(status: string, pick: (en: string, zh: string) => string): string {
  const s = status.trim().toLowerCase();
  if (s === "completed") return pick("Completed", "已完成");
  if (s === "partial") return pick("Partial", "部分完成");
  if (s === "running") return pick("Running", "進行中");
  if (s === "queued") return pick("Queued", "排隊中");
  if (s === "paused") return pick("Paused", "已暫停");
  if (s === "failed") return pick("Failed", "失敗");
  if (s === "cancelled") return pick("Cancelled", "已取消");
  return status;
}

function buildReadableJobLabel(j: JobItem | undefined, fallbackId: string): string {
  if (!j) return fallbackId;
  const target = (j.target_label || "").trim();
  if (target && /^https?:\/\//i.test(target)) {
    const { host } = formatDisplayUrl(target);
    return host.length > 16 ? `${host.slice(0, 14)}…` : host;
  }
  const kwMatch = /(?:關鍵字|keyword)[：:]\s*([^\(（]+)/i.exec(target);
  if (kwMatch && kwMatch[1]) {
    const kw = kwMatch[1].trim();
    return kw.length > 12 ? `${kw.slice(0, 11)}…` : kw;
  }
  if (target) {
    return target.length > 14 ? `${target.slice(0, 12)}…` : target;
  }
  const src = (j.source_name || "").replace(/^Custom:\s*/i, "").trim();
  if (src) {
    return src.length > 14 ? `${src.slice(0, 12)}…` : src;
  }
  return fallbackId;
}

export function JobsTelemetryTab(props: JobsTelemetryTabProps) {
  const { pick } = useI18n();

  const {
    overview,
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
    inspectError,
    onRetryInspect,
    inspected,
    inspectorTab,
    setInspectorTab,
    handleControlJob,
    recordSearch,
    setRecordSearch,
    recordSortKey,
    setRecordSortKey,
    recordSortDir,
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

  const [jobSearch, setJobSearch] = useState("");
  const [queueFilter, setQueueFilter] = useState<JobQueueFilter>("all");
  const [showTechMeta, setShowTechMeta] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);

  const [replayItemSelector, setReplayItemSelector] = useState("");
  const [replayTitleSelector, setReplayTitleSelector] = useState("");
  const [replayLinkSelector, setReplayLinkSelector] = useState("");
  const [replayExtraSelectors, setReplayExtraSelectors] = useState("");
  const [showHealthyReplay, setShowHealthyReplay] = useState(false);

  useEffect(() => {
    setShowHealthyReplay(false);
    setShowTechMeta(false);
  }, [selectedJobId]);

  useEffect(() => {
    if (!evidenceModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEvidenceModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [evidenceModal, setEvidenceModal]);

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

  const healthyProxyCount = proxies.filter((p) => p.health_status === "healthy").length;
  const needsAttentionCount = useMemo(() => jobs.filter(isNeedsAttention).length, [jobs]);
  const runningCount = useMemo(
    () => jobs.filter((j) => j.status === "running" || j.status === "queued").length,
    [jobs]
  );
  const completedCount = useMemo(
    () => jobs.filter((j) => j.status === "completed").length,
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return jobs.filter((j) => {
      if (queueFilter === "attention" && !isNeedsAttention(j)) return false;
      if (queueFilter === "running" && j.status !== "running" && j.status !== "queued") return false;
      if (queueFilter === "completed" && j.status !== "completed") return false;
      if (!q) return true;
      return (
        (j.source_name || "").toLowerCase().includes(q) ||
        (j.target_label || "").toLowerCase().includes(q) ||
        j.id.toLowerCase().includes(q) ||
        j.status.toLowerCase().includes(q)
      );
    });
  }, [jobs, jobSearch, queueFilter]);

  const chartJobSeries = useMemo(() => {
    if (!telemetry) return [];
    const seenCounts = new Map<string, number>();
    return telemetry.job_series.map((pt) => {
      const match = jobs.find((j) => j.id.startsWith(pt.job));
      const base = buildReadableJobLabel(match, pt.job);
      const count = (seenCounts.get(base) ?? 0) + 1;
      seenCounts.set(base, count);
      const displayLabel = count > 1 ? `${base} #${count}` : base;
      return {
        ...pt,
        label: displayLabel,
        fullTitle: match?.source_name || match?.target_label || pt.job,
      };
    });
  }, [telemetry, jobs]);

  const totalStatusCount = useMemo(
    () => statusPieData.reduce((acc, s) => acc + s.value, 0),
    [statusPieData]
  );

  const activeInspected = inspected && inspected.job.id === selectedJobId ? inspected : null;
  const activeJobDiff =
    jobDiff && activeInspected && jobDiff.job_id === activeInspected.job.id ? jobDiff : null;
  const activeReplayResult =
    replayResult && activeInspected && replayResult.job_id === activeInspected.job.id
      ? replayResult
      : null;

  return (
    <div className="space-y-5">
      {/* 1-Row Compact System Health Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-black/[0.06] bg-white/95 px-5 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        {/* Workers Compact Selector */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5F5F7] text-[#111113]">
              <Cpu className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-[#86868B]">
                {pick("Workers", "工作執行緒")}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={pick("Worker Concurrency", "Worker 併發數")}
                  value={targetConcurrency}
                  disabled={scalingValue !== null}
                  onChange={(e) => void handleScaleConcurrency(Number(e.target.value))}
                  className="h-6 cursor-pointer rounded-lg border border-black/10 bg-[#F5F5F7] px-2 text-xs font-semibold text-[#111113]"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
                {scalingValue !== null ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6E6E73]" />
                ) : (
                  <span className="text-xs text-[#6E6E73] tabular-nums">
                    {workerCtrl ? `${workerCtrl.online_workers} ${pick("online", "線上")}` : "—"}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-black/[0.07] sm:block" />

          {/* Proxies Status + Check Health / Test Failover */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5F5F7] text-[#111113]">
              <Network className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-[#86868B]">
                {pick("Proxies", "代理節點")}
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] tabular-nums">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    healthyProxyCount > 0 ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                <span>
                  {healthyProxyCount}/{proxies.length} {pick("Healthy", "健康")}
                </span>
                {failoverDemo && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
                    {failoverDemo.active_route}
                  </span>
                )}
              </div>
            </div>
            <div className="ml-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCheckProxies()}
                disabled={checkingProxies}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 text-[11px] font-medium text-[#111113] transition hover:bg-black/[0.08] disabled:opacity-50"
              >
                {checkingProxies && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{pick("Check Health", "檢測健康")}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleProxyFailoverDemo()}
                disabled={runningFailover}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 text-[11px] font-medium text-[#111113] transition hover:bg-[#F5F5F7] disabled:opacity-50"
              >
                {runningFailover && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{pick("Test Failover", "測試容錯")}</span>
              </button>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-black/[0.07] md:block" />

          {/* Needs Attention Clickable Filter Pill */}
          <button
            type="button"
            onClick={() =>
              setQueueFilter((prev) => (prev === "attention" ? "all" : "attention"))
            }
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              queueFilter === "attention"
                ? "border-amber-500 bg-amber-100 text-amber-950"
                : needsAttentionCount > 0
                  ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              {needsAttentionCount} {pick("Needs Attention", "需處理")}
            </span>
          </button>

          {overview && (
            <span className="hidden rounded-full border border-black/[0.07] bg-[#F5F5F7] px-2.5 py-1 text-[11px] text-[#6E6E73] xl:inline-flex">
              DB: {overview.database}
            </span>
          )}
        </div>

        {/* Recover Stuck Jobs & Enrich with AI */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReclaimStaleLeases()}
            disabled={reclaimingLeases}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.1] bg-[#F5F5F7] px-3.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08] disabled:opacity-50"
          >
            {reclaimingLeases ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            <span>{pick("Recover Stuck Jobs", "恢復卡住任務")}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRunAiBatch()}
            disabled={runningAiBatch}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-3.5 text-xs font-medium text-white transition hover:bg-black/85 disabled:opacity-50"
          >
            {runningAiBatch ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{pick("Enrich with AI", "AI 批次富化")}</span>
          </button>
        </div>
      </div>

      {/* Triage-First Job Queue + Job Inspector */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT: Triage-First Job Queue */}
        <div className="min-w-0 rounded-[28px] border border-black/[0.06] bg-white/95 p-5 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#111113]">
              {pick("Job Queue", "採集任務佇列")}
            </h2>
            <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-xs font-medium text-[#6E6E73] tabular-nums">
              {filteredJobs.length} / {jobs.length}
            </span>
          </div>

          {/* Search + Filter Pills */}
          <div className="mb-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
              <Input
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                placeholder={pick("Search source, URL, or status…", "搜尋來源、網址或狀態…")}
                className="h-9 rounded-xl pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all" as const, label: pick("All", "全部"), count: jobs.length },
                  { id: "attention" as const, label: pick("Needs Attention", "需處理"), count: needsAttentionCount },
                  { id: "running" as const, label: pick("Running", "執行中"), count: runningCount },
                  { id: "completed" as const, label: pick("Completed", "已完成"), count: completedCount },
                ] as const
              ).map((fp) => {
                const active = queueFilter === fp.id;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => setQueueFilter(fp.id)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-[#111113] bg-[#111113] text-white"
                        : "border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73] hover:text-[#111113]"
                    }`}
                  >
                    <span>{fp.label}</span>
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">{fp.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {filteredJobs.map((j) => {
              const selected = selectedJobId === j.id;
              const pageUnit = j.pages_fetched === 1 ? pick("page", "頁") : pick("pages", "頁");
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setSelectedJobId(j.id)}
                  className={`w-full cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? "border-[#111113] bg-[#F5F5F7]"
                      : "border-black/[0.06] bg-white hover:bg-[#F5F5F7]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[#111113]">
                      {j.source_name || j.id.slice(0, 8)}
                    </span>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillTone(j.status)}`}>
                      {formatJobStatusLabel(j.status, pick)}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#6E6E73]">{j.target_label || "—"}</div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#6E6E73] tabular-nums">
                    <span className="truncate">
                      {j.accepted_count} {pick("verified", "已驗證")} · {j.quarantined_count}{" "}
                      {pick("flagged", "已標記")} · {j.pages_fetched} {pageUnit}
                    </span>
                    <span className="shrink-0 font-medium text-[#111113]">
                      {formatDuration(j.duration_ms)}
                    </span>
                  </div>
                </button>
              );
            })}
            {filteredJobs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73]">
                {jobs.length === 0
                  ? pick("No collection jobs yet. Run a task from Extract Data.", "尚無採集任務，請從「擷取數據」開始。")
                  : pick("No jobs match the current filter.", "沒有符合目前篩選條件的任務。")}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Job Inspector */}
        <div className="min-w-0 rounded-[28px] border border-black/[0.06] bg-white/95 p-6 lg:col-span-8">
          {inspectLoading && !activeInspected ? (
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
          ) : inspectError ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-14 text-center">
              <AlertTriangle className="h-7 w-7 text-rose-600" />
              <div className="mt-2.5 text-sm font-semibold text-rose-950">
                {pick("Could not load job details", "無法載入任務詳情")}
              </div>
              <p className="mt-1 max-w-md text-xs text-rose-800">{inspectError}</p>
              <button
                type="button"
                onClick={onRetryInspect}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-medium text-white transition hover:bg-black/85"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{pick("Retry", "重試")}</span>
              </button>
            </div>
          ) : activeInspected ? (
            <div className="space-y-4">
              {activeInspected.job.error_message && (
                <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <div>
                    <span className="font-semibold">
                      {classifyAccessWall(activeInspected.job.error_message) === "captcha_blocked"
                        ? pick("CAPTCHA Gate Stopped · ", "CAPTCHA 驗證閘安全停止 · ")
                        : classifyAccessWall(activeInspected.job.error_message) === "login_walled"
                          ? pick("Login Wall Stopped · ", "登入牆安全停止 · ")
                          : pick("Job Notice · ", "任務狀態說明 · ")}
                    </span>
                    <span>{activeInspected.job.error_message}</span>
                  </div>
                </div>
              )}

              {/* Inspector Header + Technical Metadata Popover */}
              <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold text-[#111113]">
                      {activeInspected.job.source_name || activeInspected.job.id}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${statusPillTone(activeInspected.job.status)}`}
                    >
                      {formatJobStatusLabel(activeInspected.job.status, pick)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTechMeta((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/[0.08] bg-[#F5F5F7] px-2.5 py-0.5 text-[10px] font-medium text-[#6E6E73] transition hover:text-[#111113]"
                    >
                      <Info className="h-3 w-3" />
                      <span>{pick("Technical Metadata", "技術中繼資料")}</span>
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E6E73] tabular-nums">
                    <span>
                      {activeInspected.job.accepted_count} {pick("verified", "已驗證")} ·{" "}
                      {activeInspected.job.quarantined_count} {pick("flagged", "已標記")} ·{" "}
                      {activeInspected.job.pages_fetched}{" "}
                      {activeInspected.job.pages_fetched === 1 ? pick("page", "頁") : pick("pages", "頁")}
                    </span>
                    <span>·</span>
                    <span>{formatDuration(activeInspected.job.duration_ms)}</span>
                  </div>

                  {showTechMeta && (
                    <div className="mt-2 rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 py-2.5 font-mono text-[11px] text-[#6E6E73]">
                      <div>
                        <span className="text-[#86868B]">Job ID:</span> {activeInspected.job.id}
                      </div>
                      <div className="mt-0.5 break-all">
                        <span className="text-[#86868B]">config_hash:</span> {activeInspected.job.config_hash}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(activeInspected.job.status === "running" || activeInspected.job.status === "queued") && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(activeInspected.job.id, "pause")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-xs font-medium"
                    >
                      <Pause className="h-3 w-3" /> {pick("Pause", "暫停")}
                    </button>
                  )}
                  {(activeInspected.job.status === "paused" || activeInspected.job.status === "partial") && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(activeInspected.job.id, "resume")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 text-xs font-medium text-white"
                    >
                      <Play className="h-3 w-3" /> {pick("Resume", "續傳")}
                    </button>
                  )}
                  {["queued", "running", "paused"].includes(activeInspected.job.status) && (
                    <button
                      type="button"
                      onClick={() => void handleControlJob(activeInspected.job.id, "cancel")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-xs font-medium text-rose-700"
                    >
                      <Square className="h-3 w-3" /> {pick("Cancel", "取消")}
                    </button>
                  )}
                  <a
                    href={`/api/core/records/export?format=csv&job_id=${activeInspected.job.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-3 text-xs font-medium text-[#111113]"
                  >
                    <Download className="h-3 w-3" /> CSV
                  </a>
                  <a
                    href={`/api/core/records/export?format=json&job_id=${activeInspected.job.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-3 text-xs font-medium text-[#111113]"
                  >
                    <Download className="h-3 w-3" /> JSON
                  </a>
                </div>
              </div>

              {/* Structural Drift Monitor & 0-Network Offline Replay */}
              {jobDrift &&
                jobDrift.job_id === activeInspected.job.id &&
                (() => {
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
                          <AlertTriangle
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isDriftOrQuarantine ? "text-amber-700" : "text-emerald-700"
                            }`}
                          />
                          <div>
                            <div
                              className={`flex items-center gap-1.5 font-semibold ${
                                isDriftOrQuarantine ? "text-amber-950" : "text-[#111113]"
                              }`}
                            >
                              <span>
                                {jobDrift.drift_detected
                                  ? pick("Layout Drift Detected · Offline Selector Repair", "偵測到版面漂移 · 離線選擇器修復")
                                  : jobDrift.quarantined_count > 0
                                    ? pick("Flagged Records Ready for Offline Repair", "發現已標記資料（可離線修復）")
                                    : pick("Layout Health: Normal · Offline Replay Ready", "版面結構正常 · 支援離線重放")}
                              </span>
                              {driftLoading && <Loader2 className="h-3 w-3 animate-spin text-[#86868B]" />}
                            </div>
                            <p
                              className={`mt-0.5 text-[11px] ${
                                isDriftOrQuarantine ? "text-amber-900" : "text-[#6E6E73]"
                              }`}
                            >
                              {jobDrift.reason ||
                                pick(
                                  `${jobDrift.accepted_count} verified · ${jobDrift.quarantined_count} flagged across ${jobDrift.evidence_count} snapshot(s).`,
                                  `${jobDrift.accepted_count} 筆已驗證 · ${jobDrift.quarantined_count} 筆已標記（共 ${jobDrift.evidence_count} 份快照）。`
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

              {activeReplayResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950">
                  <span className="font-medium">
                    {pick(
                      `Offline replay finished: +${activeReplayResult.newly_accepted_count} rescued, ${activeReplayResult.remaining_quarantined_count} remaining quarantined.`,
                      `離線重放完成：救回 +${activeReplayResult.newly_accepted_count} 筆，剩餘隔離 ${activeReplayResult.remaining_quarantined_count} 筆。`
                    )}
                  </span>
                  <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    network_requests_made: {activeReplayResult.network_requests_made}
                  </span>
                </div>
              )}

              {/* Inspector Sub-Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "records", label: `${pick("Records", "紀錄")} (${activeInspected.records.length})` },
                    {
                      id: "diff",
                      label: `${pick("Diff", "差異比對")}${
                        activeJobDiff?.has_previous
                          ? ` (+${activeJobDiff.summary.added_count}/~${activeJobDiff.summary.changed_count}/-${activeJobDiff.summary.removed_count})`
                          : ""
                      }`,
                    },
                    { id: "quarantined", label: `${pick("Flagged", "已標記")} (${activeInspected.quarantined.length})` },
                    { id: "events", label: `${pick("Events", "事件")} (${activeInspected.events.length})` },
                    { id: "evidences", label: `${pick("Snapshots", "存證快照")} (${activeInspected.evidences.length})` },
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
                        }}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 text-[11px] font-medium"
                        title={pick("Switch sort field", "切換排序欄位")}
                      >
                        <ArrowUpDown className="h-3 w-3" />{" "}
                        {recordSortKey === "title" ? pick("Title", "標題") : pick("Time", "時間")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecordSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 font-mono text-[11px] font-medium"
                        title={pick("Toggle sort direction", "切換升冪/降冪")}
                      >
                        {recordSortDir === "asc" ? "↑" : "↓"}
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
                  ) : activeJobDiff?.has_previous ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2 tabular-nums">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                            +{activeJobDiff.summary.added_count} {pick("Added", "新增")}
                          </span>
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                            ~{activeJobDiff.summary.changed_count} {pick("Changed", "異動")}
                          </span>
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700">
                            -{activeJobDiff.summary.removed_count} {pick("Removed", "移除")}
                          </span>
                        </div>
                        {(activeJobDiff.summary.added_count > 0 || activeJobDiff.summary.changed_count > 0) && (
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
                      {activeJobDiff.added.map((ad) => (
                        <div key={`add-${ad.record_id}`} className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-[#111113]">{ad.title || ad.url}</span>
                            <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                              +{pick("Added", "新增")}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-[#6E6E73]">{ad.url}</div>
                        </div>
                      ))}
                      {activeJobDiff.changed.map((ch) => (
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
                      {activeJobDiff.removed.map((rm) => (
                        <div key={`rm-${rm.record_id}`} className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-[#111113] line-through">{rm.title || rm.url}</span>
                            <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-800">
                              -{pick("Removed", "移除")}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-[#6E6E73]">{rm.url}</div>
                        </div>
                      ))}
                      {activeJobDiff.added.length === 0 &&
                        activeJobDiff.changed.length === 0 &&
                        activeJobDiff.removed.length === 0 && (
                          <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                            {pick("No changes compared to the previous run.", "與前次執行相比無差異。")}
                          </div>
                        )}
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73]">
                      <GitCompareArrows className="mx-auto mb-2 h-5 w-5 text-[#86868B]" />
                      {pick("No previous run for this source yet to compute a diff.", "此來源尚無前次執行紀錄可供差異比對。")}
                    </div>
                  )}
                </div>
              )}

              {/* QUARANTINED / FLAGGED TAB */}
              {inspectorTab === "quarantined" && (
                <div className="max-h-[360px] space-y-2 overflow-auto">
                  {activeInspected.quarantined.map((q) => (
                    <div key={q.id} className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3 text-xs">
                      <div className="font-mono text-[11px] text-rose-800">
                        {q.problems.map((p) => `${p.field}: ${p.reason}`).join(" · ")}
                      </div>
                    </div>
                  ))}
                  {activeInspected.quarantined.length === 0 && (
                    <div className="py-8 text-center text-xs text-[#6E6E73]">
                      {pick("Zero flagged rows.", "無標記異常資料。")}
                    </div>
                  )}
                </div>
              )}

              {/* EVENTS TAB */}
              {inspectorTab === "events" && (
                <div className="max-h-[360px] space-y-1.5 overflow-auto">
                  {activeInspected.events.map((ev) => (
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
                  {activeInspected.evidences.map((ev) => (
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
                          "Offline Scoring Mode — unconfigured AI scores display honestly as — while deterministic capture/SHA-256 runs normally.",
                          "目前為離線模式 — 未設定 AI 金鑰時評分以 — 如實顯示，確定性採集與 SHA-256 存證照常運作。"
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

      {/* Collapsed-by-Default Analytics & Throughput Disclosure Drawer */}
      {telemetry && (
        <div className="rounded-[28px] border border-black/[0.06] bg-white/95 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          <button
            type="button"
            onClick={() => setShowAnalytics((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between px-6 py-4 text-left"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5F5F7] text-[#111113]">
                <BarChart3 className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-[#111113]">
                  {pick("Analytics & Throughput", "吞吐量與任務狀態分析")}
                </div>
                <div className="text-xs text-[#6E6E73] tabular-nums">
                  {telemetry.total_accepted.toLocaleString()} {pick("verified records", "筆已驗證紀錄")} ·{" "}
                  {telemetry.total_jobs} {pick("total jobs", "項任務")} ·{" "}
                  {telemetry.total_quarantined} {pick("flagged", "筆已標記")}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-medium text-[#111113]">
              {showAnalytics ? pick("Hide Charts", "收合圖表") : pick("Show Charts", "展開圖表")}
              {showAnalytics ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </span>
          </button>

          {showAnalytics && (
            <div className="grid grid-cols-1 gap-6 border-t border-black/[0.06] p-6 lg:grid-cols-12">
              {/* Throughput Chart with Readable Job Names / Short Domains */}
              <div className="lg:col-span-7">
                <h3 className="mb-3 text-xs font-semibold text-[#111113]">
                  {pick("Recent Job Throughput (Verified vs Flagged)", "近期任務吞吐量（已驗證 vs 已標記）")}
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartJobSeries} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "#6E6E73" }}
                        interval={0}
                        angle={-15}
                        textAnchor="end"
                        height={44}
                      />
                      <YAxis tick={{ fontSize: 11, fill: "#6E6E73" }} />
                      <Tooltip
                        formatter={(value, name) => [
                          value,
                          name === "accepted"
                            ? pick("Verified", "已驗證")
                            : pick("Flagged", "已標記"),
                        ]}
                        labelFormatter={(_label, payload) =>
                          payload && payload[0]?.payload?.fullTitle
                            ? String(payload[0].payload.fullTitle)
                            : String(_label)
                        }
                      />
                      <Bar dataKey="accepted" fill="#111113" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="quarantined" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Status Breakdown Donut with Explicit Color Legend + Counts */}
              <div className="lg:col-span-5">
                <h3 className="mb-3 text-xs font-semibold text-[#111113]">
                  {pick("Job Status Breakdown", "任務狀態分佈")}
                </h3>
                <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusPieData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={44}
                          outerRadius={72}
                          paddingAngle={3}
                        >
                          {statusPieData.map((entry, i) => (
                            <Cell key={entry.name} fill={statusChartColor(entry.name, i)} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Explicit Color Legend + Counts */}
                  <div className="space-y-2">
                    {statusPieData.map((entry, i) => {
                      const pct =
                        totalStatusCount > 0 ? Math.round((entry.value / totalStatusCount) * 100) : 0;
                      return (
                        <div
                          key={entry.name}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#F5F5F7]/70 px-3 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: statusChartColor(entry.name, i) }}
                            />
                            <span className="truncate font-medium text-[#111113]">
                              {formatJobStatusLabel(entry.name, pick)}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-[#6E6E73] tabular-nums">
                            {entry.value} ({pct}%)
                          </span>
                        </div>
                      );
                    })}
                    {statusPieData.length === 0 && (
                      <div className="text-xs text-[#6E6E73]">{pick("No status data yet.", "尚無狀態統計。")}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Raw HTML Evidence Modal */}
      {evidenceModal && (
        <div
          onClick={() => setEvidenceModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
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
