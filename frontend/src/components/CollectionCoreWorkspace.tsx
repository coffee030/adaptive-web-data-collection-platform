import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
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
  Activity,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Globe,
  Loader2,
  Network,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  api,
  ApiError,
  type AIStatusResponse,
  type CoreOverview,
  type CoreTelemetryOverview,
  type EvidenceDetailItem,
  type JobInspectResponse,
  type JobItem,
  type PreviewResponse,
  type ProxyFailoverDemoResponse,
  type ProxyItem,
  type ScheduledJobItem,
  type SourceItem,
  type WorkerControlStatus,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "./ToastProvider";
import { Button, Input } from "./ui";

interface Props {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}

type CoreTab = "studio" | "inspector" | "schedules" | "telemetry";
type LauncherMode = "live" | "custom";
type InspectorTab = "records" | "quarantined" | "events" | "evidences";

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatRelativeTime(iso: string | null | undefined, pick: (e: string, z: string) => string): string {
  if (!iso) return "—";
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (diffMin >= 0 && diffMin < 1) return pick("Due now", "即將執行");
  if (diffMin > 0 && diffMin < 60) return pick(`In ${diffMin}m`, `${diffMin} 分鐘後`);
  if (diffMin >= 60) {
    const hrs = Math.round(diffMin / 60);
    return pick(`In ${hrs}h`, `${hrs} 小時後`);
  }
  const ago = Math.abs(diffMin);
  if (ago < 1) return pick("Just now", "剛剛");
  if (ago < 60) return pick(`${ago}m ago`, `${ago} 分鐘前`);
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function statusPillTone(status: string | null | undefined): string {
  switch (status) {
    case "completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "running":
    case "queued":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "paused":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "partial":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "failed":
    case "cancelled":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-black/[0.04] text-[#6E6E73] border-black/10";
  }
}

export function CollectionCoreWorkspace({ overview, onError }: Props) {
  const { pick } = useI18n();
  const toast = useToast();

  const [tab, setTab] = useState<CoreTab>("studio");
  const [launcherMode, setLauncherMode] = useState<LauncherMode>("live");
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduledJobItem[]>([]);
  const [workerCtrl, setWorkerCtrl] = useState<WorkerControlStatus | null>(null);
  const [targetConcurrency, setTargetConcurrency] = useState(2);
  const [scalingValue, setScalingValue] = useState<number | null>(null);

  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [checkingProxies, setCheckingProxies] = useState(false);
  const [togglingProxyId, setTogglingProxyId] = useState<string | null>(null);
  const [failoverDemo, setFailoverDemo] = useState<ProxyFailoverDemoResponse | null>(null);
  const [runningFailover, setRunningFailover] = useState(false);

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [runningAiBatch, setRunningAiBatch] = useState(false);
  const [telemetry, setTelemetry] = useState<CoreTelemetryOverview | null>(null);
  const [loading, setLoading] = useState(false);

  // Schedule creation form + busy states
  const [schedName, setSchedName] = useState("HK Creator & Trend Hourly Monitor");
  const [schedSourceId, setSchedSourceId] = useState("");
  const [schedKeyword, setSchedKeyword] = useState("香港咖啡店");
  const [schedInterval, setSchedInterval] = useState("60");
  const [schedProxyMode, setSchedProxyMode] = useState("auto");
  const [schedMaxItems, setSchedMaxItems] = useState("30");
  const [creatingSched, setCreatingSched] = useState(false);
  const [busySchedId, setBusySchedId] = useState<string | null>(null);

  // Source domain_prompt & rate-limit editing
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editReqPerMin, setEditReqPerMin] = useState("60");
  const [editDomainPrompt, setEditDomainPrompt] = useState("");
  const [savingSource, setSavingSource] = useState(false);

  // Live Keyword Scrape form
  const [liveKeyword, setLiveKeyword] = useState("香港精品咖啡");
  const [liveSector, setLiveSector] = useState("Coffee & Beverages");
  const [liveLanguage, setLiveLanguage] = useState<"Cantonese" | "English">("Cantonese");
  const [liveMaxPages, setLiveMaxPages] = useState("2");
  const [liveProxyMode, setLiveProxyMode] = useState("auto");
  const [liveAutoAi, setLiveAutoAi] = useState(true);
  const [runningLive, setRunningLive] = useState(false);

  // Custom URL + CSS Selector form
  const [customUrl, setCustomUrl] = useState("https://news.ycombinator.com/");
  const [customItemSelector, setCustomItemSelector] = useState("tr.athing");
  const [customTitleSelector, setCustomTitleSelector] = useState("span.titleline > a");
  const [customUrlSelector, setCustomUrlSelector] = useState("span.titleline > a::attr(href)");
  const [customCreatorSelector, setCustomCreatorSelector] = useState("");
  const [customExtraFields, setCustomExtraFields] = useState("");
  const [customRequiredFields, setCustomRequiredFields] = useState("title,url");
  const [customDomainPrompt, setCustomDomainPrompt] = useState("");
  const [customNextSelector, setCustomNextSelector] = useState("a.morelink");
  const [customMaxPages, setCustomMaxPages] = useState("1");
  const [customProxyMode, setCustomProxyMode] = useState("direct");
  const [customRenderMode, setCustomRenderMode] = useState<"http" | "js">("http");
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewResponse | null>(null);
  const [runningCustom, setRunningCustom] = useState(false);

  // Clickable Job Inspector
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<JobInspectResponse | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("records");
  const [evidenceModal, setEvidenceModal] = useState<EvidenceDetailItem | null>(null);

  const loadJobInspection = useCallback(
    async (jobId: string) => {
      setInspectLoading(true);
      try {
        const data = await api.inspectJob(jobId);
        setInspected(data);
      } catch (err) {
        onError(err instanceof ApiError ? err.message : pick("Failed to load job details", "無法載入任務詳情"));
      } finally {
        setInspectLoading(false);
      }
    },
    [onError, pick]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [jb, srcList, schedList, wCtrl, prx, ai, tel] = await Promise.all([
        api.listJobs(false),
        api.listSources(false),
        api.listSchedules(false),
        api.getWorkerControl(),
        api.listProxies(),
        api.aiStatus(),
        api.coreTelemetryOverview(),
      ]);
      const visibleJobs = jb.filter((j) => !j.is_fixture);
      const visibleSources = srcList.filter((s) => !s.is_fixture);
      setJobs(visibleJobs);
      setSources(visibleSources);
      setSchedules(schedList);
      setWorkerCtrl(wCtrl);
      if (wCtrl.total_concurrency >= 1 && wCtrl.total_concurrency <= 8) {
        setTargetConcurrency(wCtrl.total_concurrency);
      }
      if (visibleSources.length > 0) {
        setSchedSourceId((prev) =>
          visibleSources.some((s) => s.id === prev) ? prev : visibleSources[0].id
        );
      }
      setProxies(prx);
      setAiStatus(ai);
      setTelemetry(tel);
      if (visibleJobs.length > 0) {
        setSelectedJobId((prev) => prev ?? visibleJobs[0].id);
      }
    } catch (err) {
      onError(err instanceof ApiError ? err.message : pick("Failed to load Collection Core", "無法載入數據核心"));
    } finally {
      setLoading(false);
    }
  }, [onError, pick]);

  useEffect(() => {
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 12000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (selectedJobId) {
      void loadJobInspection(selectedJobId);
    }
  }, [selectedJobId, loadJobInspection]);

  const jumpToJobInspector = (jobId: string) => {
    setSelectedJobId(jobId);
    setTab("inspector");
    setInspectorTab("records");
    void loadJobInspection(jobId);
  };

  const handleTriggerLiveScrape = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveKeyword.trim()) return;
    onError(null);
    setRunningLive(true);
    try {
      const res = await api.triggerLiveScrape({
        keyword: liveKeyword.trim(),
        sector: liveSector.trim() || "General",
        language: liveLanguage,
        max_pages: Math.max(1, Math.min(5, Number(liveMaxPages) || 2)),
        proxy_mode: liveProxyMode,
      });
      if (liveAutoAi && res.job.id) {
        void api.triggerAiAnalyze(res.job.id).catch(() => {});
      }
      await refreshAll();
      setSelectedJobId(res.job.id);
      setInspectorTab("records");
      await loadJobInspection(res.job.id);
      toast.success(
        pick("Live scrape finished", "即時爬蟲完成"),
        `${res.accepted_count} ${pick("records captured", "筆已收錄")}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Live scrape failed", "即時爬蟲失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setRunningLive(false);
    }
  };

  const buildCustomFields = () => {
    const fields: Record<string, string> = {};
    if (customTitleSelector.trim()) fields.title = customTitleSelector.trim();
    if (customUrlSelector.trim()) fields.url = customUrlSelector.trim();
    if (customCreatorSelector.trim()) fields.creator = customCreatorSelector.trim();
    for (const pair of customExtraFields.split(",")) {
      const idx = pair.indexOf("=");
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (k && v) fields[k] = v;
      }
    }
    return fields;
  };

  const parseRequiredFields = () =>
    customRequiredFields
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const handleCustomPreview = async () => {
    if (!customUrl.trim() || !customItemSelector.trim()) return;
    onError(null);
    setPreviewing(true);
    setPreviewResult(null);
    try {
      const reqFields = parseRequiredFields();
      const res = await api.customScrapePreview({
        start_url: customUrl.trim(),
        item_selector: customItemSelector.trim(),
        fields: buildCustomFields(),
        required_fields: reqFields.length > 0 ? reqFields : undefined,
        next_page_selector: customNextSelector.trim(),
        max_pages: Math.max(1, Math.min(10, Number(customMaxPages) || 1)),
        proxy_mode: customProxyMode,
        render_mode: customRenderMode,
      });
      setPreviewResult(res);
      toast.info(
        pick(`Preview matched ${res.total_items} items`, `預覽成功：擷取 ${res.total_items} 筆元素`)
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Preview failed", "預覽失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setPreviewing(false);
    }
  };

  const handleCustomRun = async (e: FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim() || !customItemSelector.trim()) return;
    onError(null);
    setRunningCustom(true);
    try {
      const reqFields = parseRequiredFields();
      const job = await api.customScrapeRun({
        start_url: customUrl.trim(),
        item_selector: customItemSelector.trim(),
        fields: buildCustomFields(),
        required_fields: reqFields.length > 0 ? reqFields : undefined,
        domain_prompt: customDomainPrompt.trim() || undefined,
        next_page_selector: customNextSelector.trim(),
        max_pages: Math.max(1, Math.min(10, Number(customMaxPages) || 1)),
        proxy_mode: customProxyMode,
        render_mode: customRenderMode,
        run_inline: true,
      });
      await refreshAll();
      jumpToJobInspector(job.id);
      toast.success(
        pick("Custom crawl completed", "自訂網站採集完成"),
        `${job.accepted_count} ${pick("accepted", "筆通過驗證")}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Custom crawl failed", "自訂爬蟲失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setRunningCustom(false);
    }
  };

  const handleScaleConcurrency = async (nextVal: number) => {
    setTargetConcurrency(nextVal);
    setScalingValue(nextVal);
    try {
      const res = await api.setWorkerConcurrency(nextVal);
      await refreshAll();
      toast.success(
        pick(`Worker pool set to ${nextVal}x`, `Worker 併發已調整為 ${nextVal}x`),
        res.message
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Worker scaling failed", "調整 Worker 失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setScalingValue(null);
    }
  };

  const handleProxyFailoverDemo = async () => {
    setRunningFailover(true);
    setFailoverDemo(null);
    try {
      const res = await api.proxyFailoverDemo();
      setFailoverDemo(res);
      await refreshAll();
      toast.success(
        pick("Failover completed (A → B)", "Proxy 自動容錯演練完成 (A → B)"),
        `${pick("Active route:", "目前路由：")} ${res.active_route}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Failover demo failed", "容錯演練失敗");
      toast.error(msg);
    } finally {
      setRunningFailover(false);
    }
  };

  const handleRunAiBatch = async () => {
    setRunningAiBatch(true);
    try {
      const res = await api.triggerAiAnalyze(selectedJobId ?? undefined);
      await refreshAll();
      toast.success(
        pick("AI batch enrichment finished", "AI 批次富化完成"),
        `${res.completed} / ${res.total} ${pick("completed", "成功")}`
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("AI batch failed", "AI 批次分析失敗"));
    } finally {
      setRunningAiBatch(false);
    }
  };

  const handleCreateSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedSourceId) return;
    setCreatingSched(true);
    try {
      const created = await api.createSchedule({
        name: schedName.trim(),
        source_id: schedSourceId,
        interval_minutes: Math.max(1, Number(schedInterval) || 60),
        keyword_override: schedKeyword.trim() || undefined,
        proxy_mode: schedProxyMode,
        max_items: Math.max(5, Math.min(80, Number(schedMaxItems) || 30)),
      });
      await refreshAll();
      toast.success(
        pick(`Schedule "${created.name}" created`, `已建立排程「${created.name}」`),
        pick(`Next run every ${created.interval_minutes}m`, `每 ${created.interval_minutes} 分鐘自動執行`)
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Create schedule failed", "建立排程失敗"));
    } finally {
      setCreatingSched(false);
    }
  };

  const handleRunScheduleNow = async (s: ScheduledJobItem) => {
    setBusySchedId(s.id);
    try {
      const job = await api.runScheduleNow(s.id, true);
      await refreshAll();
      toast.success(
        pick(`Triggered "${s.name}"`, `已立即執行排程「${s.name}」`),
        `${pick("Job status:", "狀態：")} ${job.status}`
      );
      setSelectedJobId(job.id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Run schedule failed", "執行排程失敗"));
    } finally {
      setBusySchedId(null);
    }
  };

  const handleToggleSchedule = async (s: ScheduledJobItem) => {
    setBusySchedId(s.id);
    try {
      const updated = await api.toggleSchedule(s.id);
      await refreshAll();
      toast.info(
        updated.is_enabled
          ? pick(`Resumed "${s.name}"`, `已啟用排程「${s.name}」`)
          : pick(`Paused "${s.name}"`, `已暫停排程「${s.name}」`)
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Toggle failed", "切換狀態失敗"));
    } finally {
      setBusySchedId(null);
    }
  };

  const handleDeleteSchedule = async (s: ScheduledJobItem) => {
    setBusySchedId(s.id);
    try {
      await api.deleteSchedule(s.id);
      await refreshAll();
      toast.info(pick(`Deleted "${s.name}"`, `已刪除排程「${s.name}」`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Delete failed", "刪除失敗"));
    } finally {
      setBusySchedId(null);
    }
  };

  const handleSaveSourceSettings = async (sourceId: string) => {
    setSavingSource(true);
    try {
      await api.updateSourceSettings(sourceId, {
        req_per_min: Math.max(1, Math.min(600, Number(editReqPerMin) || 60)),
        domain_prompt: editDomainPrompt,
      });
      setEditingSourceId(null);
      await refreshAll();
      toast.success(pick("Source settings saved", "已更新資料來源設定與 AI Prompt"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Save failed", "儲存失敗"));
    } finally {
      setSavingSource(false);
    }
  };

  const handleControlJob = async (jobId: string, action: "pause" | "resume" | "cancel") => {
    try {
      await api.controlJob(jobId, action);
      await refreshAll();
      if (selectedJobId === jobId) {
        await loadJobInspection(jobId);
      }
      toast.info(pick(`Job ${action}d`, `任務已執行 ${action}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Job control failed", "控制任務失敗"));
    }
  };

  const handleCheckProxies = async () => {
    setCheckingProxies(true);
    try {
      const updated = await api.checkAllProxies();
      setProxies(updated);
      await refreshAll();
      toast.success(pick("Proxy health checked", "已完成 Proxy 健康檢查"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Proxy check failed", "檢查失敗"));
    } finally {
      setCheckingProxies(false);
    }
  };

  const handleToggleProxy = async (proxyId: string) => {
    setTogglingProxyId(proxyId);
    try {
      const updated = await api.toggleProxy(proxyId);
      await refreshAll();
      toast.info(
        updated.is_enabled
          ? pick(`Enabled ${updated.name}`, `已啟用 ${updated.name}`)
          : pick(`Disabled ${updated.name}`, `已停用 ${updated.name}`)
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Toggle proxy failed", "切換 Proxy 失敗"));
    } finally {
      setTogglingProxyId(null);
    }
  };

  const handleInspectEvidence = async (evidenceId: string) => {
    try {
      setEvidenceModal(await api.getEvidence(evidenceId));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Evidence load failed", "無法讀取原始證據"));
    }
  };

  const healthyProxies = proxies.filter((p) => p.health_status === "healthy" && p.is_enabled).length;
  const totalAccepted = telemetry?.total_accepted ?? 0;
  const totalQuarantined = telemetry?.total_quarantined ?? 0;
  const donutData = useMemo(
    () => [
      { name: pick("Accepted", "通過驗證"), value: totalAccepted, color: "#10B981" },
      { name: pick("Quarantined", "異常隔離"), value: totalQuarantined, color: "#F59E0B" },
    ],
    [totalAccepted, totalQuarantined, pick]
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Apple Light Ceramic Floating Nav & Live System Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/85 p-1 shadow-xs backdrop-blur-xl">
          {[
            { id: "studio" as const, en: "Studio", zh: "主動工作台", icon: Zap },
            {
              id: "inspector" as const,
              en: "Jobs & Inspector",
              zh: "任務與存證檢視",
              icon: Eye,
              badge: jobs.length > 0 ? String(jobs.length) : undefined,
            },
            {
              id: "schedules" as const,
              en: "Schedules",
              zh: "自動化排程",
              icon: CalendarClock,
              badge: schedules.filter((s) => s.is_enabled).length > 0
                ? String(schedules.filter((s) => s.is_enabled).length)
                : undefined,
            },
            { id: "telemetry" as const, en: "Telemetry", zh: "遙測圖表", icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-[#111113] text-white shadow-xs"
                    : "text-[#6E6E73] hover:text-[#1D1D1F]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{pick(item.en, item.zh)}</span>
                {item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active ? "bg-white/20 text-white" : "bg-black/[0.06] text-[#1D1D1F]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white/85 px-3.5 py-1.5 text-xs text-[#1D1D1F] backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-medium">
              {workerCtrl?.online_workers ?? overview?.active_workers?.length ?? 0}{" "}
              {pick("Workers", "節點")} · {workerCtrl?.total_concurrency || targetConcurrency}x
            </span>
            <span className="text-[#D2D2D7]">|</span>
            <span>
              {healthyProxies}/{proxies.length} Proxies
            </span>
          </div>

          <button
            type="button"
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] transition hover:bg-white active:scale-[0.98] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {pick("Refresh", "重新整理")}
          </button>
        </div>
      </div>

      {/* TAB 1: STUDIO (Hero Active Scrape Launcher + Worker & Proxy Bento Stack) */}
      {tab === "studio" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Hero Bento Tile (Left 7 cols): Active Scrape Launcher */}
          <div className="apple-bento p-6 lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-[#1D1D1F]">
                  {pick("Active Scrape Launcher", "主動爬蟲啟動器")}
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  {pick(
                    "Capture public keywords or any public web page with SHA-256 provenance.",
                    "即時搜尋公開關鍵字或指定任何公開網頁結構，每筆附 SHA-256 存證。"
                  )}
                </p>
              </div>

              <div className="inline-flex rounded-full border border-black/[0.08] bg-black/[0.04] p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setLauncherMode("live")}
                  className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                    launcherMode === "live"
                      ? "bg-white text-[#1D1D1F] shadow-xs"
                      : "text-[#6E6E73] hover:text-[#1D1D1F]"
                  }`}
                >
                  {pick("Keyword", "關鍵字")}
                </button>
                <button
                  type="button"
                  onClick={() => setLauncherMode("custom")}
                  className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                    launcherMode === "custom"
                      ? "bg-white text-[#1D1D1F] shadow-xs"
                      : "text-[#6E6E73] hover:text-[#1D1D1F]"
                  }`}
                >
                  {pick("Custom URL", "自訂網站")}
                </button>
              </div>
            </div>

            {launcherMode === "live" ? (
              <form onSubmit={handleTriggerLiveScrape} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="core-kw">
                      {pick("Target Keyword", "目標關鍵字")}
                    </label>
                    <Input
                      id="core-kw"
                      value={liveKeyword}
                      onChange={(e) => setLiveKeyword(e.target.value)}
                      className="h-10 rounded-xl bg-white"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="core-sector">
                      {pick("Domain / Category", "領域或分類")}
                    </label>
                    <Input
                      id="core-sector"
                      value={liveSector}
                      onChange={(e) => setLiveSector(e.target.value)}
                      className="h-10 rounded-xl bg-white"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Language", "搜尋語言")}
                    </label>
                    <select
                      value={liveLanguage}
                      onChange={(e) => setLiveLanguage(e.target.value as "Cantonese" | "English")}
                      className="h-10 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#1D1D1F]"
                    >
                      <option value="Cantonese">{pick("Cantonese (HK)", "香港廣東話")}</option>
                      <option value="English">English</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Depth (Pages)", "頁數深度")}
                    </label>
                    <select
                      value={liveMaxPages}
                      onChange={(e) => setLiveMaxPages(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#1D1D1F]"
                    >
                      <option value="1">1 (~20 items)</option>
                      <option value="2">2 (~40 items)</option>
                      <option value="3">3 (~60 items)</option>
                      <option value="4">4 (~80 items)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      {pick("Proxy Route", "Proxy 路由")}
                    </label>
                    <select
                      value={liveProxyMode}
                      onChange={(e) => setLiveProxyMode(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#1D1D1F]"
                    >
                      <option value="auto">{pick("Auto Failover", "自動故障轉移")}</option>
                      <option value="direct">{pick("Direct", "直連")}</option>
                      <option value="proxy_a">Proxy Node A</option>
                      <option value="proxy_b">Proxy Node B</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-black/[0.03] px-4 py-3">
                  <label className="flex items-center gap-2 text-xs text-[#1D1D1F] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={liveAutoAi}
                      onChange={(e) => setLiveAutoAi(e.target.checked)}
                      className="rounded"
                    />
                    <span>{pick("Auto-run AI enrichment after capture", "抓取完成後自動執行 AI 分析")}</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { kw: "香港精品咖啡", sec: "Specialty Coffee" },
                      { kw: "香港電動車試駕", sec: "EV Mobility" },
                      { kw: "Cantonese Tech Review", sec: "Consumer Tech" },
                    ].map((ex) => (
                      <button
                        key={ex.kw}
                        type="button"
                        onClick={() => {
                          setLiveKeyword(ex.kw);
                          setLiveSector(ex.sec);
                        }}
                        className="rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] text-[#52525B] hover:border-black/30 cursor-pointer"
                      >
                        {ex.kw}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {jobs[0] ? (
                    <button
                      type="button"
                      onClick={() => jumpToJobInspector(jobs[0].id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] hover:underline cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {pick("Inspect Latest Job", "檢視最新任務")}: {jobs[0].target_label}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={runningLive}
                    className="inline-flex items-center gap-2 rounded-full bg-[#111113] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#272729] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {runningLive ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    {runningLive ? pick("Scraping…", "抓取中…") : pick("Run Scrape Now", "立即啟動爬蟲")}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCustomRun} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">{pick("Target URL", "公開網址")}</label>
                    <Input
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">{pick("Item CSS Selector", "列表項目選擇器")}</label>
                    <Input
                      value={customItemSelector}
                      onChange={(e) => setCustomItemSelector(e.target.value)}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    value={customTitleSelector}
                    onChange={(e) => setCustomTitleSelector(e.target.value)}
                    placeholder="Title CSS"
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                  <Input
                    value={customUrlSelector}
                    onChange={(e) => setCustomUrlSelector(e.target.value)}
                    placeholder="URL CSS (a::attr(href))"
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                  <Input
                    value={customCreatorSelector}
                    onChange={(e) => setCustomCreatorSelector(e.target.value)}
                    placeholder={pick("Author CSS (optional)", "作者選擇器 (選填)")}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    value={customExtraFields}
                    onChange={(e) => setCustomExtraFields(e.target.value)}
                    placeholder={pick("Extra fields: price=.price,rating=.stars", "額外欄位：price=.price,rating=.stars")}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                  <Input
                    value={customRequiredFields}
                    onChange={(e) => setCustomRequiredFields(e.target.value)}
                    placeholder={pick("Required: title,url", "必填欄位：title,url")}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <Input
                    value={customNextSelector}
                    onChange={(e) => setCustomNextSelector(e.target.value)}
                    placeholder={pick("Next page CSS", "下一頁選擇器")}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                  <select
                    value={customProxyMode}
                    onChange={(e) => setCustomProxyMode(e.target.value)}
                    className="h-9 rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs"
                  >
                    <option value="direct">{pick("Direct", "直連")}</option>
                    <option value="auto">{pick("Auto Proxy", "自動 Proxy")}</option>
                    <option value="proxy_a">Proxy A</option>
                    <option value="proxy_b">Proxy B</option>
                  </select>
                  <select
                    aria-label={pick("Render Mode", "渲染模式")}
                    value={customRenderMode}
                    onChange={(e) => setCustomRenderMode(e.target.value as "http" | "js")}
                    className="h-9 rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs"
                  >
                    <option value="http">{pick("Static HTTP", "靜態 HTTP")}</option>
                    <option value="js">{pick("JS Render (Browser)", "JS 瀏覽器渲染")}</option>
                  </select>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={customMaxPages}
                    onChange={(e) => setCustomMaxPages(e.target.value)}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                </div>

                <Input
                  value={customDomainPrompt}
                  onChange={(e) => setCustomDomainPrompt(e.target.value)}
                  placeholder={pick(
                    "Custom AI analysis instruction (optional, e.g. Extract property district & price)",
                    "自訂 AI 解析指令 (選填，例如：提取樓盤地區與售價)"
                  )}
                  className="h-9 rounded-xl bg-white text-xs"
                />

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={previewing}
                    onClick={handleCustomPreview}
                    className="rounded-full"
                  >
                    {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
                    {previewing ? pick("Testing…", "預覽中…") : pick("Preview Selector", "測試選擇器")}
                  </Button>
                  <button
                    type="submit"
                    disabled={runningCustom}
                    className="inline-flex items-center gap-2 rounded-full bg-[#111113] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#272729] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {runningCustom ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    {runningCustom ? pick("Running…", "執行中…") : pick("Launch Crawl", "執行網站採集")}
                  </button>
                </div>

                {previewResult && (
                  <div className="rounded-2xl border border-black/[0.08] bg-black/[0.03] p-3 text-xs">
                    <div className="font-medium text-[#1D1D1F]">
                      {pick(`Matched ${previewResult.total_items} elements (${previewResult.valid_count} valid)`, `共匹配 ${previewResult.total_items} 個元素（${previewResult.valid_count} 筆有效）`)}
                    </div>
                    <pre className="mt-1.5 max-h-28 overflow-auto font-mono text-[10px] text-[#52525B]">
                      {JSON.stringify(previewResult.sample_items.slice(0, 2), null, 2)}
                    </pre>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Right Bento Stack (5 cols): Worker Concurrency + Proxy Failover + AI Enrichment */}
          <div className="space-y-5 lg:col-span-5">
            {/* Worker Concurrency Apple Bento */}
            <div className="apple-bento p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-2xl bg-black/[0.05] text-[#1D1D1F]">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1D1F]">
                      {pick("Worker Concurrency", "Worker 併發規模")}
                    </h3>
                    <p className="text-[11px] text-[#6E6E73]">
                      {pick("Live Celery prefork pool", "即時 Celery 背景進程池")}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-700">
                  {workerCtrl?.total_concurrency || targetConcurrency}x
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5 rounded-2xl bg-black/[0.04] p-1">
                {[1, 2, 4, 6, 8].map((n) => {
                  const active = (workerCtrl?.total_concurrency || targetConcurrency) === n;
                  const busy = scalingValue === n;
                  return (
                    <motion.button
                      key={n}
                      whileTap={{ scale: 0.95 }}
                      type="button"
                      disabled={scalingValue !== null}
                      onClick={() => void handleScaleConcurrency(n)}
                      className={`flex h-9 items-center justify-center gap-1 rounded-xl font-mono text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "bg-white text-[#1D1D1F] shadow-xs"
                          : "text-[#6E6E73] hover:text-[#1D1D1F]"
                      }`}
                    >
                      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : `${n}x`}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Proxy Pool & 1-Click Failover Tile */}
            <div className="apple-bento p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-2xl bg-black/[0.05] text-[#1D1D1F]">
                    <Network className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1D1F]">
                      {pick("Proxy Routing Pool", "Proxy 節點池與容錯")}
                    </h3>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={checkingProxies}
                    onClick={handleCheckProxies}
                    className="rounded-full text-[11px]"
                  >
                    {checkingProxies ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    {pick("Check", "檢查")}
                  </Button>
                  <button
                    type="button"
                    disabled={runningFailover}
                    onClick={handleProxyFailoverDemo}
                    className="inline-flex items-center gap-1 rounded-full bg-[#111113] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#272729] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {runningFailover ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                    {pick("Failover A→B", "演練 A→B")}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {proxies.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-2xl border border-black/[0.06] bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          p.health_status === "healthy" && p.is_enabled
                            ? "bg-emerald-500"
                            : "bg-amber-500"
                        }`}
                      />
                      <span className="font-medium text-[#1D1D1F]">{p.name}</span>
                      <span className="font-mono text-[11px] text-[#6E6E73]">
                        {p.last_latency_ms ? `${p.last_latency_ms}ms` : "—"}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={togglingProxyId === p.id}
                      onClick={() => void handleToggleProxy(p.id)}
                      className="rounded-full border border-black/10 px-2.5 py-0.5 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
                    >
                      {togglingProxyId === p.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : p.is_enabled ? (
                        pick("Enabled", "運行中")
                      ) : (
                        pick("Disabled", "已停用")
                      )}
                    </button>
                  </div>
                ))}
              </div>

              {failoverDemo && (
                <div className="rounded-2xl bg-black/[0.03] p-3 text-[11px] space-y-1">
                  <div className="font-semibold text-[#1D1D1F]">
                    {pick("Active Route:", "目前生效路由：")} {failoverDemo.active_route}
                  </div>
                  {failoverDemo.steps.map((st, idx) => (
                    <div key={`${st.node}-${idx}`} className="flex items-center justify-between text-[#52525B]">
                      <span>{st.node}: {st.detail}</span>
                      <span className="font-mono">{st.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI Enrichment Tile */}
            <div className="apple-bento p-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-2xl bg-black/[0.05] text-[#1D1D1F]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {pick("AI Insight Batch", "AI 批次語義解析")}
                  </div>
                  <div className="text-[11px] text-[#6E6E73]">
                    {aiStatus?.provider ?? "auto"} · {aiStatus?.model ?? "—"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={runningAiBatch}
                onClick={handleRunAiBatch}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-1.5 text-xs font-medium text-[#1D1D1F] transition hover:bg-black/[0.04] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                {runningAiBatch ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {runningAiBatch ? pick("Running…", "處理中…") : pick("Analyze Queue", "分析待處理記錄")}
              </button>
            </div>
          </div>

          {/* Bottom Full-Width Source Adaptability Bento Tile */}
          <div className="apple-bento p-6 lg:col-span-12 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#1D1D1F]">
                  {pick("Source Rate Limits & Custom AI Prompts", "數據源速率上限與領域 AI 指令")}
                </h3>
                <p className="text-xs text-[#6E6E73]">
                  {pick(
                    "Adapt extraction rules and AI domain prompts for any industry vertical.",
                    "為不同網站調整防封鎖抓取速率及專屬 AI 分析提示詞。"
                  )}
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {sources.map((src) => {
                const isEditing = editingSourceId === src.id;
                const reqPerMin = Math.max(1, Math.round(60000 / Math.max(100, src.rate_limit_ms || 1000)));
                return (
                  <div
                    key={src.id}
                    className="rounded-2xl border border-black/[0.07] bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#1D1D1F]">{src.name}</div>
                        <div className="truncate font-mono text-[10px] text-[#6E6E73]">{src.base_url}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingSourceId(null);
                          } else {
                            setEditingSourceId(src.id);
                            setEditReqPerMin(String(reqPerMin));
                            setEditDomainPrompt(src.domain_prompt ?? "");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2.5 py-0.5 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
                      >
                        <Sliders className="h-3 w-3" />
                        {isEditing ? pick("Cancel", "取消") : pick("Configure", "設定")}
                      </button>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#6E6E73]">{pick("Req/min", "每分鐘請求")}</span>
                          <Input
                            type="number"
                            min={1}
                            max={600}
                            value={editReqPerMin}
                            onChange={(e) => setEditReqPerMin(e.target.value)}
                            className="h-8 w-24 rounded-lg font-mono text-xs"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editDomainPrompt}
                          onChange={(e) => setEditDomainPrompt(e.target.value)}
                          placeholder={pick("Custom AI prompt for this source…", "輸入此數據源專屬 AI 指令…")}
                          className="w-full rounded-xl border border-[#E4E4E7] bg-[#FAF9F5] p-2 text-xs"
                        />
                        <Button
                          size="sm"
                          disabled={savingSource}
                          onClick={() => void handleSaveSourceSettings(src.id)}
                          className="rounded-full bg-[#111113] text-white"
                        >
                          {savingSource ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          {savingSource ? pick("Saving…", "儲存中…") : pick("Save Changes", "儲存設定")}
                        </Button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#6E6E73]">
                        <span className="font-mono text-[#1D1D1F]">{reqPerMin} req/min</span> ·{" "}
                        {src.domain_prompt
                          ? src.domain_prompt.slice(0, 60)
                          : pick("Default creator intelligence prompt", "使用預設分析指令")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JOBS & INSPECTOR */}
      {tab === "inspector" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Job Queue List (Left 5 cols) */}
          <div className="apple-bento p-5 lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                {pick("Crawl Jobs", "爬蟲任務記錄")} ({jobs.length})
              </h3>
            </div>
            <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
              {jobs.map((j) => {
                const active = selectedJobId === j.id;
                return (
                  <div
                    key={j.id}
                    onClick={() => {
                      setSelectedJobId(j.id);
                      void loadJobInspection(j.id);
                    }}
                    className={`rounded-2xl border p-3.5 transition cursor-pointer ${
                      active
                        ? "border-[#111113] bg-white shadow-sm"
                        : "border-black/[0.06] bg-white/60 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#1D1D1F]">
                          {j.target_label || j.source_name || j.id.slice(0, 8)}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[#6E6E73]">
                          <span className="font-mono">
                            {j.accepted_count} {pick("ok", "通過")} / {j.quarantined_count}{" "}
                            {pick("quar", "隔離")}
                          </span>
                          <span>·</span>
                          <span>{formatDuration(j.duration_ms)}</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillTone(
                          j.status
                        )}`}
                      >
                        {j.status}
                      </span>
                    </div>
                    {(j.status === "running" || j.status === "queued" || j.status === "paused") && (
                      <div
                        className="mt-2 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {j.status === "paused" ? (
                          <button
                            type="button"
                            onClick={() => void handleControlJob(j.id, "resume")}
                            className="rounded-full border border-black/10 px-2.5 py-0.5 text-[10px] hover:bg-black/5 cursor-pointer"
                          >
                            {pick("Resume", "繼續")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleControlJob(j.id, "pause")}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2.5 py-0.5 text-[10px] hover:bg-black/5 cursor-pointer"
                          >
                            <Pause className="h-2.5 w-2.5" />
                            {pick("Pause", "暫停")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleControlJob(j.id, "cancel")}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-2.5 py-0.5 text-[10px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Square className="h-2.5 w-2.5" />
                          {pick("Cancel", "取消")}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Clickable Job Inspector (Right 7 cols) */}
          <div className="apple-bento p-5 lg:col-span-7 space-y-4">
            {inspectLoading ? (
              <div className="flex items-center justify-center py-20 text-xs text-[#6E6E73]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {pick("Loading job telemetry & SHA-256 proofs…", "載入任務記錄與 SHA-256 存證…")}
              </div>
            ) : !inspected ? (
              <div className="py-20 text-center text-xs text-[#6E6E73]">
                {pick("Select a job to inspect captured data & provenance.", "從左方揀選一個任務檢視詳情。")}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#1D1D1F]">
                      {inspected.job.target_label || inspected.job.source_name}
                    </h3>
                    <div className="mt-0.5 font-mono text-[11px] text-[#6E6E73]">
                      {inspected.job.id.slice(0, 12)} · {inspected.job.config_hash.slice(0, 12)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/core/records/export?format=csv&job_id=${inspected.job.id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-medium hover:bg-black/[0.03]"
                    >
                      <Download className="h-3 w-3" />
                      CSV
                    </a>
                    <a
                      href={`/api/core/records/export?format=json&job_id=${inspected.job.id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-medium hover:bg-black/[0.03]"
                    >
                      JSON
                    </a>
                  </div>
                </div>

                <div className="inline-flex rounded-full bg-black/[0.04] p-0.5 text-xs">
                  {(
                    [
                      { id: "records", en: `Records (${inspected.records.length})`, zh: `有效記錄 (${inspected.records.length})` },
                      { id: "quarantined", en: `Quarantined (${inspected.quarantined.length})`, zh: `異常隔離 (${inspected.quarantined.length})` },
                      { id: "events", en: `Logs (${inspected.events.length})`, zh: `執行日誌 (${inspected.events.length})` },
                      { id: "evidences", en: `SHA-256 Proofs (${inspected.evidences.length})`, zh: `SHA-256 存證 (${inspected.evidences.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setInspectorTab(t.id)}
                      className={`rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                        inspectorTab === t.id ? "bg-white text-[#1D1D1F] shadow-xs" : "text-[#6E6E73]"
                      }`}
                    >
                      {pick(t.en, t.zh)}
                    </button>
                  ))}
                </div>

                <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                  {inspectorTab === "records" &&
                    inspected.records.map((r) => (
                      <div key={r.id} className="rounded-2xl border border-black/[0.06] bg-white p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1D1D1F]">
                            {String(r.payload.title || r.payload.creator || r.url)}
                          </span>
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 text-[#0071E3] hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                        <div className="font-mono text-[10px] text-[#6E6E73] break-all">
                          {r.payload.creator ? `${String(r.payload.creator)} · ` : ""}
                          {r.payload.views ? `${Number(r.payload.views).toLocaleString()} views` : r.url}
                        </div>
                      </div>
                    ))}

                  {inspectorTab === "quarantined" &&
                    (inspected.quarantined.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73]">
                        {pick("Zero quarantined items.", "此任務無隔離記錄。")}
                      </div>
                    ) : (
                      inspected.quarantined.map((q) => (
                        <div key={q.id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-xs">
                          <div className="font-mono text-[11px] text-amber-800">
                            {q.problems.map((p) => `${p.field}: ${p.reason}`).join(" · ")}
                          </div>
                        </div>
                      ))
                    ))}

                  {inspectorTab === "events" &&
                    inspected.events.map((ev) => (
                      <div key={ev.id} className="rounded-2xl border border-black/[0.06] bg-white px-3 py-2 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                          <span className="font-mono uppercase">{ev.stage}</span>
                          <span>{new Date(ev.occurred_at).toLocaleTimeString()}</span>
                        </div>
                        <div className="mt-0.5 text-[#1D1D1F]">{ev.message}</div>
                      </div>
                    ))}

                  {inspectorTab === "evidences" &&
                    inspected.evidences.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-white p-3 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="break-all font-mono text-[11px] text-[#1D1D1F]">{ev.url}</div>
                          <div className="break-all font-mono text-[10px] text-emerald-700">
                            SHA-256: {ev.content_hash}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleInspectEvidence(ev.id)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-full border border-black/10 px-3 py-1 text-[11px] font-medium hover:bg-black/[0.04] cursor-pointer"
                        >
                          <FileCode2 className="h-3 w-3" />
                          {pick("Raw HTML", "檢視原文")}
                        </button>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REDESIGNED RECURRING CRAWL SCHEDULES */}
      {tab === "schedules" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Creation Bento Tile */}
          <form onSubmit={handleCreateSchedule} className="apple-bento p-6 lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-[#1D1D1F]">
                {pick("Recurring Crawl Schedules", "自動化定時爬蟲規則")}
              </h2>
              <p className="mt-0.5 text-xs text-[#6E6E73]">
                {pick(
                  "Celery Beat checks due schedules every 60s and dispatches jobs automatically.",
                  "Celery Beat 每 60 秒自動掃描到期規則並派發爬蟲任務。"
                )}
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">{pick("Schedule Name", "規則名稱")}</label>
                <Input
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  className="h-9 rounded-xl bg-white text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">{pick("Target Source", "目標資料來源")}</label>
                <select
                  value={schedSourceId}
                  onChange={(e) => setSchedSourceId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#1D1D1F]"
                  required
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">
                  {pick("Search Keyword Override", "自訂搜尋關鍵字")}
                </label>
                <Input
                  value={schedKeyword}
                  onChange={(e) => setSchedKeyword(e.target.value)}
                  placeholder={pick("e.g. 香港咖啡店, HK EV News", "例如：香港咖啡店、美妝新品")}
                  className="h-9 rounded-xl bg-white text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">{pick("Interval", "執行頻率")}</label>
                  <select
                    value={schedInterval}
                    onChange={(e) => setSchedInterval(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-2.5 text-xs"
                  >
                    <option value="15">15m</option>
                    <option value="30">30m</option>
                    <option value="60">1h</option>
                    <option value="360">6h</option>
                    <option value="1440">24h</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">{pick("Proxy", "Proxy 路由")}</label>
                  <select
                    value={schedProxyMode}
                    onChange={(e) => setSchedProxyMode(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-2.5 text-xs"
                  >
                    <option value="auto">Auto</option>
                    <option value="direct">Direct</option>
                    <option value="proxy_a">Node A</option>
                    <option value="proxy_b">Node B</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]">{pick("Max Items", "抓取上限")}</label>
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={schedMaxItems}
                    onChange={(e) => setSchedMaxItems(e.target.value)}
                    className="h-9 rounded-xl bg-white font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingSched || !schedSourceId}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#111113] py-2.5 text-xs font-semibold text-white transition hover:bg-[#272729] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {creatingSched ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {creatingSched ? pick("Creating…", "建立中…") : pick("Create Recurring Schedule", "新增定時排程")}
            </button>
          </form>

          {/* Active Schedules List */}
          <div className="space-y-3 lg:col-span-7">
            {schedules.length === 0 ? (
              <div className="apple-bento p-10 text-center text-xs text-[#6E6E73]">
                {pick("No recurring schedules configured yet.", "尚未建立自動化排程。")}
              </div>
            ) : (
              schedules.map((s) => {
                const isBusy = busySchedId === s.id;
                return (
                  <div key={s.id} className="apple-bento p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              s.is_enabled ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          <h3 className="text-sm font-semibold text-[#1D1D1F]">{s.name}</h3>
                          {s.last_job_status && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillTone(
                                s.last_job_status
                              )}`}
                            >
                              {s.last_job_status}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#6E6E73]">
                          {s.source_name}
                          {s.keyword_override ? ` · "${s.keyword_override}"` : ""} ·{" "}
                          {s.proxy_mode || "direct"} · {s.max_items || 30} items
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#6E6E73]">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{pick("Every", "每")} {s.interval_minutes}m</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 text-xs">
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6E6E73]">
                        <span>
                          {pick("Next:", "下次：")}{" "}
                          <strong className="text-[#1D1D1F]">
                            {s.is_enabled
                              ? formatRelativeTime(s.next_run_at, pick)
                              : pick("Paused", "已暫停")}
                          </strong>
                        </span>
                        <span>
                          {pick("Last:", "上次：")}{" "}
                          <strong className="text-[#1D1D1F]">
                            {formatRelativeTime(s.last_run_at, pick)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {s.last_job_id && (
                          <button
                            type="button"
                            onClick={() => jumpToJobInspector(s.last_job_id!)}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-medium text-[#0071E3] hover:bg-black/[0.03] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            {pick("Inspect Last Job", "檢視上次結果")}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRunScheduleNow(s)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#111113] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#272729] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                        >
                          {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                          {pick("Run Now", "立即執行")}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleSchedule(s)}
                          className="rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.03] cursor-pointer"
                        >
                          {s.is_enabled ? pick("Pause", "暫停") : pick("Resume", "恢復")}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteSchedule(s)}
                          className="rounded-full p-1.5 text-[#8E8E93] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          title={pick("Delete", "刪除")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TELEMETRY */}
      {tab === "telemetry" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="apple-bento p-5 lg:col-span-7">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
              <Activity className="h-4 w-4 text-emerald-600" />
              {pick("Job Accepted vs Quarantined Throughput", "任務有效擷取與隔離量")}
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry?.job_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" />
                  <XAxis dataKey="job" tick={{ fontSize: 10, fill: "#6E6E73" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#6E6E73" }} />
                  <Tooltip />
                  <Bar dataKey="accepted" fill="#10B981" radius={[6, 6, 0, 0]} name={pick("Accepted", "通過")} />
                  <Bar dataKey="quarantined" fill="#F59E0B" radius={[6, 6, 0, 0]} name={pick("Quarantined", "隔離")} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="apple-bento p-5 lg:col-span-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {pick("Validation Split", "驗證品質分佈")}
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={4}>
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="apple-bento p-5 lg:col-span-12">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
              <Globe className="h-4 w-4 text-[#0071E3]" />
              {pick("Worker Horizontal Scaling Benchmark (NFR01)", "多節點水平擴展吞吐表現")}
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry?.nfr01_benchmark ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" />
                  <XAxis dataKey="workers" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#6E6E73" }} />
                  <Tooltip />
                  <Bar dataKey="jobs_per_sec" fill="#111113" radius={[8, 8, 0, 0]} name="Jobs / sec" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Raw HTML Proof Modal */}
      {evidenceModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setEvidenceModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-3xl overflow-auto rounded-3xl border border-black/10 bg-white p-6 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                {pick("Raw Capture Provenance", "原始網頁存證")}
              </h3>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-2xl bg-[#FAF9F5] p-3 font-mono text-[11px] space-y-1 break-all">
              <div>URL: {evidenceModal.url}</div>
              <div className="text-emerald-700">SHA-256: {evidenceModal.content_hash}</div>
              <div>
                HTTP {evidenceModal.http_status} · {evidenceModal.byte_size.toLocaleString()} bytes
              </div>
            </div>
            <pre className="max-h-96 overflow-auto rounded-2xl bg-[#111113] p-4 font-mono text-[11px] text-emerald-300">
              {evidenceModal.raw_html_preview}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
