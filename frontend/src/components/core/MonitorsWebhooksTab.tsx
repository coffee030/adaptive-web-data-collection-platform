import type { Dispatch, FormEvent, SetStateAction } from "react";
import {
  Bell,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import type { ProxyItem, ScheduledJobItem, SourceItem } from "../../lib/api";
import type { WebhookEndpointItem } from "../../lib/coreV6Api";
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
  } = props;

  return (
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
  );
}
