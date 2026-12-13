import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  Copy,
  Gauge,
  GitCompareArrows,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import type { ProxyItem, ScheduledJobItem, SourceItem } from "../../lib/api";
import type { JobDiffResponse, WebhookEndpointItem } from "../../lib/coreV6Api";
import type { CoreApiKeyCreateResponse, CoreApiKeyItem } from "../../lib/coreV8Api";
import { useI18n } from "../../lib/i18n";
import { Button, Input } from "../ui";
import {
  formatEventLabel,
  formatRelativeTime,
  type MonitorsSubTab,
} from "./coreHelpers";

export interface MonitorsWebhooksTabProps {
  schedules: ScheduledJobItem[];
  webhooks: WebhookEndpointItem[];
  sources: SourceItem[];
  proxies: ProxyItem[];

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
  }) => Promise<boolean>;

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

  const [subTab, setSubTab] = useState<MonitorsSubTab>("monitors");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizName, setWizName] = useState("Price & Stock Watch");
  const [wizWebhookUrl, setWizWebhookUrl] = useState("");
  const [wizEvents, setWizEvents] = useState<string[]>(["job.diff.changed"]);
  const [keySnippetLang, setKeySnippetLang] = useState<"curl" | "python" | "js">("curl");

  const selectedSourceObj = sources.find((s) => s.id === schedSourceId);
  const activeKeyCount = apiKeys.filter((k) => !k.revoked_at).length;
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
      {/* Crisp Apple-Style 3 Sub-Tab Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-full border border-black/[0.07] bg-white/90 p-1 shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
          {(
            [
              {
                id: "monitors" as const,
                en: "Watched Pages & Alerts",
                zh: "頁面監控與通知",
                icon: CalendarClock,
                count: schedules.length + webhooks.length,
              },
              {
                id: "keys" as const,
                en: "Developer API Keys",
                zh: "開發者 API 金鑰",
                icon: KeyRound,
                count: activeKeyCount,
              },
              {
                id: "sources" as const,
                en: "Source Rate Limits",
                zh: "來源速率與提示詞",
                icon: Gauge,
                count: sources.length,
              },
            ] as const
          ).map((st) => {
            const Icon = st.icon;
            const active = subTab === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSubTab(st.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "bg-[#111113] text-white shadow-sm"
                    : "text-[#6E6E73] hover:text-[#111113]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{pick(st.en, st.zh)}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-[#F5F5F7] text-[#111113]"
                  }`}
                >
                  {st.count}
                </span>
              </button>
            );
          })}
        </div>

        {subTab === "monitors" && (
          <button
            type="button"
            onClick={() => {
              setWizardOpen((v) => !v);
              setWizardStep(1);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-black/85 active:scale-[0.98]"
          >
            {wizardOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{wizardOpen ? pick("Close Wizard", "關閉精靈") : pick("+ New Monitor", "+ 新增監控")}</span>
          </button>
        )}
      </div>

      {/* SUB-TAB 1: WATCHED PAGES & ALERTS */}
      {subTab === "monitors" && (
        <div className="space-y-5">
          {/* 3-Step New Monitor Wizard Drawer */}
          {wizardOpen && (
            <div className="rounded-[28px] border border-black/[0.08] bg-white/95 p-6 shadow-[0_6px_24px_-12px_rgba(17,17,19,0.12)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#111113]">
                    {pick("Set Up a New Page Monitor", "建立新的頁面監控")}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6E6E73]">
                    {pick(
                      "Check any approved source on a schedule and get notified when values change.",
                      "定時檢查已核准來源頁面，並在資料異動時立即發送通知。"
                    )}
                  </p>
                </div>
                <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-[11px] font-medium text-[#6E6E73]">
                  {pick(`Step ${wizardStep} of 3`, `步驟 ${wizardStep} / 3`)}
                </span>
              </div>

              <div className="mb-5 grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    { step: 1 as const, label: pick("1. Pick Page", "1. 選擇來源頁面") },
                    { step: 2 as const, label: pick("2. Schedule & Trigger", "2. 頻率與通知條件") },
                    { step: 3 as const, label: pick("3. Alert Destination", "3. 接收網址與啟動") },
                  ]
                ).map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setWizardStep(item.step)}
                    className={`cursor-pointer rounded-2xl px-3 py-2 text-center font-medium transition ${
                      wizardStep === item.step
                        ? "bg-[#111113] text-white shadow-xs"
                        : wizardStep > item.step
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#F5F5F7] text-[#6E6E73]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {wizardStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                        {pick("Monitor Name", "監控名稱")}
                      </label>
                      <Input value={wizName} onChange={(e) => setWizName(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                        {pick("Approved Page Source", "目標核准來源")}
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
                  </div>
                  {selectedSourceObj && (
                    <div className="rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 font-mono text-[11px] text-[#6E6E73]">
                      {selectedSourceObj.base_url}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setWizardStep(2)}
                      disabled={!schedSourceId}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-5 py-2 text-xs font-medium text-white disabled:opacity-50"
                    >
                      <span>{pick("Next", "下一步")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                        {pick("Check Every (minutes)", "檢查間隔（分鐘）")}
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
                      <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                        {pick("Proxy Route", "代理路由")}
                      </label>
                      <select
                        value={schedProxyMode}
                        onChange={(e) => setSchedProxyMode(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                      >
                        <option value="auto">{pick("Auto Healthy Failover", "自動健康容錯")}</option>
                        <option value="direct">{pick("Direct (No Proxy)", "直連")}</option>
                        {proxies.map((p) => (
                          <option key={p.id} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isLiveSchedSource && (
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                          {pick("Keyword Override", "覆寫關鍵字")}
                        </label>
                        <Input value={schedKeyword} onChange={(e) => setSchedKeyword(e.target.value)} />
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                      {pick("When should we notify you?", "何時發送通知？")}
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
                            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                              active
                                ? "border-[#111113] bg-[#111113] text-white"
                                : "border-black/10 bg-[#F5F5F7] text-[#6E6E73]"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {formatEventLabel(evt, pick)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setWizardStep(1)}
                      className="cursor-pointer rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-medium"
                    >
                      {pick("Back", "上一步")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardStep(3)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-5 py-2 text-xs font-medium text-white"
                    >
                      <span>{pick("Next", "下一步")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#111113]">
                      {pick("Webhook Alert URL (optional)", "Webhook 通知網址（選填）")}
                    </label>
                    <Input
                      value={wizWebhookUrl}
                      onChange={(e) => setWizWebhookUrl(e.target.value)}
                      placeholder="https://hooks.example.com/v1/alerts"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="rounded-2xl bg-[#F5F5F7] px-4 py-3 text-xs text-[#6E6E73]">
                    {pick(
                      `Ready to monitor "${wizName}" every ${schedInterval}m (${wizEvents.map((e) => formatEventLabel(e, pick)).join(" · ") || formatEventLabel("job.diff.changed", pick)}).`,
                      `準備監控「${wizName}」· 每 ${schedInterval} 分鐘檢查一次（${wizEvents.map((e) => formatEventLabel(e, pick)).join(" · ") || formatEventLabel("job.diff.changed", pick)}）。`
                    )}
                  </div>
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setWizardStep(2)}
                      className="cursor-pointer rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-medium"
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
                        }).then((ok) => {
                          if (ok) setWizardOpen(false);
                        })
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#111113] px-5 py-2 text-xs font-medium text-white disabled:opacity-50"
                    >
                      {creatingSched ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      <span>{pick("Launch Monitor", "啟動監控")}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Two-Column Grid: Active Watched Pages (left) + Webhook Alerts (right) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* LEFT: Active Monitors + Inline Before/After Diff Viewer */}
            <div className="min-w-0 space-y-4 lg:col-span-6">
              <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-[#111113]" />
                    <h2 className="text-sm font-semibold text-[#111113]">
                      {pick("Watched Pages", "監控中頁面")}
                    </h2>
                    <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums">
                      {schedules.length}
                    </span>
                  </div>
                </div>

                {/* Inline Green/Red Diff Viewer */}
                {monitorPreviewDiff && (
                  <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#111113]">
                        <GitCompareArrows className="h-3.5 w-3.5 text-amber-700" />
                        {pick("Latest Change Diff", "最新資料異動對比")}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">
                        <span className="text-emerald-700">+{monitorPreviewDiff.summary.added_count}</span>{" "}
                        <span className="text-amber-700">~{monitorPreviewDiff.summary.changed_count}</span>{" "}
                        <span className="text-rose-700">-{monitorPreviewDiff.summary.removed_count}</span>
                      </span>
                    </div>
                    {monitorPreviewDiff.has_previous ? (
                      <div className="mt-2.5 space-y-2">
                        {monitorPreviewDiff.changed.slice(0, 3).map((ch) => (
                          <div key={ch.record_id} className="rounded-xl bg-white p-3">
                            <div className="truncate font-medium text-[#111113]">{ch.title || ch.url}</div>
                            {Object.entries(ch.changes).map(([k, delta]) => (
                              <div key={k} className="mt-1 font-mono text-[11px]">
                                <span className="text-[#6E6E73]">{k}:</span>{" "}
                                <span className="rounded bg-rose-50 px-1 text-rose-700 line-through">
                                  {String(delta.old ?? "—")}
                                </span>{" "}
                                →{" "}
                                <span className="rounded bg-emerald-50 px-1 font-semibold text-emerald-700">
                                  {String(delta.new ?? "—")}
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                        {monitorPreviewDiff.changed.length === 0 && monitorPreviewDiff.added.length > 0 && (
                          <div className="rounded-xl bg-emerald-50 p-2.5 text-[11px] font-medium text-emerald-800">
                            {pick(
                              `+${monitorPreviewDiff.added.length} new item(s) added since prior check.`,
                              `較上次檢查新增 ${monitorPreviewDiff.added.length} 筆項目。`
                            )}
                          </div>
                        )}
                        {monitorPreviewDiff.changed.length === 0 && monitorPreviewDiff.added.length === 0 && (
                          <div className="text-[11px] text-[#6E6E73]">
                            {pick("No field changes since prior snapshot.", "與上次快照相比無欄位異動。")}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-[11px] text-[#6E6E73]">
                        {pick("Need at least 2 completed checks to compare changes.", "需至少兩次完成檢查方可比對異動。")}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  {schedules.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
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
                              {s.is_enabled ? pick("Active", "監控中") : pick("Paused", "已暫停")}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6E6E73]">
                            <span>{s.source_name}</span>
                            <span>·</span>
                            <span className="tabular-nums">
                              {pick(`Every ${s.interval_minutes}m`, `每 ${s.interval_minutes} 分鐘`)}
                            </span>
                            <span>·</span>
                            <span>
                              {pick("Next:", "下次:")} {formatRelativeTime(s.next_run_at, pick)}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleRunScheduleNow(s)}
                            disabled={busySchedId === s.id}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-[#111113] px-3 text-[11px] font-medium text-white disabled:opacity-50"
                          >
                            {busySchedId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                            <span>{pick("Run", "立即檢查")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleSchedule(s)}
                            disabled={busySchedId === s.id}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-[#111113]"
                            title={s.is_enabled ? pick("Pause", "暫停") : pick("Resume", "繼續")}
                          >
                            {s.is_enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          </button>
                          {s.last_job_id && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleLoadMonitorDiff(s.last_job_id!)}
                                disabled={loadingMonitorDiffId === s.last_job_id}
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 text-[11px] font-medium text-[#111113]"
                              >
                                {loadingMonitorDiffId === s.last_job_id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <GitCompareArrows className="h-3 w-3" />
                                )}
                                <span>{pick("Diff", "差異")}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpToJobInspector(s.last_job_id!)}
                                className="inline-flex h-7 cursor-pointer items-center rounded-full border border-black/10 bg-white px-2.5 text-[11px] font-medium text-[#111113]"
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
                            title={pick("Delete", "刪除")}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {schedules.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73]">
                      {pick('No watched pages yet. Click "+ New Monitor" above to start.', "尚未建立頁面監控，請點擊上方「+ 新增監控」。")}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT: Webhook Change Alerts */}
            <div className="min-w-0 space-y-4 lg:col-span-6">
              <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#111113]" />
                    <h2 className="text-sm font-semibold text-[#111113]">
                      {pick("Webhook Alerts", "Webhook 變更通知")}
                    </h2>
                  </div>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                    {pick("Signed Requests", "簽章驗證通知")}
                  </span>
                </div>

                <form onSubmit={handleCreateWebhook} className="mt-4 space-y-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#6E6E73]">
                        {pick("Alert Name", "通知名稱")}
                      </label>
                      <Input value={whName} onChange={(e) => setWhName(e.target.value)} required />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#6E6E73]">
                        {pick("Watched Source (optional)", "適用來源（選填）")}
                      </label>
                      <select
                        value={whSourceId}
                        onChange={(e) => setWhSourceId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs"
                      >
                        <option value="">{pick("All Sources", "全部來源")}</option>
                        {sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#6E6E73]">
                      {pick("Webhook Destination URL", "Webhook 接收網址")}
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
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition ${
                            checked
                              ? "border-[#111113] bg-[#111113] text-white"
                              : "border-black/10 bg-[#F5F5F7] text-[#6E6E73]"
                          }`}
                        >
                          {checked ? "✓ " : "+ "}
                          {formatEventLabel(evt, pick)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingWh || !whName.trim() || !whUrl.trim()}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#111113] px-4 text-xs font-medium text-white transition hover:bg-black/85 active:scale-[0.98] disabled:opacity-50"
                  >
                    {creatingWh ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{pick("Add Webhook Alert", "新增 Webhook 通知")}</span>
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
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#86868B]">
                            <span>{hook.source_name || pick("All Sources", "全部來源")}</span>
                            <span>·</span>
                            <span>{hook.events.map((e) => formatEventLabel(e, pick)).join(" · ")}</span>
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
                            <span>{pick("Test", "測試")}</span>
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
                      {pick("No webhook alerts configured yet.", "尚未設定 Webhook 通知。")}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: DEVELOPER API KEYS */}
      {subTab === "keys" && (
        <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#111113]" />
              <h2 className="text-sm font-semibold text-[#111113]">
                {pick("Developer API Keys", "開發者 API 金鑰")}
              </h2>
              <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums">
                {activeKeyCount} {pick("active", "啟用")}
              </span>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
              X-API-Key · Collection Core
            </span>
          </div>

          {createdRawApiKey && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs">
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
                      "Copied API key",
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

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3.5 lg:col-span-6">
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

              <div className="space-y-2.5">
                {apiKeys.map((k) => {
                  const revoked = Boolean(k.revoked_at);
                  return (
                    <div
                      key={k.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 px-4 py-3 text-xs"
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
                        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#6E6E73]">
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
                  <div className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-xs text-[#6E6E73]">
                    {pick("No developer API keys created yet.", "尚未產生開發者 API 金鑰。")}
                  </div>
                )}
              </div>
            </div>

            {/* Clean Quickstart Snippet */}
            <div className="space-y-2.5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#111113]">
                  {pick("Quickstart Snippet", "API 快速呼叫範本")}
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
              <pre className="max-h-[240px] overflow-auto rounded-2xl bg-[#111113] p-4 font-mono text-[11px] leading-relaxed text-[#E5E5EA]">
                {apiKeySnippet}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: SOURCE RATE LIMITS */}
      {subTab === "sources" && (
        <div className="rounded-[28px] border border-black/[0.06] bg-white/95 p-6 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111113]">
                {pick("Source Rate Limits & Domain AI Prompts", "來源速率限制與領域 AI 提示詞")}
              </h2>
              <p className="mt-0.5 text-xs text-[#6E6E73]">
                {pick(
                  "Control polite request pacing per domain and customize AI extraction instructions.",
                  "為每個核准來源設定禮貌性每分鐘請求上限，並自訂領域 AI 分析提示詞。"
                )}
              </p>
            </div>
            <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-medium text-[#6E6E73] tabular-nums">
              {sources.length} {pick("sources", "個來源")}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {sources.map((src) => {
              const isEditing = editingSourceId === src.id;
              const rpm = src.rate_limit_ms > 0 ? Math.round(60000 / src.rate_limit_ms) : 600;
              return (
                <div key={src.id} className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#111113]">{src.name}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[#6E6E73]">
                        {src.base_url}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full border border-black/10 bg-white px-2.5 py-0.5 font-medium text-[#111113] tabular-nums">
                          {rpm} {pick("req/min", "次/分鐘")}
                        </span>
                        {src.domain_prompt && (
                          <span className="truncate text-[#6E6E73]">
                            {pick("Prompt:", "提示詞:")} {src.domain_prompt}
                          </span>
                        )}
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
                      className="shrink-0 cursor-pointer rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-medium text-[#111113] transition hover:bg-black/[0.05]"
                    >
                      {isEditing ? pick("Cancel", "取消") : pick("Edit", "編輯")}
                    </button>
                  </div>

                  {isEditing && (
                    <div className="mt-3.5 space-y-3 border-t border-black/[0.06] pt-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#111113]">
                            {pick("Max Requests / Min", "每分鐘最大請求數 (Max Requests / Min)")}
                          </label>
                          <Input
                            type="number"
                            min={1}
                            max={600}
                            value={editReqPerMin}
                            onChange={(e) => setEditReqPerMin(e.target.value)}
                            placeholder="60"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#111113]">
                            {pick("Domain AI Prompt", "領域 AI 提示詞")}
                          </label>
                          <Input
                            value={editDomainPrompt}
                            onChange={(e) => setEditDomainPrompt(e.target.value)}
                            placeholder={pick("e.g. Track price & stock", "例：分析價格異動與庫存")}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          disabled={savingSource}
                          onClick={() => void handleSaveSourceSettings(src.id)}
                          className="rounded-full bg-[#111113] px-4 text-white hover:bg-black/85"
                        >
                          {savingSource && <Loader2 className="h-3 w-3 animate-spin" />}
                          {pick("Save Settings", "儲存設定")}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {sources.length === 0 && (
              <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-[#6E6E73] md:col-span-2">
                {pick("No approved sources found.", "尚無已核准的資料來源。")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
