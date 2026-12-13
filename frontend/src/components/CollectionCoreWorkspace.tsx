import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, RefreshCw, Sparkles, Webhook, Zap } from "lucide-react";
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
import {
  coreV8Api,
  type BatchMarkdownResponse,
  type CoreApiKeyCreateResponse,
  type CoreApiKeyItem,
  type JobDriftResponse,
  type JobReplayPayload,
  type JobReplayResponse,
  type NoCssExtractResponse,
} from "../lib/coreV8Api";
import { useI18n } from "../lib/i18n";
import { classifyAccessWall } from "./CreatorProfileView";
import { useToast } from "./ToastProvider";
import {
  LIVE_PROXY_MODE,
  PLAYGROUND_STAGES_EN,
  PLAYGROUND_STAGES_ZH,
  SCHED_MAX_ITEMS,
  type ActiveProof,
  type CoreTab,
  type InspectorTab,
  type PlaygroundMode,
  type PlaygroundNotice,
  type PlaygroundOutputTab,
  type StarterRecipe,
} from "./core/coreHelpers";
import { JobsTelemetryTab } from "./core/JobsTelemetryTab";
import { MonitorsWebhooksTab } from "./core/MonitorsWebhooksTab";
import { PlaygroundTab } from "./core/PlaygroundTab";

interface Props {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}

