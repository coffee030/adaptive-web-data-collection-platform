import type { Dispatch, FormEvent, SetStateAction } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  Globe,
  Layers,
  Loader2,
  Lock,
  Map as MapIcon,
  Play,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Table2,
  Wand2,
  X,
} from "lucide-react";
import type { ProxyItem } from "../../lib/api";
import type {
  AutoDetectRecipe,
  AutoDetectResponse,
  CorePreviewV6Response,
  MarkdownScrapeResponse,
  SiteMapResponse,
} from "../../lib/coreV6Api";
import type { BatchMarkdownResponse, NoCssExtractResponse } from "../../lib/coreV8Api";
import { useI18n } from "../../lib/i18n";
import { ShimmerBlock } from "../CreatorProfileView";
import { useToast } from "../ToastProvider";
import { Input } from "../ui";
import {
  DOMAIN_STARTER_RECIPES,
  formatBytes,
  type ActiveJsonPayload,
  type ActiveProof,
  type PlaygroundMode,
  type PlaygroundNotice,
  type PlaygroundOutputTab,
  type StarterRecipe,
} from "./coreHelpers";

export interface PlaygroundTabProps {
  playgroundMode: PlaygroundMode;
  setPlaygroundMode: (mode: PlaygroundMode) => void;
  outputTab: PlaygroundOutputTab;
  setOutputTab: (tab: PlaygroundOutputTab) => void;
  apiSnippetLang: "curl" | "python";
  setApiSnippetLang: (lang: "curl" | "python") => void;
  copiedKey: string | null;
  copyText: (key: string, text: string, labelEn: string, labelZh: string) => Promise<void>;

  customUrl: string;
  setCustomUrl: (val: string) => void;
  customItemSelector: string;
  setCustomItemSelector: (val: string) => void;
  customTitleSelector: string;
  setCustomTitleSelector: (val: string) => void;
  customUrlSelector: string;
  setCustomUrlSelector: (val: string) => void;
  customCreatorSelector: string;
  setCustomCreatorSelector: (val: string) => void;
  customExtraFields: string;
  setCustomExtraFields: (val: string) => void;
  customRequiredFields: string;
  setCustomRequiredFields: (val: string) => void;
  customDomainPrompt: string;
  setCustomDomainPrompt: (val: string) => void;
  customNextSelector: string;
  setCustomNextSelector: (val: string) => void;
  customMaxPages: string;
  setCustomMaxPages: (val: string) => void;
  customMaxDepth: string;
  setCustomMaxDepth: (val: string) => void;
  customLinkSelector: string;
  setCustomLinkSelector: (val: string) => void;
  customProxyMode: string;
  setCustomProxyMode: (val: string) => void;
  showAdvanced: boolean;
  setShowAdvanced: Dispatch<SetStateAction<boolean>>;
  proxies: ProxyItem[];

  mdRenderMode: "http" | "js";
  setMdRenderMode: (val: "http" | "js") => void;
  runningMarkdown: boolean;
  markdownResult: MarkdownScrapeResponse | null;

  mapMaxUrls: string;
  setMapMaxUrls: (val: string) => void;
  runningSiteMap: boolean;
  siteMapResult: SiteMapResponse | null;
  siteMapFilter: string;
  setSiteMapFilter: (val: string) => void;
  filteredSiteMapUrls: SiteMapResponse["urls"];
  selectedMapUrls: string[];
  toggleMapUrlSelection: (url: string) => void;
  handleSelectAllFilteredMapUrls: (checked: boolean, visibleUrls: string[]) => void;
  runningBatchMd: boolean;
  batchMdResult: BatchMarkdownResponse | null;
  handleBatchMarkdown: () => Promise<void>;

  extractFieldsInput: string;
  setExtractFieldsInput: (val: string) => void;
  extractRenderMode: "http" | "js";
  setExtractRenderMode: (val: "http" | "js") => void;
  runningExtract: boolean;
  extractResult: NoCssExtractResponse | null;
  handleExtractNoCss: (e: FormEvent) => Promise<void>;

  autoDetecting: boolean;
  autoDetectResult: AutoDetectResponse | null;
  previewing: boolean;
  previewResult: CorePreviewV6Response | null;
  runningCustom: boolean;

