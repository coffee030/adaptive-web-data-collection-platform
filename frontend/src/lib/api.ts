export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  role: string;
  company_id: string | null;
  company_name: string | null;
  allowed_workspaces: ("core" | "harbourline")[];
}

export interface HealthStatus {
  status: string;
  database: string;
  redis: string;
  timestamp: string;
}

export interface WorkerItem {
  instance_id: string;
  hostname: string;
  status: string;
  last_heartbeat_at: string;
}

export interface CoreOverview {
  status: string;
  database: string;
  redis: string;
  active_workers: WorkerItem[];
}

export interface CampaignItem {
  id: string;
  company_id: string;
  title: string;
  market: string;
  budget_hkd: number;
  status: string;
  created_at: string;
}

export interface ProfileConfig {
  start_url: string;
  item_selector: string;
  fields: Record<string, string>;
  next_page_selector: string;
  max_pages: number;
}

export interface ProfileVersionItem {
  id: string;
  source_id: string;
  version: number;
  config_hash: string;
  configuration: ProfileConfig;
  is_active: boolean;
  created_at: string;
}

export interface SourceItem {
  id: string;
  name: string;
  base_url: string;
  approval_status: string;
  is_fixture: boolean;
  rate_limit_ms: number;
  latest_profile: ProfileVersionItem | null;
}

export interface PreviewSampleItem {
  raw: Record<string, string>;
  normalized: Record<string, unknown> | null;
  problems: { field: string; reason: string }[];
  valid: boolean;
}

export interface PreviewResponse {
  url: string;
  http_status: number;
  byte_size: number;
  content_hash: string;
  next_page_url: string | null;
  total_items: number;
  valid_count: number;
  invalid_count: number;
  sample_items: PreviewSampleItem[];
}

export interface JobItem {
  id: string;
  source_id: string;
  profile_version_id: string;
  config_hash: string;
  status: string;
  execution_attempt: number;
  worker_instance_id: string | null;
  pages_fetched: number;
  accepted_count: number;
  quarantined_count: number;
  duplicate_count: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface AcceptedRecordItem {
  id: string;
  job_id: string;
  raw_evidence_id: string;
  source_id: string;
  config_hash: string;
  url: string;
  payload: {
    title?: string;
    creator?: string | null;
    views?: number | null;
    published_at?: string | null;
    url?: string;
    summary?: string | null;
  };
  captured_at: string;
}

export interface QuarantinedRecordItem {
  id: string;
  job_id: string;
  raw_evidence_id: string;
  config_hash: string;
  raw_payload: Record<string, string>;
  problems: { field: string; reason: string }[];
  captured_at: string;
}

export interface EvidenceDetailItem {
  id: string;
  job_id: string;
  config_hash: string;
  execution_attempt: number;
  url: string;
  http_status: number;
  content_hash: string;
  byte_size: number;
  captured_at: string;
  is_truncated: boolean;
  raw_html_preview: string;
}

export interface ProxyItem {
  id: string;
  name: string;
  proxy_url: string;
  is_enabled: boolean;
  health_status: string;
  last_latency_ms: number | null;
  last_error: string | null;
  last_checked_at: string | null;
}

export interface AIStatusResponse {
  provider: string;
  model: string;
  configured: boolean;
}

export interface AIInsightItem {
  id: string;
  accepted_record_id: string;
  job_id: string;
  raw_evidence_id: string;
  config_hash: string;
  record_title: string;
  record_creator: string | null;
  record_url: string;
  provider: string;
  model: string;
  status: string;
  topics: string[];
  language: string | null;
  hk_relevance_score: number | null;
  creator_style: string | null;
  summary: string | null;
  brand_fit_notes: string | null;
  risk_flags: string[];
  error_message: string | null;
  analyzed_at: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthStatus>("/api/health"),
  me: () => request<UserProfile>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  coreOverview: () => request<CoreOverview>("/api/core/overview"),
  listCampaigns: () => request<CampaignItem[]>("/api/harbourline/campaigns"),
  createCampaign: (payload: { title: string; market: string; budget_hkd: number }) =>
    request<CampaignItem>("/api/harbourline/campaigns", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSources: () => request<SourceItem[]>("/api/core/sources"),
  runPreview: (source_id: string, configuration: ProfileConfig) =>
    request<PreviewResponse>("/api/core/preview", {
      method: "POST",
      body: JSON.stringify({ source_id, configuration }),
    }),
  listJobs: () => request<JobItem[]>("/api/core/jobs"),
  createJob: (source_id: string) =>
    request<JobItem>("/api/core/jobs", {
      method: "POST",
      body: JSON.stringify({ source_id }),
    }),
  controlJob: (jobId: string, action: "pause" | "resume" | "cancel") =>
    request<JobItem>(`/api/core/jobs/${jobId}/${action}`, { method: "POST" }),
  listRecords: (q?: string) =>
    request<AcceptedRecordItem[]>(
      q ? `/api/core/records?q=${encodeURIComponent(q)}` : "/api/core/records"
    ),
  listQuarantine: () => request<QuarantinedRecordItem[]>("/api/core/quarantine"),
  getEvidence: (evidenceId: string) =>
    request<EvidenceDetailItem>(`/api/core/evidence/${evidenceId}`),
  listProxies: () => request<ProxyItem[]>("/api/core/proxies"),
  checkAllProxies: () => request<ProxyItem[]>("/api/core/proxies/check-all", { method: "POST" }),
  toggleProxy: (proxyId: string) =>
    request<ProxyItem>(`/api/core/proxies/${proxyId}/toggle`, { method: "POST" }),
  aiStatus: () => request<AIStatusResponse>("/api/core/ai/status"),
  triggerAiAnalyze: (job_id?: string) =>
    request<{ total: number; completed: number; unconfigured: number; failed: number }>(
      "/api/core/ai/analyze",
      { method: "POST", body: JSON.stringify({ job_id: job_id ?? null }) }
    ),
  listAiInsights: () => request<AIInsightItem[]>("/api/core/ai/insights"),
};
