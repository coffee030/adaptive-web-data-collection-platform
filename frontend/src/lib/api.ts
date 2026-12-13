import { requestJson } from "./request";

export { ApiError } from "./request";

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

export interface ProfileConfig {
  start_url: string;
  item_selector: string;
  fields: Record<string, string>;
  required_fields?: string[];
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
  domain_prompt?: string | null;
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
  next_url?: string | null;
  created_at: string;
  updated_at: string;
  source_name?: string;
  is_fixture?: boolean;
  target_label?: string;
  duration_ms?: number | null;
}

export interface JobInspectResponse {
  job: JobItem;
  profile_configuration: Record<string, unknown>;
  records: AcceptedRecordItem[];
  quarantined: QuarantinedRecordItem[];
  events: ExecutionEventItem[];
  evidences: {
    id: string;
    url: string;
    http_status: number;
    content_hash: string;
    byte_size: number;
    captured_at: string;
  }[];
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
  auto_detected?: boolean;
  fallback_models?: string[];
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

export interface CommercialEvidenceItem {
  id: string;
  company_id: string;
  creator_name: string;
  platform: string;
  deliverable: string;
  market: string;
  verified_linkage: boolean;
  median_views: number | null;
  interaction_rate: number | null;
  hk_audience_share: number | null;
  quote_hkd: number | null;
  quote_type: string;
  valid_until: string;
  withdrawn_at: string | null;
  source_reference: string;
  created_at: string;
}

export interface AllocationPlan {
  status: string;
  budget_hkd: number;
  total_allocated_hkd: number;
  unallocated_hkd: number;
  total_utility: number;
  estimated_impressions: number;
  selected: {
    evidence_id: string;
    creator_name: string;
    platform: string;
    deliverable: string;
    quote_hkd: number;
    median_views: number;
    hk_audience_share: number;
    interaction_rate: number;
    utility: number;
    source_reference: string;
  }[];
}

export interface ExecutionEventItem {
  id: string;
  job_id: string;
  stage: string;
  level: string;
  message: string;
  details: Record<string, unknown>;
  occurred_at: string;
}

export interface PaybackScenarioItem {
  label: string;
  basis: string;
  expected_views?: number;
  expected_clicks: number;
  expected_conversions: number;
  attributed_revenue_hkd: number;
  contribution_profit_hkd: number;
  net_profit_hkd?: number;
  break_even_orders?: number | null;
  effective_cpm_hkd?: number | null;
  effective_cpc_hkd?: number | null;
  effective_cpa_hkd?: number | null;
  roas: number | null;
  contribution_roi: number | null;
  payback_days: number | null;
  payback_weeks: number | null;
  breaks_even_in_window: boolean;
}

export interface KolMoneyBreakdownItem {
  creator_name: string;
  platform: string;
  active_media: string[];
  recommended_format: string;
  sample_url: string;
  pricing_basis: string;
  quote_hkd: number;
  spend_share_pct: number;
  expected_views: number;
  cpm_hkd: number | null;
  expected_clicks: number;
  cpc_hkd: number | null;
  expected_orders: number;
  expected_revenue_hkd: number;
  gross_profit_hkd: number;
  net_profit_hkd: number;
  individual_roas: number | null;
  individual_roi_pct: number | null;
  hk_audience_share: number;
  interaction_rate: number;
  rationale: string;
}

export interface PaybackCurvePoint {
  day: number;
  label: string;
  cumulative_profit_hkd: number;
  spend_hkd: number;
  net_position_hkd: number;
}

export interface CatalogSubcategory {
  id: string;
  name: string;
  label_zh: string;
  suggested_keyword: string;
}

export interface CatalogCategory {
  id: string;
  name: string;
  label_zh: string;
  cpm_hkd: number;
  best_platform: string;
  avg_order_hkd?: number;
  margin?: number;
  subcategories?: CatalogSubcategory[];
}

export interface CatalogPlatform {
  id: string;
  name: string;
  label_zh: string;
  data_mode: "live_scraped" | "cross_platform_strategy";
  badge: string;
  cpm_multiplier: number;
  ctr_multiplier: number;
  strength: string;
  recommended_for: string;
}

export interface HarbourlineCatalog {
  categories: CatalogCategory[];
  platforms: CatalogPlatform[];
}

export interface KolRecommendationItem {
  creator_name: string;
  platform: string;
  channel_url?: string | null;
  social_links?: Record<string, string>;
  social_profiles?: Record<
    string,
    { url?: string; status?: string; title?: string; snippet?: string }
  >;
  social_enrichment_status?: string;
  creator_tier?: "nano" | "micro" | "mid" | "macro" | string;
  sample_title: string;
  sample_url: string;
  published_at: string | null;
  observed_views: number | null;
  videos_found: number;
  all_videos?: {
    title: string;
    url: string;
    views: number | null;
    published_at: string | null;
  }[];
  quote_hkd: number;
  pricing_basis: "verified_track_b" | "market_estimate";
  track_b_reference: string | null;
  hk_audience_share: number;
  interaction_rate: number;
  brand_safety?: "low_risk" | "review_recommended";
  raw_evidence_id: string;
  record_id: string;
  recommended_format: string;
  captured_at?: string | null;
  age_hours?: number | null;
  freshness_status?: "fresh" | "aging" | "stale";
  ai_insight: {
    status: string;
    summary: string | null;
    brand_fit_notes: string | null;
    hk_relevance_score: number | null;
    creator_style: string | null;
    topics: string[];
    risk_flags: string[];
  } | null;
}

export interface DecisionReport {
  query: {
    sector: string;
    sector_label_zh?: string;
    keyword: string;
    goal: string;
    language: string;
    budget_hkd: number;
    platforms?: string[];
    product_price_hkd?: number | null;
    target_audience?: string | null;
    content_format?: string | null;
    creator_tier?: string | null;
    recency_window?: string | null;
  };
  brief_context?: {
    goal: string;
    product_price_hkd: number;
    target_audience: string;
    content_format: string;
    creator_tier: string;
    recency_window?: string;
  };
  assumptions?: {
    aov_hkd: number;
    margin_pct: number;
    ctr_pct: number;
    cvr_pct: number;
  };
  provenance: {
    linked_job_id: string;
    total_scraped_records: number;
    kol_videos_scraped: number;
    hk_editorial_articles_scraped: number;
    ai_configured: boolean;
    freshness_summary?: {
      fresh: number;
      aging: number;
      stale: number;
    };
  };
  executive_summary: {
    recommended_platform: string;
    selected_kol_count: number;
    allocated_budget_hkd: number;
    expected_impressions: number;
    expected_clicks: number;
    expected_conversions: number;
    expected_revenue_hkd?: number;
    net_profit_hkd?: number;
    break_even_orders?: number | null;
    expected_roas: number | null;
    expected_roi: number | null;
    payback_days: number | null;
    payback_weeks: number | null;
  };
  sector_trends: {
    signal_count: number;
    median_kol_views: number | null;
    recommended_formats: string[];
    editorial_headlines: {
      title: string;
      publisher: string;
      url: string;
      published_at: string | null;
    }[];
  };
  platform_matrix: {
    platform: string;
    label_zh?: string;
    data_mode?: string;
    badge?: string;
    fit_score: number;
    est_cpm_hkd: number;
    est_ctr_pct: number;
    strength: string;
    recommended_for: string;
  }[];
  kol_recommendations: KolRecommendationItem[];
  kol_breakdown?: KolMoneyBreakdownItem[];
  full_plan: AllocationPlan;
  test_plan: AllocationPlan;
  scenarios: {
    conservative: PaybackScenarioItem;
    base: PaybackScenarioItem;
    optimistic: PaybackScenarioItem;
  };
  payback_curve?: PaybackCurvePoint[];
}

export interface SimulatedPlanResponse {
  selected_count: number;
  budget_hkd: number;
  total_spend_hkd: number;
  remaining_budget_hkd: number;
  over_budget_hkd: number;
  utilization_pct: number;
  estimated_impressions: number;
  assumptions?: {
    aov_hkd: number;
    margin_pct: number;
    ctr_pct: number;
    cvr_pct: number;
  };
  scenarios: {
    conservative: PaybackScenarioItem;
    base: PaybackScenarioItem;
    optimistic: PaybackScenarioItem;
  };
  payback_curve: PaybackCurvePoint[];
  platform_breakdown: {
    platform: string;
    label_zh: string;
    data_mode: string;
    share_pct: number;
    allocated_hkd: number;
  }[];
  kol_breakdown?: KolMoneyBreakdownItem[];
}

export interface SavedCampaignPlan {
  id: string;
  company_id: string;
  name: string;
  sector: string;
  keyword: string;
  platforms: string[];
  budget_hkd: number;
  goal: string;
  linked_run_id: string | null;
  selected_kols: {
    creator_name: string;
    platform: string;
    quote_hkd: number;
    observed_views: number | null;
    pricing_basis?: string;
  }[];
  predicted_summary: {
    total_spend_hkd?: number;
    expected_impressions?: number;
    expected_clicks?: number;
    expected_conversions?: number;
    expected_roas?: number | null;
    payback_days?: number | null;
  };
  actual_spend_hkd: number | null;
  actual_clicks: number | null;
  actual_conversions: number | null;
  actual_revenue_hkd: number | null;
  actual_roas: number | null;
  actual_notes: string | null;
  actuals_recorded_at: string | null;
  created_at: string;
}

export interface CoreTelemetryOverview {
  total_jobs: number;
  status_counts: Record<string, number>;
  total_accepted: number;
  total_quarantined: number;
  total_duplicates: number;
  job_series: {
    job: string;
    accepted: number;
    quarantined: number;
    pages: number;
    status: string;
  }[];
  proxies: {
    id: string;
    name: string;
    health_status: string;
    last_latency_ms: number | null;
    is_enabled: boolean;
  }[];
  nfr01_benchmark: {
    workers: string;
    jobs_per_sec: number;
    speedup: number;
    target: number;
  }[];
}

export interface AnalyzeCampaignResponse {
  run_id: string;
  cached: boolean;
  report: DecisionReport;
  created_at: string;
}

export interface ParsedBriefResponse {
  brief_text: string;
  language: "Cantonese" | "English";
  keyword: string;
  sector: string;
  sector_label_zh: string;
  goal: string;
  mandatory_constraints: {
    budget_hkd: number;
    product_price_hkd: number;
    platforms: string[];
    market: string;
  };
  preferences: {
    creator_tier: string;
    content_format: string;
    target_audience: string;
    recency_window: "30d" | "6m" | "12m" | "any";
  };
  defaults_applied: string[];
  field_sources: Record<string, string>;
  parser_mode: string;
}

export interface RefreshStaleResponse {
  refreshed: boolean;
  stale_count: number;
  aging_count: number;
  fresh_count: number;
  refreshed_count: number;
  job_id: string | null;
  run_id: string | null;
  report: DecisionReport | null;
}

export interface WorkerControlStatus {
  broker_reachable: boolean;
  online_workers: number;
  total_concurrency: number;
  workers: {
    name: string;
    max_concurrency: number;
    active_tasks: number;
    processes: number;
  }[];
  min_concurrency: number;
  max_concurrency: number;
}

export interface ScheduledJobItem {
  id: string;
  name: string;
  source_id: string;
  source_name: string;
  interval_minutes: number;
  cron_expr: string | null;
  keyword_override?: string | null;
  proxy_mode?: string;
  max_items?: number;
  is_enabled: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  last_job_id: string | null;
  last_job_status?: string | null;
  created_at: string;
}

export interface ProxyFailoverDemoResponse {
  ok: boolean;
  failover_triggered: boolean;
  failed_node?: string;
  active_route: string;
  steps: {
    node: string;
    proxy_url?: string;
    status: string;
    latency_ms?: number;
    detail: string;
  }[];
}

export interface CopilotToolSpec {
  name: string;
  scope: string;
  method: string;
  path: string;
  description: string;
  parameters: Record<string, string>;
}

export interface CopilotToolCallCard {
  tool_name: string;
  arguments: Record<string, unknown>;
  http_endpoint: string;
  status: "ok" | "forbidden" | "error";
  duration_ms: number;
  summary: string;
  data: unknown;
}

export interface CopilotChatResponse {
  reply: string;
  provider: string;
  model: string;
  tool_calls: CopilotToolCallCard[];
}

export const api = {
  health: () => requestJson<HealthStatus>("/api/health"),
  me: () => requestJson<UserProfile>("/api/auth/me"),
  login: (username: string, password: string) =>
    requestJson<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => requestJson<void>("/api/auth/logout", { method: "POST" }),
  coreOverview: () => requestJson<CoreOverview>("/api/core/overview"),
  listSources: (includeFixtures = false) =>
    requestJson<SourceItem[]>(`/api/core/sources?include_fixtures=${includeFixtures}`),
  listJobs: (includeFixtures = false) =>
    requestJson<JobItem[]>(`/api/core/jobs?include_fixtures=${includeFixtures}`),
  inspectJob: (jobId: string) => requestJson<JobInspectResponse>(`/api/core/jobs/${jobId}/inspect`),
  triggerLiveScrape: (payload: {
    keyword: string;
    sector?: string;
    language?: "Cantonese" | "English";
    max_pages?: number;
    proxy_mode?: string;
  }) =>
    requestJson<{ job: JobItem; accepted_count: number }>("/api/core/scrape/live", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  controlJob: (jobId: string, action: "pause" | "resume" | "cancel") =>
    requestJson<JobItem>(`/api/core/jobs/${jobId}/${action}`, { method: "POST" }),
  getEvidence: (evidenceId: string) =>
    requestJson<EvidenceDetailItem>(`/api/core/evidence/${evidenceId}`),
  listProxies: () => requestJson<ProxyItem[]>("/api/core/proxies"),
  checkAllProxies: () => requestJson<ProxyItem[]>("/api/core/proxies/check-all", { method: "POST" }),
  aiStatus: () => requestJson<AIStatusResponse>("/api/core/ai/status"),
  triggerAiAnalyze: (job_id?: string) =>
    requestJson<{ total: number; completed: number; unconfigured: number; failed: number }>(
      "/api/core/ai/analyze",
      { method: "POST", body: JSON.stringify({ job_id: job_id ?? null }) }
    ),
  listAiInsights: () => requestJson<AIInsightItem[]>("/api/core/ai/insights"),
  listCommercialEvidence: () => requestJson<CommercialEvidenceItem[]>("/api/harbourline/evidence"),
  withdrawCommercialEvidence: (id: string) =>
    requestJson<CommercialEvidenceItem>(`/api/harbourline/evidence/${id}/withdraw`, {
      method: "POST",
    }),
  parseBrief: (payload: {
    brief_text: string;
    language?: "Cantonese" | "English";
    use_llm_polish?: boolean;
  }) =>
    requestJson<ParsedBriefResponse>("/api/harbourline/parse-brief", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  analyzeCampaign: (payload: {
    sector: string;
    keyword: string;
    budget_hkd: number;
    goal: string;
    language: "Cantonese" | "English";
    platforms?: string[];
    product_price_hkd?: number;
    target_audience?: string;
    content_format?: string;
    creator_tier?: string;
    recency_window?: "30d" | "6m" | "12m" | "any";
    force_refresh?: boolean;
  }) =>
    requestJson<AnalyzeCampaignResponse>("/api/harbourline/analyze", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  refreshStale: (payload: {
    run_id?: string;
    keyword?: string;
    sector?: string;
    language?: "Cantonese" | "English";
    platforms?: string[];
    recency_window?: "30d" | "6m" | "12m" | "any";
    stale_after_hours?: number;
    force?: boolean;
  }) =>
    requestJson<RefreshStaleResponse>("/api/harbourline/refresh-stale", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getHarbourlineCatalog: () => requestJson<HarbourlineCatalog>("/api/harbourline/catalog"),
  listCampaignPlans: () => requestJson<SavedCampaignPlan[]>("/api/harbourline/plans"),
  createCampaignPlan: (payload: {
    name: string;
    sector: string;
    keyword: string;
    platforms: string[];
    budget_hkd: number;
    goal: string;
    linked_run_id?: string | null;
    selected_kols: Record<string, unknown>[];
    predicted_summary: Record<string, unknown>;
  }) =>
    requestJson<SavedCampaignPlan>("/api/harbourline/plans", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePlanActuals: (
    planId: string,
    payload: {
      actual_spend_hkd: number;
      actual_clicks: number;
      actual_conversions: number;
      actual_revenue_hkd: number;
      actual_notes?: string;
    }
  ) =>
    requestJson<SavedCampaignPlan>(`/api/harbourline/plans/${planId}/actuals`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteCampaignPlan: (planId: string) =>
    requestJson<void>(`/api/harbourline/plans/${planId}`, { method: "DELETE" }),
  upgradeKolQuote: (runId: string, creator_name: string, quote_hkd: number) =>
    requestJson<{ run_id: string; report: DecisionReport }>(`/api/harbourline/analyze/${runId}/quote`, {
      method: "POST",
      body: JSON.stringify({
        creator_name,
        quote_hkd,
        source_reference: "Advertiser Confirmed Firm Quote",
      }),
    }),
  coreTelemetryOverview: () => requestJson<CoreTelemetryOverview>("/api/core/telemetry/overview"),
  updateSourceSettings: (
    sourceId: string,
    payload: { rate_limit_ms?: number; req_per_min?: number; domain_prompt?: string }
  ) =>
    requestJson<SourceItem>(`/api/core/sources/${sourceId}/settings`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getWorkerControl: () => requestJson<WorkerControlStatus>("/api/core/workers/control"),
  setWorkerConcurrency: (target_concurrency: number) =>
    requestJson<{
      ok: boolean;
      target_concurrency: number;
      adjusted: Record<string, unknown>[];
      message: string;
    }>("/api/core/workers/concurrency", {
      method: "POST",
      body: JSON.stringify({ target_concurrency }),
    }),
  proxyFailoverDemo: () =>
    requestJson<ProxyFailoverDemoResponse>("/api/core/proxies/failover-demo", { method: "POST" }),
  listSchedules: (includeFixtures = false) =>
    requestJson<ScheduledJobItem[]>(`/api/core/schedules?include_fixtures=${includeFixtures}`),
  createSchedule: (payload: {
    name: string;
    source_id: string;
    interval_minutes: number;
    cron_expr?: string;
    keyword_override?: string;
    proxy_mode?: string;
    max_items?: number;
  }) =>
    requestJson<ScheduledJobItem>("/api/core/schedules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  toggleSchedule: (id: string) =>
    requestJson<ScheduledJobItem>(`/api/core/schedules/${id}/toggle`, { method: "POST" }),
  runScheduleNow: (id: string, runInline = false) =>
    requestJson<JobItem>(`/api/core/schedules/${id}/run-now?run_inline=${runInline}`, {
      method: "POST",
    }),
  deleteSchedule: (id: string) =>
    requestJson<void>(`/api/core/schedules/${id}`, { method: "DELETE" }),
  analyzeSingleCreator: (runId: string, recordId: string) =>
    requestJson<{
      status: string;
      provider: string;
      model: string;
      summary: string | null;
      brand_fit_notes: string | null;
      hk_relevance_score: number | null;
      creator_style: string | null;
      topics: string[];
      risk_flags: string[];
      error_message: string | null;
    }>(`/api/harbourline/analyze/${runId}/creator-ai/${recordId}`, { method: "POST" }),
  copilotTools: () =>
    requestJson<{
      configured: boolean;
      provider: string;
      model: string;
      auto_detected: boolean;
      tools: CopilotToolSpec[];
    }>("/api/copilot/tools"),
  copilotChat: (message: string, history: { role: "user" | "assistant"; content: string }[]) =>
    requestJson<CopilotChatResponse>("/api/copilot/chat", {
      method: "POST",
      body: JSON.stringify({ message, history }),
    }),
};