  liveKeyword: string;
  setLiveKeyword: (val: string) => void;
  liveSector: string;
  setLiveSector: (val: string) => void;
  liveLanguage: "Cantonese" | "English";
  setLiveLanguage: (val: "Cantonese" | "English") => void;
  liveMaxPages: string;
  setLiveMaxPages: (val: string) => void;
  liveAutoAi: boolean;
  setLiveAutoAi: (val: boolean) => void;
  runningLive: boolean;

  isPlaygroundBusy: boolean;
  playgroundStageIdx: number;
  playgroundStages: string[];
  playgroundNotice: PlaygroundNotice | null;
  setPlaygroundNotice: (notice: PlaygroundNotice | null) => void;
  showRawJson: boolean;
  setShowRawJson: Dispatch<SetStateAction<boolean>>;
  showProofDetails: boolean;
  setShowProofDetails: Dispatch<SetStateAction<boolean>>;
  tableItemCount: number;
  activeJsonPayload: ActiveJsonPayload;
  activeProof: ActiveProof | null;
  apiSnippet: string;

  applyStarterRecipe: (recipe: StarterRecipe) => void;
  applyDetectedRecipe: (recipe: AutoDetectRecipe) => void;
  handleAutoDetect: () => Promise<void>;
  handleCustomPreview: () => Promise<void>;
  handleCustomRun: (e: FormEvent) => Promise<void>;
  handleScrapeMarkdown: (e: FormEvent) => Promise<void>;
  handleMapSite: (e: FormEvent) => Promise<void>;
  handleTriggerLiveScrape: (e: FormEvent) => Promise<void>;
}

