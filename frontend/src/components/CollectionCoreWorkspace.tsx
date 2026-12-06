import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileCode2,
  Globe,
  Play,
  Radio,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  X,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import {
  api,
  ApiError,
  type AcceptedRecordItem,
  type AIInsightItem,
  type AIStatusResponse,
  type CoreOverview,
  type EvidenceDetailItem,
  type ExecutionEventItem,
  type JobItem,
  type PreviewResponse,
  type ProxyItem,
  type QuarantinedRecordItem,
  type SourceItem,
} from "../lib/api";

type CoreTab = "sources" | "jobs" | "records" | "quarantine" | "ai" | "proxies";

function jobStatusTone(status: string): "emerald" | "amber" | "rose" | "blue" | "neutral" {
  if (status === "completed") return "emerald";
  if (status === "partial" || status === "paused") return "amber";
  if (status === "failed" || status === "cancelled") return "rose";
  if (status === "running" || status === "queued") return "blue";
  return "neutral";
}

export function CollectionCoreWorkspace({
  overview,
  onError,
}: {
  overview: CoreOverview | null;
  onError: (msg: string | null) => void;
}) {
  const [tab, setTab] = useState<CoreTab>("sources");
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [records, setRecords] = useState<AcceptedRecordItem[]>([]);
  const [quarantine, setQuarantine] = useState<QuarantinedRecordItem[]>([]);
  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [insights, setInsights] = useState<AIInsightItem[]>([]);
  const [events, setEvents] = useState<ExecutionEventItem[]>([]);
  const [livePolling, setLivePolling] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [checkingProxies, setCheckingProxies] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewSourceName, setPreviewSourceName] = useState<string>("");
  const [busySourceId, setBusySourceId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceDetailItem | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [s, j, r, q, p, st, ins, evs] = await Promise.all([
        api.listSources(),
        api.listJobs(),
        api.listRecords(searchQuery.trim() || undefined),
        api.listQuarantine(),
        api.listProxies(),
        api.aiStatus(),
        api.listAiInsights(),
        api.listCoreEvents(30),
      ]);
      setSources(s);
      setJobs(j);
      setRecords(r);
      setQuarantine(q);
      setProxies(p);
      setAiStatus(st);
      setInsights(ins);
      setEvents(evs);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to load Collection Core data");
    }
  }, [onError, searchQuery]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [livePolling, refreshAll]);

  useEffect(() => {
    if (!evidence) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEvidence(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [evidence]);

  const handlePreview = async (source: SourceItem) => {
    if (!source.latest_profile) return;
    onError(null);
    setBusySourceId(source.id);
    try {
      const res = await api.runPreview(source.id, source.latest_profile.configuration);
      setPreview(res);
      setPreviewSourceName(source.name);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Preview failed");
    } finally {
      setBusySourceId(null);
    }
  };

  const handleRunJob = async (source: SourceItem) => {
    onError(null);
    setBusySourceId(source.id);
    try {
      await api.createJob(source.id);
      setTab("jobs");
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to start collection job");
    } finally {
      setBusySourceId(null);
    }
  };

  const handleControlJob = async (jobId: string, action: "pause" | "resume" | "cancel") => {
    onError(null);
    try {
      await api.controlJob(jobId, action);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : `Failed to ${action} job`);
    }
  };

  const handleInspectEvidence = async (evidenceId: string) => {
    onError(null);
    try {
      setEvidence(await api.getEvidence(evidenceId));
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to load raw capture");
    }
  };

  const handleAnalyzeRecords = async () => {
    onError(null);
    setAnalyzing(true);
    try {
      await api.triggerAiAnalyze();
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "AI analysis failed");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCheckProxies = async () => {
    onError(null);
    setCheckingProxies(true);
    try {
      setProxies(await api.checkAllProxies());
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Proxy health check failed");
    } finally {
      setCheckingProxies(false);
    }
  };

  const handleToggleProxy = async (proxyId: string) => {
    onError(null);
    try {
      await api.toggleProxy(proxyId);
      await refreshAll();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Failed to toggle proxy");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone="emerald">Collection Core · Real-Time Telemetry</Badge>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#09090B]">
            Scrapling Live Pipeline & Provenance
          </h1>
          <p className="text-sm text-[#71717A]">
            Visual real-time monitor for Celery workers, Proxy failover, Scrapling extraction, Quarantine, and SHA-256 captures.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={livePolling ? "primary" : "secondary"}
            size="sm"
            onClick={() => setLivePolling((v) => !v)}
          >
            <Radio className={`h-3.5 w-3.5 ${livePolling ? "animate-pulse" : ""}`} />
            {livePolling ? "Live Stream ON" : "Live Stream Paused"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void refreshAll()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Real-Time Visual Pipeline Visualizer */}
      {(() => {
        const latestJob = jobs[0] ?? null;
        const healthyProxies = proxies.filter((p) => p.health_status === "healthy").length;
        const totalProcessed =
          (latestJob?.accepted_count ?? 0) +
          (latestJob?.quarantined_count ?? 0) +
          (latestJob?.duplicate_count ?? 0);
        const acceptedPct =
          totalProcessed > 0 ? Math.round(((latestJob?.accepted_count ?? 0) / totalProcessed) * 100) : 0;
        const quarantinePct =
          totalProcessed > 0
            ? Math.round(((latestJob?.quarantined_count ?? 0) / totalProcessed) * 100)
            : 0;

        return (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-4 p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#09090B]">
                  Live Scrapling Execution Pipeline
                </span>
                {latestJob ? (
                  <Badge tone={jobStatusTone(latestJob.status)}>
                    Latest Job {latestJob.id.slice(0, 8)} · {latestJob.status}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Idle — waiting for job</Badge>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                    <span>1. Workers</span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                    {overview ? overview.active_workers.length : "—"} online
                  </div>
                  <div className="text-[11px] text-[#059669]">Redis: {overview?.redis ?? "—"}</div>
                </div>

                <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                    <span>2. Proxy Pool</span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                    {healthyProxies}/{proxies.length} healthy
                  </div>
                  <div className="text-[11px] text-[#71717A]">Auto-failover armed</div>
                </div>

                <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                    <span>3. Scrapling</span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                    {latestJob?.pages_fetched ?? 0} pages
                  </div>
                  <div className="text-[11px] text-[#71717A]">HTML + SHA-256 saved</div>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#059669]">
                    <span>4. Output</span>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-[#09090B]">
                    {latestJob?.accepted_count ?? 0} accepted
                  </div>
                  <div className="text-[11px] tabular-nums text-[#D97706]">
                    {latestJob?.quarantined_count ?? 0} quarantined · {latestJob?.duplicate_count ?? 0} dup
                  </div>
                </div>
              </div>

              {totalProcessed > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                    <span>Data Quality Breakdown (Latest Job)</span>
                    <span className="tabular-nums">
                      {acceptedPct}% accepted · {quarantinePct}% quarantined
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#F4F4F5]">
                    <div className="bg-[#059669]" style={{ width: `${acceptedPct}%` }} />
                    <div className="bg-[#D97706]" style={{ width: `${quarantinePct}%` }} />
                  </div>
                </div>
              )}
            </Card>

            <Card className="flex flex-col p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#09090B]">Live Activity Feed</span>
                <Badge tone="neutral" className="tabular-nums">
                  {events.length} events
                </Badge>
              </div>
              <div className="mt-3 max-h-48 flex-1 space-y-2 overflow-y-auto pr-1">
                {events.length === 0 ? (
                  <p className="text-xs text-[#71717A]">
                    No live events yet. Run a Harbourline keyword search or a Collection job to watch events stream here.
                  </p>
                ) : (
                  events.slice(0, 12).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-[#F4F4F5] bg-[#FAFAFA] px-2.5 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          tone={
                            ev.level === "warning"
                              ? "amber"
                              : ev.stage === "completed"
                                ? "emerald"
                                : "blue"
                          }
                        >
                          {ev.stage}
                        </Badge>
                        <span className="font-mono tabular-nums text-[10px] text-[#A1A1AA]">
                          {new Date(ev.occurred_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-1 text-[#09090B]">{ev.message}</p>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        );
      })()}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A]">
            <span>PostgreSQL</span>
            <Database className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-base font-semibold text-[#09090B]">
              {overview?.database ?? "—"}
            </span>
            <Badge tone={overview?.database === "ok" ? "emerald" : "rose"}>
              {overview?.database === "ok" ? "Healthy" : "Check"}
            </Badge>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A]">
            <span>Redis Queue</span>
            <Activity className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-base font-semibold text-[#09090B]">
              {overview?.redis ?? "—"}
            </span>
            <Badge tone={overview?.redis === "ok" ? "emerald" : "amber"}>
              {overview?.redis === "ok" ? "Connected" : "Offline"}
            </Badge>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A]">
            <span>Active Celery Workers</span>
            <Server className="h-4 w-4" />
          </div>
          <div className="mt-2 text-base font-semibold tabular-nums text-[#09090B]">
            {overview ? overview.active_workers.length : "—"}
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#E4E4E7] pb-2">
        {(
          [
            ["sources", `Sources (${sources.length})`],
            ["jobs", `Jobs (${jobs.length})`],
            ["records", `Accepted Records (${records.length})`],
            ["quarantine", `Quarantine (${quarantine.length})`],
            ["ai", `AI Insights (${insights.length})`],
            ["proxies", `Proxies (${proxies.length})`],
          ] as [CoreTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
              tab === key
                ? "bg-[#09090B] text-white"
                : "text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#09090B]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "sources" && (
        <div className="space-y-4">
          {sources.map((src) => (
            <Card key={src.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#09090B]">{src.name}</h3>
                    <Badge tone="emerald">{src.approval_status}</Badge>
                    {src.is_fixture && <Badge tone="amber">Controlled Fixture</Badge>}
                  </div>
                  <p className="font-mono text-xs text-[#71717A]">{src.base_url}</p>
                  {src.latest_profile && (
                    <p className="text-xs text-[#71717A]">
                      Profile v{src.latest_profile.version} · Selector{" "}
                      <code className="rounded bg-[#F4F4F5] px-1.5 py-0.5 text-[#09090B]">
                        {src.latest_profile.configuration.item_selector}
                      </code>{" "}
                      · Hash{" "}
                      <code className="font-mono text-[11px]">
                        {src.latest_profile.config_hash.slice(0, 12)}
                      </code>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busySourceId === src.id}
                    onClick={() => void handlePreview(src)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview Live
                  </Button>
                  <Button
                    size="sm"
                    disabled={busySourceId === src.id}
                    onClick={() => void handleRunJob(src)}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Collection
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          {preview && (
            <Card className="space-y-4 border-blue-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Badge tone="blue">Scrapling Live Preview · {previewSourceName}</Badge>
                  <p className="mt-1 font-mono text-xs text-[#71717A]">
                    HTTP {preview.http_status} · {preview.byte_size.toLocaleString()} bytes · SHA-256{" "}
                    {preview.content_hash.slice(0, 16)}…
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="emerald">{preview.valid_count} valid</Badge>
                  <Badge tone="amber">{preview.invalid_count} invalid</Badge>
                  <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-[#F4F4F5] rounded-lg border border-[#E4E4E7]">
                {preview.sample_items.map((item, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-medium text-[#09090B]">
                        {item.raw.title || <span className="italic text-[#E11D48]">(empty title)</span>}
                      </div>
                      <div className="text-[#71717A]">
                        {item.raw.creator || "—"} · Views:{" "}
                        <span className="tabular-nums">{item.raw.views || "—"}</span> ·{" "}
                        {item.raw.published_at || "—"}
                      </div>
                    </div>
                    {item.valid ? (
                      <Badge tone="emerald">Valid</Badge>
                    ) : (
                      <Badge tone="rose">
                        {item.problems.map((p) => p.field).join(", ")} invalid
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "jobs" && (
        <Card className="overflow-x-auto">
          {jobs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#71717A]">
              No collection jobs yet. Start one from the Sources tab.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-[#71717A]">
                <tr>
                  <th className="px-4 py-3 font-medium">Job / Worker</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Pages</th>
                  <th className="px-4 py-3 font-medium text-right">Accepted</th>
                  <th className="px-4 py-3 font-medium text-right">Quarantined</th>
                  <th className="px-4 py-3 font-medium text-right">Duplicates</th>
                  <th className="px-4 py-3 font-medium text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {jobs.map((j) => (
                  <tr key={j.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3">
                      <div className="font-mono text-[#09090B]">{j.id.slice(0, 8)}</div>
                      <div className="font-mono text-[11px] text-[#71717A]">
                        {j.worker_instance_id ?? "queued"} · attempt #{j.execution_attempt}
                      </div>
                      {j.error_message && (
                        <div className="mt-0.5 text-[11px] text-[#E11D48]">{j.error_message}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={jobStatusTone(j.status)}>{j.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{j.pages_fetched}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-[#059669]">
                      {j.accepted_count}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-[#D97706]">
                      {j.quarantined_count}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#71717A]">
                      {j.duplicate_count}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {(j.status === "queued" || j.status === "running") && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleControlJob(j.id, "pause")}
                          >
                            Pause
                          </Button>
                        )}
                        {j.status === "paused" && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleControlJob(j.id, "resume")}
                          >
                            Resume
                          </Button>
                        )}
                        {(j.status === "queued" || j.status === "running" || j.status === "paused") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleControlJob(j.id, "cancel")}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === "records" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#A1A1AA]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search accepted records…"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/api/core/records/export?format=csv"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#09090B] hover:bg-[#F4F4F5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
              <a
                href="/api/core/records/export?format=json"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#09090B] hover:bg-[#F4F4F5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </a>
            </div>
          </div>

          <Card className="overflow-x-auto">
            {records.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#71717A]">
                No accepted records found. Run a collection job first.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-[#71717A]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Title & URL</th>
                    <th className="px-4 py-3 font-medium">Creator</th>
                    <th className="px-4 py-3 font-medium text-right">Views</th>
                    <th className="px-4 py-3 font-medium">Published</th>
                    <th className="px-4 py-3 font-medium text-right">Provenance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F4F5]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAFAFA]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#09090B]">{r.payload.title}</div>
                        <div className="font-mono text-[11px] text-[#71717A]">{r.url}</div>
                      </td>
                      <td className="px-4 py-3 text-[#52525B]">{r.payload.creator ?? "—"}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {r.payload.views != null ? r.payload.views.toLocaleString() : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#71717A]">
                        {r.payload.published_at ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleInspectEvidence(r.raw_evidence_id)}
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                          Inspect Capture
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {tab === "quarantine" && (
        <div className="space-y-3">
          {quarantine.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#71717A]">
              No quarantined records.
            </Card>
          ) : (
            quarantine.map((q) => (
              <Card key={q.id} className="overflow-hidden border-amber-200 bg-amber-50/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
                      <span className="text-xs font-semibold text-[#09090B]">
                        Quarantined item · Job {q.job_id.slice(0, 8)} · Config{" "}
                        <code className="font-mono">{q.config_hash.slice(0, 8)}</code>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {q.problems.map((p, i) => (
                        <Badge key={i} tone="rose" className="max-w-full whitespace-normal break-words">
                          {p.field}: {p.reason}
                        </Badge>
                      ))}
                    </div>
                    <pre className="mt-2 max-w-full overflow-x-auto rounded border border-[#E4E4E7] bg-white p-2 font-mono text-[11px] text-[#52525B]">
                      {JSON.stringify(q.raw_payload)}
                    </pre>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                    onClick={() => void handleInspectEvidence(q.raw_evidence_id)}
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    Inspect Capture
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "ai" && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#D97706]" />
                <span className="text-sm font-semibold text-[#09090B]">
                  AI Analysis Pipeline (Track A → AI Insights)
                </span>
                <Badge tone={aiStatus?.configured ? "emerald" : "amber"}>
                  {aiStatus?.configured
                    ? `${aiStatus.provider} · ${aiStatus.model} (Configured)`
                    : `${aiStatus?.provider ?? "gemini"} · Unconfigured`}
                </Badge>
              </div>
              <p className="text-xs text-[#71717A]">
                AI insights are strictly labeled and separated from Track B commercial quotes.
              </p>
            </div>
            <Button size="sm" disabled={analyzing} onClick={() => void handleAnalyzeRecords()}>
              <Sparkles className="h-3.5 w-3.5" />
              {analyzing ? "Analyzing…" : "Analyze Accepted Records"}
            </Button>
          </Card>

          {insights.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#71717A]">
              No AI insights yet. Run a collection job, then click Analyze Accepted Records.
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {insights.map((ins) => (
                <Card key={ins.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="amber">AI Insight</Badge>
                        <Badge
                          tone={
                            ins.status === "completed"
                              ? "emerald"
                              : ins.status === "unconfigured"
                                ? "neutral"
                                : "rose"
                          }
                        >
                          {ins.status}
                        </Badge>
                        {ins.hk_relevance_score != null && (
                          <Badge tone="blue" className="tabular-nums">
                            HK Fit {ins.hk_relevance_score}/100
                          </Badge>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-[#09090B]">
                        {ins.record_title}
                      </h3>
                      <p className="text-xs text-[#71717A]">
                        {ins.record_creator ?? "—"} · {ins.language ?? "—"}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="shrink-0"
                      onClick={() => void handleInspectEvidence(ins.raw_evidence_id)}
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      Source
                    </Button>
                  </div>

                  {ins.summary ? (
                    <div className="space-y-2 text-xs text-[#52525B]">
                      <p>{ins.summary}</p>
                      {ins.brand_fit_notes && (
                        <p className="rounded-lg bg-[#FAFAFA] p-2 border border-[#F4F4F5]">
                          <strong className="text-[#09090B]">Brand Fit:</strong>{" "}
                          {ins.brand_fit_notes}
                        </p>
                      )}
                      {ins.topics.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {ins.topics.map((t, i) => (
                            <Badge key={i} tone="neutral">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="rounded-lg bg-amber-50/60 p-2.5 text-xs text-[#92400E]">
                      {ins.error_message || "No AI summary generated."}
                    </p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "proxies" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#09090B]">
                Authorised Proxy Pool & Failover (FR08)
              </h2>
              <p className="text-xs text-[#71717A]">
                Workers route through the fastest healthy approved proxy and automatically fail over if a node drops.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={checkingProxies}
              onClick={() => void handleCheckProxies()}
            >
              <Globe className="h-3.5 w-3.5" />
              {checkingProxies ? "Checking…" : "Check All Health"}
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {proxies.map((p) => (
              <Card key={p.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#09090B]">{p.name}</h3>
                      <Badge
                        tone={
                          p.health_status === "healthy"
                            ? "emerald"
                            : p.health_status === "unhealthy"
                              ? "rose"
                              : "neutral"
                        }
                      >
                        {p.health_status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-[#71717A]">{p.proxy_url}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleToggleProxy(p.id)}
                  >
                    {p.is_enabled ? "Disable" : "Enable"}
                  </Button>
                </div>

                <div className="flex items-center justify-between border-t border-[#F4F4F5] pt-2.5 text-xs">
                  <span className="text-[#71717A]">
                    Latency:{" "}
                    <strong className="font-mono tabular-nums text-[#09090B]">
                      {p.last_latency_ms != null ? `${p.last_latency_ms} ms` : "—"}
                    </strong>
                  </span>
                  <span className="text-[#71717A]">
                    {p.is_enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
                {p.last_error && (
                  <p className="rounded bg-rose-50 px-2.5 py-1.5 font-mono text-[11px] text-[#E11D48]">
                    {p.last_error}
                  </p>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {evidence && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setEvidence(null)}
        >
          <Card
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E4E4E7] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#09090B]">
                  Raw Capture Provenance (FR15)
                </h3>
                <p className="font-mono text-[11px] text-[#71717A]">{evidence.url}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEvidence(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-3 overflow-y-auto p-5 text-xs">
              <div className="grid gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3 sm:grid-cols-2">
                <div>
                  <span className="text-[#71717A]">SHA-256 Digest: </span>
                  <code className="break-all font-mono text-[#09090B]">{evidence.content_hash}</code>
                </div>
                <div>
                  <span className="text-[#71717A]">HTTP / Size: </span>
                  <span className="font-mono tabular-nums text-[#09090B]">
                    {evidence.http_status} · {evidence.byte_size.toLocaleString()} bytes
                  </span>
                </div>
                <div>
                  <span className="text-[#71717A]">Config Hash: </span>
                  <code className="break-all font-mono text-[#09090B]">
                    {evidence.config_hash.slice(0, 16)}…
                  </code>
                </div>
                <div>
                  <span className="text-[#71717A]">Attempt: </span>
                  <span className="font-mono tabular-nums text-[#09090B]">
                    #{evidence.execution_attempt}
                  </span>
                </div>
              </div>
              {evidence.is_truncated && (
                <p className="text-[11px] text-[#D97706]">
                  Preview truncated to first 8,000 characters; full bytes are verified by SHA-256 above.
                </p>
              )}
              <pre className="max-h-96 overflow-auto rounded-lg border border-[#E4E4E7] bg-[#09090B] p-4 font-mono text-[11px] text-[#FAFAFA]">
                {evidence.raw_html_preview || "(Capture file unavailable)"}
              </pre>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