export function CollectionCoreWorkspace({ overview, onError }: Props) {
  const { locale, pick } = useI18n();
  const toast = useToast();
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const inspectSeqRef = useRef(0);

  const [tab, setTab] = useState<CoreTab>("playground");
  const [playgroundMode, setPlaygroundMode] = useState<PlaygroundMode>("extract");
  const [outputTab, setOutputTab] = useState<PlaygroundOutputTab>("table");
  const [apiSnippetLang, setApiSnippetLang] = useState<"curl" | "python">("curl");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [includeFixtures] = useState(false);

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
  const [customUrl, setCustomUrl] = useState("https://books.toscrape.com/");
  const [customItemSelector, setCustomItemSelector] = useState("article.product_pod");
  const [customTitleSelector, setCustomTitleSelector] = useState("h3 > a::attr(title)");
  const [customUrlSelector, setCustomUrlSelector] = useState("h3 > a::attr(href)");
  const [customCreatorSelector, setCustomCreatorSelector] = useState("");
  const [customExtraFields, setCustomExtraFields] = useState("price=p.price_color,availability=p.instock");
  const [customRequiredFields, setCustomRequiredFields] = useState("title,url");
  const [customDomainPrompt, setCustomDomainPrompt] = useState("");
  const [customNextSelector, setCustomNextSelector] = useState("li.next > a");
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
  const [selectedMapUrls, setSelectedMapUrls] = useState<string[]>([]);
  const [runningBatchMd, setRunningBatchMd] = useState(false);
  const [batchMdResult, setBatchMdResult] = useState<BatchMarkdownResponse | null>(null);

  // No-CSS Table Extractor states
  const [extractFieldsInput, setExtractFieldsInput] = useState("title, price, rating, url");
  const [extractRenderMode, setExtractRenderMode] = useState<"http" | "js">("http");
  const [runningExtract, setRunningExtract] = useState(false);
  const [extractResult, setExtractResult] = useState<NoCssExtractResponse | null>(null);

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
  const [playgroundNotice, setPlaygroundNotice] = useState<PlaygroundNotice | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [showProofDetails, setShowProofDetails] = useState(false);

  // Schedules form
  const [schedSourceId, setSchedSourceId] = useState("");
  const [schedKeyword, setSchedKeyword] = useState("香港咖啡店");
  const [schedInterval, setSchedInterval] = useState("60");
  const [schedProxyMode, setSchedProxyMode] = useState("auto");
  const [creatingSched, setCreatingSched] = useState(false);
  const [busySchedId, setBusySchedId] = useState<string | null>(null);

  // Webhooks form
  const [whName, setWhName] = useState("Price & Content Change Alert");
  const [whUrl, setWhUrl] = useState("");
  const [whSourceId, setWhSourceId] = useState("");
  const [whEvents, setWhEvents] = useState<string[]>(["job.diff.changed", "job.completed"]);
  const [creatingWh, setCreatingWh] = useState(false);
  const [busyWhId, setBusyWhId] = useState<string | null>(null);

  // API Keys & Monitor Diff Preview
  const [apiKeys, setApiKeys] = useState<CoreApiKeyItem[]>([]);
  const [newApiKeyName, setNewApiKeyName] = useState("Production Scraper Key");
  const [creatingApiKey, setCreatingApiKey] = useState(false);
  const [createdRawApiKey, setCreatedRawApiKey] = useState<CoreApiKeyCreateResponse | null>(null);
  const [busyApiKeyId, setBusyApiKeyId] = useState<string | null>(null);
  const [monitorPreviewDiff, setMonitorPreviewDiff] = useState<JobDiffResponse | null>(null);
  const [loadingMonitorDiffId, setLoadingMonitorDiffId] = useState<string | null>(null);

  // Source settings editor
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editReqPerMin, setEditReqPerMin] = useState("60");
  const [editDomainPrompt, setEditDomainPrompt] = useState("");
  const [savingSource, setSavingSource] = useState(false);

  // Job Inspector
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<JobInspectResponse | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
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
  const [jobDrift, setJobDrift] = useState<JobDriftResponse | null>(null);
  const [driftLoading, setDriftLoading] = useState(false);
  const [replayingJob, setReplayingJob] = useState(false);
  const [replayResult, setReplayResult] = useState<JobReplayResponse | null>(null);

  const loadJobInspection = useCallback(
    async (jobId: string, preserveReplay = false) => {
      const seq = ++inspectSeqRef.current;
      setInspectLoading(true);
      setInspectError(null);
      setDiffLoading(true);
      setDriftLoading(true);
      if (!preserveReplay) {
        setReplayResult(null);
      }
      try {
        const [data, diffData, insights, driftData] = await Promise.all([
          api.inspectJob(jobId),
          coreV6Api.getJobDiff(jobId).catch(() => null),
          api.listAiInsights().catch(() => [] as AIInsightItem[]),
          coreV8Api.getJobDrift(jobId).catch(() => null),
        ]);
        if (seq !== inspectSeqRef.current) return;
        setInspected(data);
        setJobDiff(diffData);
        setAiInsights(insights.filter((it) => it.job_id === jobId));
        setJobDrift(driftData);
      } catch (err) {
        if (seq !== inspectSeqRef.current) return;
        setInspected(null);
        setJobDiff(null);
        setAiInsights([]);
        setJobDrift(null);
        const msg =
          err instanceof ApiError
            ? err.message
            : pickRef.current("Failed to load job details", "無法載入任務詳情");
        setInspectError(msg);
        onError(msg);
      } finally {
        if (seq === inspectSeqRef.current) {
          setInspectLoading(false);
          setDiffLoading(false);
          setDriftLoading(false);
        }
      }
    },
    [onError]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [jb, srcList, schedList, hookList, wCtrl, prx, ai, tel, keyList] = await Promise.all([
        api.listJobs(includeFixtures),
        api.listSources(includeFixtures),
        api.listSchedules(includeFixtures),
        coreV6Api.listWebhooks().catch(() => [] as WebhookEndpointItem[]),
        api.getWorkerControl(),
        api.listProxies(),
        api.aiStatus(),
        api.coreTelemetryOverview(),
        coreV8Api.listApiKeys().catch(() => [] as CoreApiKeyItem[]),
      ]);
      const visibleJobs = jb.filter((j) => !j.is_fixture);
      const visibleSources = srcList.filter((s) => !s.is_fixture);
      setJobs(visibleJobs);
      setSources(visibleSources);
      setSchedules(schedList);
      setWebhooks(hookList);
      setApiKeys(keyList);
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
      onError(
        err instanceof ApiError
          ? err.message
          : pickRef.current("Failed to load Collection Core", "無法載入數據核心")
      );
    } finally {
      setLoading(false);
    }
  }, [includeFixtures, onError]);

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
    runningExtract ||
    runningMarkdown ||
    runningSiteMap ||
    runningBatchMd ||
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
      const msg = err instanceof ApiError ? err.message : pickRef.current(fallbackEn, fallbackZh);
      const kind = classifyAccessWall(msg);
      setPlaygroundNotice({
        kind: kind === "login_walled" || kind === "captcha_blocked" ? kind : "error",
        message: msg,
        url: targetUrl,
      });
      onError(msg);
      toast.error(msg);
    },
    [onError, toast]
  );

  const jumpToJobInspector = (jobId: string) => {
    setTab("jobs");
    setInspectorTab("records");
    if (selectedJobId === jobId) {
      void loadJobInspection(jobId);
    } else {
      setSelectedJobId(jobId);
    }
  };

  const copyText = async (key: string, text: string, labelEn: string, labelZh: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(pick(labelEn, labelZh));
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
    }
  };

  const activeRenderMode: "http" | "js" =
    playgroundMode === "js"
      ? "js"
      : playgroundMode === "markdown"
        ? mdRenderMode
        : playgroundMode === "extract"
          ? extractRenderMode
          : "http";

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
    setCustomUrl(recipe.url);
    setExtractFieldsInput(recipe.extractFields);
    setPlaygroundNotice(null);
    if (playgroundMode === "css" || playgroundMode === "js") {
      setPlaygroundMode(recipe.renderMode === "js" ? "js" : "css");
    }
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
      setSelectedMapUrls([]);
      setBatchMdResult(null);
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

  const handleExtractNoCss = async (e: FormEvent) => {
    e.preventDefault();
    const fields = extractFieldsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (!customUrl.trim() || fields.length === 0) return;
    onError(null);
    setPlaygroundNotice(null);
    setRunningExtract(true);
    try {
      const res = await coreV8Api.extractNoCssTable({
        url: customUrl.trim(),
        fields,
        render_mode: extractRenderMode,
        proxy_mode: customProxyMode,
      });
      setExtractResult(res);
      if (res.access_wall) {
        setPlaygroundNotice({
          kind: res.access_wall,
          message: pick(
            `Target stopped cleanly at ${res.access_wall}; no login/CAPTCHA bypass is ever attempted.`,
            `目標頁面於 ${res.access_wall} 安全停止；系統絕不繞過登入牆或驗證碼。`
          ),
          url: res.url,
        });
      }
      setOutputTab("table");
      toast.success(
        pick(`Extracted ${res.row_count} structured row(s)`, `已智能提取 ${res.row_count} 筆表格資料`),
        res.fields.join(", ")
      );
    } catch (err) {
      recordPlaygroundError(err, "Table extraction failed", "表格擷取失敗", customUrl.trim());
    } finally {
      setRunningExtract(false);
    }
  };

  const toggleMapUrlSelection = (url: string) => {
    setSelectedMapUrls((prev) => {
      if (prev.includes(url)) {
        return prev.filter((u) => u !== url);
      }
      if (prev.length >= 15) {
        toast.info(pick("Max 15 URLs per AI Knowledge Pack", "單次 AI 知識包上限 15 個網址"));
        return prev;
      }
      return [...prev, url];
    });
  };

  const handleSelectAllFilteredMapUrls = (checked: boolean, visibleUrls: string[]) => {
    if (!checked) {
      const visibleSet = new Set(visibleUrls);
      setSelectedMapUrls((prev) => prev.filter((u) => !visibleSet.has(u)));
      return;
    }
    const merged = Array.from(new Set([...selectedMapUrls, ...visibleUrls])).slice(0, 15);
    setSelectedMapUrls(merged);
  };

  const handleBatchMarkdown = async () => {
    if (selectedMapUrls.length === 0) return;
    onError(null);
    setPlaygroundNotice(null);
    setRunningBatchMd(true);
    try {
      const res = await coreV8Api.batchMarkdownPack({
        urls: selectedMapUrls.slice(0, 15),
        render_mode: "http",
        proxy_mode: customProxyMode,
      });
      setBatchMdResult(res);
      setOutputTab("markdown");
      toast.success(
        pick(`Packed ${res.pages.length} page(s) into AI Knowledge Pack`, `已打包 ${res.pages.length} 頁為 AI 知識包`),
        `-${res.token_savings_pct}% ${pick("tokens saved", "Token 節省")}`
      );
    } catch (err) {
      recordPlaygroundError(err, "Batch markdown failed", "批次 AI 知識包轉換失敗");
    } finally {
      setRunningBatchMd(false);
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
      setWhName("");
      setWhUrl("");
      setWhSourceId("");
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

  const handleCreateApiKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!newApiKeyName.trim()) return;
    setCreatingApiKey(true);
    try {
      const created = await coreV8Api.createApiKey(newApiKeyName.trim());
      setCreatedRawApiKey(created);
      setNewApiKeyName("");
      await refreshAll();
      toast.success(
        pick(`API key "${created.name}" created`, `已建立 API 金鑰「${created.name}」`),
        pick("Copy the raw key now — shown once", "請立即複製金鑰，僅顯示一次")
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Create API key failed", "建立 API 金鑰失敗"));
    } finally {
      setCreatingApiKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string, name: string) => {
    setBusyApiKeyId(keyId);
    try {
      await coreV8Api.revokeApiKey(keyId);
      await refreshAll();
      toast.info(pick(`Revoked key "${name}"`, `已撤銷金鑰「${name}」`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Revoke failed", "撤銷失敗"));
    } finally {
      setBusyApiKeyId(null);
    }
  };

  const handleLoadMonitorDiff = async (jobId: string) => {
    setLoadingMonitorDiffId(jobId);
    try {
      const diff = await coreV6Api.getJobDiff(jobId);
      setMonitorPreviewDiff(diff);
      if (!diff.has_previous) {
        toast.info(pick("No prior run to compare yet", "此排程尚無前次紀錄可比對"));
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Failed to load monitor diff", "無法載入監控差異"));
    } finally {
      setLoadingMonitorDiffId(null);
    }
  };

  const handleCreateMonitorWizard = async (wizardPayload: {
    name: string;
    sourceId: string;
    intervalMinutes: number;
    keyword?: string;
    proxyMode: string;
    webhookUrl?: string;
    webhookEvents: string[];
  }): Promise<boolean> => {
    setCreatingSched(true);
    let scheduleCreated = false;
    try {
      const src = sources.find((s) => s.id === wizardPayload.sourceId);
      const isLive = src?.name.toLowerCase().includes("live") ?? false;
      const createdSched = await api.createSchedule({
        name: wizardPayload.name.trim(),
        source_id: wizardPayload.sourceId,
        interval_minutes: Math.max(1, wizardPayload.intervalMinutes || 60),
        keyword_override: isLive ? wizardPayload.keyword?.trim() || undefined : undefined,
        proxy_mode: wizardPayload.proxyMode || "auto",
        max_items: isLive ? SCHED_MAX_ITEMS : 30,
      });
      scheduleCreated = true;
      if (wizardPayload.webhookUrl && wizardPayload.webhookUrl.trim()) {
        await coreV6Api.createWebhook({
          name: `${wizardPayload.name.trim()} Alert`,
          target_url: wizardPayload.webhookUrl.trim(),
          source_id: wizardPayload.sourceId,
          events: wizardPayload.webhookEvents.length > 0 ? wizardPayload.webhookEvents : ["job.diff.changed"],
          is_enabled: true,
        });
      }
      await refreshAll();
      toast.success(
        pick(`Monitor "${createdSched.name}" armed`, `已啟動監控「${createdSched.name}」`),
        wizardPayload.webhookUrl?.trim()
          ? pick("Schedule + Webhook saved", "排程與 Webhook 已同步建立")
          : pick(`Every ${createdSched.interval_minutes}m`, `每 ${createdSched.interval_minutes} 分鐘執行`)
      );
      return true;
    } catch (err) {
      if (scheduleCreated) {
        await refreshAll().catch(() => {});
      }
      toast.error(err instanceof ApiError ? err.message : pick("Monitor wizard failed", "監控精靈建立失敗"));
      return false;
    } finally {
      setCreatingSched(false);
    }
  };

  const handleReplayJobOffline = async (jobId: string, payload: JobReplayPayload) => {
    setReplayingJob(true);
    try {
      const res = await coreV8Api.replayJobOffline(jobId, payload);
      await refreshAll();
      await loadJobInspection(jobId, true);
      setReplayResult(res);
      toast.success(
        pick(
          `Offline replay rescued ${res.newly_accepted_count} record(s)`,
          `離線重放已救回 ${res.newly_accepted_count} 筆資料`
        ),
        pick("0 network requests made", "0 次網路請求")
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : pick("Offline replay failed", "離線重放失敗"));
    } finally {
      setReplayingJob(false);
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
      toast.error(err instanceof ApiError ? err.message : pick("Failover test failed", "容錯切換測試失敗"));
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
    if (playgroundMode === "extract") return extractResult;
    if (playgroundMode === "markdown") return markdownResult;
    if (playgroundMode === "map") return batchMdResult ?? siteMapResult;
    if (playgroundMode === "css" || playgroundMode === "js") {
      return previewResult ?? autoDetectResult;
    }
    return null;
  }, [
    playgroundMode,
    extractResult,
    markdownResult,
    batchMdResult,
    siteMapResult,
    previewResult,
    autoDetectResult,
  ]);

  const activeProof: ActiveProof | null = useMemo(() => {
    if (playgroundMode === "extract") {
      if (!extractResult) return null;
      return {
        url: extractResult.url,
        hash: extractResult.content_hash,
        renderMode: extractResult.render_mode,
        bytes: null,
        status: extractResult.http_status,
      };
    }
    if (playgroundMode === "markdown") {
      if (!markdownResult) return null;
      return {
        url: markdownResult.url,
        hash: markdownResult.content_hash,
        renderMode: markdownResult.render_mode,
        bytes: markdownResult.raw_html_bytes,
        status: markdownResult.http_status,
      };
    }
    if (playgroundMode === "map") {
      if (batchMdResult && batchMdResult.pages.length > 0) {
        const firstPage = batchMdResult.pages[0];
        return {
          url: firstPage.url,
          hash: firstPage.content_hash,
          renderMode: "http" as const,
          bytes: null,
          status: firstPage.http_status,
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
    }
    if (playgroundMode === "css" || playgroundMode === "js") {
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
    }
    return null;
  }, [
    playgroundMode,
    extractResult,
    markdownResult,
    batchMdResult,
    previewResult,
    autoDetectResult,
    siteMapResult,
    activeRenderMode,
  ]);

  const apiSnippet = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8000";
    if (playgroundMode === "extract") {
      const fields = extractFieldsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
      const body = {
        url: customUrl.trim(),
        fields: fields.length > 0 ? fields : ["title", "price", "url"],
        render_mode: extractRenderMode,
        proxy_mode: customProxyMode,
      };
      if (apiSnippetLang === "curl") {
        return `curl -X POST "${origin}/api/core/scrape/extract" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: <API_KEY>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
      }
      return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/extract",\n    headers={"X-API-Key": "<API_KEY>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["rows"])`;
    }
    if (playgroundMode === "markdown") {
      const body = { start_url: customUrl.trim(), render_mode: mdRenderMode, proxy_mode: customProxyMode };
      if (apiSnippetLang === "curl") {
        return `curl -X POST "${origin}/api/core/scrape/markdown" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
      }
      return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/markdown",\n    headers={"Authorization": "Bearer <TOKEN>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["markdown"])`;
    }
    if (playgroundMode === "map") {
      if (selectedMapUrls.length > 0) {
        const body = {
          urls: selectedMapUrls.slice(0, 15),
          render_mode: "http",
          proxy_mode: customProxyMode,
        };
        if (apiSnippetLang === "curl") {
          return `curl -X POST "${origin}/api/core/scrape/batch-markdown" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: <API_KEY>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
        }
        return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/batch-markdown",\n    headers={"X-API-Key": "<API_KEY>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json()["merged_markdown"])`;
      }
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
    if (playgroundMode === "live") {
      const body = {
        keyword: liveKeyword.trim(),
        sector: liveSector.trim() || "General",
        language: liveLanguage,
        max_pages: Math.max(1, Math.min(5, Number(liveMaxPages) || 2)),
        proxy_mode: LIVE_PROXY_MODE,
      };
      if (apiSnippetLang === "curl") {
        return `curl -X POST "${origin}/api/core/scrape/live" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
      }
      return `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/live",\n    headers={"Authorization": "Bearer <TOKEN>"},\n    json=${JSON.stringify(body, null, 4)},\n)\nprint(res.json())`;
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
    extractFieldsInput,
    extractRenderMode,
    mdRenderMode,
    customProxyMode,
    selectedMapUrls,
    mapMaxUrls,
    customItemSelector,
    buildCustomFields,
    activeRenderMode,
    customMaxPages,
    liveKeyword,
    liveSector,
    liveLanguage,
    liveMaxPages,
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

  const statusPieData = useMemo(() => {
    if (!telemetry) return [];
    return Object.entries(telemetry.status_counts).map(([name, value]) => ({ name, value }));
  }, [telemetry]);

  const tableItemCount =
    playgroundMode === "extract"
      ? (extractResult?.row_count ?? 0)
      : playgroundMode === "map"
        ? (siteMapResult?.total_urls ?? 0)
        : (previewResult?.sample_items.length ?? autoDetectResult?.recipes.length ?? 0);
  const aiOfflineFallback = Boolean(
    aiStatus && (!aiStatus.configured || aiStatus.provider.toLowerCase().includes("offline"))
  );
  const playgroundStages = useMemo(
    () => (locale === "zh-HK" ? PLAYGROUND_STAGES_ZH : PLAYGROUND_STAGES_EN),
    [locale]
  );
  const healthyProxyCount = proxies.filter((p) => p.health_status === "healthy").length;
  const onlineWorkerCount = workerCtrl?.online_workers ?? 0;

  return (
    <div className="min-w-0 space-y-5">
      {/* Spacious 1-Row Ceramic Header */}
      <div className="flex flex-col gap-3 rounded-[26px] border border-black/[0.06] bg-white/90 px-5 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3 shrink-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-[#111113] text-white shadow-sm">
            <Zap className="h-4 w-4" />
          </span>
          <h1 className="whitespace-nowrap text-lg font-semibold tracking-tight text-[#111113]">
            {pick("Collection Core", "Collection Core 數據核心")}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <div className="inline-flex shrink-0 rounded-full border border-black/[0.07] bg-[#F5F5F7] p-1">
            {(
              [
                {
                  id: "playground",
                  en: "Extract Data",
                  zh: "擷取數據",
                  icon: Sparkles,
                  badge: tableItemCount > 0 || markdownResult ? String(tableItemCount || 1) : undefined,
                },
                {
                  id: "monitors",
                  en: "Monitors & API",
                  zh: "監控與 API",
                  icon: Webhook,
                  badge: String(schedules.length + webhooks.length),
                },
                {
                  id: "jobs",
                  en: "Admin Console",
                  zh: "管理控制台",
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
                  className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.98] ${
                    active
                      ? "bg-[#111113] text-white shadow-sm"
                      : "text-[#6E6E73] hover:text-[#111113]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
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
            onClick={() => setTab("jobs")}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-black/[0.08] bg-[#F5F5F7]/80 px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.06]"
            title={pick("Open Admin Console", "前往管理控制台")}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                onlineWorkerCount > 0 && healthyProxyCount > 0 ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span className="tabular-nums">
              {workerCtrl ? onlineWorkerCount : "—"}{" "}
              {onlineWorkerCount === 1 ? pick("Worker", "個執行器") : pick("Workers", "個執行器")} ·{" "}
              {healthyProxyCount}/{proxies.length} {pick("Proxies Online", "代理線上")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#111113] transition hover:bg-[#F5F5F7] active:scale-95 disabled:opacity-50"
            title={pick("Refresh", "重新整理")}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {tab === "playground" && (
        <PlaygroundTab
          playgroundMode={playgroundMode}
          setPlaygroundMode={setPlaygroundMode}
          outputTab={outputTab}
          setOutputTab={setOutputTab}
          apiSnippetLang={apiSnippetLang}
          setApiSnippetLang={setApiSnippetLang}
          copiedKey={copiedKey}
          copyText={copyText}
          customUrl={customUrl}
          setCustomUrl={setCustomUrl}
          customItemSelector={customItemSelector}
          setCustomItemSelector={setCustomItemSelector}
          customTitleSelector={customTitleSelector}
          setCustomTitleSelector={setCustomTitleSelector}
          customUrlSelector={customUrlSelector}
          setCustomUrlSelector={setCustomUrlSelector}
          customCreatorSelector={customCreatorSelector}
          setCustomCreatorSelector={setCustomCreatorSelector}
          customExtraFields={customExtraFields}
          setCustomExtraFields={setCustomExtraFields}
          customRequiredFields={customRequiredFields}
          setCustomRequiredFields={setCustomRequiredFields}
          customDomainPrompt={customDomainPrompt}
          setCustomDomainPrompt={setCustomDomainPrompt}
          customNextSelector={customNextSelector}
          setCustomNextSelector={setCustomNextSelector}
          customMaxPages={customMaxPages}
          setCustomMaxPages={setCustomMaxPages}
          customMaxDepth={customMaxDepth}
          setCustomMaxDepth={setCustomMaxDepth}
          customLinkSelector={customLinkSelector}
          setCustomLinkSelector={setCustomLinkSelector}
          customProxyMode={customProxyMode}
          setCustomProxyMode={setCustomProxyMode}
          showAdvanced={showAdvanced}
          setShowAdvanced={setShowAdvanced}
          proxies={proxies}
          mdRenderMode={mdRenderMode}
          setMdRenderMode={setMdRenderMode}
          runningMarkdown={runningMarkdown}
          markdownResult={markdownResult}
          mapMaxUrls={mapMaxUrls}
          setMapMaxUrls={setMapMaxUrls}
          runningSiteMap={runningSiteMap}
          siteMapResult={siteMapResult}
          siteMapFilter={siteMapFilter}
          setSiteMapFilter={setSiteMapFilter}
          filteredSiteMapUrls={filteredSiteMapUrls}
          selectedMapUrls={selectedMapUrls}
          toggleMapUrlSelection={toggleMapUrlSelection}
          handleSelectAllFilteredMapUrls={handleSelectAllFilteredMapUrls}
          runningBatchMd={runningBatchMd}
          batchMdResult={batchMdResult}
          handleBatchMarkdown={handleBatchMarkdown}
          extractFieldsInput={extractFieldsInput}
          setExtractFieldsInput={setExtractFieldsInput}
          extractRenderMode={extractRenderMode}
          setExtractRenderMode={setExtractRenderMode}
          runningExtract={runningExtract}
          extractResult={extractResult}
          handleExtractNoCss={handleExtractNoCss}
          autoDetecting={autoDetecting}
          autoDetectResult={autoDetectResult}
          previewing={previewing}
          previewResult={previewResult}
          runningCustom={runningCustom}
          liveKeyword={liveKeyword}
          setLiveKeyword={setLiveKeyword}
          liveSector={liveSector}
          setLiveSector={setLiveSector}
          liveLanguage={liveLanguage}
          setLiveLanguage={setLiveLanguage}
          liveMaxPages={liveMaxPages}
          setLiveMaxPages={setLiveMaxPages}
          liveAutoAi={liveAutoAi}
          setLiveAutoAi={setLiveAutoAi}
          runningLive={runningLive}
          isPlaygroundBusy={isPlaygroundBusy}
          playgroundStageIdx={playgroundStageIdx}
          playgroundStages={playgroundStages}
          playgroundNotice={playgroundNotice}
          setPlaygroundNotice={setPlaygroundNotice}
          showRawJson={showRawJson}
          setShowRawJson={setShowRawJson}
          showProofDetails={showProofDetails}
          setShowProofDetails={setShowProofDetails}
          tableItemCount={tableItemCount}
          activeJsonPayload={activeJsonPayload}
          activeProof={activeProof}
          apiSnippet={apiSnippet}
          applyStarterRecipe={applyStarterRecipe}
          applyDetectedRecipe={applyDetectedRecipe}
          handleAutoDetect={handleAutoDetect}
          handleCustomPreview={handleCustomPreview}
          handleCustomRun={handleCustomRun}
          handleScrapeMarkdown={handleScrapeMarkdown}
          handleMapSite={handleMapSite}
          handleTriggerLiveScrape={handleTriggerLiveScrape}
        />
      )}

      {tab === "monitors" && (
        <MonitorsWebhooksTab
          schedules={schedules}
          webhooks={webhooks}
          sources={sources}
          proxies={proxies}
          schedSourceId={schedSourceId}
          setSchedSourceId={setSchedSourceId}
          schedKeyword={schedKeyword}
          setSchedKeyword={setSchedKeyword}
          schedInterval={schedInterval}
          setSchedInterval={setSchedInterval}
          schedProxyMode={schedProxyMode}
          setSchedProxyMode={setSchedProxyMode}
          isLiveSchedSource={isLiveSchedSource}
          creatingSched={creatingSched}
          busySchedId={busySchedId}
          handleRunScheduleNow={handleRunScheduleNow}
          handleToggleSchedule={handleToggleSchedule}
          handleDeleteSchedule={handleDeleteSchedule}
          jumpToJobInspector={jumpToJobInspector}
          whName={whName}
          setWhName={setWhName}
          whUrl={whUrl}
          setWhUrl={setWhUrl}
          whSourceId={whSourceId}
          setWhSourceId={setWhSourceId}
          whEvents={whEvents}
          toggleWhEvent={toggleWhEvent}
          creatingWh={creatingWh}
          busyWhId={busyWhId}
          handleCreateWebhook={handleCreateWebhook}
          handleTestWebhook={handleTestWebhook}
          handleDeleteWebhook={handleDeleteWebhook}
          editingSourceId={editingSourceId}
          setEditingSourceId={setEditingSourceId}
          editReqPerMin={editReqPerMin}
          setEditReqPerMin={setEditReqPerMin}
          editDomainPrompt={editDomainPrompt}
          setEditDomainPrompt={setEditDomainPrompt}
          savingSource={savingSource}
          handleSaveSourceSettings={handleSaveSourceSettings}
          apiKeys={apiKeys}
          newApiKeyName={newApiKeyName}
          setNewApiKeyName={setNewApiKeyName}
          creatingApiKey={creatingApiKey}
          createdRawApiKey={createdRawApiKey}
          setCreatedRawApiKey={setCreatedRawApiKey}
          busyApiKeyId={busyApiKeyId}
          handleCreateApiKey={handleCreateApiKey}
          handleRevokeApiKey={handleRevokeApiKey}
          monitorPreviewDiff={monitorPreviewDiff}
          loadingMonitorDiffId={loadingMonitorDiffId}
          handleLoadMonitorDiff={handleLoadMonitorDiff}
          handleCreateMonitorWizard={handleCreateMonitorWizard}
          copiedKey={copiedKey}
          copyText={copyText}
        />
      )}

      {tab === "jobs" && (
        <JobsTelemetryTab
          overview={overview}
          workerCtrl={workerCtrl}
          targetConcurrency={targetConcurrency}
          scalingValue={scalingValue}
          handleScaleConcurrency={handleScaleConcurrency}
          proxies={proxies}
          checkingProxies={checkingProxies}
          handleCheckProxies={handleCheckProxies}
          runningFailover={runningFailover}
          failoverDemo={failoverDemo}
          handleProxyFailoverDemo={handleProxyFailoverDemo}
          reclaimingLeases={reclaimingLeases}
          handleReclaimStaleLeases={handleReclaimStaleLeases}
          runningAiBatch={runningAiBatch}
          handleRunAiBatch={handleRunAiBatch}
          jobs={jobs}
          selectedJobId={selectedJobId}
          setSelectedJobId={setSelectedJobId}
          inspectLoading={inspectLoading}
          inspectError={inspectError}
          onRetryInspect={() => {
            if (selectedJobId) void loadJobInspection(selectedJobId);
          }}
          inspected={inspected}
          inspectorTab={inspectorTab}
          setInspectorTab={setInspectorTab}
          handleControlJob={handleControlJob}
          recordSearch={recordSearch}
          setRecordSearch={setRecordSearch}
          recordSortKey={recordSortKey}
          setRecordSortKey={setRecordSortKey}
          recordSortDir={recordSortDir}
          setRecordSortDir={setRecordSortDir}
          recordsViewMode={recordsViewMode}
          setRecordsViewMode={setRecordsViewMode}
          filteredRecords={filteredRecords}
          openEvidence={openEvidence}
          diffLoading={diffLoading}
          jobDiff={jobDiff}
          notifyingDiff={notifyingDiff}
          handleDispatchDiffAlert={handleDispatchDiffAlert}
          aiOfflineFallback={aiOfflineFallback}
          aiInsights={aiInsights}
          telemetry={telemetry}
          statusPieData={statusPieData}
          evidenceModal={evidenceModal}
          setEvidenceModal={setEvidenceModal}
          jobDrift={jobDrift}
          driftLoading={driftLoading}
          replayingJob={replayingJob}
          replayResult={replayResult}
          handleReplayJobOffline={handleReplayJobOffline}
        />
      )}
    </div>
  );
}
