import { type JobItem, type PreviewResponse } from "./api";
import { requestJson } from "./request";

export interface AutoDetectRecipe {
  label: string;
  item_selector: string;
  fields: Record<string, string>;
  required_fields?: string[];
  next_page_selector?: string;
  sample_count: number;
  valid_count: number;
  sample_rows: Record<string, unknown>[];
}

export interface AutoDetectResponse {
  url: string;
  render_mode: "http" | "js";
  http_status: number;
  byte_size: number;
  content_hash: string;
  next_page_selector: string;
  recipes: AutoDetectRecipe[];
}

export interface JobDiffItem {
  record_id: string;
  url: string;
  title?: string | null;
  payload: Record<string, unknown>;
}

export interface JobDiffChangedItem {
  record_id: string;
  previous_record_id: string;
  url: string;
  title?: string | null;
  changes: Record<string, { old: unknown; new: unknown }>;
  payload: Record<string, unknown>;
}

export interface JobDiffResponse {
  job_id: string;
  source_id: string;
  previous_job_id: string | null;
  previous_created_at: string | null;
  has_previous: boolean;
  summary: {
    added_count: number;
    changed_count: number;
    removed_count: number;
    unchanged_count: number;
  };
  added: JobDiffItem[];
  changed: JobDiffChangedItem[];
  removed: JobDiffItem[];
  unchanged_count: number;
}

export interface ReclaimStaleResponse {
  reclaimed_count: number;
  reclaimed_job_ids: string[];
}

export interface CorePreviewV6Response extends PreviewResponse {
  render_mode?: "http" | "js";
  max_depth?: number;
  discovered_links_count?: number;
  sample_discovered_links?: string[];
}

export interface CustomScrapeV6PreviewPayload {
  start_url: string;
  item_selector: string;
  fields: Record<string, string>;
  required_fields?: string[];
  next_page_selector?: string;
  max_pages?: number;
  max_depth?: number;
  link_selector?: string;
  proxy_mode?: string;
  render_mode?: "http" | "js";
}

export interface CustomScrapeV6RunPayload extends CustomScrapeV6PreviewPayload {
  source_name?: string;
  domain_prompt?: string;
  run_inline?: boolean;
}

export interface MarkdownScrapeResponse {
  url: string;
  title: string;
  markdown: string;
  raw_html_bytes: number;
  markdown_bytes: number;
  estimated_raw_tokens: number;
  estimated_md_tokens: number;
  token_savings_pct: number;
  content_hash: string;
  render_mode: "http" | "js";
  http_status: number;
}

export interface SiteMapUrlItem {
  url: string;
  source: "sitemap" | "page" | string;
  path: string;
}

export interface SiteMapResponse {
  origin: string;
  start_url: string;
  sitemap_found: boolean;
  total_urls: number;
  urls: SiteMapUrlItem[];
}

export interface WebhookEndpointItem {
  id: string;
  name: string;
  target_url: string;
  source_id: string | null;
  source_name: string | null;
  events: string[];
  is_enabled: boolean;
  last_status_code: number | null;
  last_triggered_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface WebhookCreatePayload {
  name: string;
  target_url: string;
  source_id?: string | null;
  events?: string[];
  is_enabled?: boolean;
}

export interface WebhookTestResponse {
  ok: boolean;
  webhook_id: string;
  event: string;
  status_code: number | null;
  signature: string;
  error: string | null;
  webhook: WebhookEndpointItem;
}

export const coreV6Api = {
  autoDetectSelectors: (payload: {
    start_url: string;
    render_mode?: "http" | "js";
    proxy_mode?: string;
  }) =>
    requestJson<AutoDetectResponse>("/api/core/scrape/auto-detect", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  customScrapePreview: (payload: CustomScrapeV6PreviewPayload) =>
    requestJson<CorePreviewV6Response>("/api/core/scrape/custom-preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  customScrapeRun: (payload: CustomScrapeV6RunPayload) =>
    requestJson<JobItem>("/api/core/scrape/custom-run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getJobDiff: (jobId: string, previousJobId?: string, notifyWebhooks = false) => {
    const params = new URLSearchParams();
    if (previousJobId) params.set("previous_job_id", previousJobId);
    if (notifyWebhooks) params.set("notify_webhooks", "true");
    const qs = params.toString();
    return requestJson<JobDiffResponse>(
      qs ? `/api/core/jobs/${jobId}/diff?${qs}` : `/api/core/jobs/${jobId}/diff`
    );
  },

  reclaimStaleLeases: () =>
    requestJson<ReclaimStaleResponse>("/api/core/jobs/reclaim-stale", {
      method: "POST",
    }),

  scrapeMarkdown: (payload: {
    start_url: string;
    render_mode?: "http" | "js";
    proxy_mode?: string;
  }) =>
    requestJson<MarkdownScrapeResponse>("/api/core/scrape/markdown", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  mapSite: (payload: {
    start_url: string;
    max_urls?: number;
    proxy_mode?: string;
  }) =>
    requestJson<SiteMapResponse>("/api/core/scrape/map", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listWebhooks: () => requestJson<WebhookEndpointItem[]>("/api/core/webhooks"),

  createWebhook: (payload: WebhookCreatePayload) =>
    requestJson<WebhookEndpointItem>("/api/core/webhooks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteWebhook: (webhookId: string) =>
    requestJson<void>(`/api/core/webhooks/${webhookId}`, {
      method: "DELETE",
    }),

  testWebhook: (webhookId: string) =>
    requestJson<WebhookTestResponse>(`/api/core/webhooks/${webhookId}/test`, {
      method: "POST",
    }),
};
