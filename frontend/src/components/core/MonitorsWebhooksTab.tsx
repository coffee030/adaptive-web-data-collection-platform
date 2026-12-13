import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  GitCompareArrows,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Wand2,
} from "lucide-react";
import type { ProxyItem, ScheduledJobItem, SourceItem } from "../../lib/api";
import type { JobDiffResponse, WebhookEndpointItem } from "../../lib/coreV6Api";
import type { CoreApiKeyCreateResponse, CoreApiKeyItem } from "../../lib/coreV8Api";
import { useI18n } from "../../lib/i18n";
import { Button, Input } from "../ui";
import { formatRelativeTime } from "./coreHelpers";

export interface MonitorsWebhooksTabProps {
  schedules: ScheduledJobItem[];
  webhooks: WebhookEndpointItem[];
  sources: SourceItem[];
  proxies: ProxyItem[];

  schedName: string;
  setSchedName: (val: string) => void;
  schedSourceId: string;
  setSchedSourceId: (val: string) => void;
  schedKeyword: string;
  setSchedKeyword: (val: string) => void;
  schedInterval: string;
  setSchedInterval: (val: string) => void;
  schedProxyMode: string;
  setSchedProxyMode: (val: string) => void;
  isLiveSchedSource: boolean;
  creatingSched: boolean;
  busySchedId: string | null;
  handleCreateSchedule: (e: FormEvent) => Promise<void>;
  handleRunScheduleNow: (s: ScheduledJobItem) => Promise<void>;
  handleToggleSchedule: (s: ScheduledJobItem) => Promise<void>;
  handleDeleteSchedule: (s: ScheduledJobItem) => Promise<void>;
  jumpToJobInspector: (jobId: string) => void;

  whName: string;
  setWhName: (val: string) => void;
  whUrl: string;
  setWhUrl: (val: string) => void;
  whSourceId: string;
  setWhSourceId: (val: string) => void;
  whEvents: string[];
  toggleWhEvent: (evt: string) => void;
  creatingWh: boolean;
  busyWhId: string | null;
  handleCreateWebhook: (e: FormEvent) => Promise<void>;
  handleTestWebhook: (hook: WebhookEndpointItem) => Promise<void>;
  handleDeleteWebhook: (hook: WebhookEndpointItem) => Promise<void>;

  showSourcesPanel: boolean;
  setShowSourcesPanel: Dispatch<SetStateAction<boolean>>;
  editingSourceId: string | null;
  setEditingSourceId: (val: string | null) => void;
  editReqPerMin: string;
  setEditReqPerMin: (val: string) => void;
  editDomainPrompt: string;
  setEditDomainPrompt: (val: string) => void;
  savingSource: boolean;
  handleSaveSourceSettings: (sourceId: string) => Promise<void>;

  apiKeys: CoreApiKeyItem[];
  newApiKeyName: string;
  setNewApiKeyName: (val: string) => void;
  creatingApiKey: boolean;
  createdRawApiKey: CoreApiKeyCreateResponse | null;
  setCreatedRawApiKey: (val: CoreApiKeyCreateResponse | null) => void;
  busyApiKeyId: string | null;
  handleCreateApiKey: (e: FormEvent) => Promise<void>;
  handleRevokeApiKey: (keyId: string, name: string) => Promise<void>;

  monitorPreviewDiff: JobDiffResponse | null;
  loadingMonitorDiffId: string | null;
  handleLoadMonitorDiff: (jobId: string) => Promise<void>;
  handleCreateMonitorWizard: (payload: {
    name: string;
    sourceId: string;
    intervalMinutes: number;
    keyword?: string;
    proxyMode: string;
    webhookUrl?: string;
    webhookEvents: string[];
  }) => Promise<void>;

  copiedKey: string | null;
  copyText: (key: string, text: string, labelEn: string, labelZh: string) => Promise<void>;
}