export function PlaygroundTab(props: PlaygroundTabProps) {
  const { pick } = useI18n();
  const toast = useToast();

  const {
    playgroundMode,
    setPlaygroundMode,
    outputTab,
    setOutputTab,
    apiSnippetLang,
    setApiSnippetLang,
    copiedKey,
    copyText,
    customUrl,
    setCustomUrl,
    customItemSelector,
    setCustomItemSelector,
    customTitleSelector,
    setCustomTitleSelector,
    customUrlSelector,
    setCustomUrlSelector,
    customCreatorSelector,
    setCustomCreatorSelector,
    customExtraFields,
    setCustomExtraFields,
    customRequiredFields,
    setCustomRequiredFields,
    customDomainPrompt,
    setCustomDomainPrompt,
    customNextSelector,
    setCustomNextSelector,
    customMaxPages,
    setCustomMaxPages,
    customMaxDepth,
    setCustomMaxDepth,
    customLinkSelector,
    setCustomLinkSelector,
    customProxyMode,
    setCustomProxyMode,
    showAdvanced,
    setShowAdvanced,
    proxies,
    mdRenderMode,
    setMdRenderMode,
    runningMarkdown,
    markdownResult,
    mapMaxUrls,
    setMapMaxUrls,
    runningSiteMap,
    siteMapResult,
    siteMapFilter,
    setSiteMapFilter,
    filteredSiteMapUrls,
    selectedMapUrls,
    toggleMapUrlSelection,
    handleSelectAllFilteredMapUrls,
    runningBatchMd,
    batchMdResult,
    handleBatchMarkdown,
    extractFieldsInput,
    setExtractFieldsInput,
    extractRenderMode,
    setExtractRenderMode,
    runningExtract,
    extractResult,
    handleExtractNoCss,
    autoDetecting,
    autoDetectResult,
    previewing,
    previewResult,
    runningCustom,
    liveKeyword,
    setLiveKeyword,
    liveSector,
    setLiveSector,
    liveLanguage,
    setLiveLanguage,
    liveMaxPages,
    setLiveMaxPages,
    liveAutoAi,
    setLiveAutoAi,
    runningLive,
    isPlaygroundBusy,
    playgroundStageIdx,
    playgroundStages,
    playgroundNotice,
    setPlaygroundNotice,
    showRawJson,
    setShowRawJson,
    showProofDetails,
    setShowProofDetails,
    tableItemCount,
    activeJsonPayload,
    activeProof,
    apiSnippet,
    applyStarterRecipe,
    applyDetectedRecipe,
    handleAutoDetect,
    handleCustomPreview,
    handleCustomRun,
    handleScrapeMarkdown,
    handleMapSite,
    handleTriggerLiveScrape,
  } = props;

  const triggerFileDownload = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadExtractCsv = (res: NoCssExtractResponse) => {
    const escapeCell = (val: string | null | undefined) => {
      if (val === null || val === undefined) return "";
      const s = String(val);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = res.fields.map((f) => escapeCell(f)).join(",");
    const body = res.rows.map((row) => res.fields.map((f) => escapeCell(row[f])).join(","));
    triggerFileDownload("extracted-table.csv", [header, ...body].join("\n"), "text/csv;charset=utf-8");
  };

  const downloadBatchJsonl = (res: BatchMarkdownResponse) => {
    const lines = res.pages.map((p) => JSON.stringify(p));
    triggerFileDownload("ai-knowledge-pack.jsonl", lines.join("\n"), "application/x-ndjson;charset=utf-8");
  };

  const activeMarkdownDisplay =
    playgroundMode === "map" && batchMdResult
      ? {
          kind: "batch" as const,
          batch: batchMdResult,
        }
      : playgroundMode === "markdown" && markdownResult
        ? {
            kind: "single" as const,
            single: markdownResult,
          }
        : batchMdResult
          ? { kind: "batch" as const, batch: batchMdResult }
          : markdownResult
            ? { kind: "single" as const, single: markdownResult }
            : null;

  const visibleFilteredUrls = filteredSiteMapUrls.map((u) => u.url);
  const allVisibleSelected =
    visibleFilteredUrls.length > 0 && visibleFilteredUrls.every((u) => selectedMapUrls.includes(u));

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
                  { id: "extract", en: "No-CSS Table", zh: "人話拎表", icon: Table2 },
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
                      else if (m.id === "map" || m.id === "extract") setOutputTab("table");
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

          {/* MODE: NO-CSS TABLE EXTRACTOR */}
          {playgroundMode === "extract" && (
            <form onSubmit={handleExtractNoCss} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111113]">
                  {pick("Target Public URL", "目標公開網址")}
                </label>
                <Input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://books.toscrape.com/"
                  className="font-mono text-xs"
                  required
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#111113]">
                    {pick("Fields to Extract (comma-separated, 1–12)", "欲提取欄位（逗號分隔，1–12 欄）")}
                  </label>
                  <span className="text-[10px] text-[#86868B]">
                    {pick("Zero CSS selectors required", "無需撰寫任何 CSS 選擇器")}
                  </span>
                </div>
                <Input
                  value={extractFieldsInput}
                  onChange={(e) => setExtractFieldsInput(e.target.value)}
                  placeholder="title, price, rating, url"
                  className="font-mono text-xs"
                  required
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[
                    "title, price, rating, url",
                    "title, author, date, summary",
                    "name, price, stock, url",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExtractFieldsInput(preset)}
                      className="cursor-pointer rounded-full border border-black/[0.08] bg-[#F5F5F7] px-2.5 py-0.5 font-mono text-[10px] text-[#6E6E73] transition hover:border-black/20 hover:text-[#111113]"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#6E6E73]">
                    {pick("Fetch Engine", "抓取引擎")}
                  </label>
                  <select
                    value={extractRenderMode}
                    onChange={(e) => setExtractRenderMode(e.target.value as "http" | "js")}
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
                  "Detects repeating cards, rows, or HTML tables by semantic meaning; missing fields remain — cleanly.",
                  "依語意自動識別重複卡片、清單或表格並對齊欄位；缺失欄位如實顯示為 —，絕不杜撰。"
                )}
              </div>

              <button
                type="submit"
                disabled={runningExtract || !customUrl.trim() || !extractFieldsInput.trim()}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
              >
                {runningExtract ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Table2 className="h-4 w-4" />
                )}
                <span>{pick("Extract Structured Table (No CSS)", "人話智能拎表（免 CSS）")}</span>
              </button>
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
                    badge:
                      activeMarkdownDisplay?.kind === "batch"
                        ? `-${activeMarkdownDisplay.batch.token_savings_pct}%`
                        : activeMarkdownDisplay?.kind === "single"
                          ? `-${activeMarkdownDisplay.single.token_savings_pct}%`
                          : "0",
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
          {activeMarkdownDisplay?.kind === "single" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  -{activeMarkdownDisplay.single.token_savings_pct}% {pick("tokens", "Token")}
                </span>
                <span className="text-xs font-medium text-emerald-950 tabular-nums">
                  {activeMarkdownDisplay.single.estimated_raw_tokens.toLocaleString()} →{" "}
                  {activeMarkdownDisplay.single.estimated_md_tokens.toLocaleString()} {pick("est. tokens", "預估 Token")}
                </span>
              </div>
              <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                {formatBytes(activeMarkdownDisplay.single.raw_html_bytes)} →{" "}
                {formatBytes(activeMarkdownDisplay.single.markdown_bytes)}
              </span>
            </div>
          )}
          {activeMarkdownDisplay?.kind === "batch" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  -{activeMarkdownDisplay.batch.token_savings_pct}% {pick("pack savings", "知識包節省")}
                </span>
                <span className="text-xs font-medium text-emerald-950 tabular-nums">
                  {activeMarkdownDisplay.batch.total_raw_tokens.toLocaleString()} →{" "}
                  {activeMarkdownDisplay.batch.total_md_tokens.toLocaleString()} {pick("tokens", "Token")} ·{" "}
                  {activeMarkdownDisplay.batch.pages.length} {pick("pages", "頁")}
                </span>
              </div>
              {activeMarkdownDisplay.batch.failed_urls.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                  {activeMarkdownDisplay.batch.failed_urls.length} {pick("skipped", "跳過")}
                </span>
              )}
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
              {/* No-CSS Table Extractor Result */}
              {playgroundMode === "extract" && extractResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#111113]">
                        {pick("Extracted Table", "智能拎表結果")}
                      </span>
                      <span className="rounded-full border border-black/10 bg-[#F5F5F7] px-2 py-0.5 text-[11px] tabular-nums">
                        {extractResult.row_count} {pick("rows", "筆")}
                      </span>
                      <span className="font-mono text-[10px] text-[#6E6E73]">
                        SHA-256: {extractResult.content_hash.slice(0, 12)}…
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadExtractCsv(extractResult)}
                        disabled={extractResult.row_count === 0}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113] hover:bg-black/[0.08] disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" /> CSV
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerFileDownload(
                            "extracted-table.json",
                            JSON.stringify(extractResult.rows, null, 2),
                            "application/json;charset=utf-8"
                          )
                        }
                        disabled={extractResult.row_count === 0}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113] hover:bg-black/[0.08] disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" /> JSON
                      </button>
                    </div>
                  </div>

                  {extractResult.rows.length > 0 ? (
                    <div className="max-h-[420px] overflow-auto rounded-2xl border border-black/[0.07]">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                          <tr>
                            {extractResult.fields.map((field) => (
                              <th key={field} className="px-3 py-2 font-mono font-medium">
                                {field}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05]">
                          {extractResult.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#F5F5F7]/60">
                              {extractResult.fields.map((field) => {
                                const val = row[field];
                                const isLink = typeof val === "string" && /^https?:\/\//i.test(val);
                                return (
                                  <td
                                    key={field}
                                    className="max-w-[220px] truncate px-3 py-2 text-[#111113]"
                                  >
                                    {val === null || val === undefined || val === "" ? (
                                      <span className="text-[#A1A1AA]">—</span>
                                    ) : isLink ? (
                                      <a
                                        href={val}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="font-mono text-[11px] text-sky-700 hover:underline"
                                      >
                                        {val}
                                      </a>
                                    ) : (
                                      <span>{val}</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                      {pick(
                        "No repeating items matched those fields on this page.",
                        "此頁面未偵測到符合欄位的重複結構項目。"
                      )}
                    </div>
                  )}
                </div>
              )}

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
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={siteMapFilter}
                        onChange={(e) => setSiteMapFilter(e.target.value)}
                        placeholder={pick("Filter prefix / path…", "篩選路徑前綴…")}
                        className="h-8 max-w-[180px] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleBatchMarkdown()}
                        disabled={runningBatchMd || selectedMapUrls.length === 0}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-3 text-[11px] font-medium text-white transition hover:bg-black/85 disabled:opacity-40"
                      >
                        {runningBatchMd ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Layers className="h-3 w-3" />
                        )}
                        <span>
                          {pick(
                            `Batch Convert to AI Pack (${selectedMapUrls.length})`,
                            `批次轉為 AI 知識包 (${selectedMapUrls.length})`
                          )}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-auto rounded-2xl border border-black/[0.07]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                        <tr>
                          <th className="w-8 px-3 py-2">
                            <input
                              type="checkbox"
                              checked={allVisibleSelected}
                              onChange={(e) =>
                                handleSelectAllFilteredMapUrls(e.target.checked, visibleFilteredUrls)
                              }
                              aria-label={pick("Select visible URLs", "選取目前顯示網址")}
                              className="cursor-pointer rounded"
                            />
                          </th>
                          <th className="px-3 py-2 font-medium">{pick("Source", "來源")}</th>
                          <th className="px-3 py-2 font-medium">{pick("Path", "路徑")}</th>
                          <th className="px-3 py-2 text-right font-medium">{pick("Action", "操作")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.05]">
                        {filteredSiteMapUrls.map((item) => {
                          const checked = selectedMapUrls.includes(item.url);
                          return (
                            <tr key={item.url} className="hover:bg-[#F5F5F7]/60">
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleMapUrlSelection(item.url)}
                                  className="cursor-pointer rounded"
                                />
                              </td>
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
                              <td className="max-w-[230px] truncate px-3 py-2 font-mono text-[11px] text-[#111113]">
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
                          );
                        })}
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
              {!previewResult &&
                !autoDetectResult &&
                !(playgroundMode === "map" && siteMapResult) &&
                !(playgroundMode === "extract" && extractResult) && (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-12 text-center">
                  <Sparkles className="h-7 w-7 text-[#86868B]" />
                  <div className="mt-2.5 text-sm font-medium text-[#111113]">
                    {pick("Ready to inspect live output", "準備顯示即時擷取結果")}
                  </div>
                  <p className="mt-1 max-w-xs text-xs text-[#6E6E73]">
                    {pick(
                      "Pick a 1-click starter recipe on the left, extract a No-CSS table, convert to LLM Markdown, or map a site tree.",
                      "點選左側一鍵範例、使用人話拎表、將公開網頁轉為 LLM Markdown，或掃描同源站點地圖。"
                    )}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* OUTPUT TAB: MARKDOWN */}
          {!isPlaygroundBusy && outputTab === "markdown" && (
            <div className="mt-4 space-y-3">
              {activeMarkdownDisplay?.kind === "batch" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#111113]">
                      {pick("Merged AI Knowledge Pack", "合併 AI 知識包")} ({activeMarkdownDisplay.batch.pages.length}{" "}
                      {pick("pages", "頁")})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          triggerFileDownload(
                            "ai-knowledge-pack.md",
                            activeMarkdownDisplay.batch.merged_markdown,
                            "text/markdown;charset=utf-8"
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113] hover:bg-black/[0.08]"
                      >
                        <Download className="h-3 w-3" /> .md
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadBatchJsonl(activeMarkdownDisplay.batch)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-medium text-[#111113] hover:bg-black/[0.08]"
                      >
                        <Download className="h-3 w-3" /> .jsonl
                      </button>
                    </div>
                  </div>
                  <pre className="max-h-[440px] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-xs leading-relaxed text-[#F5F5F7]">
                    {activeMarkdownDisplay.batch.merged_markdown || pick("(Empty pack output)", "（空白輸出）")}
                  </pre>
                </>
              ) : activeMarkdownDisplay?.kind === "single" ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-[#111113]">
                      {activeMarkdownDisplay.single.title || activeMarkdownDisplay.single.url}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#6E6E73]">
                      {activeMarkdownDisplay.single.render_mode.toUpperCase()} · HTTP{" "}
                      {activeMarkdownDisplay.single.http_status}
                    </span>
                  </div>
                  <pre className="max-h-[440px] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-xs leading-relaxed text-[#F5F5F7]">
                    {activeMarkdownDisplay.single.markdown || pick("(Empty markdown output)", "（空白輸出）")}
                  </pre>
                </>
              ) : (
                <div className="rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-12 text-center text-xs text-[#6E6E73]">
                  {pick(
                    'Switch to "LLM Markdown" or select pages in "Site Map" to build a clean AI Knowledge Pack.',
                    "請切換左側至「LLM Markdown」或在「站點地圖」勾選頁面打包為 AI 知識包。"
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
  );
}
