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
  AlertTriangle,
  ArrowUpDown,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  GitCompareArrows,
  Globe,
  LayoutGrid,
  Loader2,
  Lock,
  Map as MapIcon,
  Network,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Wand2,
  Webhook,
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
  type MarkdownScrapeResponse,
  type SiteMapResponse,
  type WebhookEndpointItem,
} from "../lib/coreV6Api";
import { useI18n } from "../lib/i18n";
import { classifyAccessWall, ShimmerBlock } from "./CreatorProfileView";
import { useToast } from "./ToastProvider";
import { Button, Input } from "./ui";

interface Props {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}

type CoreTab = "playground" | "monitors" | "jobs";
type PlaygroundMode = "css" | "markdown" | "map" | "js" | "live";
type OutputTab = "table" | "markdown" | "json" | "proof";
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
    titleEn: "E-Commerce Prices",
    titleZh: "電商商品價格",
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
    titleEn: "Public Directory",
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
    titleEn: "Dynamic JS SPA",
    titleZh: "動態 JS 渲染",
    badge: "JS",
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

const PLAYGROUND_STAGES_EN = [
  "Fetching targets & checking robots.txt…",
  "Extracting structure & stripping boilerplate…",
  "Scoring provenance & computing SHA-256…",
];

const PLAYGROUND_STAGES_ZH = [
  "正在擷取目標並檢查 robots.txt…",
  "正在解析結構並清除雜訊標籤…",
  "正在驗證來源並計算 SHA-256 存證…",
];

const LIVE_PROXY_MODE = "auto";
const SCHED_MAX_ITEMS = 30;

const CHART_COLORS = ["#111113", "#10B981", "#F59E0B", "#EF4444", "#3B82F6", "#8B5CF6"];

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
    case "healthy":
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
    case "unhealthy":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-black/[0.04] text-[#6E6E73] border-black/10";
  }
}

