import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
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
  Terminal,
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
  formatDisplayUrl,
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

  const isDevMode = playgroundMode === "css" || playgroundMode === "js" || playgroundMode === "live";
  const [showDevModes, setShowDevModes] = useState(false);
  const [showSimpleOptions, setShowSimpleOptions] = useState(false);
  const [showTechAccordion, setShowTechAccordion] = useState(false);

  const devSectionExpanded = showDevModes || isDevMode;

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

  const downloadPreviewCsv = (res: CorePreviewV6Response) => {
    const rows = res.sample_items.map((it) => (it.normalized || it.raw || {}) as Record<string, unknown>);
    if (rows.length === 0) return;
    const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    const escapeCell = (val: unknown) => {
      if (val === null || val === undefined) return "";
      const s = String(val);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = keys.map(escapeCell).join(",");
    const body = rows.map((row) => keys.map((k) => escapeCell(row[k])).join(","));
    triggerFileDownload("extracted-preview.csv", [header, ...body].join("\n"), "text/csv;charset=utf-8");
  };

  const downloadBatchJsonl = (res: BatchMarkdownResponse) => {
    const lines = res.pages.map((p) => JSON.stringify(p));
    triggerFileDownload("ai-knowledge-pack.jsonl", lines.join("\n"), "application/x-ndjson;charset=utf-8");
  };

  const activeMarkdownDisplay =
    playgroundMode === "map" && batchMdResult
      ? { kind: "batch" as const, batch: batchMdResult }
      : playgroundMode === "markdown" && markdownResult
        ? { kind: "single" as const, single: markdownResult }
        : batchMdResult
          ? { kind: "batch" as const, batch: batchMdResult }
          : markdownResult
            ? { kind: "single" as const, single: markdownResult }
            : null;

  const visibleFilteredUrls = filteredSiteMapUrls.map((u) => u.url);
  const allVisibleSelected =
    visibleFilteredUrls.length > 0 && visibleFilteredUrls.every((u) => selectedMapUrls.includes(u));

  const resolvedOutputTab: "table" | "markdown" = outputTab === "markdown" ? "markdown" : "table";

  const renderProxyRouteSelect = (includeHealth = false) => (
    <select
      value={customProxyMode}
      onChange={(e) => setCustomProxyMode(e.target.value)}
      className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#111113]"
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

  const renderClickableUrl = (rawUrl: string, keyId: string) => {
    const { host, path } = formatDisplayUrl(rawUrl);
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <a
          href={rawUrl}
          target="_blank"
          rel="noreferrer"
          title={rawUrl}
          className="group inline-flex min-w-0 items-center gap-1 text-xs text-sky-700 hover:text-sky-900 hover:underline"
        >
          <span className="truncate font-medium">
            {host}
            <span className="font-normal text-[#6E6E73] group-hover:text-sky-800">{path}</span>
          </span>
          <ExternalLink className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
        </a>
        <button
          type="button"
          onClick={() => void copyText(keyId, rawUrl, "Copied URL", "已複製網址")}
          title={pick("Copy URL", "複製網址")}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#111113]"
        >
          {copiedKey === keyId ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
        </button>
      </div>
    );
  };

  const taskCards = [
    {
      id: "extract" as const,
      icon: Table2,
      title: pick("Extract a Table", "智能提取表格"),
      desc: pick(
        "Enter any URL and list the columns you want — no selectors needed.",
        "輸入任意網址並列出所需欄位，無需撰寫選擇器。"
      ),
    },
    {
      id: "markdown" as const,
      icon: FileText,
      title: pick("Read Page for AI", "讀取頁面供 AI 使用"),
      desc: pick(
        "Convert any article or docs page into clean Markdown.",
        "將任何文章或文件頁面轉換為乾淨的 Markdown。"
      ),
    },
    {
      id: "map" as const,
      icon: MapIcon,
      title: pick("Scan Whole Site", "掃描全站頁面"),
      desc: pick(
        "Discover pages across a website and export a Markdown pack.",
        "探索網站同源頁面並打包匯出 Markdown 知識包。"
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* 3 Airy Task Cards (Single-Select) */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {taskCards.map((card) => {
          const Icon = card.icon;
          const active = playgroundMode === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setPlaygroundMode(card.id);
                setOutputTab(card.id === "markdown" ? "markdown" : "table");
              }}
              className={`group flex cursor-pointer items-start gap-3.5 rounded-[24px] border p-4 text-left transition-all duration-150 active:scale-[0.99] ${
                active
                  ? "border-[#111113] bg-white shadow-[0_10px_28px_-14px_rgba(17,17,19,0.22)]"
                  : "border-black/[0.06] bg-white/80 hover:border-black/20 hover:bg-white"
              }`}
            >
              <span
                className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-colors ${
                  active
                    ? "bg-[#111113] text-white"
                    : "bg-[#F5F5F7] text-[#111113] group-hover:bg-black/[0.08]"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#111113]">{card.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">{card.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT PANEL: Clean Task Inputs + Primary CTA Above the Fold */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
            {/* Example Chips (only populate URL + columns, never switch away from extract/markdown/map) */}
            {playgroundMode !== "live" && (
              <div className="mb-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#6E6E73]">
                    {pick("Try an example site", "試用公開範例網站")}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                    <ShieldCheck className="h-3 w-3" />
                    {pick("Safe public fetch", "合規公開抓取")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DOMAIN_STARTER_RECIPES.map((recipe) => {
                    const isSelectedUrl = customUrl.trim() === recipe.url;
                    return (
                      <button
                        key={recipe.id}
                        type="button"
                        onClick={() => applyStarterRecipe(recipe)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition active:scale-[0.98] ${
                          isSelectedUrl
                            ? "border-[#111113] bg-[#111113] text-white"
                            : "border-black/[0.08] bg-[#F5F5F7]/80 text-[#111113] hover:border-black/20 hover:bg-white"
                        }`}
                      >
                        <span>{pick(recipe.titleEn, recipe.titleZh)}</span>
                        {recipe.badge === "JS" && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                              isSelectedUrl ? "bg-white/20 text-white" : "bg-black/[0.06] text-[#6E6E73]"
                            }`}
                          >
                            JS
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TASK 1: EXTRACT A TABLE (Default Zero-Code Experience) */}
            {playgroundMode === "extract" && (
              <form onSubmit={handleExtractNoCss} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                    {pick("Website URL", "目標公開網址")}
                  </label>
                  <Input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://books.toscrape.com/"
                    className="h-10 rounded-xl font-mono text-xs"
                    required
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#111113]">
                      {pick("Columns to Extract", "欲提取的表格欄位")}
                    </label>
                    <span className="text-[11px] text-[#86868B]">
                      {pick("Comma-separated", "以逗號分隔")}
                    </span>
                  </div>
                  <Input
                    value={extractFieldsInput}
                    onChange={(e) => setExtractFieldsInput(e.target.value)}
                    placeholder="title, price, rating, url"
                    className="h-10 rounded-xl font-mono text-xs"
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
                        className="cursor-pointer rounded-full border border-black/[0.07] bg-[#F5F5F7] px-2.5 py-0.5 font-mono text-[10px] text-[#6E6E73] transition hover:border-black/20 hover:text-[#111113]"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Collapsed Options Drawer so Primary CTA stays cleanly Above the Fold */}
                <div className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setShowSimpleOptions((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-[#111113]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[#6E6E73]" />
                      {pick("Options · Browser & Proxy", "進階選項 · 渲染引擎與代理")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73]">
                      {showSimpleOptions ? pick("Hide", "收合") : pick("Default (HTTP)", "預設 (HTTP)")}
                      {showSimpleOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </span>
                  </button>
                  {showSimpleOptions && (
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#6E6E73]">
                          {pick("Fetch Engine", "抓取引擎")}
                        </label>
                        <select
                          value={extractRenderMode}
                          onChange={(e) => setExtractRenderMode(e.target.value as "http" | "js")}
                          className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#111113]"
                        >
                          <option value="http">{pick("HTTP Fast", "HTTP 高速模式")}</option>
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
                  )}
                </div>

                <button
                  type="submit"
                  disabled={runningExtract || !customUrl.trim() || !extractFieldsInput.trim()}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-6 text-sm font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                >
                  {runningExtract ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Table2 className="h-4 w-4" />
                  )}
                  <span>{pick("Extract Data", "擷取數據")}</span>
                </button>
              </form>
            )}

            {/* TASK 2: READ PAGE FOR AI */}
            {playgroundMode === "markdown" && (
              <form onSubmit={handleScrapeMarkdown} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                    {pick("Article or Docs URL", "文章或文件公開網址")}
                  </label>
                  <Input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://books.toscrape.com/"
                    className="h-10 rounded-xl font-mono text-xs"
                    required
                  />
                </div>

                <div className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setShowSimpleOptions((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-[#111113]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[#6E6E73]" />
                      {pick("Options · Browser & Proxy", "進階選項 · 渲染引擎與代理")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73]">
                      {showSimpleOptions ? pick("Hide", "收合") : pick("Default (HTTP)", "預設 (HTTP)")}
                      {showSimpleOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </span>
                  </button>
                  {showSimpleOptions && (
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#6E6E73]">
                          {pick("Fetch Engine", "抓取引擎")}
                        </label>
                        <select
                          value={mdRenderMode}
                          onChange={(e) => setMdRenderMode(e.target.value as "http" | "js")}
                          className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-3 text-xs text-[#111113]"
                        >
                          <option value="http">{pick("HTTP Fast", "HTTP 高速模式")}</option>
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
                  )}
                </div>

                <button
                  type="submit"
                  disabled={runningMarkdown || !customUrl.trim()}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-6 text-sm font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                >
                  {runningMarkdown ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                  <span>{pick("Read Page as Markdown", "讀取並轉為 Markdown")}</span>
                </button>
              </form>
            )}

            {/* TASK 3: SCAN WHOLE SITE */}
            {playgroundMode === "map" && (
              <form onSubmit={handleMapSite} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                    {pick("Website Start URL", "網站起始網址")}
                  </label>
                  <Input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://books.toscrape.com/"
                    className="h-10 rounded-xl font-mono text-xs"
                    required
                  />
                </div>

                <div className="rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setShowSimpleOptions((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-[#111113]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[#6E6E73]" />
                      {pick("Options · Page Limit & Proxy", "進階選項 · 頁面數量與代理")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73]">
                      {showSimpleOptions ? pick("Hide", "收合") : `${mapMaxUrls} URLs`}
                      {showSimpleOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </span>
                  </button>
                  {showSimpleOptions && (
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  )}
                </div>

                <button
                  type="submit"
                  disabled={runningSiteMap || !customUrl.trim()}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-6 text-sm font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                >
                  {runningSiteMap ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MapIcon className="h-4 w-4" />
                  )}
                  <span>{pick("Scan Whole Site", "掃描全站頁面")}</span>
                </button>
              </form>
            )}

            {/* COLLAPSED ADVANCED DEVELOPER MODES (CSS Selectors, JS Browser, Keyword Search) */}
            <div className="mt-5 border-t border-black/[0.06] pt-4">
              <button
                type="button"
                onClick={() => {
                  if (devSectionExpanded && isDevMode) {
                    setPlaygroundMode("extract");
                    setShowDevModes(false);
                  } else {
                    setShowDevModes((v) => !v);
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-[#6E6E73] transition hover:text-[#111113]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5" />
                  {pick("Advanced Developer Modes", "進階開發者模式")}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px]">
                  {devSectionExpanded ? pick("Hide", "收合") : pick("CSS · JS · Search", "CSS · JS · 關鍵字")}
                  {devSectionExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
              </button>

              {devSectionExpanded && (
                <div className="mt-3.5 space-y-4">
                  <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-black/[0.07] bg-[#F5F5F7] p-1">
                    {(
                      [
                        { id: "css", en: "CSS Selectors", zh: "CSS 選擇器", icon: Wand2 },
                        { id: "js", en: "JS Browser", zh: "JS 瀏覽器", icon: Globe },
                        { id: "live", en: "Keyword Search", zh: "關鍵字探索", icon: Search },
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
                            setOutputTab("table");
                          }}
                          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition ${
                            active
                              ? "bg-[#111113] text-white shadow-xs"
                              : "text-[#6E6E73] hover:text-[#111113]"
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0" />
                          <span className="truncate">{pick(m.en, m.zh)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* MODE: CSS SELECTORS or JS BROWSER */}
                  {(playgroundMode === "css" || playgroundMode === "js") && (
                    <form onSubmit={handleCustomRun} className="space-y-3.5">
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
                            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-medium text-[#111113] transition hover:bg-black/[0.06] disabled:opacity-50"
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
                            label: pick("Extra Fields (k=sel)", "自訂欄位 (鍵=選擇器)"),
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
                          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-4 text-xs font-medium text-[#111113] transition hover:bg-[#F5F5F7] disabled:opacity-50"
                        >
                          {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                          <span>{pick("Preview", "預覽")}</span>
                        </button>

                        <button
                          type="submit"
                          disabled={runningCustom || !customUrl.trim() || !customItemSelector.trim()}
                          className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 disabled:opacity-50"
                        >
                          {runningCustom ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {playgroundMode === "js"
                              ? pick("Run JS Browser Crawl", "執行 JS 瀏覽器採集")
                              : pick("Run & Save Job", "執行並儲存任務")}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* MODE: KEYWORD SEARCH */}
                  {playgroundMode === "live" && (
                    <form onSubmit={handleTriggerLiveScrape} className="space-y-3.5">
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
                            className="h-9 w-full rounded-xl border border-[#E4E4E7] bg-white px-2.5 text-xs"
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
                        className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111113] px-5 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 disabled:opacity-50"
                      >
                        {runningLive ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                        <span>{pick("Run Keyword Discovery", "執行即時關鍵字採集")}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Crisp 2-View Output (Table / Markdown) + Prominent 1-Click Exports + Collapsed Technical Proof */}
        <div className="min-w-0 lg:sticky lg:top-6 lg:col-span-7">
          <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
            {/* Output Switcher (Table / Markdown) + 1-Click Downloads */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-4">
              <div className="inline-flex rounded-full border border-black/[0.07] bg-[#F5F5F7] p-1">
                {(
                  [
                    {
                      id: "table" as const,
                      en: "Table",
                      zh: "表格",
                      icon: Table2,
                      badge: tableItemCount > 0 ? String(tableItemCount) : undefined,
                    },
                    {
                      id: "markdown" as const,
                      en: "Markdown",
                      zh: "Markdown",
                      icon: FileText,
                      badge:
                        activeMarkdownDisplay?.kind === "batch"
                          ? `-${activeMarkdownDisplay.batch.token_savings_pct}%`
                          : activeMarkdownDisplay?.kind === "single"
                            ? `-${activeMarkdownDisplay.single.token_savings_pct}%`
                            : undefined,
                    },
                  ] as const
                ).map((ot) => {
                  const Icon = ot.icon;
                  const active = resolvedOutputTab === ot.id;
                  return (
                    <button
                      key={ot.id}
                      type="button"
                      onClick={() => setOutputTab(ot.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                        active
                          ? "bg-white text-[#111113] shadow-sm"
                          : "text-[#6E6E73] hover:text-[#111113]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{pick(ot.en, ot.zh)}</span>
                      {ot.badge !== undefined && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                            active
                              ? "bg-[#111113] text-white"
                              : "bg-black/[0.06] text-[#6E6E73]"
                          }`}
                        >
                          {ot.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Prominent 1-Click Downloads (CSV / MD / JSONL / JSON) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {extractResult && extractResult.row_count > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadExtractCsv(extractResult)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{pick("Download CSV", "下載 CSV")}</span>
                  </button>
                )}
                {!extractResult && previewResult && previewResult.sample_items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadPreviewCsv(previewResult)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{pick("Download CSV", "下載 CSV")}</span>
                  </button>
                )}
                {activeMarkdownDisplay?.kind === "single" && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          "md",
                          activeMarkdownDisplay.single.markdown,
                          "Copied Markdown",
                          "已複製 Markdown"
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                    >
                      {copiedKey === "md" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{pick("Copy MD", "複製 MD")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          "page-content.md",
                          activeMarkdownDisplay.single.markdown,
                          "text/markdown;charset=utf-8"
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{pick("Download MD", "下載 MD")}</span>
                    </button>
                  </>
                )}
                {activeMarkdownDisplay?.kind === "batch" && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          "ai-knowledge-pack.md",
                          activeMarkdownDisplay.batch.merged_markdown,
                          "text/markdown;charset=utf-8"
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{pick("Download MD", "下載 MD")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBatchJsonl(activeMarkdownDisplay.batch)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-black/[0.08]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{pick("Download JSONL", "下載 JSONL")}</span>
                    </button>
                  </>
                )}
                {activeJsonPayload && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        "collection-result.json",
                        JSON.stringify(activeJsonPayload, null, 2),
                        "application/json;charset=utf-8"
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-medium text-[#111113] transition hover:bg-[#F5F5F7]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>JSON</span>
                  </button>
                )}
              </div>
            </div>

            {/* Graceful Degradation Callout */}
            {playgroundNotice && !isPlaygroundBusy && (
              <div
                className={`mt-4 rounded-2xl border p-3.5 text-xs ${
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
                          ? pick("Stopped cleanly at Login Wall", "已於登入牆安全停止")
                          : playgroundNotice.kind === "captcha_blocked"
                            ? pick("Stopped cleanly at CAPTCHA Gate", "已於驗證閘安全停止")
                            : pick("Target request failed", "目標抓取失敗")}
                      </div>
                      <p className="text-[11px] leading-relaxed opacity-90">{playgroundNotice.message}</p>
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
                    className="cursor-pointer rounded-full p-1 opacity-60 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Staged Progress + Ceramic Shimmer Skeleton */}
            {isPlaygroundBusy && (
              <div className="mt-4 space-y-4">
                <div className="space-y-2.5 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/80 p-4">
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

            {/* VIEW 1: TABLE */}
            {!isPlaygroundBusy && resolvedOutputTab === "table" && (
              <div className="mt-4 space-y-4">
                {/* No-CSS Table Extractor Result */}
                {playgroundMode === "extract" && extractResult && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#111113]">
                          {pick("Extracted Rows", "提取結果")}
                        </span>
                        <span className="rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium tabular-nums">
                          {extractResult.row_count} {pick("rows", "筆")}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#86868B]">
                        {formatDisplayUrl(extractResult.url).display}
                      </span>
                    </div>

                    {extractResult.rows.length > 0 ? (
                      <div className="max-h-[440px] overflow-auto rounded-2xl border border-black/[0.07]">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                            <tr>
                              {extractResult.fields.map((field) => (
                                <th key={field} className="whitespace-nowrap px-4 py-2.5 font-medium">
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
                                      className="max-w-[260px] px-4 py-2.5 align-middle text-[#111113]"
                                    >
                                      {val === null || val === undefined || val === "" ? (
                                        <span className="text-[#A1A1AA]">—</span>
                                      ) : isLink ? (
                                        renderClickableUrl(val, `row-${rIdx}-${field}`)
                                      ) : (
                                        <span className="block break-words">{val}</span>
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
                      <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73]">
                        {pick(
                          "No repeating items matched those columns on this page.",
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
                        <span className="rounded-full border border-black/10 bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] tabular-nums">
                          {siteMapResult.total_urls} URLs
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${
                            siteMapResult.sitemap_found
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-black/10 bg-[#F5F5F7] text-[#6E6E73]"
                          }`}
                        >
                          {siteMapResult.sitemap_found ? "sitemap.xml ✓" : pick("links only", "頁面連結")}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          value={siteMapFilter}
                          onChange={(e) => setSiteMapFilter(e.target.value)}
                          placeholder={pick("Filter path…", "篩選路徑…")}
                          className="h-8 max-w-[170px] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleBatchMarkdown()}
                          disabled={runningBatchMd || selectedMapUrls.length === 0}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-3.5 text-[11px] font-medium text-white transition hover:bg-black/85 disabled:opacity-40"
                        >
                          {runningBatchMd ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Layers className="h-3 w-3" />
                          )}
                          <span>
                            {pick(
                              `Export Markdown Pack (${selectedMapUrls.length})`,
                              `匯出 Markdown 知識包 (${selectedMapUrls.length})`
                            )}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="max-h-[440px] overflow-auto rounded-2xl border border-black/[0.07]">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                          <tr>
                            <th className="w-8 px-3 py-2.5">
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
                            <th className="px-3 py-2.5 font-medium">{pick("Source", "來源")}</th>
                            <th className="px-3 py-2.5 font-medium">{pick("Page URL", "頁面網址")}</th>
                            <th className="px-3 py-2.5 text-right font-medium">{pick("Action", "操作")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05]">
                          {filteredSiteMapUrls.map((item, idx) => {
                            const checked = selectedMapUrls.includes(item.url);
                            return (
                              <tr key={item.url} className="hover:bg-[#F5F5F7]/60">
                                <td className="px-3 py-2.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleMapUrlSelection(item.url)}
                                    className="cursor-pointer rounded"
                                  />
                                </td>
                                <td className="px-3 py-2.5">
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
                                <td className="max-w-[260px] px-3 py-2.5">
                                  {renderClickableUrl(item.url, `map-${idx}`)}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCustomUrl(item.url);
                                      setPlaygroundMode("markdown");
                                      setOutputTab("markdown");
                                      toast.info(pick("Loaded URL into Read Page for AI", "已載入至讀取頁面模式"), item.path);
                                    }}
                                    className="cursor-pointer rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#111113] hover:bg-[#111113] hover:text-white"
                                  >
                                    {pick("Read", "讀取")}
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
                        {pick("flagged", "已標記")}
                      </span>
                    </div>
                    <div className="max-h-[380px] overflow-auto rounded-2xl border border-black/[0.07]">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#F5F5F7] text-[11px] text-[#6E6E73]">
                          <tr>
                            <th className="px-4 py-2.5 font-medium">{pick("Title / Primary", "標題")}</th>
                            <th className="px-4 py-2.5 font-medium">{pick("Fields", "欄位詳情")}</th>
                            <th className="px-4 py-2.5 text-right font-medium">{pick("Status", "狀態")}</th>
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
                                <td className="max-w-[220px] truncate px-4 py-2.5 font-medium text-[#111113]">
                                  {String(row.title || "—")}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-[11px] text-[#6E6E73]">
                                  {extras.length > 0
                                    ? extras.map(([k, v]) => `${k}: ${String(v)}`).join(" · ")
                                    : "—"}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                      it.valid
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-rose-50 text-rose-700"
                                    }`}
                                  >
                                    {it.valid ? pick("verified", "已驗證") : pick("flagged", "已標記")}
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

                {/* Calm Empty State */}
                {!previewResult &&
                  !autoDetectResult &&
                  !(playgroundMode === "map" && siteMapResult) &&
                  !(playgroundMode === "extract" && extractResult) && (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-16 text-center">
                      <Sparkles className="h-7 w-7 text-[#86868B]" />
                      <div className="mt-3 text-sm font-medium text-[#111113]">
                        {pick("Ready when you are", "隨時準備就緒")}
                      </div>
                      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#6E6E73]">
                        {pick(
                          "Enter a URL and click Extract Data on the left — or pick an example site to preview a clean table.",
                          "在左側輸入網址並點擊「擷取數據」，或選擇公開範例網站立即預覽結構化表格。"
                        )}
                      </p>
                    </div>
                  )}
              </div>
            )}

            {/* VIEW 2: MARKDOWN */}
            {!isPlaygroundBusy && resolvedOutputTab === "markdown" && (
              <div className="mt-4 space-y-3.5">
                {activeMarkdownDisplay?.kind === "batch" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                          -{activeMarkdownDisplay.batch.token_savings_pct}% {pick("tokens", "Token")}
                        </span>
                        <span className="text-xs font-medium text-emerald-950 tabular-nums">
                          {activeMarkdownDisplay.batch.pages.length} {pick("pages packed", "頁已打包")} ·{" "}
                          {activeMarkdownDisplay.batch.total_md_tokens.toLocaleString()} {pick("tokens", "Token")}
                        </span>
                      </div>
                      {activeMarkdownDisplay.batch.failed_urls.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-medium text-amber-900">
                          {activeMarkdownDisplay.batch.failed_urls.length} {pick("skipped", "跳過")}
                        </span>
                      )}
                    </div>
                    <pre className="max-h-[440px] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-xs leading-relaxed text-[#F5F5F7]">
                      {activeMarkdownDisplay.batch.merged_markdown || pick("(Empty output)", "（空白輸出）")}
                    </pre>
                  </>
                ) : activeMarkdownDisplay?.kind === "single" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                          -{activeMarkdownDisplay.single.token_savings_pct}% {pick("tokens", "Token")}
                        </span>
                        <span className="text-xs font-medium text-emerald-950 tabular-nums">
                          {activeMarkdownDisplay.single.estimated_raw_tokens.toLocaleString()} →{" "}
                          {activeMarkdownDisplay.single.estimated_md_tokens.toLocaleString()} {pick("tokens", "Token")}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                        {formatBytes(activeMarkdownDisplay.single.raw_html_bytes)} →{" "}
                        {formatBytes(activeMarkdownDisplay.single.markdown_bytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-[#111113]">
                        {activeMarkdownDisplay.single.title || formatDisplayUrl(activeMarkdownDisplay.single.url).display}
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
                  <div className="rounded-2xl border border-dashed border-black/[0.1] bg-[#F5F5F7]/50 px-6 py-16 text-center text-xs text-[#6E6E73]">
                    {pick(
                      'Choose "Read Page for AI" or select pages in "Scan Whole Site" to generate clean Markdown.',
                      "請選擇「讀取頁面供 AI 使用」，或在「掃描全站頁面」中勾選頁面以產生乾淨的 Markdown。"
                    )}
                  </div>
                )}
              </div>
            )}

            {/* COLLAPSED BOTTOM ACCORDION: Technical Proof & API Code */}
            <div className="mt-5 border-t border-black/[0.06] pt-4">
              <button
                type="button"
                onClick={() => setShowTechAccordion((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between rounded-2xl bg-[#F5F5F7]/75 px-4 py-2.5 text-xs font-medium text-[#111113] transition hover:bg-[#F5F5F7]"
              >
                <span className="inline-flex items-center gap-2">
                  <Code2 className="h-3.5 w-3.5 text-[#6E6E73]" />
                  <span>{pick("Technical Proof & API Code", "技術存證與 API 程式碼")}</span>
                  {activeProof?.hash && (
                    <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] text-emerald-700 sm:inline-flex">
                      SHA-256: {activeProof.hash.slice(0, 10)}…
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73]">
                  {showTechAccordion ? pick("Hide", "收合") : pick("Show", "展開")}
                  {showTechAccordion ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
              </button>

              {showTechAccordion && (
                <div className="mt-3.5 space-y-4 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/50 p-4">
                  {/* Provenance / SHA-256 Digest */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113]">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        {pick("SHA-256 Capture Proof", "SHA-256 採集存證")}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowProofDetails((v) => !v)}
                        className="cursor-pointer rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#111113]"
                      >
                        {showProofDetails ? pick("Compact", "精簡") : pick("Full Digest", "完整雜湊")}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      <div className="rounded-xl bg-white p-2.5">
                        <div className="text-[10px] text-[#86868B]">{pick("Target URL", "目標網址")}</div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#111113]">
                          {activeProof?.url || customUrl || "—"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white p-2.5">
                        <div className="text-[10px] text-[#86868B]">{pick("Render / HTTP Status", "模式 / HTTP 狀態")}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#111113]">
                          {activeProof ? `${activeProof.renderMode.toUpperCase()} · HTTP ${activeProof.status}` : "—"}
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl bg-white p-2.5 text-xs">
                      <div className="text-[10px] text-[#86868B]">SHA-256 Digest</div>
                      <div className="mt-0.5 break-all font-mono text-[11px] text-[#111113]">
                        {activeProof?.hash
                          ? showProofDetails
                            ? activeProof.hash
                            : `${activeProof.hash.slice(0, 28)}…`
                          : "—"}
                      </div>
                    </div>
                  </div>

                  {/* Developer API Snippet (cURL / Python) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111113]">
                        {pick("API Request Snippet", "API 呼叫範例")}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex rounded-full border border-black/[0.08] bg-white p-0.5 text-[11px]">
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
                        <button
                          type="button"
                          onClick={() =>
                            void copyText("api", apiSnippet, "Copied API snippet", "已複製 API 程式碼")
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          {copiedKey === "api" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          <span>{pick("Copy", "複製")}</span>
                        </button>
                      </div>
                    </div>
                    <pre className="max-h-[220px] overflow-auto rounded-2xl bg-[#111113] p-3.5 font-mono text-[11px] leading-relaxed text-[#E5E5EA]">
                      {apiSnippet}
                    </pre>
                  </div>

                  {/* Raw JSON */}
                  {activeJsonPayload && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#111113]">
                          {pick("Raw JSON Response", "原始 JSON 回應")}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowRawJson((v) => !v)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111113]"
                          >
                            {showRawJson ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            <span>{showRawJson ? pick("Hide JSON", "收合 JSON") : pick("Inspect JSON", "檢視 JSON")}</span>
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
                      {showRawJson && (
                        <pre className="max-h-[300px] overflow-auto rounded-2xl border border-black/[0.08] bg-[#111113] p-4 font-mono text-[11px] leading-relaxed text-emerald-300">
                          {JSON.stringify(activeJsonPayload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
