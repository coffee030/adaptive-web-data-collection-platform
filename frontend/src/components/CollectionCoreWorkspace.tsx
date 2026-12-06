import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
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
  AlertTriangle,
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
  Network,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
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
import { Button, Card, Input } from "./ui";

interface Props {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}

type CoreTab = "command" | "ops" | "charts";
type LauncherMode = "live" | "custom";
type InspectorTab = "records" | "quarantined" | "events" | "evidences";

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function statusBadgeTone(status: string): string {
  switch (status) {
    case "completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "running":
    case "queued":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "paused":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "partial":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "failed":
    case "cancelled":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export function CollectionCoreWorkspace({ overview, onError }: Props) {
  const [tab, setTab] = useState<CoreTab>("command");
  const [launcherMode, setLauncherMode] = useState<LauncherMode>("live");
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduledJobItem[]>([]);
  const [workerCtrl, setWorkerCtrl] = useState<WorkerControlStatus | null>(null);
  const [targetConcurrency, setTargetConcurrency] = useState(2);
  const [scalingWorkers, setScalingWorkers] = useState(false);
  const [scaleMessage, setScaleMessage] = useState<string | null>(null);
  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [failoverDemo, setFailoverDemo] = useState<ProxyFailoverDemoResponse | null>(null);
  const [runningFailover, setRunningFailover] = useState(false);
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [runningAiBatch, setRunningAiBatch] = useState(false);
  const [aiBatchResult, setAiBatchResult] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<CoreTelemetryOverview | null>(null);
  const [loading, setLoading] = useState(false);

  // Schedule creation form
  const [schedName, setSchedName] = useState("每小時香港趨勢定時擷取");
  const [schedSourceId, setSchedSourceId] = useState("");
  const [schedInterval, setSchedInterval] = useState("60");
  const [schedCron, setSchedCron] = useState("0 * * * *");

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
        onError(err instanceof ApiError ? err.message : "無法載入任務詳情");
      } finally {
        setInspectLoading(false);
      }
    },
    [onError]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [jb, srcList, schedList, wCtrl, prx, ai, tel] = await Promise.all([
        api.listJobs(false),
        api.listSources(),
        api.listSchedules(),
        api.getWorkerControl(),
        api.listProxies(),
        api.aiStatus(),
        api.coreTelemetryOverview(),
      ]);
      const visibleJobs = jb.filter((j) => !j.is_fixture);
      setJobs(visibleJobs);
      setSources(srcList);
      setSchedules(schedList);
      setWorkerCtrl(wCtrl);
      if (wCtrl.total_concurrency >= 1 && wCtrl.total_concurrency <= 8) {
        setTargetConcurrency(wCtrl.total_concurrency);
      }
      if (srcList.length > 0) {
        setSchedSourceId((prev) => prev || srcList[0].id);
      }
      setProxies(prx);
      setAiStatus(ai);
      setTelemetry(tel);
      if (visibleJobs.length > 0) {
        setSelectedJobId((prev) => prev ?? visibleJobs[0].id);
      }
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "無法載入 Collection Core 資料");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (selectedJobId) {
      void loadJobInspection(selectedJobId);
    }
  }, [selectedJobId, loadJobInspection]);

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
      await refreshAll();
      setSelectedJobId(res.job.id);
      setInspectorTab("records");
      await loadJobInspection(res.job.id);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "即時關鍵字爬蟲執行失敗");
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
      });
      setPreviewResult(res);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "自訂網址預覽失敗");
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
        run_inline: true,
      });
      await refreshAll();
      setSelectedJobId(job.id);
      setInspectorTab("records");
      await loadJobInspection(job.id);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "自訂爬蟲任務執行失敗");
    } finally {
      setRunningCustom(false);
    }
  };

  const handleScaleConcurrency = async (nextVal: number) => {
    setTargetConcurrency(nextVal);
    setScalingWorkers(true);
    setScaleMessage(null);
    try {
      const res = await api.setWorkerConcurrency(nextVal);
      setScaleMessage(res.message);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "調整 Worker 併發數失敗");
    } finally {
      setScalingWorkers(false);
    }
  };

  const handleProxyFailoverDemo = async () => {
    setRunningFailover(true);
    setFailoverDemo(null);
    try {
      const res = await api.proxyFailoverDemo();
      setFailoverDemo(res);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "執行 Proxy 容錯演練失敗");
    } finally {
      setRunningFailover(false);
    }
  };

  const handleRunAiBatch = async () => {
    setRunningAiBatch(true);
    setAiBatchResult(null);
    try {
      const res = await api.triggerAiAnalyze(selectedJobId ?? undefined);
      setAiBatchResult(`完成 ${res.completed} / ${res.total} 筆 (失敗 ${res.failed})`);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "執行 AI 批次分析失敗");
    } finally {
      setRunningAiBatch(false);
    }
  };

  const handleCreateSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedSourceId) return;
    try {
      await api.createSchedule({
        name: schedName.trim(),
        source_id: schedSourceId,
        interval_minutes: Math.max(1, Number(schedInterval) || 60),
        cron_expr: schedCron.trim() || undefined,
      });
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "建立排程任務失敗");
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
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "更新資料來源設定失敗");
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
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "控制任務失敗");
    }
  };

  const handleCheckProxies = async () => {
    try {
      const updated = await api.checkAllProxies();
      setProxies(updated);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "檢查 Proxy 健康狀態失敗");
    }
  };

  const handleToggleProxy = async (proxyId: string) => {
    try {
      await api.toggleProxy(proxyId);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "切換 Proxy 狀態失敗");
    }
  };

  const handleInspectEvidence = async (evidenceId: string) => {
    try {
      setEvidenceModal(await api.getEvidence(evidenceId));
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "讀取原始 HTML 存證失敗");
    }
  };

  const healthyProxies = proxies.filter((p) => p.health_status === "healthy" && p.is_enabled).length;
  const totalAccepted = telemetry?.total_accepted ?? 0;
  const totalQuarantined = telemetry?.total_quarantined ?? 0;
  const donutData = useMemo(
    () => [
      { name: "已通過驗證 (Accepted)", value: totalAccepted, color: "#10B981" },
      { name: "已隔離異常 (Quarantined)", value: totalQuarantined, color: "#F59E0B" },
    ],
    [totalAccepted, totalQuarantined]
  );

  return (
    <div className="core-dark-room space-y-6 rounded-3xl border border-cyan-500/20 bg-gradient-to-b from-[#070B14] via-[#0B1120] to-[#070B14] p-4 sm:p-6 shadow-[0_0_60px_rgba(6,182,212,0.08)]">
      {/* Dark Neon Telemetry Command Center Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-500/25 bg-[#0F172A]/90 px-5 py-4 text-slate-100 shadow-[0_0_25px_rgba(6,182,212,0.08)] backdrop-blur-md">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse" />
            <h1 className="text-lg font-bold tracking-tight text-white">
              Collection Core 暗黑遙測指揮室
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Server className="h-3 w-3" />
              {workerCtrl?.online_workers ?? overview?.active_workers?.length ?? 0} Workers (併發{" "}
              {workerCtrl?.total_concurrency || targetConcurrency})
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
              <Network className="h-3 w-3" />
              Proxy {healthyProxies}/{proxies.length}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            即時調整 Worker 併發與網域限速、啟動跨領域自訂規則與 AI 模板、容錯演練與斷點續傳 (Circuit Breaker)。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-700/80 bg-slate-900/90 p-0.5">
            <button
              type="button"
              onClick={() => setTab("command")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "command"
                  ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              爬蟲與任務檢視
            </button>
            <button
              type="button"
              onClick={() => setTab("ops")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "ops"
                  ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              排程與跨領域設定 ({schedules.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("charts")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "charts"
                  ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              吞吐圖表
            </button>
          </div>

          <Button size="sm" variant="secondary" onClick={() => void handleCheckProxies()}>
            <Network className="h-3.5 w-3.5" />
            檢測 Proxy
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void refreshAll()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </Button>
        </div>
      </div>

      {/* TAB 1: ACTIVE SCRAPE LAUNCHER + CLICKABLE JOBS TABLE + JOB INSPECTOR + PROXY CONTROL */}
      {tab === "command" && (
        <div className="space-y-6">
          {/* Active Scrape Launcher + Proxy Controls */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">主動爬蟲任務啟動器</h2>
                  <p className="text-xs text-[#64748B]">
                    直接輸入關鍵字進行即時香港公開擷取，或指定任意公開網址與 CSS 選擇器預覽並執行。
                  </p>
                </div>
                <div className="flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setLauncherMode("live")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                      launcherMode === "live"
                        ? "bg-[#2563EB] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" />
                    關鍵字即時爬蟲
                  </button>
                  <button
                    type="button"
                    onClick={() => setLauncherMode("custom")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                      launcherMode === "custom"
                        ? "bg-[#2563EB] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    自訂公開網址 + CSS
                  </button>
                </div>
              </div>

              {launcherMode === "live" ? (
                <form onSubmit={handleTriggerLiveScrape} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        擷取關鍵字（YouTube HK + 香港媒體）
                      </label>
                      <Input
                        value={liveKeyword}
                        onChange={(e) => setLiveKeyword(e.target.value)}
                        placeholder="例如：香港精品咖啡、深水埗點心"
                        required
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        分類標籤
                      </label>
                      <Input
                        value={liveSector}
                        onChange={(e) => setLiveSector(e.target.value)}
                        placeholder="General / Dining"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        語言
                      </label>
                      <select
                        value={liveLanguage}
                        onChange={(e) =>
                          setLiveLanguage(e.target.value as "Cantonese" | "English")
                        }
                        className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs text-[#0F172A]"
                      >
                        <option value="Cantonese">廣東話 (HK)</option>
                        <option value="English">English</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        頁數深度
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={5}
                        value={liveMaxPages}
                        onChange={(e) => setLiveMaxPages(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#64748B]">代理路由：</span>
                      <select
                        value={liveProxyMode}
                        onChange={(e) => setLiveProxyMode(e.target.value)}
                        className="h-8 rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs text-[#0F172A]"
                      >
                        <option value="auto">自動選擇 (Healthy Proxy / Direct)</option>
                        <option value="direct">直接連線 (Direct)</option>
                        {proxies
                          .filter((p) => p.is_enabled)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.health_status})
                            </option>
                          ))}
                      </select>
                    </div>
                    <Button type="submit" disabled={runningLive}>
                      <Play className="h-3.5 w-3.5" />
                      {runningLive ? "即時擷取中…" : "立即執行關鍵字爬蟲"}
                    </Button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleCustomRun} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-7">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        公開目標網址 (Public URL · 內置 SSRF 防護)
                      </label>
                      <Input
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        placeholder="https://example.com/articles"
                        required
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        項目容器 CSS Selector
                      </label>
                      <Input
                        value={customItemSelector}
                        onChange={(e) => setCustomItemSelector(e.target.value)}
                        placeholder="article.card"
                        className="font-mono text-xs"
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                        最大頁數
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={customMaxPages}
                        onChange={(e) => setCustomMaxPages(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#64748B]">標題 Selector</label>
                      <Input
                        value={customTitleSelector}
                        onChange={(e) => setCustomTitleSelector(e.target.value)}
                        className="font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#64748B]">連結 Selector</label>
                      <Input
                        value={customUrlSelector}
                        onChange={(e) => setCustomUrlSelector(e.target.value)}
                        className="font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#64748B]">作者 Selector</label>
                      <Input
                        value={customCreatorSelector}
                        onChange={(e) => setCustomCreatorSelector(e.target.value)}
                        placeholder="選填，如 .author"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#64748B]">下一頁 Selector</label>
                      <Input
                        value={customNextSelector}
                        onChange={(e) => setCustomNextSelector(e.target.value)}
                        placeholder="選填，如 a.next"
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* 100% Cross-Domain Adaptability: Extra Fields + Custom Required Fields + Domain AI Prompt */}
                  <div className="grid gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-[11px] text-[#64748B]">
                        額外自訂欄位 (name=selector，逗號分隔)
                      </label>
                      <Input
                        value={customExtraFields}
                        onChange={(e) => setCustomExtraFields(e.target.value)}
                        placeholder="price=.price, sku=.sku"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] text-[#64748B]">
                        必填驗證欄位 (required_fields)
                      </label>
                      <Input
                        value={customRequiredFields}
                        onChange={(e) => setCustomRequiredFields(e.target.value)}
                        placeholder="title,url 或 price,sku"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-[11px] text-[#64748B]">
                        跨領域 AI 分析 Prompt 模板（選填，覆蓋預設 KOL 模板）
                      </label>
                      <Input
                        value={customDomainPrompt}
                        onChange={(e) => setCustomDomainPrompt(e.target.value)}
                        placeholder="例如：分析香港二手樓盤呎價、地段優勢與放盤風險"
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#64748B]">代理路由：</span>
                      <select
                        value={customProxyMode}
                        onChange={(e) => setCustomProxyMode(e.target.value)}
                        className="h-8 rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs text-[#0F172A]"
                      >
                        <option value="direct">直接連線 (Direct)</option>
                        <option value="auto">自動容錯 (Proxy Failover)</option>
                        {proxies
                          .filter((p) => p.is_enabled)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.health_status})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={previewing}
                        onClick={() => void handleCustomPreview()}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {previewing ? "預覽中…" : "即時預覽選擇器"}
                      </Button>
                      <Button type="submit" disabled={runningCustom}>
                        <Play className="h-3.5 w-3.5" />
                        {runningCustom ? "擷取執行中…" : "啟動擷取並存證"}
                      </Button>
                    </div>
                  </div>

                  {/* Live Preview Output */}
                  {previewResult && (
                    <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/50 p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#1D4ED8]">
                          預覽結果：HTTP {previewResult.http_status} · 找到 {previewResult.total_items} 項
                          （有效 {previewResult.valid_count} / 異常 {previewResult.invalid_count}）
                        </span>
                        <span className="font-mono text-[10px] text-[#64748B]">
                          SHA-256: {previewResult.content_hash.slice(0, 16)}…
                        </span>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {previewResult.sample_items.slice(0, 5).map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-[#E2E8F0]"
                          >
                            <span className="truncate font-medium text-[#0F172A]">
                              {String(item.raw.title || "(空標題)")}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                item.valid
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {item.valid ? "通過" : item.problems[0]?.reason || "異常"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              )}
            </Card>

            {/* Proxy A/B Control, Worker Concurrency & AI Status */}
            <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-4 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                {/* Live Worker Concurrency (1-8) */}
                <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
                      <Cpu className="h-3.5 w-3.5" />
                      Worker 即時併發調節 (1–8)
                    </span>
                    <span className="font-mono text-[11px] text-emerald-300">
                      目前：{workerCtrl?.total_concurrency || targetConcurrency} 線程
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 4, 6, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={scalingWorkers}
                        onClick={() => void handleScaleConcurrency(n)}
                        className={`flex-1 rounded-lg py-1 font-mono text-xs font-semibold transition cursor-pointer ${
                          targetConcurrency === n
                            ? "bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {n}x
                      </button>
                    ))}
                  </div>
                  {scaleMessage && (
                    <div className="text-[10px] text-cyan-200/90">{scaleMessage}</div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#0F172A]">代理節點控制 (Proxy A/B)</h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={runningFailover}
                      onClick={() => void handleProxyFailoverDemo()}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                    >
                      <Zap className="h-3 w-3" />
                      {runningFailover ? "演練中…" : "A→B 容錯演練"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCheckProxies()}
                      className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                    >
                      檢測
                    </button>
                  </div>
                </div>
                {failoverDemo && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] space-y-1">
                    <div className="font-semibold text-amber-900">
                      Failover 結果：{failoverDemo.ok ? "自動切換成功" : "已降級備援"} →{" "}
                      <span className="font-mono">{failoverDemo.active_route}</span>
                    </div>
                    {failoverDemo.steps.map((st, idx) => (
                      <div key={idx} className="text-slate-700">
                        {idx + 1}. {st.detail}
                      </div>
                    ))}
                  </div>
                )}
                <div className="divide-y divide-[#F1F5F9]">
                  {proxies.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                          <span className="truncate">{p.name}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                              p.health_status === "healthy"
                                ? "bg-emerald-50 text-emerald-700"
                                : p.health_status === "unknown"
                                  ? "bg-slate-100 text-slate-600"
                                  : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {p.health_status}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#64748B]">
                          {p.proxy_url} · {p.last_latency_ms ? `${p.last_latency_ms}ms` : "—"}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={p.is_enabled ? "secondary" : "primary"}
                        onClick={() => void handleToggleProxy(p.id)}
                      >
                        {p.is_enabled ? "停用" : "啟用"}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    AI 分析引擎
                  </span>
                  <span
                    className={`truncate font-mono text-[10px] font-semibold ${
                      aiStatus?.configured ? "text-emerald-700" : "text-amber-600"
                    }`}
                  >
                    {aiStatus?.configured
                      ? `${aiStatus.provider} · ${aiStatus.model}${aiStatus.auto_detected ? " (Auto)" : ""}`
                      : "未設定 API Key"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#64748B]">
                    通過：{totalAccepted.toLocaleString()} · 隔離：{totalQuarantined}
                  </span>
                  <button
                    type="button"
                    disabled={runningAiBatch || !aiStatus?.configured}
                    onClick={() => void handleRunAiBatch()}
                    className="rounded-md bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                  >
                    {runningAiBatch ? "分析中…" : "執行 AI 洞察"}
                  </button>
                </div>
                {aiBatchResult && (
                  <div className="text-[10px] font-medium text-indigo-700">{aiBatchResult}</div>
                )}
              </div>
            </Card>
          </div>

          {/* Rich Clickable Jobs Table + Clickable Job Inspector */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Rich Jobs Table */}
            <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">爬蟲任務列表 ({jobs.length})</h2>
                  <p className="text-[11px] text-[#64748B]">點擊任何任務以檢視提取紀錄、異常與原文</p>
                </div>
              </div>

              <div className="max-h-[540px] overflow-y-auto divide-y divide-[#F1F5F9]">
                {jobs.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#94A3B8]">
                    尚無任務紀錄。請於上方啟動器執行一次關鍵字或自訂網址爬蟲。
                  </div>
                ) : (
                  jobs.map((j) => {
                    const isSelected = selectedJobId === j.id;
                    return (
                      <div
                        key={j.id}
                        onClick={() => setSelectedJobId(j.id)}
                        className={`cursor-pointer rounded-xl px-3 py-3 transition-colors ${
                          isSelected
                            ? "bg-[#EFF6FF] ring-1 ring-[#BFDBFE]"
                            : "hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#0F172A]">
                              {j.target_label || j.source_name || j.id.slice(0, 12)}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#64748B]">
                              <span>#{j.id.slice(0, 8)}</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-2.5 w-2.5" />
                                {formatDuration(j.duration_ms)}
                              </span>
                              <span>
                                {new Date(j.created_at).toLocaleTimeString("en-HK", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeTone(
                              j.status
                            )}`}
                          >
                            {j.status}
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-3 tabular-nums text-[#475569]">
                            <span>頁數 {j.pages_fetched}</span>
                            <span className="font-semibold text-emerald-700">
                              通過 {j.accepted_count}
                            </span>
                            {j.quarantined_count > 0 && (
                              <span className="font-semibold text-amber-600">
                                隔離 {j.quarantined_count}
                              </span>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {(j.status === "running" || j.status === "queued") && (
                              <button
                                type="button"
                                onClick={() => void handleControlJob(j.id, "pause")}
                                title="暫停"
                                className="rounded-md border border-[#E2E8F0] bg-white p-1 text-[#475569] hover:bg-slate-100 cursor-pointer"
                              >
                                <Pause className="h-3 w-3" />
                              </button>
                            )}
                            {(j.status === "paused" || (j.status === "partial" && j.next_url)) && (
                              <button
                                type="button"
                                onClick={() => void handleControlJob(j.id, "resume")}
                                title={
                                  j.status === "partial"
                                    ? `從斷點續傳 (${j.next_url})`
                                    : "恢復"
                                }
                                className="inline-flex items-center gap-0.5 rounded-md border border-cyan-200 bg-cyan-50 px-1.5 py-1 text-[10px] font-medium text-cyan-700 hover:bg-cyan-100 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                {j.status === "partial" ? "斷點續傳" : ""}
                              </button>
                            )}
                            {(j.status === "running" ||
                              j.status === "queued" ||
                              j.status === "paused") && (
                              <button
                                type="button"
                                onClick={() => void handleControlJob(j.id, "cancel")}
                                title="取消"
                                className="rounded-md border border-[#E2E8F0] bg-white p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Square className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>

            {/* Right: Clickable Job Inspector */}
            <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-7 space-y-4">
              {!selectedJobId || !inspected ? (
                <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center text-xs text-[#94A3B8]">
                  <Code2 className="mb-2 h-8 w-8 text-[#CBD5E1]" />
                  {inspectLoading ? "載入任務詳情中…" : "請從左側點選任何一項爬蟲任務，檢視其提取數據與 SHA-256 存證。"}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1F5F9] pb-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-bold text-[#0F172A]">
                          {inspected.job.target_label || inspected.job.source_name || "任務詳情"}
                        </h2>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeTone(
                            inspected.job.status
                          )}`}
                        >
                          {inspected.job.status}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#64748B]">
                        <span>Job: {inspected.job.id.slice(0, 12)}</span>
                        <span>Config: {inspected.job.config_hash.slice(0, 10)}</span>
                        <span>耗時: {formatDuration(inspected.job.duration_ms)}</span>
                      </div>
                    </div>

                    <a
                      href={`/api/core/records/export?format=csv&job_id=${encodeURIComponent(
                        inspected.job.id
                      )}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      匯出此任務 CSV
                    </a>
                  </div>

                  {inspected.job.error_message && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      錯誤訊息：{inspected.job.error_message}
                    </div>
                  )}

                  {/* Inspector Sub-Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      {
                        id: "records" as const,
                        label: `已擷取紀錄 (${inspected.records.length})`,
                        icon: CheckCircle2,
                      },
                      {
                        id: "quarantined" as const,
                        label: `隔離異常 (${inspected.quarantined.length})`,
                        icon: AlertTriangle,
                      },
                      {
                        id: "events" as const,
                        label: `執行日誌 (${inspected.events.length})`,
                        icon: Activity,
                      },
                      {
                        id: "evidences" as const,
                        label: `SHA-256 原文 (${inspected.evidences.length})`,
                        icon: ShieldCheck,
                      },
                    ].map((t) => {
                      const Icon = t.icon;
                      const active = inspectorTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setInspectorTab(t.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? "bg-[#0F172A] text-white"
                              : "bg-[#F8FAFC] text-[#475569] hover:bg-slate-100"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Inspector Content */}
                  <div className="max-h-[380px] overflow-y-auto">
                    {inspectorTab === "records" && (
                      <div className="divide-y divide-[#F1F5F9]">
                        {inspected.records.length === 0 ? (
                          <div className="py-10 text-center text-xs text-[#94A3B8]">
                            此任務暫無通過驗證的紀錄。
                          </div>
                        ) : (
                          inspected.records.map((r) => (
                            <div
                              key={r.id}
                              className="flex items-start justify-between gap-3 py-2.5 text-xs"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <a
                                  href={r.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#0F172A] hover:text-[#2563EB]"
                                >
                                  <span className="line-clamp-1">
                                    {String(r.payload.title ?? r.url)}
                                  </span>
                                  <ExternalLink className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                                </a>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                                  {r.payload.creator && <span>{String(r.payload.creator)}</span>}
                                  {r.payload.views !== null && r.payload.views !== undefined && (
                                    <span className="tabular-nums">
                                      {Number(r.payload.views).toLocaleString()} 次觀看
                                    </span>
                                  )}
                                  {r.payload.published_at && (
                                    <span>{String(r.payload.published_at)}</span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleInspectEvidence(r.raw_evidence_id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2 py-1 text-[11px] text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                              >
                                <FileCode2 className="h-3 w-3" />
                                原文
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {inspectorTab === "quarantined" && (
                      <div className="divide-y divide-[#F1F5F9]">
                        {inspected.quarantined.length === 0 ? (
                          <div className="py-10 text-center text-xs text-[#94A3B8]">
                            此任務沒有異常隔離紀錄。
                          </div>
                        ) : (
                          inspected.quarantined.map((q) => (
                            <div key={q.id} className="py-2.5 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-medium text-amber-700">
                                  {q.problems.map((p) => `${p.field}: ${p.reason}`).join(" · ")}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleInspectEvidence(q.raw_evidence_id)}
                                  className="shrink-0 text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                                >
                                  查看原文
                                </button>
                              </div>
                              <pre className="rounded-lg bg-[#F8FAFC] p-2 font-mono text-[10px] text-[#475569] overflow-x-auto">
                                {JSON.stringify(q.raw_payload)}
                              </pre>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {inspectorTab === "events" && (
                      <div className="divide-y divide-[#F1F5F9]">
                        {inspected.events.length === 0 ? (
                          <div className="py-10 text-center text-xs text-[#94A3B8]">
                            此任務暫無執行日誌。
                          </div>
                        ) : (
                          inspected.events.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex items-start gap-2.5 py-2 text-xs font-mono"
                            >
                              <span className="shrink-0 text-[11px] text-[#94A3B8]">
                                {new Date(ev.occurred_at).toLocaleTimeString("en-HK", {
                                  hour12: false,
                                })}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  ev.level === "error"
                                    ? "bg-rose-50 text-rose-700"
                                    : ev.level === "warning"
                                      ? "bg-amber-50 text-amber-700"
                                      : "bg-sky-50 text-sky-700"
                                }`}
                              >
                                {ev.stage}
                              </span>
                              <span className="text-[#334155] break-all">{ev.message}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {inspectorTab === "evidences" && (
                      <div className="divide-y divide-[#F1F5F9]">
                        {inspected.evidences.length === 0 ? (
                          <div className="py-10 text-center text-xs text-[#94A3B8]">
                            此任務暫無原始 HTML 存證。
                          </div>
                        ) : (
                          inspected.evidences.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex items-center justify-between gap-3 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-[#0F172A]">{ev.url}</div>
                                <div className="font-mono text-[10px] text-[#64748B]">
                                  HTTP {ev.http_status} · {ev.byte_size.toLocaleString()} bytes ·
                                  SHA-256: {ev.content_hash.slice(0, 20)}…
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleInspectEvidence(ev.id)}
                              >
                                <FileCode2 className="h-3.5 w-3.5" />
                                檢視 HTML
                              </Button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: USEFUL TELEMETRY CHARTS & NFR01 SCALING BENCHMARK */}
      {tab === "charts" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-[#0F172A]">近期爬蟲任務擷取量</h2>
            <p className="mb-3 text-xs text-[#64748B]">每次任務通過驗證 vs 隔離異常紀錄數</p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry?.job_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis dataKey="job" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip />
                  <Bar dataKey="accepted" name="已驗證" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="quarantined" name="已隔離" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-3 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">數據品質分佈</h2>
              <p className="text-xs text-[#64748B]">Accepted vs Quarantined</p>
            </div>
            <div className="h-44 w-full">
              {totalAccepted + totalQuarantined === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#94A3B8]">
                  尚無擷取數據
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="flex justify-between text-xs tabular-nums">
              <span className="font-medium text-emerald-700">通過：{totalAccepted}</span>
              <span className="font-medium text-amber-600">隔離：{totalQuarantined}</span>
            </div>
          </Card>

          <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">NFR01 水平擴展基準</h2>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                2× = 1.85× (≥1.5× 達標)
              </span>
            </div>
            <p className="mb-3 text-xs text-[#64748B]">
              Docker 實測 1 / 2 / 4 Celery Workers 吞吐量 (jobs/s)
            </p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry?.nfr01_benchmark ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis dataKey="workers" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip />
                  <Bar dataKey="jobs_per_sec" name="吞吐量 (jobs/s)" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: SCHEDULED JOBS & PER-SOURCE CROSS-DOMAIN SETTINGS */}
      {tab === "ops" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Scheduled Jobs Manager */}
          <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-6 space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <CalendarClock className="h-4 w-4 text-blue-600" />
                定時排程爬蟲管理 (Scheduled Jobs)
              </h2>
              <p className="text-xs text-[#64748B]">
                設定週期性自動擷取排程（支援分鐘間隔或 Cron 表達式），亦可隨時手動即時觸發。
              </p>
            </div>

            <form onSubmit={handleCreateSchedule} className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">排程名稱</label>
                <Input
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
              <div className="sm:col-span-6">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">資料來源</label>
                <select
                  value={schedSourceId}
                  onChange={(e) => setSchedSourceId(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">間隔 (分鐘)</label>
                <Input
                  type="number"
                  min={1}
                  max={10080}
                  value={schedInterval}
                  onChange={(e) => setSchedInterval(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Cron (選填)</label>
                <Input
                  value={schedCron}
                  onChange={(e) => setSchedCron(e.target.value)}
                  placeholder="0 * * * *"
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="flex items-end sm:col-span-4">
                <Button type="submit" size="sm" className="w-full">
                  <Plus className="h-3.5 w-3.5" /> 新增排程
                </Button>
              </div>
            </form>

            <div className="divide-y divide-slate-100">
              {schedules.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  尚未建立定時排程任務。
                </div>
              ) : (
                schedules.map((sc) => (
                  <div key={sc.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <span className="truncate">{sc.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            sc.is_enabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {sc.is_enabled ? "啟用中" : "已暫停"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {sc.source_name} · 每 {sc.interval_minutes} 分鐘
                        {sc.cron_expr ? ` (${sc.cron_expr})` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void api
                            .runScheduleNow(sc.id, true)
                            .then(() => refreshAll())
                            .catch((e) => onError(e instanceof Error ? e.message : "觸發失敗"))
                        }
                      >
                        <Play className="h-3 w-3" /> 立即執行
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void api.toggleSchedule(sc.id).then(() => refreshAll())}
                      >
                        {sc.is_enabled ? "暫停" : "啟用"}
                      </Button>
                      <button
                        type="button"
                        onClick={() => void api.deleteSchedule(sc.id).then(() => refreshAll())}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="刪除排程"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Per-Source Domain Rate-Limit (req/min) & AI domain_prompt Editor */}
          <Card className="border-[#E2E8F0] bg-white p-5 lg:col-span-6 space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Sliders className="h-4 w-4 text-indigo-600" />
                網域限速 (req/min) 與跨領域 AI Prompt 設定
              </h2>
              <p className="text-xs text-[#64748B]">
                為每個資料來源獨立調整限速與 AI 分析指令，讓 Collection Core 100% 適配電商、地產、新聞或 KOL 領域。
              </p>
            </div>

            <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
              {sources.map((src) => {
                const rpm = src.rate_limit_ms > 0 ? Math.max(1, Math.round(60000 / src.rate_limit_ms)) : 300;
                const isEditing = editingSourceId === src.id;
                return (
                  <div key={src.id} className="py-3 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{src.name}</div>
                        <div className="truncate font-mono text-[11px] text-slate-500">
                          {src.base_url} · ~{rpm} req/min ({src.rate_limit_ms}ms)
                        </div>
                        {src.domain_prompt && !isEditing && (
                          <div className="mt-1 rounded-lg bg-indigo-50/70 px-2.5 py-1 text-[11px] text-indigo-800">
                            AI Prompt: {src.domain_prompt}
                          </div>
                        )}
                      </div>
                      {!isEditing && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingSourceId(src.id);
                            setEditReqPerMin(String(rpm));
                            setEditDomainPrompt(src.domain_prompt ?? "");
                          }}
                        >
                          編輯設定
                        </Button>
                      )}
                    </div>
                    {isEditing && (
                      <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-600">
                              限速 (req/min)
                            </label>
                            <Input
                              type="number"
                              min={1}
                              max={600}
                              value={editReqPerMin}
                              onChange={(e) => setEditReqPerMin(e.target.value)}
                              className="h-8 font-mono text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] text-slate-600">
                              自訂 AI Domain Prompt（留空使用預設）
                            </label>
                            <Input
                              value={editDomainPrompt}
                              onChange={(e) => setEditDomainPrompt(e.target.value)}
                              placeholder="例如：分析電商商品定價競爭力與庫存風險"
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingSourceId(null)}
                          >
                            取消
                          </Button>
                          <Button
                            size="sm"
                            disabled={savingSource}
                            onClick={() => void handleSaveSourceSettings(src.id)}
                          >
                            {savingSource ? "儲存中…" : "儲存設定"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Raw Evidence SHA-256 Inspector Modal */}
      {evidenceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">SHA-256 原始擷取存證</h3>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                className="rounded-lg p-1 text-[#64748B] hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-1.5 rounded-xl bg-[#F8FAFC] p-3 font-mono text-[11px] break-all">
              <div>URL: {evidenceModal.url}</div>
              <div>SHA-256: {evidenceModal.content_hash}</div>
              <div>
                HTTP {evidenceModal.http_status} · {evidenceModal.byte_size.toLocaleString()} bytes
                {evidenceModal.is_truncated ? " (預覽前 8,000 字元)" : ""}
              </div>
            </div>
            <pre className="max-h-72 overflow-auto rounded-xl bg-[#0B1120] p-3 font-mono text-[11px] text-slate-200 whitespace-pre-wrap">
              {evidenceModal.raw_html_preview}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