export function CollectionCoreWorkspace({ overview, onError }: Props) {
  const { locale, pick } = useI18n();
  const toast = useToast();

  const [tab, setTab] = useState<CoreTab>("playground");
  const [playgroundMode, setPlaygroundMode] = useState<PlaygroundMode>("css");
  const [outputTab, setOutputTab] = useState<OutputTab>("table");
  const [apiSnippetLang, setApiSnippetLang] = useState<"curl" | "python">("curl");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Core state
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduledJobItem[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEndpointItem[]>([]);
  const [workerCtrl, setWorkerCtrl] = useState<WorkerControlStatus | null>(null);
  const [targetConcurrency, setTargetConcurrency] = useState(2);
  const [scalingValue, setScalingValue] = useState<number | null>(null);

  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [checkingProxies, setCheckingProxies] = useState(false);
  const [failoverDemo, setFailoverDemo] = useState<ProxyFailoverDemoResponse | null>(null);
  const [runningFailover, setRunningFailover] = useState(false);
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [runningAiBatch, setRunningAiBatch] = useState(false);
  const [telemetry, setTelemetry] = useState<CoreTelemetryOverview | null>(null);
  const [loading, setLoading] = useState(false);

  // Playground inputs & outputs
  const [customUrl, setCustomUrl] = useState("https://news.ycombinator.com/");
  const [customItemSelector, setCustomItemSelector] = useState("tr.athing");
  const [customTitleSelector, setCustomTitleSelector] = useState("span.titleline > a");
  const [customUrlSelector, setCustomUrlSelector] = useState("span.titleline > a::attr(href)");
  const [customCreatorSelector, setCustomCreatorSelector] = useState("");
  const [customExtraFields, setCustomExtraFields] = useState("site=span.sitestr");
  const [customRequiredFields, setCustomRequiredFields] = useState("title,url");
  const [customDomainPrompt, setCustomDomainPrompt] = useState("");
  const [customNextSelector, setCustomNextSelector] = useState("a.morelink");
  const [customMaxPages, setCustomMaxPages] = useState("1");
  const [customMaxDepth, setCustomMaxDepth] = useState("1");
  const [customLinkSelector, setCustomLinkSelector] = useState("");
  const [customProxyMode, setCustomProxyMode] = useState("direct");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Markdown & Site Map states
  const [mdRenderMode, setMdRenderMode] = useState<"http" | "js">("http");
  const [runningMarkdown, setRunningMarkdown] = useState(false);
  const [markdownResult, setMarkdownResult] = useState<MarkdownScrapeResponse | null>(null);

  const [mapMaxUrls, setMapMaxUrls] = useState("50");
  const [runningSiteMap, setRunningSiteMap] = useState(false);
  const [siteMapResult, setSiteMapResult] = useState<SiteMapResponse | null>(null);
  const [siteMapFilter, setSiteMapFilter] = useState("");

  // Auto-detect & CSS preview states
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectResult, setAutoDetectResult] = useState<AutoDetectResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<CorePreviewV6Response | null>(null);
  const [runningCustom, setRunningCustom] = useState(false);

  // Live keyword scrape
  const [liveKeyword, setLiveKeyword] = useState("香港精品咖啡");
  const [liveSector, setLiveSector] = useState("Coffee & Beverages");
  const [liveLanguage, setLiveLanguage] = useState<"Cantonese" | "English">("Cantonese");
  const [liveMaxPages, setLiveMaxPages] = useState("2");
  const [liveAutoAi, setLiveAutoAi] = useState(true);
  const [runningLive, setRunningLive] = useState(false);

  // Staged latency, progressive disclosure & graceful wall notice
  const [playgroundStageIdx, setPlaygroundStageIdx] = useState(0);
  const [playgroundNotice, setPlaygroundNotice] = useState<{
    kind: "login_walled" | "captcha_blocked" | "error";
    message: string;
    url?: string;
  } | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [showProofDetails, setShowProofDetails] = useState(false);
  const [showSourcesPanel, setShowSourcesPanel] = useState(false);

  // Schedules form
  const [schedName, setSchedName] = useState("Hourly Price & Content Monitor");
  const [schedSourceId, setSchedSourceId] = useState("");
  const [schedKeyword, setSchedKeyword] = useState("香港咖啡店");
  const [schedInterval, setSchedInterval] = useState("60");
  const [schedProxyMode, setSchedProxyMode] = useState("auto");
  const [creatingSched, setCreatingSched] = useState(false);
  const [busySchedId, setBusySchedId] = useState<string | null>(null);

  // Webhooks form
  const [whName, setWhName] = useState("Slack / n8n Change Alert");
  const [whUrl, setWhUrl] = useState("https://httpbin.org/post");
  const [whSourceId, setWhSourceId] = useState("");
  const [whEvents, setWhEvents] = useState<string[]>(["job.diff.changed", "job.completed"]);
  const [creatingWh, setCreatingWh] = useState(false);
  const [busyWhId, setBusyWhId] = useState<string | null>(null);

  // Source settings editor
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editReqPerMin, setEditReqPerMin] = useState("60");
  const [editDomainPrompt, setEditDomainPrompt] = useState("");
  const [savingSource, setSavingSource] = useState(false);

  // Job Inspector
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<JobInspectResponse | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("records");
  const [evidenceModal, setEvidenceModal] = useState<EvidenceDetailItem | null>(null);
  const [jobDiff, setJobDiff] = useState<JobDiffResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [notifyingDiff, setNotifyingDiff] = useState(false);
  const [recordsViewMode, setRecordsViewMode] = useState<"table" | "cards">("table");
  const [recordSearch, setRecordSearch] = useState("");
  const [recordSortKey, setRecordSortKey] = useState<"captured_at" | "title">("captured_at");
  const [recordSortDir, setRecordSortDir] = useState<"asc" | "desc">("desc");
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
      const [jb, srcList, schedList, hookList, wCtrl, prx, ai, tel] = await Promise.all([
        api.listJobs(false),
        api.listSources(false),
        api.listSchedules(false),
        coreV6Api.listWebhooks().catch(() => [] as WebhookEndpointItem[]),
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
      setWebhooks(hookList);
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
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (selectedJobId) {
      void loadJobInspection(selectedJobId);
    }
  }, [selectedJobId, loadJobInspection]);

  const isPlaygroundBusy =
    autoDetecting ||
    previewing ||
    runningCustom ||
    runningMarkdown ||
    runningSiteMap ||
    runningLive;

  useEffect(() => {
    if (!isPlaygroundBusy) {
      setPlaygroundStageIdx(0);
      return;
    }
    setPlaygroundStageIdx(0);
    const id = window.setInterval(() => {
      setPlaygroundStageIdx((prev) => (prev < PLAYGROUND_STAGES_EN.length - 1 ? prev + 1 : prev));
    }, 900);
    return () => window.clearInterval(id);
  }, [isPlaygroundBusy]);

  const recordPlaygroundError = useCallback(
    (err: unknown, fallbackEn: string, fallbackZh: string, targetUrl?: string) => {
      const msg = err instanceof ApiError ? err.message : pick(fallbackEn, fallbackZh);
      const kind = classifyAccessWall(msg);
      setPlaygroundNotice({
        kind: kind === "login_walled" || kind === "captcha_blocked" ? kind : "error",
        message: msg,
        url: targetUrl,
      });
      onError(msg);
      toast.error(msg);
    },
    [onError, pick, toast]
  );
  const jumpToJobInspector = (jobId: string) => {
    setSelectedJobId(jobId);
    setTab("jobs");
    setInspectorTab("records");
    void loadJobInspection(jobId);
  };

  const copyText = async (key: string, text: string, labelEn: string, labelZh: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(pick(labelEn, labelZh));
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
    }
  };

  const activeRenderMode: "http" | "js" =
    playgroundMode === "js" ? "js" : playgroundMode === "markdown" ? mdRenderMode : "http";

  const buildCustomFields = useCallback(() => {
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
  }, [customTitleSelector, customUrlSelector, customCreatorSelector, customExtraFields]);

  const parseRequiredFields = () =>
    customRequiredFields
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const applyStarterRecipe = (recipe: StarterRecipe) => {
    setPlaygroundMode(recipe.renderMode === "js" ? "js" : "css");
    setCustomUrl(recipe.url);
    setCustomItemSelector(recipe.itemSelector);
    setCustomTitleSelector(recipe.titleSelector);
    setCustomUrlSelector(recipe.urlSelector);
    setCustomCreatorSelector(recipe.creatorSelector);
    setCustomExtraFields(recipe.extraFields);
    setCustomRequiredFields(recipe.requiredFields);
    setCustomNextSelector(recipe.nextSelector);
    setCustomMaxPages(recipe.maxPages);
    setCustomMaxDepth(recipe.maxDepth);
    setCustomLinkSelector(recipe.linkSelector);
    setPreviewResult(null);
    setAutoDetectResult(null);
    toast.info(
      pick(`Loaded "${recipe.titleEn}"`, `已載入「${recipe.titleZh}」`),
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
    setPlaygroundNotice(null);
    setAutoDetecting(true);
    setAutoDetectResult(null);
    try {
      const res = await coreV6Api.autoDetectSelectors({
        start_url: customUrl.trim(),
        render_mode: activeRenderMode,
        proxy_mode: customProxyMode,
      });
      setAutoDetectResult(res);
      setOutputTab("table");
      if (res.recipes.length > 0) {
        toast.success(
          pick(`Detected ${res.recipes.length} selector recipe(s)`, `自動偵測到 ${res.recipes.length} 組結構範本`)
        );
      } else {
        toast.info(pick("No repeating DOM groups found", "此頁面未偵測到重複結構群組"));
      }
    } catch (err) {
      recordPlaygroundError(err, "Auto-detect failed", "自動偵測失敗", customUrl.trim());
    } finally {
      setAutoDetecting(false);
    }
  };

  const handleCustomPreview = async () => {
    if (!customUrl.trim() || !customItemSelector.trim()) return;
    onError(null);
    setPlaygroundNotice(null);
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
        render_mode: activeRenderMode,
      });
      setPreviewResult(res);
      setOutputTab("table");
      toast.info(
        pick(`Preview matched ${res.total_items} items`, `預覽成功：擷取 ${res.total_items} 筆元素`)
      );
    } catch (err) {
      recordPlaygroundError(err, "Preview failed", "預覽失敗", customUrl.trim());
    } finally {
      setPreviewing(false);
    }
  };

  const handleCustomRun = async (e: FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim() || !customItemSelector.trim()) return;
    onError(null);
    setPlaygroundNotice(null);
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
        render_mode: activeRenderMode,
        run_inline: true,
      });
      await refreshAll();
      jumpToJobInspector(job.id);
      toast.success(
        pick("Crawl completed & archived", "採集任務完成並已存證"),
        `${job.accepted_count} ${pick("accepted", "筆通過驗證")}`
      );
    } catch (err) {
      recordPlaygroundError(err, "Crawl failed", "採集失敗", customUrl.trim());
    } finally {
      setRunningCustom(false);
    }
  };

  const handleScrapeMarkdown = async (e: FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    onError(null);
    setPlaygroundNotice(null);
    setRunningMarkdown(true);
    try {
      const res = await coreV6Api.scrapeMarkdown({
        start_url: customUrl.trim(),
        render_mode: mdRenderMode,
        proxy_mode: customProxyMode,
      });
      setMarkdownResult(res);
      setOutputTab("markdown");
      toast.success(
        pick("Converted to LLM Markdown", "已轉換為 LLM Markdown"),
        `${res.token_savings_pct}% ${pick("tokens saved", "Token 節省")}`
      );
    } catch (err) {
      recordPlaygroundError(err, "Markdown scrape failed", "Markdown 轉換失敗", customUrl.trim());
    } finally {
      setRunningMarkdown(false);
    }
  };

  const handleMapSite = async (e: FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    onError(null);
    setPlaygroundNotice(null);
    setRunningSiteMap(true);
    try {
      const res = await coreV6Api.mapSite({
        start_url: customUrl.trim(),
        max_urls: Math.max(1, Math.min(100, Number(mapMaxUrls) || 50)),
        proxy_mode: customProxyMode,
      });
      setSiteMapResult(res);
      setOutputTab("table");
      toast.success(
        pick(`Mapped ${res.total_urls} same-origin URL(s)`, `已掃描 ${res.total_urls} 個同源網址`),
        res.sitemap_found ? "sitemap.xml + links" : "page links"
      );
    } catch (err) {
      recordPlaygroundError(err, "Site mapping failed", "站點地圖掃描失敗", customUrl.trim());
    } finally {
      setRunningSiteMap(false);
    }
  };

  const handleTriggerLiveScrape = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveKeyword.trim()) return;
    onError(null);
    setPlaygroundNotice(null);
    setRunningLive(true);
    try {
      const res = await api.triggerLiveScrape({
        keyword: liveKeyword.trim(),
        sector: liveSector.trim() || "General",
        language: liveLanguage,
        max_pages: Math.max(1, Math.min(5, Number(liveMaxPages) || 2)),
        proxy_mode: LIVE_PROXY_MODE,
      });
      let aiMsg = "";
      if (liveAutoAi && res.job.id) {
        try {
          const aiRes = await api.triggerAiAnalyze(res.job.id);
          aiMsg = ` · AI ${aiRes.completed}/${aiRes.total}`;
        } catch {
          // non-fatal
        }
      }
      await refreshAll();
      jumpToJobInspector(res.job.id);
      toast.success(
        pick("Live discovery finished", "即時探索完成"),
        `${res.accepted_count} ${pick("records captured", "筆已收錄")}${aiMsg}`
      );
    } catch (err) {
      recordPlaygroundError(err, "Live scrape failed", "即時爬蟲失敗");
    } finally {
      setRunningLive(false);
    }
  };

  // Schedules & Webhooks handlers
  const selectedSchedSource = sources.find((s) => s.id === schedSourceId);
  const isLiveSchedSource = selectedSchedSource?.name.toLowerCase().includes("live") ?? false;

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
        max_items: isLiveSchedSource ? SCHED_MAX_ITEMS : 30,
      });
      await refreshAll();
      toast.success(
        pick(`Schedule "${created.name}" created`, `已建立排程「${created.name}」`),
        pick(`Every ${created.interval_minutes}m`, `每 ${created.interval_minutes} 分鐘執行`)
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
      toast.success(pick(`Triggered "${s.name}"`, `已執行「${s.name}」`), job.status);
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
          ? pick(`Resumed "${s.name}"`, `已啟用「${s.name}」`)
          : pick(`Paused "${s.name}"`, `已暫停「${s.name}」`)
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
      toast.info(pick(`Deleted "${s.name}"`, `已刪除「${s.name}」`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Delete failed", "刪除失敗"));
    } finally {
      setBusySchedId(null);
    }
  };

  const toggleWhEvent = (evt: string) => {
    setWhEvents((prev) =>
      prev.includes(evt) ? prev.filter((e) => e !== evt) : [...prev, evt]
    );
  };

  const handleCreateWebhook = async (e: FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) return;
    setCreatingWh(true);
    try {
      const created = await coreV6Api.createWebhook({
        name: whName.trim(),
        target_url: whUrl.trim(),
        source_id: whSourceId || null,
        events: whEvents.length > 0 ? whEvents : ["job.diff.changed"],
        is_enabled: true,
      });
      await refreshAll();
      toast.success(
        pick(`Webhook "${created.name}" registered`, `已新增 Webhook「${created.name}」`),
        created.target_url
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Webhook creation failed", "建立 Webhook 失敗"));
    } finally {
      setCreatingWh(false);
    }
  };

  const handleTestWebhook = async (hook: WebhookEndpointItem) => {
    setBusyWhId(hook.id);
    try {
      const res = await coreV6Api.testWebhook(hook.id);
      await refreshAll();
      if (res.ok) {
        toast.success(
          pick(`Webhook delivered (HTTP ${res.status_code})`, `Webhook 測試送達 (HTTP ${res.status_code})`),
          res.signature.slice(0, 28) + "…"
        );
      } else {
        toast.error(
          pick(`Webhook delivery failed`, `Webhook 測試失敗`),
          res.error || `HTTP ${res.status_code ?? "ERR"}`
        );
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Test fire failed", "測試發送失敗"));
    } finally {
      setBusyWhId(null);
    }
  };

  const handleDeleteWebhook = async (hook: WebhookEndpointItem) => {
    setBusyWhId(hook.id);
    try {
      await coreV6Api.deleteWebhook(hook.id);
      await refreshAll();
      toast.info(pick(`Deleted webhook "${hook.name}"`, `已刪除 Webhook「${hook.name}」`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Delete failed", "刪除失敗"));
    } finally {
      setBusyWhId(null);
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
      toast.success(pick("Source settings saved", "已更新資料來源設定"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Save failed", "儲存失敗"));
    } finally {
      setSavingSource(false);
    }
  };

  // Worker, Proxy, Lease, AI & Job Controls
  const handleScaleConcurrency = async (nextVal: number) => {
    setTargetConcurrency(nextVal);
    setScalingValue(nextVal);
    try {
      const res = await api.setWorkerConcurrency(nextVal);
      await refreshAll();
      if (!res.ok) {
        toast.error(pick("Worker scaling failed", "調整 Worker 失敗"), res.message);
      } else {
        toast.success(
          pick(`Worker pool set to ${nextVal}x`, `Worker 併發已調整為 ${nextVal}x`),
          res.message
        );
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Worker scaling failed", "調整 Worker 失敗"));
    } finally {
      setScalingValue(null);
    }
  };

  const handleCheckProxies = async () => {
    setCheckingProxies(true);
    try {
      await api.checkAllProxies();
      await refreshAll();
      toast.success(pick("Proxy health refreshed", "已更新代理健康狀態"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Proxy check failed", "代理檢測失敗"));
    } finally {
      setCheckingProxies(false);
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
          pick(`Failover verified → ${res.active_route}`, `容錯切換驗證完成 → ${res.active_route}`)
        );
      } else {
        toast.error(pick("No healthy proxy route found", "未找到可用代理路由"));
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Failover demo failed", "容錯演練失敗"));
    } finally {
      setRunningFailover(false);
    }
  };

  const handleReclaimStaleLeases = async () => {
    setReclaimingLeases(true);
    try {
      const res = await coreV6Api.reclaimStaleLeases();
      await refreshAll();
      if (res.reclaimed_count > 0) {
        toast.success(
          pick(`Reclaimed ${res.reclaimed_count} stale lease(s)`, `已回收 ${res.reclaimed_count} 個逾時租約`)
        );
      } else {
        toast.info(pick("No stale worker leases found", "目前無逾時租約"));
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Lease reclaim failed", "租約回收失敗"));
    } finally {
      setReclaimingLeases(false);
    }
  };

  const handleRunAiBatch = async () => {
    setRunningAiBatch(true);
    try {
      const res = await api.triggerAiAnalyze(selectedJobId ?? undefined);
      await refreshAll();
      if (selectedJobId) await loadJobInspection(selectedJobId);
      toast.success(
        pick("AI batch enrichment finished", "AI 批次富化完成"),
        `${res.completed} / ${res.total}`
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("AI batch failed", "AI 批次分析失敗"));
    } finally {
      setRunningAiBatch(false);
    }
  };

  const handleControlJob = async (jobId: string, action: "pause" | "resume" | "cancel") => {
    try {
      await api.controlJob(jobId, action);
      await refreshAll();
      if (selectedJobId === jobId) await loadJobInspection(jobId);
      toast.info(pick(`Job ${action}d`, `已對任務執行 ${action}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Job action failed", "任務控制失敗"));
    }
  };

  const handleDispatchDiffAlert = async () => {
    if (!selectedJobId) return;
    setNotifyingDiff(true);
    try {
      const res = await coreV6Api.getJobDiff(selectedJobId, undefined, true);
      setJobDiff(res);
      await refreshAll();
      toast.success(
        pick("Change alert webhooks dispatched", "已向訂閱 Webhook 發送變更通知")
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Dispatch failed", "發送失敗"));
    } finally {
      setNotifyingDiff(false);
    }
  };

  const openEvidence = async (evidenceId: string) => {
    try {
      const ev = await api.getEvidence(evidenceId);
      setEvidenceModal(ev);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Failed to load evidence", "無法載入存證"));
    }
  };

  // Active Playground payload & API snippet
  const activeJsonPayload = useMemo(() => {
    if (playgroundMode === "markdown" && markdownResult) return markdownResult;
    if (playgroundMode === "map" && siteMapResult) return siteMapResult;
    if (previewResult) return previewResult;
    if (autoDetectResult) return autoDetectResult;
    if (markdownResult) return markdownResult;
    if (siteMapResult) return siteMapResult;
    return null;
  }, [playgroundMode, markdownResult, siteMapResult, previewResult, autoDetectResult]);

  const activeProof = useMemo(() => {
    if (playgroundMode === "markdown" && markdownResult) {
      return {
        url: markdownResult.url,
        hash: markdownResult.content_hash,
        renderMode: markdownResult.render_mode,
        bytes: markdownResult.raw_html_bytes,
        status: markdownResult.http_status,
      };
    }
    if (previewResult) {
      return {
        url: previewResult.url,
        hash: previewResult.content_hash,
        renderMode: previewResult.render_mode || activeRenderMode,
        bytes: previewResult.byte_size,
        status: previewResult.http_status,
      };
    }
    if (autoDetectResult) {
      return {
        url: autoDetectResult.url,
        hash: autoDetectResult.content_hash,
        renderMode: autoDetectResult.render_mode,
        bytes: autoDetectResult.byte_size,
        status: autoDetectResult.http_status,
      };
    }
    if (siteMapResult) {
      return {
        url: siteMapResult.start_url,
        hash: null,
        renderMode: "http" as const,
        bytes: null,
        status: 200,
      };
    }
    return null;
  }, [playgroundMode, markdownResult, previewResult, autoDetectResult, siteMapResult, activeRenderMode]);

  const apiSnippet = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8000";
    if (playgroundMode === "markdown") {
      const body = { start_url: customUrl.trim(), render_mode: mdRenderMode, proxy_mode: customProxyMode };
      if (apiSnippetLang === "curl") {
        return `curl -X POST "${origin}/api/core/scrape/markdown" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
      }
      return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/markdown",\n    headers={"Authorization": "Bearer <TOKEN>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["markdown"])`;
    }
    if (playgroundMode === "map") {
      const body = {
        start_url: customUrl.trim(),
        max_urls: Math.max(1, Math.min(100, Number(mapMaxUrls) || 50)),
        proxy_mode: customProxyMode,
      };
      if (apiSnippetLang === "curl") {
        return `curl -X POST "${origin}/api/core/scrape/map" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
      }
      return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/map",\n    headers={"Authorization": "Bearer <TOKEN>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["urls"])`;
    }
    const body = {
      start_url: customUrl.trim(),
      item_selector: customItemSelector.trim(),
      fields: buildCustomFields(),
      render_mode: activeRenderMode,
      max_pages: Math.max(1, Math.min(10, Number(customMaxPages) || 1)),
      proxy_mode: customProxyMode,
    };
    if (apiSnippetLang === "curl") {
      return `curl -X POST "${origin}/api/core/scrape/custom-preview" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
    }
    return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/custom-preview",\n    headers={"Authorization": "Bearer <TOKEN>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["sample_items"])`;
  }, [
    playgroundMode,
    apiSnippetLang,
    customUrl,
    mdRenderMode,
    customProxyMode,
    mapMaxUrls,
    customItemSelector,
    buildCustomFields,
    activeRenderMode,
    customMaxPages,
  ]);

  const filteredSiteMapUrls = useMemo(() => {
    if (!siteMapResult) return [];
    const q = siteMapFilter.trim().toLowerCase();
    if (!q) return siteMapResult.urls;
    return siteMapResult.urls.filter(
      (u) => u.url.toLowerCase().includes(q) || u.path.toLowerCase().includes(q) || u.source.toLowerCase().includes(q)
    );
  }, [siteMapResult, siteMapFilter]);

  const filteredRecords = useMemo(() => {
    const recs = inspected?.records ?? [];
    const q = recordSearch.trim().toLowerCase();
    const list = q
      ? recs.filter((r) => JSON.stringify(r.payload).toLowerCase().includes(q) || r.url.toLowerCase().includes(q))
      : [...recs];
    list.sort((a, b) => {
      const av =
        recordSortKey === "captured_at"
          ? a.captured_at
          : String((a.payload || {})[recordSortKey] || "");
      const bv =
        recordSortKey === "captured_at"
          ? b.captured_at
          : String((b.payload || {})[recordSortKey] || "");
      return recordSortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    return list;
  }, [inspected, recordSearch, recordSortKey, recordSortDir]);

  const activePipelineStep = useMemo(() => {
    const st = inspected?.job.status;
    if (!st) return 0;
    if (st === "queued") return 1;
    if (st === "running") return 2;
    if (st === "completed" || st === "partial") return 5;
    return 3;
  }, [inspected]);

  const statusPieData = useMemo(() => {
    if (!telemetry) return [];
    return Object.entries(telemetry.status_counts).map(([name, value]) => ({ name, value }));
  }, [telemetry]);

  const tableItemCount =
    playgroundMode === "map"
      ? (siteMapResult?.total_urls ?? 0)
      : (previewResult?.sample_items.length ?? autoDetectResult?.recipes.length ?? 0);
  const aiOfflineFallback = Boolean(
    aiStatus && (!aiStatus.configured || aiStatus.provider.toLowerCase().includes("offline"))
  );
  const playgroundStages = useMemo(
    () => (locale === "zh-HK" ? PLAYGROUND_STAGES_ZH : PLAYGROUND_STAGES_EN),
    [locale]
  );

  const renderProxyRouteSelect = (includeHealth = false) => (
    <select
      value={customProxyMode}
      onChange={(e) => setCustomProxyMode(e.target.value)}
      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs text-[#111113]"
    >
      <option value="direct">
        {includeHealth ? pick("Direct (No Proxy)", "直連 (無代理)") : pick("Direct", "直連")}
      </option>
      <option value="auto">
        {includeHealth ? pick("Auto Healthy Failover", "自動健康容錯") : pick("Auto Failover", "自動容錯")}
      </option>
      {proxies.map((p) => (
        <option key={p.id} value={p.name}>
          {includeHealth ? `${p.name} (${p.health_status})` : p.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="min-w-0 space-y-5">
      {/* Top Ceramic Command Header + Clean 3-Tab Bar */}
      <div className="flex flex-col gap-3 rounded-[28px] border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-2xl bg-[#111113] text-white shadow-sm">
              <Zap className="h-4 w-4" />
            </span>
            <h1 className="truncate text-xl font-semibold tracking-tight text-[#111113]">
              {pick("Collection Core Playground", "Collection Core 開發者與無代碼工作室")}
            </h1>
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex">
              v7.0
            </span>
          </div>
          <p className="mt-1 text-xs text-[#6E6E73]">
            {pick(
              "Firecrawl-grade LLM Markdown, Site Mapper, Auto-Detect CSS, and Browse AI Webhooks with SHA-256 provenance.",
              "支援 LLM Markdown、站點地圖掃描、自動偵測 CSS 與簽章 Webhook 變更監控，全程 SHA-256 存證。"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-black/[0.07] bg-[#F5F5F7] p-1">
            {(
              [
                {
                  id: "playground",
                  en: "Playground",
                  zh: "互動工作室",
                  icon: Sparkles,
                  badge: tableItemCount > 0 || markdownResult ? String(tableItemCount || 1) : undefined,
                },
                {
                  id: "monitors",
                  en: "Monitors & Webhooks",
                  zh: "排程與 Webhooks",
                  icon: Webhook,
                  badge: String(schedules.length + webhooks.length),
                },
                {
                  id: "jobs",
                  en: "Jobs & Telemetry",
                  zh: "任務與遙測",
                  icon: Activity,
                  badge: String(jobs.length),
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.98] ${
                    active
                      ? "bg-[#111113] text-white shadow-sm"
                      : "text-[#6E6E73] hover:text-[#111113]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{pick(t.en, t.zh)}</span>
                  {"badge" in t && t.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-black/[0.06] text-[#111113]"
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#111113] transition hover:bg-[#F5F5F7] active:scale-95 disabled:opacity-50"
            title={pick("Refresh", "重新整理")}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: pick("Active Workers", "線上 Worker"),
            value: workerCtrl ? `${workerCtrl.total_concurrency}x` : "—",
            sub: workerCtrl
              ? `${workerCtrl.online_workers} ${pick("node(s)", "節點")}`
              : pick("Connecting…", "連線中…"),
          },
          {
            label: pick("Verified Records", "已驗證紀錄"),
            value: telemetry ? telemetry.total_accepted.toLocaleString() : "—",
            sub: `${jobs.length} ${pick("live jobs", "個任務")}${overview ? ` · DB ${overview.database}` : ""}`,
          },
          {
            label: pick("Monitors & Hooks", "排程與 Webhook"),
            value: `${schedules.filter((s) => s.is_enabled).length} / ${webhooks.filter((w) => w.is_enabled).length}`,
            sub: pick("schedules / webhooks", "排程 / 通知端點"),
          },
          {
            label: pick("Healthy Proxies", "健康代理節點"),
            value: `${proxies.filter((p) => p.health_status === "healthy").length} / ${proxies.length}`,
            sub: aiOfflineFallback
              ? pick("LLM Offline · Deterministic Fallback", "LLM 離線 · 確定性備援")
              : aiStatus?.provider
                ? `AI: ${aiStatus.provider}`
                : "SHA-256 Verified",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-[22px] border border-black/[0.06] bg-white/85 px-4 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.02)]"
          >
            <div className="text-[11px] font-medium text-[#6E6E73]">{card.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[#111113]">{card.value}</div>
            <div className="mt-0.5 text-[11px] text-[#86868B]">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* ===================== TAB 1: SPLIT-SCREEN PLAYGROUND ===================== */}
      {tab === "playground" && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* LEFT PANEL: 4-Mode Toggle + Starter Recipes + Inputs */}
          <div className="min-w-0 space-y-4 lg:col-span-6">
            <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
              {/* 4-Mode Toggle + Live Keyword */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-2xl border border-black/[0.07] bg-[#F5F5F7] p-1">
                  {(
                    [
                      { id: "css", en: "Auto-Detect / CSS", zh: "自動偵測 / CSS", icon: Wand2 },
                      { id: "markdown", en: "LLM Markdown", zh: "LLM Markdown", icon: FileText },
                      { id: "map", en: "Site Map", zh: "站點地圖", icon: MapIcon },
                      { id: "js", en: "JS Render", zh: "JS 渲染", icon: Globe },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = playgroundMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPlaygroundMode(m.id);
                          if (m.id === "markdown") setOutputTab("markdown");
                          else if (m.id === "map") setOutputTab("table");
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all active:scale-[0.98] ${
                          active
                            ? "bg-[#111113] text-white shadow-sm"
                            : "text-[#6E6E73] hover:text-[#111113]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{pick(m.en, m.zh)}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setPlaygroundMode(playgroundMode === "live" ? "css" : "live")}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    playgroundMode === "live"
                      ? "border-[#111113] bg-[#111113] text-white"
                      : "border-black/[0.08] bg-white text-[#6E6E73] hover:text-[#111113]"
                  }`}
                >
                  <Search className="h-3 w-3" />
                  <span>{pick("Live Keyword", "關鍵字探索")}</span>
                </button>
              </div>

              {/* 4 Domain-Agnostic 1-Click Starter Recipes */}
              {playgroundMode !== "live" && (
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#6E6E73]">
                      {pick("1-Click Starter Recipes", "一鍵範例目標")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      {pick("SSRF + robots.txt enforced", "已啟用 SSRF 與 robots.txt 防護")}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DOMAIN_STARTER_RECIPES.map((recipe) => (
                      <button
                        key={recipe.id}
                        type="button"
                        onClick={() => applyStarterRecipe(recipe)}
                        className="group flex cursor-pointer items-center justify-between rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 px-3 py-2 text-left transition hover:border-black/20 hover:bg-white active:scale-[0.98]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#111113]">
                            {pick(recipe.titleEn, recipe.titleZh)}
                          </div>
                          <div className="truncate font-mono text-[10px] text-[#86868B]">
                            {recipe.url.replace(/^https?:\/\//, "")}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 rounded-full border border-black/[0.08] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#111113]">
                          {recipe.badge}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* MODE: AUTO-DETECT / CSS or JS RENDER */}
              {(playgroundMode === "css" || playgroundMode === "js") && (
                <form onSubmit={handleCustomRun} className="mt-4 space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#111113]">
                      {pick("Target Public URL", "目標公開網址")}
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        placeholder="https://books.toscrape.com/"
                        className="font-mono text-xs"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => void handleAutoDetect()}
                        disabled={autoDetecting || !customUrl.trim()}
                        className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.06] active:scale-[0.98] disabled:opacity-50"
                      >
                        {autoDetecting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="h-3.5 w-3.5" />
                        )}
                        <span>{pick("Auto-Detect", "自動偵測")}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      {
                        label: pick("Repeating Item Selector", "列表項目選擇器"),
                        value: customItemSelector,
                        onChange: setCustomItemSelector,
                        placeholder: "article.product_pod",
                        required: true,
                      },
                      {
                        label: pick("Title Selector", "標題選擇器"),
                        value: customTitleSelector,
                        onChange: setCustomTitleSelector,
                        placeholder: "h3 > a::attr(title)",
                        required: false,
                      },
                      {
                        label: pick("Link URL Selector", "連結選擇器"),
                        value: customUrlSelector,
                        onChange: setCustomUrlSelector,
                        placeholder: "h3 > a::attr(href)",
                        required: false,
                      },
                      {
                        label: pick("Extra Fields (k=sel,k2=sel2)", "自訂欄位 (鍵=選擇器)"),
                        value: customExtraFields,
                        onChange: setCustomExtraFields,
                        placeholder: "price=p.price_color",
                        required: false,
                      },
                    ].map((field) => (
                      <div key={field.label}>
                        <label className="mb-1 block text-[11px] font-medium text-[#6E6E73]">
                          {field.label}
                        </label>
                        <Input
                          value={field.value}
                          onChange={(e) => field.onChange(e.target.value)}
                          placeholder={field.placeholder}
                          className="font-mono text-xs"
                          required={field.required}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Collapsible Advanced Options */}
                  <div className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => setShowAdvanced((v) => !v)}
                      className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-[#111113]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Sliders className="h-3.5 w-3.5 text-[#6E6E73]" />
                        {pick("Pagination, Depth & Proxy Routing", "分頁、深度與代理路由設定")}
                      </span>
                      <span className="text-[11px] text-[#6E6E73]">
                        {showAdvanced ? pick("Hide", "收合") : pick("Configure", "展開")}
                      </span>
                    </button>
                    {showAdvanced && (
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {[
                          {
                            label: pick("Creator / Author Selector", "作者選擇器"),
                            value: customCreatorSelector,
                            onChange: setCustomCreatorSelector,
                            placeholder: "small.author",
                            mono: true,
                          },
                          {
                            label: pick("Required Fields", "必填欄位"),
                            value: customRequiredFields,
                            onChange: setCustomRequiredFields,
                            placeholder: "title,url",
                            mono: true,
                          },
                          {
                            label: pick("Next Page Selector", "下一頁選擇器"),
                            value: customNextSelector,
                            onChange: setCustomNextSelector,
                            placeholder: "li.next > a",
                            mono: true,
                          },
                        ].map((f) => (
                          <div key={f.label}>
                            <label className="mb-1 block text-[11px] text-[#6E6E73]">{f.label}</label>
                            <Input
                              value={f.value}
                              onChange={(e) => f.onChange(e.target.value)}
                              placeholder={f.placeholder}
                              className={f.mono ? "font-mono text-xs" : undefined}
                            />
                          </div>
                        ))}
                        <div>
                          <label className="mb-1 block text-[11px] text-[#6E6E73]">
                            {pick("Proxy Route", "代理路由")}
                          </label>
                          {renderProxyRouteSelect(true)}
                        </div>
                        {[
                          {
                            label: pick("Max Pages (1–10)", "最大頁數 (1–10)"),
                            value: customMaxPages,
                            onChange: setCustomMaxPages,
                            max: 10,
                          },
                          {
                            label: pick("Crawl Depth (1–3)", "跟隨深度 (1–3)"),
                            value: customMaxDepth,
                            onChange: setCustomMaxDepth,
                            max: 3,
                          },
                        ].map((num) => (
                          <div key={num.label}>
                            <label className="mb-1 block text-[11px] text-[#6E6E73]">{num.label}</label>
                            <Input
                              type="number"
                              min={1}
                              max={num.max}
                              value={num.value}
                              onChange={(e) => num.onChange(e.target.value)}
                            />
                          </div>
                        ))}
                        {[
                          {
                            label: pick("Follow Link Selector (optional)", "跟隨連結選擇器 (選填)"),
                            value: customLinkSelector,
                            onChange: setCustomLinkSelector,
                            placeholder: "a.detail-link",
                            mono: true,
                          },
                          {
                            label: pick("Domain AI Prompt (optional)", "領域 AI 提示詞 (選填)"),
                            value: customDomainPrompt,
                            onChange: setCustomDomainPrompt,
                            placeholder: pick(
                              "e.g. Extract pricing anomalies and stock status",
                              "例：分析價格異動與庫存狀態"
                            ),
                            mono: false,
                          },
                        ].map((wide) => (
                          <div key={wide.label} className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] text-[#6E6E73]">{wide.label}</label>
                            <Input
                              value={wide.value}
                              onChange={(e) => wide.onChange(e.target.value)}
                              placeholder={wide.placeholder}
                              className={wide.mono ? "font-mono text-xs" : undefined}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCustomPreview()}
                      disabled={previewing || !customUrl.trim() || !customItemSelector.trim()}
                      className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-4 text-xs font-medium text-[#111113] transition hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-50"
                    >
                      {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{pick("Live Preview", "即時預覽")}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={runningCustom || !customUrl.trim() || !customItemSelector.trim()}
                      className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                    >
                      {runningCustom ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {playgroundMode === "js"
                          ? pick("Run JS Browser Crawl", "執行 JS 瀏覽器採集")
                          : pick("Run & Archive Job", "執行並存證任務")}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* MODE: LLM MARKDOWN */}
              {playgroundMode === "markdown" && (
                <form onSubmit={handleScrapeMarkdown} className="mt-4 space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#111113]">
                      {pick("Public URL to Convert to LLM Markdown", "要轉換為 LLM Markdown 的公開網址")}
                    </label>
                    <Input
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://books.toscrape.com/"
                      className="font-mono text-xs"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Fetch Engine", "抓取引擎")}
                      </label>
                      <select
                        value={mdRenderMode}
                        onChange={(e) => setMdRenderMode(e.target.value as "http" | "js")}
                        className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs text-[#111113]"
                      >
                        <option value="http">{pick("HTTP Fast (Scrapling)", "HTTP 高速模式")}</option>
                        <option value="js">{pick("JS Browser (Playwright)", "JS 無頭瀏覽器")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Proxy Route", "代理路由")}
                      </label>
                      {renderProxyRouteSelect(false)}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/70 p-3 text-[11px] text-[#6E6E73]">
                    {pick(
                      "Automatically strips <script>, <style>, <nav>, <footer>, <aside>, <noscript>, and <svg> while preserving headings, lists, links, and tables.",
                      "自動移除 <script>、<style>、<nav>、<footer>、<aside>、<noscript> 與 <svg>，保留標題、清單、連結與表格。"
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={runningMarkdown || !customUrl.trim()}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                  >
                    {runningMarkdown ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                    <span>{pick("Convert to LLM Markdown", "一鍵轉換 LLM Markdown")}</span>
                  </button>
                </form>
              )}

              {/* MODE: SITE MAP */}
              {playgroundMode === "map" && (
                <form onSubmit={handleMapSite} className="mt-4 space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#111113]">
                      {pick("Start URL to Map Same-Origin Site Tree", "要掃描同源站點樹的起始網址")}
                    </label>
                    <Input
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://books.toscrape.com/"
                      className="font-mono text-xs"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Max URLs (1–100)", "最大網址上限 (1–100)")}
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={mapMaxUrls}
                        onChange={(e) => setMapMaxUrls(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Proxy Route", "代理路由")}
                      </label>
                      {renderProxyRouteSelect(false)}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={runningSiteMap || !customUrl.trim()}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                  >
                    {runningSiteMap ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MapIcon className="h-4 w-4" />
                    )}
                    <span>{pick("Map Site Tree (sitemap.xml + Links)", "掃描站點地圖 (sitemap.xml + 連結)")}</span>
                  </button>
                </form>
              )}

              {/* MODE: LIVE KEYWORD DISCOVERY */}
              {playgroundMode === "live" && (
                <form onSubmit={handleTriggerLiveScrape} className="mt-4 space-y-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#111113]">
                        {pick("Keyword", "探索關鍵字")}
                      </label>
                      <Input
                        value={liveKeyword}
                        onChange={(e) => setLiveKeyword(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#111113]">
                        {pick("Sector", "產業領域")}
                      </label>
                      <Input
                        value={liveSector}
                        onChange={(e) => setLiveSector(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Language", "語言")}
                      </label>
                      <select
                        value={liveLanguage}
                        onChange={(e) => setLiveLanguage(e.target.value as "Cantonese" | "English")}
                        className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                      >
                        <option value="Cantonese">Cantonese / 粵語</option>
                        <option value="English">English</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Max Pages (1–5)", "最大頁數 (1–5)")}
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
                  <label className="flex items-center gap-2 text-xs text-[#6E6E73]">
                    <input
                      type="checkbox"
                      checked={liveAutoAi}
                      onChange={(e) => setLiveAutoAi(e.target.checked)}
                    />
                    {pick("Auto-run AI enrichment after capture", "採集完成後自動執行 AI 分析")}
                  </label>
                  <button
                    type="submit"
                    disabled={runningLive || !liveKeyword.trim()}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                  >
                    {runningLive ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    <span>{pick("Run Live Keyword Discovery", "執行即時關鍵字採集")}</span>
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* RIGHT STICKY PANEL: Tabbed Output Preview (Table / Markdown / JSON / SHA-256 Proof) */}
          <div className="min-w-0 lg:sticky lg:top-6 lg:col-span-6">
            <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
              {/* Output Tabs + Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3.5">
                <div className="inline-flex flex-wrap rounded-2xl border border-black/[0.07] bg-[#F5F5F7] p-1">
                  {(
                    [
                      {
                        id: "table",
                        en: "Table",
                        zh: "表格",
                        icon: Table2,
                        badge: String(tableItemCount),
                      },
                      {
                        id: "markdown",
                        en: "Markdown",
                        zh: "Markdown",
                        icon: FileText,
                        badge: markdownResult ? `-${markdownResult.token_savings_pct}%` : "0",
                      },
                      {
                        id: "json",
                        en: "JSON",
                        zh: "JSON",
                        icon: Code2,
                        badge: activeJsonPayload ? String(Object.keys(activeJsonPayload).length) : "0",
                      },
                      {
                        id: "proof",
                        en: "SHA-256 Proof",
                        zh: "SHA-256 存證",
                        icon: ShieldCheck,
                        badge: activeProof?.hash ? "✓" : "0",
                      },
                    ] as const
                  ).map((ot) => {
                    const Icon = ot.icon;
                    const active = outputTab === ot.id;
                    return (
                      <button
                        key={ot.id}
                        type="button"
                        onClick={() => setOutputTab(ot.id)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
                          active
                            ? "bg-white text-[#111113] shadow-sm"
                            : "text-[#6E6E73] hover:text-[#111113]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{pick(ot.en, ot.zh)}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                            active
                              ? "bg-[#111113] text-white"
                              : "bg-black/[0.06] text-[#6E6E73]"
                          }`}
                        >
                          {ot.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  {markdownResult && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          "md",
                          markdownResult.markdown,
                          "Copied LLM Markdown",
                          "已複製 LLM Markdown"
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/[0.08] bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113] transition hover:bg-black/[0.07]"
                    >
                      {copiedKey === "md" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{pick("Copy MD", "複製 MD")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void copyText("api", apiSnippet, "Copied API snippet", "已複製 API 程式碼")
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/[0.08] bg-[#111113] px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-black/85"
                  >
                    {copiedKey === "api" ? <Check className="h-3 w-3 text-emerald-400" /> : <Code2 className="h-3 w-3" />}
                    <span>{pick("Copy API", "複製 API")}</span>
                  </button>
                </div>
              </div>

              {/* Token Savings / Metrics Ribbon */}
              {markdownResult && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                      -{markdownResult.token_savings_pct}% {pick("tokens", "Token")}
                    </span>
                    <span className="text-xs font-medium text-emerald-950 tabular-nums">
                      {markdownResult.estimated_raw_tokens.toLocaleString()} →{" "}
                      {markdownResult.estimated_md_tokens.toLocaleString()} {pick("est. tokens", "預估 Token")}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                    {formatBytes(markdownResult.raw_html_bytes)} → {formatBytes(markdownResult.markdown_bytes)}
                  </span>
                </div>
              )}

              {/* Graceful Degradation Callout for Login Wall / CAPTCHA / Errors */}
              {playgroundNotice && !isPlaygroundBusy && (
                <div
                  className={`mt-3 rounded-2xl border p-3.5 text-xs ${
                    playgroundNotice.kind === "login_walled" ||
                    playgroundNotice.kind === "captcha_blocked"
                      ? "border-amber-200 bg-amber-50/80 text-amber-950"
                      : "border-rose-200 bg-rose-50/80 text-rose-900"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {playgroundNotice.kind === "login_walled" ||
                      playgroundNotice.kind === "captcha_blocked" ? (
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      )}
                      <div className="space-y-1">
                        <div className="font-semibold">
                          {playgroundNotice.kind === "login_walled"
                            ? pick(
                                "Stopped cleanly at Login Wall (login_walled)",
                                "已於登入牆安全停止 (login_walled)"
                              )
                            : playgroundNotice.kind === "captcha_blocked"
                              ? pick(
                                  "Stopped cleanly at CAPTCHA / Anti-Bot Gate (captcha_blocked)",
                                  "已於 CAPTCHA 驗證閘安全停止 (captcha_blocked)"
                                )
                              : pick("Target request failed", "目標抓取失敗")}
                        </div>
                        <p className="text-[11px] leading-relaxed opacity-90">
                          {playgroundNotice.message}
                        </p>
                        {(playgroundNotice.kind === "login_walled" ||
                          playgroundNotice.kind === "captcha_blocked") && (
                          <p className="text-[11px] font-medium">
                            {pick(
                              "Compliance policy: auth walls & CAPTCHAs are never bypassed; missing metrics stay —.",
                              "合規原則：絕不繞過登入牆或人機驗證，未取得之數據以 — 如實顯示。"
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPlaygroundNotice(null)}
                      className="rounded-full p-1 opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Staged Progress + Ceramic Shimmer Skeleton while executing */}
              {isPlaygroundBusy && (
                <div className="mt-4 space-y-4">
                  <div className="space-y-2.5 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/80 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-[#111113]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#111113]" />
                        {playgroundStages[playgroundStageIdx]}
                      </span>
                      <span className="font-mono text-[11px] text-[#6E6E73]">
                        {playgroundStageIdx + 1} / {playgroundStages.length}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
                      <motion.div
                        className="h-full rounded-full bg-[#111113]"
                        initial={{ width: "18%" }}
                        animate={{
                          width: `${Math.round(((playgroundStageIdx + 1) / playgroundStages.length) * 100)}%`,
                        }}
                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                      {playgroundStages.map((st, idx) => (
                        <div
                          key={st}
                          className={`truncate rounded-lg px-2 py-1 ${
                            idx < playgroundStageIdx
                              ? "bg-emerald-50 font-medium text-emerald-700"
                              : idx === playgroundStageIdx
                                ? "bg-white font-semibold text-[#111113] shadow-2xs"
                                : "text-[#86868B]"
                          }`}
                        >
                          {st}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-black/[0.06] bg-white p-4">
                    {[1, 2, 3, 4].map((rowIdx) => (
                      <div key={rowIdx} className="flex items-center justify-between gap-3">
                        <ShimmerBlock tone="ceramic" className="h-4 w-2/5 rounded-full" />
                        <ShimmerBlock tone="ceramic" className="h-4 w-1/3 rounded-full" />
                        <ShimmerBlock tone="ceramic" className="h-5 w-14 rounded-full" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* OUTPUT TAB: TABLE */}
              {!isPlaygroundBusy && outputTab === "table" && (
                <div className="mt-4 space-y-4">
                  {/* Site Map Tree Table */}
                  {playgroundMode === "map" && siteMapResult && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[#111113]">{siteMapResult.origin}</span>
                          <span className="rounded-full border border-black/10 bg-[#F5F5F7] px-2 py-0.5 text-[11px] tabular-nums">
                            {siteMapResult.total_urls} URLs
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] ${
                              siteMapResult.sitemap_found
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-black/10 bg-[#F5F5F7] text-[#6E6E73]"
                            }`}
                          >
                            {siteMapResult.sitemap_found ? "sitemap.xml ✓" : "links only"}
                          </span>
                        </div>
                        <Input
                          value={siteMapFilter}
                          onChange={(e) => setSiteMapFilter(e.target.value)}
                          placeholder={pick("Filter paths…", "篩選路徑…")}
                          className="h-8 max-w-[200px] text-xs"
                        />
                      </div>

                      <div className="max-h-[420px] overflow-auto rounded-2xl border border-black/[0.07]">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                            <tr>
                              <th className="px-3 py-2 font-medium">{pick("Source", "來源")}</th>
                              <th className="px-3 py-2 font-medium">{pick("Path", "路徑")}</th>
                              <th className="px-3 py-2 text-right font-medium">{pick("Action", "操作")}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.05]">
                            {filteredSiteMapUrls.map((item) => (
                              <tr key={item.url} className="hover:bg-[#F5F5F7]/60">
                                <td className="px-3 py-2">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                      item.source === "sitemap"
                                        ? "bg-sky-50 text-sky-700"
                                        : "bg-black/[0.05] text-[#6E6E73]"
                                    }`}
                                  >
                                    {item.source}
                                  </span>
                                </td>
                                <td className="max-w-[260px] truncate px-3 py-2 font-mono text-[11px] text-[#111113]">
                                  <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="hover:underline"
                                  >
                                    {item.path}
                                  </a>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCustomUrl(item.url);
                                      setPlaygroundMode("markdown");
                                      toast.info(pick("Loaded URL into Markdown mode", "已載入網址至 Markdown 模式"), item.path);
                                    }}
                                    className="cursor-pointer rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#111113] hover:bg-[#111113] hover:text-white"
                                  >
                                    {pick("Scrape", "擷取")}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Auto-Detected Recipes */}
                  {autoDetectResult && autoDetectResult.recipes.length > 0 && playgroundMode !== "map" && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-[#111113]">
                        {pick("Detected Repeating Recipes (click to apply)", "偵測到的重複結構範本（點擊套用）")}
                      </div>
                      <div className="space-y-2">
                        {autoDetectResult.recipes.map((rec) => (
                          <button
                            key={rec.item_selector}
                            type="button"
                            onClick={() => applyDetectedRecipe(rec)}
                            className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 px-3.5 py-2.5 text-left transition hover:border-[#111113] hover:bg-white"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#111113]">{rec.label}</div>
                              <div className="mt-0.5 truncate font-mono text-[11px] text-[#6E6E73]">
                                {rec.item_selector} · {Object.keys(rec.fields).join(", ")}
                              </div>
                            </div>
                            <span className="ml-2 shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 tabular-nums">
                              {rec.valid_count}/{rec.sample_count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Preview Sample Items Table */}
                  {previewResult && playgroundMode !== "map" && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#111113]">
                          {pick("Extracted Preview", "結構化預覽結果")}
                        </span>
                        <span className="tabular-nums text-[#6E6E73]">
                          {previewResult.valid_count} {pick("valid", "有效")} · {previewResult.invalid_count}{" "}
                          {pick("quarantined", "隔離")}
                        </span>
                      </div>
                      <div className="max-h-[380px] overflow-auto rounded-2xl border border-black/[0.07]">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                            <tr>
                              <th className="px-3 py-2 font-medium">{pick("Title / Primary", "標題")}</th>
                              <th className="px-3 py-2 font-medium">{pick("Extra Fields", "欄位詳情")}</th>
                              <th className="px-3 py-2 text-right font-medium">{pick("Status", "狀態")}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.05]">
                            {previewResult.sample_items.map((it, idx) => {
                              const row = (it.normalized || it.raw || {}) as Record<string, unknown>;
                              const extras = Object.entries(row)
                                .filter(([k, v]) => k !== "title" && k !== "url" && v !== null && v !== "")
                                .slice(0, 3);
                              return (
                                <tr key={idx} className="hover:bg-[#F5F5F7]/50">
                                  <td className="max-w-[220px] truncate px-3 py-2 font-medium text-[#111113]">
                                    {String(row.title || "—")}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11px] text-[#6E6E73]">
                                    {extras.length > 0
                                      ? extras.map(([k, v]) => `${k}: ${String(v)}`).join(" · ")
                                      : "—"}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                        it.valid
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-rose-50 text-rose-700"
                                      }`}
                                    >
                                      {it.valid ? "valid" : "quarantined"}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Empty State */}
                  {!previewResult && !autoDetectResult && !(playgroundMode === "map" && siteMapResult) && (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-12 text-center">
                      <Sparkles className="h-7 w-7 text-[#86868B]" />
                      <div className="mt-2.5 text-sm font-medium text-[#111113]">
                        {pick("Ready to inspect live output", "準備顯示即時擷取結果")}
                      </div>
                      <p className="mt-1 max-w-xs text-xs text-[#6E6E73]">
                        {pick(
                          "Pick a 1-click starter recipe on the left, convert any public URL to LLM Markdown, or map a site tree.",
                          "點選左側一鍵範例、將公開網頁轉為 LLM Markdown，或掃描同源站點地圖。"
                        )}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* OUTPUT TAB: MARKDOWN */}
              {!isPlaygroundBusy && outputTab === "markdown" && (
                <div className="mt-4 space-y-3">
                  {markdownResult ? (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-semibold text-[#111113]">
                          {markdownResult.title || markdownResult.url}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#6E6E73]">
                          {markdownResult.render_mode.toUpperCase()} · HTTP {markdownResult.http_status}
                        </span>
                      </div>
                      <pre className="max-h-[440px] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-xs leading-relaxed text-[#F5F5F7]">
                        {markdownResult.markdown || pick("(Empty markdown output)", "（空白輸出）")}
                      </pre>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-12 text-center text-xs text-[#6E6E73]">
                      {pick(
                        'Switch to "LLM Markdown" mode on the left and run conversion to see clean Markdown + token savings here.',
                        "請切換左側至「LLM Markdown」模式並執行轉換，即可在此檢視精簡 Markdown 與 Token 節省比例。"
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* OUTPUT TAB: JSON */}
              {!isPlaygroundBusy && outputTab === "json" && (
                <div className="mt-4 space-y-2.5">
                  {activeJsonPayload ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <Code2 className="h-3.5 w-3.5 text-[#111113]" />
                          <span className="font-medium text-[#111113]">
                            {pick("Structured Payload", "結構化回應摘要")} (
                            {Object.keys(activeJsonPayload).length} {pick("keys", "欄位")})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowRawJson((v) => !v)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111113]"
                          >
                            {showRawJson ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            <span>
                              {showRawJson
                                ? pick("Collapse Raw JSON", "收起原始 JSON")
                                : pick("Inspect Raw JSON", "展開原始 JSON")}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                "json",
                                JSON.stringify(activeJsonPayload, null, 2),
                                "Copied JSON",
                                "已複製 JSON"
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111113]"
                          >
                            {copiedKey === "json" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            <span>{pick("Copy JSON", "複製 JSON")}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {Object.entries(activeJsonPayload)
                          .slice(0, 6)
                          .map(([k, v]) => (
                            <div key={k} className="rounded-xl border border-black/[0.06] bg-[#F5F5F7]/50 px-3 py-2">
                              <div className="font-mono text-[10px] text-[#6E6E73]">{k}</div>
                              <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-[#111113]">
                                {Array.isArray(v)
                                  ? `[${v.length} items]`
                                  : v && typeof v === "object"
                                    ? `{${Object.keys(v as object).length} keys}`
                                    : v === null || v === undefined
                                      ? "—"
                                      : String(v)}
                              </div>
                            </div>
                          ))}
                      </div>

                      {showRawJson && (
                        <pre className="max-h-[380px] overflow-auto rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-[11px] leading-relaxed text-emerald-300">
                          {JSON.stringify(activeJsonPayload, null, 2)}
                        </pre>
                      )}
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-12 text-center text-xs text-[#6E6E73]">
                      {pick("Run any Playground action to inspect raw JSON response.", "執行任一工作室操作即可檢視完整 JSON 回應。")}
                    </div>
                  )}
                </div>
              )}

              {/* OUTPUT TAB: SHA-256 PROOF & API SNIPPET */}
              {!isPlaygroundBusy && outputTab === "proof" && (
                <div className="mt-4 space-y-4">
                  <div className="rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113]">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        {pick("Capture Provenance & Safety Proof", "採集存證與合規證明")}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          {pick("No Bypass · Strict SSRF", "零繞過 · 嚴格 SSRF 防護")}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowProofDetails((v) => !v)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#111113]"
                        >
                          {showProofDetails ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          <span>
                            {showProofDetails
                              ? pick("Hide Digest & API", "收起摘要與 API")
                              : pick("Show Digest & API", "展開摘要與 API")}
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl bg-white p-2.5">
                        <div className="text-[10px] text-[#86868B]">URL</div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#111113]">
                          {activeProof?.url || customUrl || "—"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white p-2.5">
                        <div className="text-[10px] text-[#86868B]">{pick("Render / Status", "模式 / 狀態")}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#111113]">
                          {activeProof ? `${activeProof.renderMode.toUpperCase()} · HTTP ${activeProof.status}` : "—"}
                        </div>
                      </div>
                    </div>

                    {showProofDetails && (
                      <div className="rounded-xl bg-white p-2.5 text-xs">
                        <div className="text-[10px] text-[#86868B]">SHA-256 Raw HTML Digest</div>
                        <div className="mt-0.5 break-all font-mono text-[11px] text-[#111113]">
                          {activeProof?.hash || "—"}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Developer API Snippet (Collapsed behind disclosure toggle) */}
                  {showProofDetails && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#111113]">
                          {pick("Developer API Snippet", "開發者 API 呼叫範例")}
                        </span>
                        <div className="inline-flex rounded-full border border-black/[0.08] bg-[#F5F5F7] p-0.5 text-[11px]">
                          {(["curl", "python"] as const).map((lang) => (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => setApiSnippetLang(lang)}
                              className={`cursor-pointer rounded-full px-2.5 py-0.5 font-medium ${
                                apiSnippetLang === lang ? "bg-[#111113] text-white" : "text-[#6E6E73]"
                              }`}
                            >
                              {lang === "curl" ? "cURL" : "Python"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <pre className="max-h-[260px] overflow-auto rounded-2xl bg-[#111113] p-3.5 font-mono text-[11px] leading-relaxed text-[#E5E5EA]">
                        {apiSnippet}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 2: MONITORS & WEBHOOKS ===================== */}
      {tab === "monitors" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: Recurring Crawl Schedules */}
          <div className="min-w-0 space-y-4 lg:col-span-6">
            <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[#111113]" />
                  <h2 className="text-sm font-semibold text-[#111113]">
                    {pick("Recurring Crawl Monitors", "定時採集排程監控")}
                  </h2>
                </div>
                <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums">
                  {schedules.length}
                </span>
              </div>

              <form onSubmit={handleCreateSchedule} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Monitor Name", "排程名稱")}
                  </label>
                  <Input value={schedName} onChange={(e) => setSchedName(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Target Source", "目標來源")}
                  </label>
                  <select
                    value={schedSourceId}
                    onChange={(e) => setSchedSourceId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                  >
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Interval (minutes)", "執行間隔 (分鐘)")}
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={10080}
                    value={schedInterval}
                    onChange={(e) => setSchedInterval(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Proxy Route", "代理路由")}
                  </label>
                  <select
                    value={schedProxyMode}
                    onChange={(e) => setSchedProxyMode(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                  >
                    <option value="auto">auto</option>
                    <option value="direct">direct</option>
                    {proxies.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                {isLiveSchedSource && (
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Keyword Override", "覆寫關鍵字")}
                    </label>
                    <Input value={schedKeyword} onChange={(e) => setSchedKeyword(e.target.value)} />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={creatingSched || !schedSourceId}
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#111113] px-4 text-xs font-medium text-white transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                  >
                    {creatingSched ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{pick("Create Recurring Monitor", "建立定時排程")}</span>
                  </button>
                </div>
              </form>

              <div className="mt-4 space-y-2.5">
                {schedules.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#111113]">{s.name}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              s.is_enabled
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-black/10 bg-white text-[#6E6E73]"
                            }`}
                          >
                            {s.is_enabled ? pick("Active", "啟用中") : pick("Paused", "已暫停")}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6E6E73]">
                          <span>{s.source_name}</span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {pick(`Every ${s.interval_minutes}m`, `每 ${s.interval_minutes} 分鐘`)}
                          </span>
                          <span>·</span>
                          <span className="font-mono">{s.proxy_mode}</span>
                          <span>·</span>
                          <span>
                            {pick("Next:", "下次:")} {formatRelativeTime(s.next_run_at, pick)}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRunScheduleNow(s)}
                          disabled={busySchedId === s.id}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-2.5 text-[11px] font-medium text-white disabled:opacity-50"
                        >
                          {busySchedId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                          <span>{pick("Run", "執行")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleSchedule(s)}
                          disabled={busySchedId === s.id}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-[#111113]"
                          title={s.is_enabled ? "Pause" : "Resume"}
                        >
                          {s.is_enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        </button>
                        {s.last_job_id && (
                          <button
                            type="button"
                            onClick={() => jumpToJobInspector(s.last_job_id!)}
                            className="inline-flex h-7 cursor-pointer items-center rounded-full border border-black/10 bg-white px-2 text-[10px] font-medium text-[#111113]"
                          >
                            {pick("Inspect", "檢視")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteSchedule(s)}
                          disabled={busySchedId === s.id}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {schedules.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                    {pick("No recurring schedules yet.", "尚未建立定時排程。")}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Browse AI-Style Webhooks & Change Alerts */}
          <div className="min-w-0 space-y-4 lg:col-span-6">
            <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#111113]" />
                  <h2 className="text-sm font-semibold text-[#111113]">
                    {pick("Signed Webhooks & Change Alerts", "HMAC 簽章 Webhook 與變更通知")}
                  </h2>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                  X-Platform-Signature
                </span>
              </div>

              <form onSubmit={handleCreateWebhook} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Endpoint Name", "Webhook 名稱")}
                    </label>
                    <Input value={whName} onChange={(e) => setWhName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Scope Source (optional)", "監控來源 (選填)")}
                    </label>
                    <select
                      value={whSourceId}
                      onChange={(e) => setWhSourceId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                    >
                      <option value="">{pick("All Sources (Global)", "全部來源（全域）")}</option>
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Public Webhook Target URL (private/loopback blocked)", "公開 Webhook 接收網址（封鎖內網 SSRF）")}
                  </label>
                  <Input
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://hooks.example.com/v1/alerts"
                    className="font-mono text-xs"
                    required
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {["job.diff.changed", "job.completed"].map((evt) => {
                    const checked = whEvents.includes(evt);
                    return (
                      <button
                        key={evt}
                        type="button"
                        onClick={() => toggleWhEvent(evt)}
                        className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-[11px] transition ${
                          checked
                            ? "border-[#111113] bg-[#111113] text-white"
                            : "border-black/10 bg-[#F5F5F7] text-[#6E6E73]"
                        }`}
                      >
                        {checked ? "✓ " : "+ "}
                        {evt}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  disabled={creatingWh || !whName.trim() || !whUrl.trim()}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#111113] px-4 text-xs font-medium text-white transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                >
                  {creatingWh ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{pick("Register Webhook Endpoint", "註冊 Webhook 通知端點")}</span>
                </button>
              </form>

              <div className="mt-4 space-y-2.5">
                {webhooks.map((hook) => (
                  <div
                    key={hook.id}
                    className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#111113]">{hook.name}</span>
                          {hook.last_status_code !== null && (
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                                hook.last_status_code >= 200 && hook.last_status_code < 300
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-rose-200 bg-rose-50 text-rose-700"
                              }`}
                            >
                              HTTP {hook.last_status_code}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#6E6E73]">
                          {hook.target_url}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#86868B]">
                          <span>{hook.source_name || pick("All Sources", "全部來源")}</span>
                          <span>·</span>
                          <span>{hook.events.join(", ")}</span>
                          {hook.last_triggered_at && (
                            <>
                              <span>·</span>
                              <span>
                                {pick("Last:", "最近:")} {formatRelativeTime(hook.last_triggered_at, pick)}
                              </span>
                            </>
                          )}
                        </div>
                        {hook.last_error && (
                          <div className="mt-1 truncate text-[11px] text-rose-600">{hook.last_error}</div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTestWebhook(hook)}
                          disabled={busyWhId === hook.id}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-2.5 text-[11px] font-medium text-white transition hover:bg-black/85 disabled:opacity-50"
                        >
                          {busyWhId === hook.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          <span>{pick("Test Fire", "測試觸發")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteWebhook(hook)}
                          disabled={busyWhId === hook.id}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {webhooks.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                    {pick("No webhooks registered yet. Add one above to receive HMAC-signed change alerts.", "尚未註冊 Webhook，新增後可接收 HMAC 簽章的差異變更通知。")}
                  </div>
                )}
              </div>
            </div>

            {/* Source Rate-Limit & Domain Prompt Settings (Collapsible Progressive Disclosure) */}
            <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
              <button
                type="button"
                onClick={() => setShowSourcesPanel((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between text-xs font-semibold text-[#111113]"
              >
                <span>
                  {pick("Approved Sources & Rate Limits", "已核准來源與速率限制")} ({sources.length})
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E6E73]">
                  {showSourcesPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showSourcesPanel ? pick("Hide", "收起") : pick("Configure", "展開")}
                </span>
              </button>
              {showSourcesPanel && (
                <div className="mt-3 space-y-2">
                {sources.slice(0, 6).map((src) => {
                  const isEditing = editingSourceId === src.id;
                  const rpm = src.rate_limit_ms > 0 ? Math.round(60000 / src.rate_limit_ms) : 600;
                  return (
                    <div key={src.id} className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#111113]">{src.name}</div>
                          <div className="truncate font-mono text-[10px] text-[#86868B]">
                            {src.base_url} · {rpm} req/min
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingSourceId(null);
                            } else {
                              setEditingSourceId(src.id);
                              setEditReqPerMin(String(rpm));
                              setEditDomainPrompt(src.domain_prompt || "");
                            }
                          }}
                          className="cursor-pointer rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111113]"
                        >
                          {isEditing ? pick("Cancel", "取消") : pick("Edit", "編輯")}
                        </button>
                      </div>
                      {isEditing && (
                        <div className="mt-2.5 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <Input
                              type="number"
                              min={1}
                              max={600}
                              value={editReqPerMin}
                              onChange={(e) => setEditReqPerMin(e.target.value)}
                              placeholder="req/min"
                            />
                            <Input
                              value={editDomainPrompt}
                              onChange={(e) => setEditDomainPrompt(e.target.value)}
                              placeholder={pick("Domain AI Prompt", "領域 AI 提示詞")}
                            />
                          </div>
                          <Button
                            size="sm"
                            disabled={savingSource}
                            onClick={() => void handleSaveSourceSettings(src.id)}
                          >
                            {savingSource && <Loader2 className="h-3 w-3 animate-spin" />}
                            {pick("Save", "儲存")}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 3: JOBS & TELEMETRY ===================== */}
      {tab === "jobs" && (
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
