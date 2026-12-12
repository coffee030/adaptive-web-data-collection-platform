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
  ArrowUpDown,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  GitCompareArrows,
  Globe,
  LayoutGrid,
  Loader2,
  Network,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  api,
  ApiError,
  type AIInsightItem,
  type AIStatusResponse,
  type CoreOverview,
  type CoreTelemetryOverview,
  type EvidenceDetailItem,
  type JobInspectResponse,
  type JobItem,
  type ProxyFailoverDemoResponse,
  type ProxyItem,
  type ScheduledJobItem,
  type SourceItem,
  type WorkerControlStatus,
} from "../lib/api";
import {
  coreV6Api,
  type AutoDetectRecipe,
  type AutoDetectResponse,
  type CorePreviewV6Response,
  type JobDiffResponse,
} from "../lib/coreV6Api";
import { useI18n } from "../lib/i18n";
import { useToast } from "./ToastProvider";
import { Button, Input } from "./ui";

interface Props {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}

type CoreTab = "studio" | "inspector" | "schedules" | "telemetry";
type LauncherMode = "live" | "custom";
type InspectorTab = "records" | "diff" | "quarantined" | "events" | "evidences" | "ai";

interface StarterRecipe {
  id: string;
  titleEn: string;
  titleZh: string;
  badge: string;
  url: string;
  itemSelector: string;
  titleSelector: string;
  urlSelector: string;
  creatorSelector: string;
  extraFields: string;
  requiredFields: string;
  nextSelector: string;
  maxPages: string;
  renderMode: "http" | "js";
  maxDepth: string;
  linkSelector: string;
}

const DOMAIN_STARTER_RECIPES: StarterRecipe[] = [
  {
    id: "tech-news",
    titleEn: "Tech News",
    titleZh: "科技新聞清單",
    badge: "HTTP",
    url: "https://news.ycombinator.com/",
    itemSelector: "tr.athing",
    titleSelector: "span.titleline > a",
    urlSelector: "span.titleline > a::attr(href)",
    creatorSelector: "",
    extraFields: "site=span.sitestr",
    requiredFields: "title,url",
    nextSelector: "a.morelink",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "ecommerce-books",
    titleEn: "E-Commerce Price Monitor",
    titleZh: "電商商品價格監控",
    badge: "HTTP",
    url: "https://books.toscrape.com/",
    itemSelector: "article.product_pod",
    titleSelector: "h3 > a::attr(title)",
    urlSelector: "h3 > a::attr(href)",
    creatorSelector: "",
    extraFields: "price=p.price_color,availability=p.instock",
    requiredFields: "title,url",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "quotes-directory",
    titleEn: "Public Quotes / Directory",
    titleZh: "公開名言目錄",
    badge: "HTTP",
    url: "https://quotes.toscrape.com/",
    itemSelector: "div.quote",
    titleSelector: "span.text",
    urlSelector: "span > a::attr(href)",
    creatorSelector: "small.author",
    extraFields: "tags=div.tags",
    requiredFields: "title,creator",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "http",
    maxDepth: "1",
    linkSelector: "",
  },
  {
    id: "dynamic-js",
    titleEn: "Dynamic JS Demo",
    titleZh: "動態 JS 渲染示範",
    badge: "JS Browser",
    url: "https://quotes.toscrape.com/js/",
    itemSelector: "div.quote",
    titleSelector: "span.text",
    urlSelector: "",
    creatorSelector: "small.author",
    extraFields: "tags=div.tags",
    requiredFields: "title,creator",
    nextSelector: "li.next > a",
    maxPages: "1",
    renderMode: "js",
    maxDepth: "1",
    linkSelector: "",
  },
];