export function MonitorsWebhooksTab(props: MonitorsWebhooksTabProps) {
  const { pick } = useI18n();

  const {
    schedules,
    webhooks,
    sources,
    proxies,
    schedName,
    setSchedName,
    schedSourceId,
    setSchedSourceId,
    schedKeyword,
    setSchedKeyword,
    schedInterval,
    setSchedInterval,
    schedProxyMode,
    setSchedProxyMode,
    isLiveSchedSource,
    creatingSched,
    busySchedId,
    handleCreateSchedule,
    handleRunScheduleNow,
    handleToggleSchedule,
    handleDeleteSchedule,
    jumpToJobInspector,
    whName,
    setWhName,
    whUrl,
    setWhUrl,
    whSourceId,
    setWhSourceId,
    whEvents,
    toggleWhEvent,
    creatingWh,
    busyWhId,
    handleCreateWebhook,
    handleTestWebhook,
    handleDeleteWebhook,
    showSourcesPanel,
    setShowSourcesPanel,
    editingSourceId,
    setEditingSourceId,
    editReqPerMin,
    setEditReqPerMin,
    editDomainPrompt,
    setEditDomainPrompt,
    savingSource,
    handleSaveSourceSettings,
    apiKeys,
    newApiKeyName,
    setNewApiKeyName,
    creatingApiKey,
    createdRawApiKey,
    setCreatedRawApiKey,
    busyApiKeyId,
    handleCreateApiKey,
    handleRevokeApiKey,
    monitorPreviewDiff,
    loadingMonitorDiffId,
    handleLoadMonitorDiff,
    handleCreateMonitorWizard,
    copiedKey,
    copyText,
  } = props;

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizName, setWizName] = useState("Price & Stock Watch");
  const [wizWebhookUrl, setWizWebhookUrl] = useState("");
  const [wizEvents, setWizEvents] = useState<string[]>(["job.diff.changed"]);
  const [keySnippetLang, setKeySnippetLang] = useState<"curl" | "python" | "js">("curl");

  const selectedSourceObj = sources.find((s) => s.id === schedSourceId);
  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8000";
  const displayKeyForSnippet = createdRawApiKey?.raw_key || "<YOUR_SK_CORE_KEY>";
  const apiKeySnippet =
    keySnippetLang === "curl"
      ? `curl -X POST "${origin}/api/core/scrape/extract" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: ${displayKeyForSnippet}" \\\n  -d '{"url":"https://books.toscrape.com/","fields":["title","price","rating","url"]}'`
      : keySnippetLang === "python"
        ? `import httpx\n\nres = httpx.post(\n    "${origin}/api/core/scrape/extract",\n    headers={"X-API-Key": "${displayKeyForSnippet}"},\n    json={"url": "https://books.toscrape.com/", "fields": ["title", "price", "rating", "url"]},\n)\nprint(res.json()["rows"])`
        : `const res = await fetch("${origin}/api/core/scrape/extract", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    "X-API-Key": "${displayKeyForSnippet}",\n  },\n  body: JSON.stringify({ url: "https://books.toscrape.com/", fields: ["title", "price", "rating", "url"] }),\n});\nconsole.log(await res.json());`;

  return (
    <div className="space-y-5">
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* LEFT: Recurring Crawl Schedules + 3-Step Monitor Wizard */}
      <div className="min-w-0 space-y-4 lg:col-span-6">
        <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#111113]" />
              <h2 className="text-sm font-semibold text-[#111113]">
                {pick("Recurring Crawl Monitors", "定時採集排程監控")}
              </h2>
              <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums">
                {schedules.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setWizardOpen((v) => !v);
                setWizardStep(1);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                wizardOpen
                  ? "border-[#111113] bg-[#111113] text-white"
                  : "border-black/10 bg-[#F5F5F7] text-[#111113] hover:bg-black/[0.08]"
              }`}
            >
              <Wand2 className="h-3 w-3" />
              <span>{wizardOpen ? pick("Quick Form", "快速表單") : pick("3-Step Monitor Wizard", "三步驟監控精靈")}</span>
            </button>
          </div>

          {wizardOpen ? (
            <div className="mt-4 space-y-3.5 rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 p-4">
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    { step: 1 as const, label: pick("① URL / Source", "① 目標網址") },
                    { step: 2 as const, label: pick("② Frequency & Rule", "② 頻率與異動條件") },
                    { step: 3 as const, label: pick("③ Webhook URL", "③ Webhook 通知") },
                  ]
                ).map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setWizardStep(item.step)}
                    className={`cursor-pointer rounded-xl px-2.5 py-1.5 text-center font-medium transition ${
                      wizardStep === item.step
                        ? "bg-[#111113] text-white shadow-xs"
                        : wizardStep > item.step
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-white text-[#6E6E73]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {wizardStep === 1 && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Monitor Name", "監控名稱")}
                    </label>
                    <Input value={wizName} onChange={(e) => setWizName(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Target Approved Source / URL", "目標核准來源與網址")}
                    </label>
                    <select
                      value={schedSourceId}
                      onChange={(e) => setSchedSourceId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                    >
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.base_url})
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedSourceObj && (
                    <div className="rounded-xl bg-white px-3 py-2 font-mono text-[11px] text-[#6E6E73]">
                      URL: {selectedSourceObj.base_url}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setWizardStep(2)}
                      disabled={!schedSourceId}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-4 py-1.5 text-xs font-medium text-white"
                    >
                      <span>{pick("Next", "下一步")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Check Interval (min)", "檢查間隔（分鐘）")}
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
                  </div>
                  {isLiveSchedSource && (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6E6E73]">
                        {pick("Keyword Override", "覆寫關鍵字")}
                      </label>
                      <Input value={schedKeyword} onChange={(e) => setSchedKeyword(e.target.value)} />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Change Trigger Condition", "觸發變更條件")}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {["job.diff.changed", "job.completed"].map((evt) => {
                        const active = wizEvents.includes(evt);
                        return (
                          <button
                            key={evt}
                            type="button"
                            onClick={() =>
                              setWizEvents((prev) =>
                                prev.includes(evt) ? prev.filter((x) => x !== evt) : [...prev, evt]
                              )
                            }
                            className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-[11px] ${
                              active
                                ? "border-[#111113] bg-[#111113] text-white"
                                : "border-black/10 bg-white text-[#6E6E73]"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {evt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setWizardStep(1)}
                      className="cursor-pointer rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs font-medium"
                    >
                      {pick("Back", "上一步")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardStep(3)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-4 py-1.5 text-xs font-medium text-white"
                    >
                      <span>{pick("Next", "下一步")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73]">
                      {pick("Webhook Destination URL (optional)", "Webhook 接收網址（選填）")}
                    </label>
                    <Input
                      value={wizWebhookUrl}
                      onChange={(e) => setWizWebhookUrl(e.target.value)}
                      placeholder="https://hooks.example.com/v1/alerts"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="rounded-xl bg-white p-2.5 text-[11px] text-[#6E6E73]">
                    {pick(
                      `Summary: ${wizName} · every ${schedInterval}m · ${wizEvents.join(", ") || "job.diff.changed"}`,
                      `摘要：${wizName} · 每 ${schedInterval} 分鐘 · ${wizEvents.join(", ") || "job.diff.changed"}`
                    )}
                  </div>
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setWizardStep(2)}
                      className="cursor-pointer rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs font-medium"
                    >
                      {pick("Back", "上一步")}
                    </button>
                    <button
                      type="button"
                      disabled={creatingSched || !wizName.trim() || !schedSourceId}
                      onClick={() =>
                        void handleCreateMonitorWizard({
                          name: wizName,
                          sourceId: schedSourceId,
                          intervalMinutes: Number(schedInterval) || 60,
                          keyword: schedKeyword,
                          proxyMode: schedProxyMode,
                          webhookUrl: wizWebhookUrl,
                          webhookEvents: wizEvents,
                        }).then(() => setWizardOpen(false))
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                    >
                      {creatingSched ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      <span>{pick("Launch Monitor", "啟動監控排程")}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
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
          )}

          {/* Before -> After Change Diff Preview */}
          {monitorPreviewDiff && (
            <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#111113]">
                  <GitCompareArrows className="h-3.5 w-3.5 text-amber-700" />
                  {pick("Before → After Change Preview", "前後變更對比預覽")}
                </span>
                <span className="font-mono text-[10px] text-[#6E6E73]">
                  +{monitorPreviewDiff.summary.added_count} / ~{monitorPreviewDiff.summary.changed_count} / -
                  {monitorPreviewDiff.summary.removed_count}
                </span>
              </div>
              {monitorPreviewDiff.has_previous ? (
                <div className="mt-2 space-y-1.5">
                  {monitorPreviewDiff.changed.slice(0, 3).map((ch) => (
                    <div key={ch.record_id} className="rounded-xl bg-white p-2.5">
                      <div className="truncate font-medium text-[#111113]">{ch.title || ch.url}</div>
                      {Object.entries(ch.changes).map(([k, delta]) => (
                        <div key={k} className="mt-0.5 font-mono text-[11px]">
                          <span className="text-[#6E6E73]">{k}:</span>{" "}
                          <span className="text-rose-600 line-through">{String(delta.old ?? "—")}</span>{" "}
                          → <span className="font-semibold text-emerald-700">{String(delta.new ?? "—")}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                  {monitorPreviewDiff.changed.length === 0 && monitorPreviewDiff.added.length > 0 && (
                    <div className="rounded-xl bg-white p-2.5 text-[11px] text-emerald-800">
                      {pick(
                        `${monitorPreviewDiff.added.length} new item(s) detected since prior run.`,
                        `較前次採集新增 ${monitorPreviewDiff.added.length} 筆項目。`
                      )}
                    </div>
                  )}
                  {monitorPreviewDiff.changed.length === 0 && monitorPreviewDiff.added.length === 0 && (
                    <div className="text-[11px] text-[#6E6E73]">
                      {pick("No field changes vs prior snapshot.", "與前次快照相比無欄位異動。")}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-1.5 text-[11px] text-[#6E6E73]">
                  {pick("Need at least 2 completed runs to render Before → After diff.", "需至少兩次完成執行方可比對前後差異。")}
                </div>
              )}
            </div>
          )}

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
                      <>
                        <button
                          type="button"
                          onClick={() => void handleLoadMonitorDiff(s.last_job_id!)}
                          disabled={loadingMonitorDiffId === s.last_job_id}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2 text-[10px] font-medium text-[#111113]"
                        >
                          {loadingMonitorDiffId === s.last_job_id ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <GitCompareArrows className="h-2.5 w-2.5" />
                          )}
                          <span>{pick("Diff", "差異")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToJobInspector(s.last_job_id!)}
                          className="inline-flex h-7 cursor-pointer items-center rounded-full border border-black/10 bg-white px-2 text-[10px] font-medium text-[#111113]"
                        >
                          {pick("Inspect", "檢視")}
                        </button>
                      </>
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

    {/* Standalone Developer API Keys Panel (sk_core_...) */}
    <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#111113]" />
          <h2 className="text-sm font-semibold text-[#111113]">
            {pick("Developer API Keys (X-API-Key)", "開發者 API 金鑰 (sk_core_...)")}
          </h2>
          <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums">
            {apiKeys.filter((k) => !k.revoked_at).length} {pick("active", "啟用")}
          </span>
        </div>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
          sk_core_ · Scoped to Collection Core
        </span>
      </div>

      {createdRawApiKey && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs">
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-emerald-950">
              {pick(
                `Key "${createdRawApiKey.name}" created — copy now (shown once):`,
                `金鑰「${createdRawApiKey.name}」已建立 — 請立即複製（僅顯示一次）：`
              )}
            </div>
            <div className="break-all font-mono text-[11px] text-emerald-800">
              {createdRawApiKey.raw_key}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void copyText(
                  "raw-api-key",
                  createdRawApiKey.raw_key,
                  "Copied sk_core_ API key",
                  "已複製 API 金鑰"
                )
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 text-[11px] font-medium text-white"
            >
              {copiedKey === "raw-api-key" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{pick("Copy Key", "複製金鑰")}</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatedRawApiKey(null)}
              className="cursor-pointer rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] text-emerald-900"
            >
              {pick("Dismiss", "關閉")}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          <form onSubmit={handleCreateApiKey} className="flex gap-2">
            <Input
              value={newApiKeyName}
              onChange={(e) => setNewApiKeyName(e.target.value)}
              placeholder={pick("Key label (e.g. CI Runner)", "金鑰名稱（例：自動化腳本）")}
              required
            />
            <button
              type="submit"
              disabled={creatingApiKey || !newApiKeyName.trim()}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-4 text-xs font-medium text-white transition hover:bg-black/85 disabled:opacity-50"
            >
              {creatingApiKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{pick("Generate Key", "產生金鑰")}</span>
            </button>
          </form>

          <div className="space-y-2">
            {apiKeys.map((k) => {
              const revoked = Boolean(k.revoked_at);
              return (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-[#111113]">{k.name}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                          revoked
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {revoked ? pick("Revoked", "已撤銷") : pick("Active", "啟用中")}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#6E6E73]">
                      <span>{k.key_prefix}…</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {k.usage_count} {pick("calls", "次呼叫")}
                      </span>
                      {k.last_used_at && (
                        <>
                          <span>·</span>
                          <span>
                            {pick("Used:", "最近:")} {formatRelativeTime(k.last_used_at, pick)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {!revoked && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeApiKey(k.id, k.name)}
                      disabled={busyApiKeyId === k.id}
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {busyApiKeyId === k.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      <span>{pick("Revoke", "撤銷")}</span>
                    </button>
                  )}
                </div>
              );
            })}
            {apiKeys.length === 0 && (
              <div className="rounded-2xl border border-dashed border-black/10 p-5 text-center text-xs text-[#6E6E73]">
                {pick("No developer API keys created yet.", "尚未產生開發者 API 金鑰。")}
              </div>
            )}
          </div>
        </div>

        {/* 1-Click Copy cURL / Python / JS Snippet */}
        <div className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#111113]">
              {pick("Headless API Quickstart", "無頭 API 快速呼叫範本")}
            </span>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-full border border-black/[0.08] bg-[#F5F5F7] p-0.5 text-[11px]">
                {(["curl", "python", "js"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setKeySnippetLang(lang)}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 font-medium ${
                      keySnippetLang === lang ? "bg-[#111113] text-white" : "text-[#6E6E73]"
                    }`}
                  >
                    {lang === "curl" ? "cURL" : lang === "python" ? "Python" : "JS"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyText("api-key-snippet", apiKeySnippet, "Copied snippet", "已複製呼叫範例")
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-2.5 py-1 text-[11px] font-medium text-white"
              >
                {copiedKey === "api-key-snippet" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{pick("Copy", "複製")}</span>
              </button>
            </div>
          </div>
          <pre className="max-h-[220px] overflow-auto rounded-2xl bg-[#111113] p-3.5 font-mono text-[11px] leading-relaxed text-[#E5E5EA]">
            {apiKeySnippet}
          </pre>
        </div>
      </div>
    </div>
    </div>
  );
}
