import { ApiError } from "./api";
import type { AutoDetectRecipe } from "./coreV6Api";

export interface NoCssExtractResponse {
  url: string;
  fields: string[];
  rows: Record<string, string | null>[];
  row_count: number;
  content_hash: string;
  render_mode: "http" | "js";
  http_status: number;
  access_wall?: "login_walled" | "captcha_blocked" | null;
}

export interface BatchMarkdownPageItem {
  url: string;
  title: string;
  markdown: string;
  estimated_raw_tokens: number;
  estimated_md_tokens: number;
  content_hash: string;
  http_status: number;
}

export interface BatchMarkdownResponse {
  pages: BatchMarkdownPageItem[];
  merged_markdown: string;
  total_raw_tokens: number;
  total_md_tokens: number;
  token_savings_pct: number;
  failed_urls: Array<{ url: string; error: string }>;
}

export interface JobDriftResponse {
  job_id: string;
  source_id: string;
  accepted_count: number;
  quarantined_count: number;
  previous_job_id: string | null;
  previous_accepted_count: number | null;
  drop_pct: number | null;
  drift_detected: boolean;
  reason: string | null;
  has_saved_html: boolean;
  evidence_count: number;
  current_configuration: Record<string, unknown>;
  suggested_recipe: AutoDetectRecipe | null;
}

export interface JobReplayPayload {
  item_selector: string;
  title_selector?: string;
  link_selector?: string;
  required_fields?: string[];
  extra_selectors?: Record<string, string>;
}

export interface JobReplayResponse {
  job_id: string;
  replayed_evidence_count: number;
  newly_accepted_count: number;
  remaining_quarantined_count: number;
  network_requests_made: number;
}

export interface CoreApiKeyItem {
  id: string;
  name: string;
  key_prefix: string;
  usage_count: number;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface CoreApiKeyCreateResponse extends CoreApiKeyItem {
  raw_key: string;
}

async function v8Request<T>(path: string, init?: RequestInit): Promise<T> {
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

export const coreV8Api = {
  extractNoCssTable: (payload: {
    url: string;
    fields: string[];
    render_mode?: "http" | "js";
    proxy_mode?: string;
  }) =>
    v8Request<NoCssExtractResponse>("/api/core/scrape/extract", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  batchMarkdownPack: (payload: {
    urls: string[];
    render_mode?: "http" | "js";
    proxy_mode?: string;
  }) =>
    v8Request<BatchMarkdownResponse>("/api/core/scrape/batch-markdown", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getJobDrift: (jobId: string) =>
    v8Request<JobDriftResponse>(`/api/core/jobs/${jobId}/drift`),

  replayJobOffline: (jobId: string, payload: JobReplayPayload) =>
    v8Request<JobReplayResponse>(`/api/core/jobs/${jobId}/replay`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listApiKeys: () => v8Request<CoreApiKeyItem[]>("/api/core/api-keys"),

  createApiKey: (name: string) =>
    v8Request<CoreApiKeyCreateResponse>("/api/core/api-keys", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  revokeApiKey: (keyId: string) =>
    v8Request<void>(`/api/core/api-keys/${keyId}`, {
      method: "DELETE",
    }),
};