const PIPELINE_STAGES = [
  { key: "fetch", en: "1. Fetch & Robots", zh: "1. 抓取與 Robots" },
  { key: "capture", en: "2. SHA-256 Capture", zh: "2. SHA-256 存證" },
  { key: "validate", en: "3. Schema Validate", zh: "3. 結構驗證" },
  { key: "dedup", en: "4. Dedup & Diff", zh: "4. 去重與比對" },
  { key: "done", en: "5. Ready / Export", zh: "5. 完成與匯出" },
] as const;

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
  const [customMaxDepth, setCustomMaxDepth] = useState("1");
  const [customLinkSelector, setCustomLinkSelector] = useState("");
  const [customProxyMode, setCustomProxyMode] = useState("direct");
  const [customRenderMode, setCustomRenderMode] = useState<"http" | "js">("http");
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectResult, setAutoDetectResult] = useState<AutoDetectResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<CorePreviewV6Response | null>(null);
  const [runningCustom, setRunningCustom] = useState(false);

  // Clickable Job Inspector & Structured Workbench
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<JobInspectResponse | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("records");
  const [evidenceModal, setEvidenceModal] = useState<EvidenceDetailItem | null>(null);
  const [jobDiff, setJobDiff] = useState<JobDiffResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [recordsViewMode, setRecordsViewMode] = useState<"table" | "cards">("table");
  const [recordSearch, setRecordSearch] = useState("");
  const [recordSortKey, setRecordSortKey] = useState<"captured_at" | "title" | "creator">("captured_at");
  const [recordSortDir, setRecordSortDir] = useState<"asc" | "desc">("desc");
  const [showApiDrawer, setShowApiDrawer] = useState(false);
  const [apiSnippetLang, setApiSnippetLang] = useState<"curl" | "python">("curl");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [reclaimingLeases, setReclaimingLeases] = useState(false);
  const [aiInsights, setAiInsights] = useState<AIInsightItem[]>([]);

  const loadJobInspection = useCallback(
    async (jobId: string) => {
      setInspectLoading(true);
      setDiffLoading(true);
      try {
        const [data, diffData, insights] = await Promise.all([
          api.inspectJob(jobId),
          coreV6Api.getJobDiff(jobId).catch(() => null),
          api.listAiInsights().catch(() => [] as AIInsightItem[]),
        ]);
        setInspected(data);
        setJobDiff(diffData);
        setAiInsights(insights.filter((it) => it.job_id === jobId));
      } catch (err) {
        onError(err instanceof ApiError ? err.message : pick("Failed to load job details", "無法載入任務詳情"));
      } finally {
        setInspectLoading(false);
        setDiffLoading(false);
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
      let aiMsg = "";
      if (liveAutoAi && res.job.id) {
        try {
          const aiRes = await api.triggerAiAnalyze(res.job.id);
          aiMsg = ` · AI ${aiRes.completed}/${aiRes.total}`;
        } catch (aiErr) {
          toast.info(
            pick("Scrape saved; AI enrichment skipped", "爬蟲完成，AI 分析暫時略過"),
            aiErr instanceof ApiError ? aiErr.message : undefined
          );
        }
      }
      await refreshAll();
      setSelectedJobId(res.job.id);
      setInspectorTab("records");
      await loadJobInspection(res.job.id);
      toast.success(
        pick("Live scrape finished", "即時爬蟲完成"),
        `${res.accepted_count} ${pick("records captured", "筆已收錄")}${aiMsg}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Live scrape failed", "即時爬蟲失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setRunningLive(false);
    }
  };

  const applyStarterRecipe = (recipe: StarterRecipe) => {
    setLauncherMode("custom");
    setCustomUrl(recipe.url);
    setCustomItemSelector(recipe.itemSelector);
    setCustomTitleSelector(recipe.titleSelector);
    setCustomUrlSelector(recipe.urlSelector);
    setCustomCreatorSelector(recipe.creatorSelector);
    setCustomExtraFields(recipe.extraFields);
    setCustomRequiredFields(recipe.requiredFields);
    setCustomNextSelector(recipe.nextSelector);
    setCustomMaxPages(recipe.maxPages);
    setCustomRenderMode(recipe.renderMode);
    setCustomMaxDepth(recipe.maxDepth);
    setCustomLinkSelector(recipe.linkSelector);
    setPreviewResult(null);
    setAutoDetectResult(null);
    toast.info(
      pick(`Loaded "${recipe.titleEn}" recipe`, `已載入「${recipe.titleZh}」範本`),
      recipe.url
    );
  };

  const applyDetectedRecipe = (recipe: AutoDetectRecipe) => {
    const entries = Object.entries(recipe.fields || {});
    const titleSpec = recipe.fields.title || "";
    const urlSpec = recipe.fields.url || "";
    const creatorSpec = recipe.fields.creator || "";
    const extraPairs = entries
      .filter(([k]) => k !== "title" && k !== "url" && k !== "creator")
      .map(([k, v]) => `${k}=${v}`);

    setCustomItemSelector(recipe.item_selector);
    setCustomTitleSelector(titleSpec);
    setCustomUrlSelector(urlSpec);
    setCustomCreatorSelector(creatorSpec);
    setCustomExtraFields(extraPairs.join(","));
    setCustomRequiredFields(
      recipe.required_fields && recipe.required_fields.length > 0
        ? recipe.required_fields.join(",")
        : titleSpec
          ? "title"
          : ""
    );
    if (recipe.next_page_selector !== undefined) {
      setCustomNextSelector(recipe.next_page_selector);
    }
    setPreviewResult(null);
    toast.success(
      pick(`Applied "${recipe.label}"`, `已套用「${recipe.label}」`),
      `${recipe.sample_count} ${pick("items matched", "筆元素匹配")}`
    );
  };

  const handleAutoDetect = async () => {
    if (!customUrl.trim()) return;
    onError(null);
    setAutoDetecting(true);
    setAutoDetectResult(null);
    try {
      const res = await coreV6Api.autoDetectSelectors({
        start_url: customUrl.trim(),
        render_mode: customRenderMode,
        proxy_mode: customProxyMode,
      });
      setAutoDetectResult(res);
      if (res.recipes.length > 0) {
        toast.success(
          pick(`Detected ${res.recipes.length} selector recipe(s)`, `自動偵測到 ${res.recipes.length} 組結構範本`)
        );
      } else {
        toast.info(pick("No repeating DOM groups found on page", "此頁面未偵測到重複結構群組"));
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : pick("Auto-detect failed", "自動偵測失敗");
      onError(msg);
      toast.error(msg);
    } finally {
      setAutoDetecting(false);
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
      const res = await coreV6Api.customScrapePreview({
        start_url: customUrl.trim(),
        item_selector: customItemSelector.trim(),
        fields: buildCustomFields(),
        required_fields: reqFields.length > 0 ? reqFields : undefined,
        next_page_selector: customNextSelector.trim(),
        max_pages: Math.max(1, Math.min(10, Number(customMaxPages) || 1)),
        max_depth: Math.max(1, Math.min(3, Number(customMaxDepth) || 1)),
        link_selector: customLinkSelector.trim(),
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
      const job = await coreV6Api.customScrapeRun({
        start_url: customUrl.trim(),
        item_selector: customItemSelector.trim(),
        fields: buildCustomFields(),
        required_fields: reqFields.length > 0 ? reqFields : undefined,
        domain_prompt: customDomainPrompt.trim(),
        next_page_selector: customNextSelector.trim(),
        max_pages: Math.max(1, Math.min(10, Number(customMaxPages) || 1)),
        max_depth: Math.max(1, Math.min(3, Number(customMaxDepth) || 1)),
        link_selector: customLinkSelector.trim(),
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
      if (!res.ok) {
        toast.error(pick("Worker scaling failed", "調整 Worker 失敗"), res.message);
      } else if (res.adjusted.length === 0) {
        toast.info(pick("No online Celery workers responded", "目前無線上 Celery Worker 回應"), res.message);
      } else {
        toast.success(
          pick(`Worker pool set to ${nextVal}x`, `Worker 併發已調整為 ${nextVal}x`),
          res.message
        );
      }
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
      if (res.ok) {
        toast.success(
          pick(`Failover verified → ${res.active_route}`, `容錯切換驗證完成 → ${res.active_route}`),
          res.failover_triggered
            ? pick("Primary probe tripped failover cleanly", "已驗證故障節點自動轉移")
            : pick("Active healthy route confirmed", "目前健康路由運行正常")
        );
      } else {
        toast.error(pick("Failover probe did not find a healthy route", "容錯演練未找到可用路由"));
      }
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
      if (selectedJobId) {
        await loadJobInspection(selectedJobId);
      }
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

  const handleReclaimStaleLeases = async () => {
    setReclaimingLeases(true);
    try {
      const res = await coreV6Api.reclaimStaleLeases();
      await refreshAll();
      if (res.reclaimed_count > 0) {
        toast.success(
          pick(`Reclaimed ${res.reclaimed_count} stale lease(s)`, `已回收 ${res.reclaimed_count} 個逾時租約`),
          res.reclaimed_job_ids.map((id) => id.slice(0, 8)).join(", ")
        );
      } else {
        toast.info(pick("No stale worker leases found", "目前無逾時失效的 Worker 租約"));
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Lease reclaim failed", "租約回收失敗"));
    } finally {
      setReclaimingLeases(false);
    }
  };

  const handleCopyApiSnippet = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSnippet(true);
      toast.success(pick("Copied API snippet", "已複製 API 程式碼"));
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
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
        keyword_override: isLiveSchedSource ? schedKeyword.trim() || undefined : undefined,
        proxy_mode: schedProxyMode,
        max_items: isLiveSchedSource ? Math.max(5, Math.min(80, Number(schedMaxItems) || 30)) : 30,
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

  const selectedSchedSource = useMemo(
    () => sources.find((s) => s.id === schedSourceId) ?? null,
    [sources, schedSourceId]
  );
  const isLiveSchedSource = selectedSchedSource?.name.includes("Live HK KOL") ?? false;

  const filteredSortedRecords = useMemo(() => {
    const base = inspected?.records ?? [];
    const q = recordSearch.trim().toLowerCase();
    const filtered = q
      ? base.filter((r) => {
          const hay = `${r.url} ${JSON.stringify(r.payload || {})}`.toLowerCase();
          return hay.includes(q);
        })
      : base;
    const sorted = [...filtered].sort((a, b) => {
      let av = "";
      let bv = "";
      if (recordSortKey === "title") {
        av = String(a.payload?.title ?? a.url ?? "").toLowerCase();
        bv = String(b.payload?.title ?? b.url ?? "").toLowerCase();
      } else if (recordSortKey === "creator") {
        av = String(a.payload?.creator ?? "").toLowerCase();
        bv = String(b.payload?.creator ?? "").toLowerCase();
      } else {
        av = a.captured_at;
        bv = b.captured_at;
      }
      const cmp = av.localeCompare(bv);
      return recordSortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [inspected?.records, recordSearch, recordSortKey, recordSortDir]);

  const tablePayloadColumns = useMemo(() => {
    const priority = ["title", "creator", "price", "availability", "views", "site", "tags", "published_at", "summary"];
    const found = new Set<string>();
    for (const rec of filteredSortedRecords) {
      for (const [k, v] of Object.entries(rec.payload || {})) {
        if (k !== "url" && v !== null && v !== undefined && String(v).trim() !== "") {
          found.add(k);
        }
      }
    }
    const ordered = priority.filter((k) => found.has(k));
    for (const k of Array.from(found).sort()) {
      if (!ordered.includes(k)) ordered.push(k);
    }
    return ordered.length > 0 ? ordered : ["title", "creator"];
  }, [filteredSortedRecords]);

  const inspectedPipelineStates = useMemo(() => {
    if (!inspected) return ["idle", "idle", "idle", "idle", "idle"] as const;
    const st = inspected.job.status;
    const hasFetch = inspected.events.length > 0 || inspected.job.pages_fetched > 0;
    const hasCapture = inspected.evidences.length > 0;
    const hasValidation = inspected.records.length > 0 || inspected.quarantined.length > 0;
    const hasDedup =
      inspected.job.accepted_count > 0 ||
      inspected.job.duplicate_count > 0 ||
      (jobDiff?.has_previous ?? false);
    const isWall = inspected.events.some(
      (e) => e.stage === "login_walled" || e.stage === "captcha_blocked" || e.stage === "circuit_breaker"
    );

    const s1 = isWall && !hasCapture ? "warn" : hasFetch ? "done" : st === "running" ? "active" : "idle";
    const s2 = hasCapture ? "done" : hasFetch && st === "running" ? "active" : "idle";
    const s3 =
      inspected.quarantined.length > 0
        ? "warn"
        : hasValidation
          ? "done"
          : hasCapture && st === "running"
            ? "active"
            : "idle";
    const s4 = hasDedup ? "done" : hasValidation ? "active" : "idle";
    const s5 =
      st === "completed"
        ? "done"
        : st === "partial"
          ? "warn"
          : st === "failed" || st === "cancelled"
            ? "error"
            : st === "running"
              ? "active"
              : "idle";
    return [s1, s2, s3, s4, s5] as const;
  }, [inspected, jobDiff]);

  const apiSnippets = useMemo(() => {
    if (!inspected) return { curl: "", python: "" };
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8000";
    const jId = inspected.job.id;
    const sId = inspected.job.source_id;
    const curl = [
      `# 1. Fetch validated records (with SHA-256 provenance)`,
      `curl -s "${origin}/api/core/records?job_id=${jId}" -H "Authorization: Bearer <TOKEN>"`,
      ``,
      `# 2. Fetch run-to-run change detection diff`,
      `curl -s "${origin}/api/core/jobs/${jId}/diff" -H "Authorization: Bearer <TOKEN>"`,
      ``,
      `# 3. Trigger re-run for this source`,
      `curl -s -X POST "${origin}/api/core/jobs" -H "Authorization: Bearer <TOKEN>" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{"source_id":"${sId}","run_inline":true}'`,
    ].join("\n");
    const python = [
      `import httpx`,
      ``,
      `BASE = "${origin}"`,
      `HEADERS = {"Authorization": "Bearer <TOKEN>"}`,
      ``,
      `with httpx.Client(base_url=BASE, headers=HEADERS, timeout=20.0) as client:`,
      `    records = client.get("/api/core/records", params={"job_id": "${jId}"}).json()`,
      `    diff = client.get("/api/core/jobs/${jId}/diff").json()`,
      `    print(f"Captured {len(records)} rows | Added={len(diff['added'])} Changed={len(diff['changed'])}")`,
    ].join("\n");
    return { curl, python };
  }, [inspected]);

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
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="live-proxy-select">
                      {pick("Proxy Route", "Proxy 路由")}
                    </label>
                    <select
                      id="live-proxy-select"
                      value={liveProxyMode}
                      onChange={(e) => setLiveProxyMode(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#1D1D1F]"
                    >
                      <option value="auto">{pick("Auto Failover", "自動故障轉移")}</option>
                      <option value="direct">{pick("Direct", "直連")}</option>
                      {proxies.map((p) => (
                        <option key={p.id} value={p.name} disabled={!p.is_enabled}>
                          {p.name}{!p.is_enabled ? ` (${pick("Disabled", "停用")})` : ""}
                        </option>
                      ))}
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

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5">
                  <span className="text-[11px] font-medium text-[#52525B]">
                    {pick("Or try 1-click universal site recipes:", "或一鍵載入跨領域通用網頁範本：")}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DOMAIN_STARTER_RECIPES.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => applyStarterRecipe(rec)}
                        className="rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] cursor-pointer"
                      >
                        {pick(rec.titleEn, rec.titleZh)}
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
              <form onSubmit={handleCustomRun} className="space-y-3.5">
                {/* 4 Domain-Agnostic 1-Click Starter Recipes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                      {pick("1-Click Starter Recipes (Domain-Agnostic)", "一鍵跨領域通用範本")}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {DOMAIN_STARTER_RECIPES.map((rec) => {
                      const active = customUrl.trim() === rec.url && customRenderMode === rec.renderMode;
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => applyStarterRecipe(rec)}
                          className={`rounded-2xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? "border-[#111113] bg-black/[0.04] shadow-xs"
                              : "border-black/[0.08] bg-white hover:border-black/25"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[11px] font-semibold text-[#1D1D1F]">
                              {pick(rec.titleEn, rec.titleZh)}
                            </span>
                            <span className="shrink-0 rounded-full bg-black/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-[#52525B]">
                              {rec.badge}
                            </span>
                          </div>
                          <div className="mt-1 truncate font-mono text-[10px] text-[#6E6E73]">
                            {rec.url.replace("https://", "")}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="custom-url-input">
                      {pick("Target URL", "公開網址")}
                    </label>
                    <div className="flex gap-1.5">
                      <Input
                        id="custom-url-input"
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        className="h-9 flex-1 rounded-xl bg-white font-mono text-xs"
                        required
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={autoDetecting || !customUrl.trim()}
                        onClick={() => void handleAutoDetect()}
                        className="h-9 shrink-0 rounded-xl px-3 text-[11px]"
                        title={pick("No-Code DOM Auto-Detect (FR02)", "免程式碼自動偵測選擇器")}
                      >
                        {autoDetecting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="h-3.5 w-3.5 text-[#0071E3]" />
                        )}
                        <span>{autoDetecting ? pick("Scanning…", "偵測中…") : pick("Auto-Detect Selectors", "自動偵測選擇器")}</span>
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="custom-item-sel">
                      {pick("Item CSS Selector", "列表項目選擇器")}
                    </label>
                    <Input
                      id="custom-item-sel"
                      value={customItemSelector}
                      onChange={(e) => setCustomItemSelector(e.target.value)}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                      required
                    />
                  </div>
                </div>

                {autoDetectResult && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1D1D1F]">
                        {pick(
                          `Auto-Detected ${autoDetectResult.recipes.length} Candidate Recipe(s)`,
                          `自動偵測到 ${autoDetectResult.recipes.length} 組候選結構`
                        )}
                      </span>
                      <span className="font-mono text-[10px] text-[#6E6E73]">
                        HTTP {autoDetectResult.http_status} · {autoDetectResult.content_hash.slice(0, 12)}
                      </span>
                    </div>
                    {autoDetectResult.recipes.length === 0 ? (
                      <div className="text-[11px] text-[#6E6E73]">
                        {pick("No repeating DOM container groups found. Try JS Render mode or enter a CSS selector manually.", "未發現重複容器群組，請嘗試切換 JS 瀏覽器渲染或手動輸入選擇器。")}
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-3">
                        {autoDetectResult.recipes.map((rec, idx) => (
                          <div
                            key={`${rec.item_selector}-${idx}`}
                            className="flex flex-col justify-between rounded-xl border border-black/[0.08] bg-white p-2.5 text-[11px] space-y-1.5"
                          >
                            <div>
                              <div className="font-semibold text-[#1D1D1F]">{rec.label}</div>
                              <div className="mt-0.5 truncate font-mono text-[10px] text-[#0071E3]">
                                {rec.item_selector}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {Object.keys(rec.fields).map((fk) => (
                                  <span
                                    key={fk}
                                    className="rounded-full bg-black/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-[#52525B]"
                                  >
                                    {fk}
                                  </span>
                                ))}
                              </div>
                              {rec.sample_rows[0] && (
                                <div className="mt-1.5 line-clamp-2 text-[10px] text-[#6E6E73]">
                                  {String(
                                    rec.sample_rows[0].title ||
                                      Object.values(rec.sample_rows[0])[0] ||
                                      ""
                                  )}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => applyDetectedRecipe(rec)}
                              className="w-full rounded-full bg-[#111113] py-1 text-[10px] font-semibold text-white hover:bg-[#272729] cursor-pointer"
                            >
                              {pick("Apply Recipe", "一鍵套用")} ({rec.sample_count})
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-title-sel">
                      {pick("Title CSS", "標題選擇器")}
                    </label>
                    <Input
                      id="custom-title-sel"
                      value={customTitleSelector}
                      onChange={(e) => setCustomTitleSelector(e.target.value)}
                      placeholder="Title CSS"
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-url-sel">
                      {pick("Link URL CSS", "連結選擇器")}
                    </label>
                    <Input
                      id="custom-url-sel"
                      value={customUrlSelector}
                      onChange={(e) => setCustomUrlSelector(e.target.value)}
                      placeholder="URL CSS (a::attr(href))"
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-creator-sel">
                      {pick("Author CSS (optional)", "作者選擇器 (選填)")}
                    </label>
                    <Input
                      id="custom-creator-sel"
                      value={customCreatorSelector}
                      onChange={(e) => setCustomCreatorSelector(e.target.value)}
                      placeholder={pick("Author CSS (optional)", "作者選擇器 (選填)")}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-extra-fields">
                      {pick("Extra Fields (key=css,...)", "額外欄位 (key=css,...)")}
                    </label>
                    <Input
                      id="custom-extra-fields"
                      value={customExtraFields}
                      onChange={(e) => setCustomExtraFields(e.target.value)}
                      placeholder={pick("price=.price_color,availability=.instock", "例如：price=.price_color,tags=.tags")}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-req-fields">
                      {pick("Required Fields", "必填欄位")}
                    </label>
                    <Input
                      id="custom-req-fields"
                      value={customRequiredFields}
                      onChange={(e) => setCustomRequiredFields(e.target.value)}
                      placeholder={pick("Required: title,url", "必填欄位：title,url")}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-next-sel">
                      {pick("Next Page CSS", "下一頁選擇器")}
                    </label>
                    <Input
                      id="custom-next-sel"
                      value={customNextSelector}
                      onChange={(e) => setCustomNextSelector(e.target.value)}
                      placeholder={pick("Next page CSS", "下一頁選擇器")}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-link-sel">
                      {pick("Follow Link CSS (FR05)", "深層連結選擇器 (選填)")}
                    </label>
                    <Input
                      id="custom-link-sel"
                      value={customLinkSelector}
                      onChange={(e) => setCustomLinkSelector(e.target.value)}
                      placeholder={pick("e.g. a.detail-link (same-origin)", "例如：a.detail-link (限同源)")}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-depth-sel">
                      {pick("Link Depth (FR05)", "連結跟隨深度")}
                    </label>
                    <select
                      id="custom-depth-sel"
                      value={customMaxDepth}
                      onChange={(e) => setCustomMaxDepth(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-2.5 text-xs"
                    >
                      <option value="1">{pick("Depth 1 (Page only)", "深度 1 (僅目前層)")}</option>
                      <option value="2">{pick("Depth 2 (Follow 1 hop)", "深度 2 (跟隨子頁)")}</option>
                      <option value="3">{pick("Depth 3 (Follow 2 hops)", "深度 3 (兩層追蹤)")}</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-proxy-sel">
                      {pick("Proxy Route", "Proxy 路由")}
                    </label>
                    <select
                      id="custom-proxy-sel"
                      value={customProxyMode}
                      onChange={(e) => setCustomProxyMode(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs"
                    >
                      <option value="direct">{pick("Direct", "直連")}</option>
                      <option value="auto">{pick("Auto Proxy", "自動 Proxy")}</option>
                      {proxies.map((p) => (
                        <option key={p.id} value={p.name} disabled={!p.is_enabled}>
                          {p.name}{!p.is_enabled ? ` (${pick("Disabled", "停用")})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-render-sel">
                      {pick("Render Mode", "渲染模式")}
                    </label>
                    <select
                      id="custom-render-sel"
                      aria-label={pick("Render Mode", "渲染模式")}
                      value={customRenderMode}
                      onChange={(e) => setCustomRenderMode(e.target.value as "http" | "js")}
                      className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs"
                    >
                      <option value="http">{pick("Static HTTP", "靜態 HTTP")}</option>
                      <option value="js">{pick("JS Render (Browser)", "JS 瀏覽器渲染")}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-max-pages">
                      {pick("Max Pages (1–10)", "最多抓取頁數")}
                    </label>
                    <Input
                      id="custom-max-pages"
                      type="number"
                      min={1}
                      max={10}
                      placeholder="1–10"
                      value={customMaxPages}
                      onChange={(e) => setCustomMaxPages(e.target.value)}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]" htmlFor="custom-ai-prompt">
                    {pick("Custom AI Prompt (optional)", "自訂 AI 解析指令 (選填)")}
                  </label>
                  <Input
                    id="custom-ai-prompt"
                    value={customDomainPrompt}
                    onChange={(e) => setCustomDomainPrompt(e.target.value)}
                    placeholder={pick(
                      "Custom AI analysis instruction (optional, e.g. Summarize pricing & stock status)",
                      "自訂 AI 解析指令 (選填，例如：摘要商品價格與庫存狀態)"
                    )}
                    className="h-9 rounded-xl bg-white text-xs"
                  />
                </div>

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
                    {pick("Test Failover", "容錯演練")}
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

            {/* 5-Stage Collection Pipeline Overview */}
            <div className="apple-bento px-5 py-3.5 lg:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                  {pick("5-Stage Observable Pipeline", "五階段可觀測採集管線")}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PIPELINE_STAGES.map((st, idx) => (
                    <div
                      key={st.key}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-[11px] font-medium text-[#1D1D1F]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>{pick(st.en, st.zh)}</span>
                      {idx < PIPELINE_STAGES.length - 1 && (
                        <span className="text-[#AEAEB2]">→</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {sources.map((src) => {
                const isEditing = editingSourceId === src.id;
                const reqPerMin =
                  src.rate_limit_ms <= 0
                    ? 0
                    : Math.max(1, Math.round(60000 / Math.max(100, src.rate_limit_ms)));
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
                            setEditReqPerMin(String(reqPerMin || 60));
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
                        <span className="font-mono text-[#1D1D1F]">
                          {reqPerMin === 0 ? pick("Unlimited (0ms)", "不限速 (0ms)") : `${reqPerMin} req/min`}
                        </span>{" "}
                        ·{" "}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#1D1D1F]">
                {pick("Crawl Jobs", "爬蟲任務記錄")} ({jobs.length})
              </h3>
              <button
                type="button"
                disabled={reclaimingLeases}
                onClick={() => void handleReclaimStaleLeases()}
                className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] disabled:opacity-60 cursor-pointer"
                title={pick("Reclaim stale worker leases (FR13)", "回收逾時 Worker 租約 (FR13)")}
              >
                {reclaimingLeases ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ShieldAlert className="h-3 w-3 text-amber-600" />
                )}
                {pick("Reclaim Stale Leases", "回收逾時租約")}
              </button>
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
                    {(j.status === "running" ||
                      j.status === "queued" ||
                      j.status === "paused" ||
                      j.status === "partial") && (
                      <div
                        className="mt-2 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {j.status === "paused" || j.status === "partial" ? (
                          <button
                            type="button"
                            onClick={() => void handleControlJob(j.id, "resume")}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2.5 py-0.5 text-[10px] hover:bg-black/5 cursor-pointer"
                          >
                            <Play className="h-2.5 w-2.5" />
                            {pick("Resume", "續傳")}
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
                        {j.status !== "partial" && (
                          <button
                            type="button"
                            onClick={() => void handleControlJob(j.id, "cancel")}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-2.5 py-0.5 text-[10px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Square className="h-2.5 w-2.5" />
                            {pick("Cancel", "取消")}
                          </button>
                        )}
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
                      {inspected.job.error_message ? ` · ${inspected.job.error_message}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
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
                    <button
                      type="button"
                      onClick={() => setShowApiDrawer((prev) => !prev)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition cursor-pointer ${
                        showApiDrawer
                          ? "border-[#111113] bg-[#111113] text-white"
                          : "border-black/10 bg-white text-[#1D1D1F] hover:bg-black/[0.03]"
                      }`}
                    >
                      <Code2 className="h-3 w-3" />
                      {pick("Copy API", "API 程式碼")}
                    </button>
                  </div>
                </div>

                {/* 5-Stage Live Pipeline Indicator */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const state = inspectedPipelineStates[idx];
                    const badgeClass =
                      state === "done"
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                        : state === "active"
                          ? "border-sky-200 bg-sky-50 text-sky-800"
                          : state === "warn"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : state === "error"
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-black/[0.06] bg-black/[0.02] text-[#8E8E93]";
                    const dotClass =
                      state === "done"
                        ? "bg-emerald-500"
                        : state === "active"
                          ? "bg-sky-500 animate-pulse"
                          : state === "warn"
                            ? "bg-amber-500"
                            : state === "error"
                              ? "bg-rose-500"
                              : "bg-slate-300";
                    return (
                      <div
                        key={stage.key}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-medium ${badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                        <span className="truncate">{pick(stage.en, stage.zh)}</span>
                      </div>
                    );
                  })}
                </div>

                {/* 1-Click Copy API (curl & Python) Drawer */}
                {showApiDrawer && (
                  <div className="rounded-2xl border border-black/10 bg-[#111113] p-3.5 text-white space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex rounded-full bg-white/10 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setApiSnippetLang("curl")}
                          className={`rounded-full px-3 py-0.5 font-mono transition cursor-pointer ${
                            apiSnippetLang === "curl" ? "bg-white text-[#111113]" : "text-white/75"
                          }`}
                        >
                          curl
                        </button>
                        <button
                          type="button"
                          onClick={() => setApiSnippetLang("python")}
                          className={`rounded-full px-3 py-0.5 font-mono transition cursor-pointer ${
                            apiSnippetLang === "python" ? "bg-white text-[#111113]" : "text-white/75"
                          }`}
                        >
                          Python
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyApiSnippet(apiSnippets[apiSnippetLang])}
                        className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white hover:bg-white/25 cursor-pointer"
                      >
                        {copiedSnippet ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        {copiedSnippet ? pick("Copied", "已複製") : pick("Copy Snippet", "複製指令")}
                      </button>
                    </div>
                    <pre className="max-h-44 overflow-auto font-mono text-[11px] text-emerald-300">
                      {apiSnippets[apiSnippetLang]}
                    </pre>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-black/[0.04] p-1 text-xs">
                  {(
                    [
                      { id: "records", en: `Records (${inspected.records.length})`, zh: `有效記錄 (${inspected.records.length})` },
                      {
                        id: "diff",
                        en: `Changes (${(jobDiff?.summary.added_count ?? 0) + (jobDiff?.summary.changed_count ?? 0) + (jobDiff?.summary.removed_count ?? 0)})`,
                        zh: `異動比對 (${(jobDiff?.summary.added_count ?? 0) + (jobDiff?.summary.changed_count ?? 0) + (jobDiff?.summary.removed_count ?? 0)})`,
                      },
                      { id: "quarantined", en: `Quarantined (${inspected.quarantined.length})`, zh: `異常隔離 (${inspected.quarantined.length})` },
                      { id: "events", en: `Logs (${inspected.events.length})`, zh: `執行日誌 (${inspected.events.length})` },
                      { id: "evidences", en: `SHA-256 (${inspected.evidences.length})`, zh: `SHA-256 (${inspected.evidences.length})` },
                      { id: "ai", en: `AI (${aiInsights.length})`, zh: `AI 解析 (${aiInsights.length})` },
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

                {inspectorTab === "records" && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8E8E93]" />
                      <Input
                        value={recordSearch}
                        onChange={(e) => setRecordSearch(e.target.value)}
                        placeholder={pick("Filter records by keyword or field…", "搜尋標題、作者、價格或網址…")}
                        className="h-8 rounded-full bg-white pl-8 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label={pick("Sort records", "排序記錄")}
                        value={recordSortKey}
                        onChange={(e) =>
                          setRecordSortKey(e.target.value as "captured_at" | "title" | "creator")
                        }
                        className="h-8 rounded-full border border-[#E4E4E7] bg-white px-2.5 text-[11px]"
                      >
                        <option value="captured_at">{pick("Captured At", "抓取時間")}</option>
                        <option value="title">{pick("Title", "標題")}</option>
                        <option value="creator">{pick("Creator / Author", "作者")}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setRecordSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 text-[11px] hover:bg-black/[0.04] cursor-pointer"
                        title={pick("Toggle sort order", "切換升冪/降冪")}
                      >
                        <ArrowUpDown className="h-3 w-3" />
                        {recordSortDir.toUpperCase()}
                      </button>
                      <div className="inline-flex rounded-full border border-black/10 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => setRecordsViewMode("table")}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] cursor-pointer ${
                            recordsViewMode === "table" ? "bg-[#111113] text-white" : "text-[#6E6E73]"
                          }`}
                        >
                          <Table2 className="h-3 w-3" />
                          {pick("Table", "表格")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecordsViewMode("cards")}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] cursor-pointer ${
                            recordsViewMode === "cards" ? "bg-[#111113] text-white" : "text-[#6E6E73]"
                          }`}
                        >
                          <LayoutGrid className="h-3 w-3" />
                          {pick("Cards", "卡片")}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                  {inspectorTab === "records" &&
                    (filteredSortedRecords.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73]">
                        {pick("No matching accepted records.", "無符合條件的有效記錄。")}
                      </div>
                    ) : recordsViewMode === "table" ? (
                      <div className="overflow-x-auto rounded-2xl border border-black/[0.07] bg-white">
                        <table className="w-full border-collapse text-left text-[11px]">
                          <thead className="sticky top-0 bg-[#FAF9F5] text-[10px] uppercase text-[#6E6E73] border-b border-black/[0.06]">
                            <tr>
                              {tablePayloadColumns.map((col) => (
                                <th key={col} className="px-3 py-2 font-semibold whitespace-nowrap">
                                  {col}
                                </th>
                              ))}
                              <th className="px-3 py-2 font-semibold whitespace-nowrap">url</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.05]">
                            {filteredSortedRecords.map((r) => (
                              <tr key={r.id} className="hover:bg-black/[0.02]">
                                {tablePayloadColumns.map((col) => {
                                  const rawVal = (r.payload as Record<string, unknown>)[col];
                                  return (
                                    <td
                                      key={col}
                                      className="max-w-[220px] truncate px-3 py-2 text-[#1D1D1F]"
                                      title={rawVal !== null && rawVal !== undefined ? String(rawVal) : ""}
                                    >
                                      {rawVal === null || rawVal === undefined || String(rawVal) === ""
                                        ? "—"
                                        : col === "views" && typeof rawVal === "number"
                                          ? rawVal.toLocaleString()
                                          : String(rawVal)}
                                    </td>
                                  );
                                })}
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <a
                                    href={r.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-[#0071E3] hover:underline"
                                  >
                                    {pick("Open", "開啟")}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      filteredSortedRecords.map((r) => {
                        const extraEntries = Object.entries(r.payload || {}).filter(
                          ([k, v]) =>
                            k !== "title" &&
                            k !== "url" &&
                            v !== null &&
                            v !== undefined &&
                            String(v).trim() !== ""
                        );
                        return (
                          <div
                            key={r.id}
                            className="rounded-2xl border border-black/[0.06] bg-white p-3 text-xs space-y-1.5"
                          >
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
                            {extraEntries.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {extraEntries.map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="rounded-full bg-black/[0.04] px-2 py-0.5 font-mono text-[10px] text-[#52525B]"
                                  >
                                    {k}: {k === "views" && typeof v === "number" ? v.toLocaleString() : String(v)}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="font-mono text-[10px] text-[#6E6E73] break-all">{r.url}</div>
                          </div>
                        );
                      })
                    ))}

                  {inspectorTab === "diff" &&
                    (diffLoading ? (
                      <div className="flex items-center justify-center py-10 text-xs text-[#6E6E73]">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {pick("Comparing against previous run…", "比對前次執行結果…")}
                      </div>
                    ) : !jobDiff || !jobDiff.has_previous ? (
                      <div className="rounded-2xl border border-black/[0.06] bg-white p-6 text-center text-xs text-[#6E6E73] space-y-1">
                        <GitCompareArrows className="mx-auto h-5 w-5 text-[#8E8E93]" />
                        <div className="font-medium text-[#1D1D1F]">
                          {pick("No previous completed run for this source yet.", "此資料來源尚無前次完成任務可供比對。")}
                        </div>
                        <div>
                          {pick("Run this source again to automatically detect NEW, CHANGED, and REMOVED rows.", "再次執行此來源後，系統將自動標記新增、異動及下架項目。")}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-white px-3.5 py-2.5 text-[11px]">
                          <span className="font-mono text-[#6E6E73]">
                            {pick("Baseline:", "基準任務：")} {jobDiff.previous_job_id?.slice(0, 12)}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 font-mono">
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                              NEW {jobDiff.summary.added_count}
                            </span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                              CHANGED {jobDiff.summary.changed_count}
                            </span>
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">
                              REMOVED {jobDiff.summary.removed_count}
                            </span>
                            <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[#52525B]">
                              UNCHANGED {jobDiff.unchanged_count}
                            </span>
                          </div>
                        </div>

                        {jobDiff.added.map((it) => (
                          <div key={`add-${it.record_id}`} className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 font-mono text-[9px] font-bold text-white">
                                  NEW
                                </span>
                                <span className="truncate font-semibold text-[#1D1D1F]">
                                  {String(it.title || it.url)}
                                </span>
                              </div>
                              <a href={it.url} target="_blank" rel="noreferrer" className="text-[#0071E3]">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        ))}

                        {jobDiff.changed.map((it) => (
                          <div key={`chg-${it.record_id}`} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-xs space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[9px] font-bold text-white">
                                  CHANGED
                                </span>
                                <span className="truncate font-semibold text-[#1D1D1F]">
                                  {String(it.title || it.url)}
                                </span>
                              </div>
                              <a href={it.url} target="_blank" rel="noreferrer" className="text-[#0071E3]">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </div>
                            <div className="space-y-1 font-mono text-[10px]">
                              {Object.entries(it.changes).map(([field, delta]) => (
                                <div key={field} className="flex flex-wrap items-center gap-1.5 text-[#52525B]">
                                  <span className="font-semibold text-[#1D1D1F]">{field}:</span>
                                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-700 line-through">
                                    {String(delta.old ?? "—")}
                                  </span>
                                  <span>→</span>
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                                    {String(delta.new ?? "—")}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}

                        {jobDiff.removed.map((it) => (
                          <div key={`rem-${it.record_id}`} className="rounded-2xl border border-rose-200 bg-rose-50/40 p-3 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 font-mono text-[9px] font-bold text-white">
                                REMOVED
                              </span>
                              <span className="truncate font-medium text-[#1D1D1F]">
                                {String(it.title || it.url)}
                              </span>
                            </div>
                          </div>
                        ))}

                        {jobDiff.added.length === 0 &&
                          jobDiff.changed.length === 0 &&
                          jobDiff.removed.length === 0 && (
                            <div className="py-6 text-center text-xs text-[#6E6E73]">
                              {pick("Zero changes detected since baseline run.", "與基準任務相比無任何異動。")}
                            </div>
                          )}
                      </div>
                    ))}

                  {inspectorTab === "quarantined" &&
                    (inspected.quarantined.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73]">
                        {pick("Zero quarantined items.", "此任務無隔離記錄。")}
                      </div>
                    ) : (
                      inspected.quarantined.map((q) => (
                        <div key={q.id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-xs space-y-1.5">
                          <div className="font-mono text-[11px] font-medium text-amber-800">
                            {q.problems.map((p) => `${p.field}: ${p.reason}`).join(" · ")}
                          </div>
                          <pre className="max-h-24 overflow-auto rounded-xl bg-white/80 p-2 font-mono text-[10px] text-[#52525B]">
                            {JSON.stringify(q.raw_payload, null, 2)}
                          </pre>
                        </div>
                      ))
                    ))}

                  {inspectorTab === "events" &&
                    (inspected.events.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73]">
                        {pick("No execution logs yet.", "尚無執行日誌。")}
                      </div>
                    ) : (
                      inspected.events.map((ev) => (
                        <div key={ev.id} className="rounded-2xl border border-black/[0.06] bg-white px-3 py-2 text-xs">
                          <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                            <span className="font-mono uppercase">{ev.stage}</span>
                            <span>{new Date(ev.occurred_at).toLocaleTimeString()}</span>
                          </div>
                          <div className="mt-0.5 text-[#1D1D1F]">{ev.message}</div>
                        </div>
                      ))
                    ))}

                  {inspectorTab === "evidences" &&
                    (inspected.evidences.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73]">
                        {pick("No raw HTML captures recorded.", "尚無原始 HTML 存證。")}
                      </div>
                    ) : (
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
                      ))
                    ))}

                  {inspectorTab === "ai" &&
                    (aiInsights.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6E6E73] space-y-2">
                        <div>{pick("No AI insights generated for this job yet.", "此任務尚未產生 AI 語義分析結果。")}</div>
                        <button
                          type="button"
                          disabled={runningAiBatch}
                          onClick={() => void handleRunAiBatch()}
                          className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
                        >
                          {runningAiBatch ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                          {pick("Analyze This Job", "立即 AI 解析此任務")}
                        </button>
                      </div>
                    ) : (
                      aiInsights.map((ins) => (
                        <div key={ins.id} className="rounded-2xl border border-black/[0.06] bg-white p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#1D1D1F]">{ins.record_title}</span>
                            <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#52525B]">
                              {ins.status} · {ins.model}
                            </span>
                          </div>
                          {ins.summary && <p className="text-[#52525B]">{ins.summary}</p>}
                          {ins.topics.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {ins.topics.map((tp) => (
                                <span key={tp} className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-700">
                                  {tp}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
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

              {isLiveSchedSource ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#52525B]" htmlFor="sched-kw-input">
                    {pick("Search Keyword Override", "自訂搜尋關鍵字")}
                  </label>
                  <Input
                    id="sched-kw-input"
                    value={schedKeyword}
                    onChange={(e) => setSchedKeyword(e.target.value)}
                    placeholder={pick("e.g. 香港咖啡店, HK EV News", "例如：香港咖啡店、美妝新品")}
                    className="h-9 rounded-xl bg-white text-xs"
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-black/[0.03] px-3 py-2 text-[11px] text-[#6E6E73]">
                  {pick(
                    "Uses this source's pinned CSS selector profile with the selected Proxy route.",
                    "將使用此來源已鎖定的 CSS 選擇器設定檔與下方指定的 Proxy 路由執行排程。"
                  )}
                </div>
              )}

              <div className={`grid gap-2.5 ${isLiveSchedSource ? "grid-cols-3" : "grid-cols-2"}`}>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#52525B]" htmlFor="sched-interval-sel">
                    {pick("Interval", "執行頻率")}
                  </label>
                  <select
                    id="sched-interval-sel"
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
                  <label className="text-[11px] font-medium text-[#52525B]" htmlFor="sched-proxy-sel">
                    {pick("Proxy", "Proxy 路由")}
                  </label>
                  <select
                    id="sched-proxy-sel"
                    value={schedProxyMode}
                    onChange={(e) => setSchedProxyMode(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-2.5 text-xs"
                  >
                    <option value="auto">Auto</option>
                    <option value="direct">Direct</option>
                    {proxies.map((p) => (
                      <option key={p.id} value={p.name} disabled={!p.is_enabled}>
                        {p.name}{!p.is_enabled ? ` (${pick("Disabled", "停用")})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {isLiveSchedSource && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#52525B]" htmlFor="sched-max-items">
                      {pick("Max Items", "抓取上限")}
                    </label>
                    <Input
                      id="sched-max-items"
                      type="number"
                      min={5}
                      max={80}
                      value={schedMaxItems}
                      onChange={(e) => setSchedMaxItems(e.target.value)}
                      className="h-9 rounded-xl bg-white font-mono text-xs"
                    />
                  </div>
                )}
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
