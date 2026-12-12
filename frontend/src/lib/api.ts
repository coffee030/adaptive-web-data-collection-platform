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

export interface DiscoveryCardItem {
  record_id: string;
  captured_at?: string | null;
  age_hours?: number | null;
  freshness_status?: "fresh" | "aging" | "stale";
  videos_found?: number;
  video_history?: {
    title: string;
    url: string;
    views: number | null;
    published_at: string | null;
    captured_at?: string | null;
  }[];
  social_links?: Record<string, string>;
  observed_track_a: {
    title: string;
    creator: string | null;
    views: number | null;
    published_at: string | null;
    url: string;
    job_id: string;
    raw_evidence_id: string;
    config_hash: string;
  };
  ai_insight: {
    status: string;
    provider: string;
    model: string;
    topics: string[];
    language: string | null;
    hk_relevance_score: number | null;
    summary: string | null;
    brand_fit_notes: string | null;
  } | null;
  commercial_track_b: {
    evidence_id: string;
    verified_linkage: boolean;
    quote_hkd: number | null;
    quote_type: string;
    platform: string;
    deliverable: string;
    hk_audience_share: number | null;
    source_reference: string;
  } | null;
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

export interface ScenarioResult {
  basis: string;
  expected_clicks: number;
  expected_conversions: number;
  attributed_revenue_hkd: number;
  roas: number | null;
  contribution_roi: number | null;
}

export interface ResearchRunItem {
  id: string;
  company_id: string;
  mode: string;
  phase: string;
  brief_text: string;
  confirmed_criteria: {
    market: string;
    platform: string;
    deliverable: string;
    full_budget_hkd: number;
    test_budget_hkd: number;
  };
  hybrid_consent: boolean;
  linked_job_id: string | null;
  findings: {
    track_a_leads_available: number;
    ai_insights_completed: number;
    eligible_commercial_count: number;
    excluded_commercial: {
      evidence_id: string;
      creator_name: string;
      quote_hkd: number | null;
      quote_type: string;
      reasons: string[];
    }[];
    hybrid_note: string;
    remaining_gaps: string[];
  };
  allocation_result: {
    full_plan: AllocationPlan;
    test_plan: AllocationPlan;
    default_scenario: ScenarioResult;
  };
  created_at: string;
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

export interface McpCatalogResponse {
  transport: string;
  db_isolation: string;
  tool_count: number;
  tools: {
    name: string;
    group: string;
    scope: string;
    http_endpoint: string;
    description: string;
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
  listSources: (includeFixtures = false) =>
    request<SourceItem[]>(`/api/core/sources?include_fixtures=${includeFixtures}`),
  runPreview: (source_id: string, configuration: ProfileConfig) =>
    request<PreviewResponse>("/api/core/preview", {
      method: "POST",
      body: JSON.stringify({ source_id, configuration }),
    }),
  listJobs: (includeFixtures = false) =>
    request<JobItem[]>(`/api/core/jobs?include_fixtures=${includeFixtures}`),
  inspectJob: (jobId: string) => request<JobInspectResponse>(`/api/core/jobs/${jobId}/inspect`),
  triggerLiveScrape: (payload: {
    keyword: string;
    sector?: string;
    language?: "Cantonese" | "English";
    max_pages?: number;
    proxy_mode?: string;
  }) =>
    request<{ job: JobItem; accepted_count: number }>("/api/core/scrape/live", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  customScrapePreview: (payload: {
    start_url: string;
    item_selector: string;
    fields: Record<string, string>;
    required_fields?: string[];
    next_page_selector?: string;
    max_pages?: number;
    proxy_mode?: string;
    render_mode?: "http" | "js";
  }) =>
    request<PreviewResponse>("/api/core/scrape/custom-preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  customScrapeRun: (payload: {
    source_name?: string;
    domain_prompt?: string;
    start_url: string;
    item_selector: string;
    fields: Record<string, string>;
    required_fields?: string[];
    next_page_selector?: string;
    max_pages?: number;
    proxy_mode?: string;
    render_mode?: "http" | "js";
    run_inline?: boolean;
  }) =>
    request<JobItem>("/api/core/scrape/custom-run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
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
  discovery: (q?: string) =>
    request<DiscoveryCardItem[]>(
      q ? `/api/harbourline/discovery?q=${encodeURIComponent(q)}` : "/api/harbourline/discovery"
    ),
  listCommercialEvidence: () => request<CommercialEvidenceItem[]>("/api/harbourline/evidence"),
  intakeCommercialEvidence: (payload: {
    creator_name: string;
    platform: string;
    deliverable: string;
    market: string;
    verified_linkage: boolean;
    median_views: number;
    interaction_rate: number;
    hk_audience_share: number;
    quote_hkd: number;
    quote_type: "firm" | "indicative";
    source_reference: string;
  }) =>
    request<CommercialEvidenceItem>("/api/harbourline/evidence", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  withdrawCommercialEvidence: (id: string) =>
    request<CommercialEvidenceItem>(`/api/harbourline/evidence/${id}/withdraw`, {
      method: "POST",
    }),
  runResearch: (payload: {
    brief_text: string;
    market: string;
    platform: string;
    deliverable: string;
    full_budget_hkd: number;
    test_budget_hkd: number;
    mode: "standard" | "local_agent" | "hybrid";
    hybrid_consent: boolean;
  }) =>
    request<ResearchRunItem>("/api/harbourline/research/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listResearchRuns: () => request<ResearchRunItem[]>("/api/harbourline/research/runs"),
  calculateScenario: (payload: {
    impressions: number;
    ctr: number;
    cvr: number;
    value_per_conversion_hkd: number;
    spend_hkd: number;
    contribution_margin: number;
  }) =>
    request<PaybackScenarioItem>("/api/harbourline/scenario", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  parseBrief: (payload: {
    brief_text: string;
    language?: "Cantonese" | "English";
    use_llm_polish?: boolean;
  }) =>
    request<ParsedBriefResponse>("/api/harbourline/parse-brief", {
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
    request<AnalyzeCampaignResponse>("/api/harbourline/analyze", {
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
    request<RefreshStaleResponse>("/api/harbourline/refresh-stale", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getHarbourlineCatalog: () => request<HarbourlineCatalog>("/api/harbourline/catalog"),
  simulatePlan: (payload: {
    sector: string;
    budget_hkd: number;
    platforms: string[];
    selected_kols: {
      creator_name: string;
      platform: string;
      quote_hkd: number;
      observed_views: number | null;
      pricing_basis?: string;
      hk_audience_share?: number;
      interaction_rate?: number;
      recommended_format?: string;
      sample_url?: string;
      rationale?: string;
    }[];
    ctr_override?: number;
    cvr_override?: number;
    aov_override?: number;
    margin_override?: number;
  }) =>
    request<SimulatedPlanResponse>("/api/harbourline/simulate-plan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listCampaignPlans: () => request<SavedCampaignPlan[]>("/api/harbourline/plans"),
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
    request<SavedCampaignPlan>("/api/harbourline/plans", {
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
    request<SavedCampaignPlan>(`/api/harbourline/plans/${planId}/actuals`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteCampaignPlan: (planId: string) =>
    request<void>(`/api/harbourline/plans/${planId}`, { method: "DELETE" }),
  upgradeKolQuote: (runId: string, creator_name: string, quote_hkd: number) =>
    request<{ run_id: string; report: DecisionReport }>(`/api/harbourline/analyze/${runId}/quote`, {
      method: "POST",
      body: JSON.stringify({
        creator_name,
        quote_hkd,
        source_reference: "Advertiser Confirmed Firm Quote",
      }),
    }),
  listCoreEvents: (limit = 40) =>
    request<ExecutionEventItem[]>(`/api/core/events?limit=${limit}`),
  coreTelemetryOverview: () => request<CoreTelemetryOverview>("/api/core/telemetry/overview"),
  coreMcpCatalog: () => request<McpCatalogResponse>("/api/core/mcp/catalog"),
  updateSourceSettings: (
    sourceId: string,
    payload: { rate_limit_ms?: number; req_per_min?: number; domain_prompt?: string }
  ) =>
    request<SourceItem>(`/api/core/sources/${sourceId}/settings`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getWorkerControl: () => request<WorkerControlStatus>("/api/core/workers/control"),
  setWorkerConcurrency: (target_concurrency: number) =>
    request<{
      ok: boolean;
      target_concurrency: number;
      adjusted: Record<string, unknown>[];
      message: string;
    }>("/api/core/workers/concurrency", {
      method: "POST",
      body: JSON.stringify({ target_concurrency }),
    }),
  proxyFailoverDemo: () =>
    request<ProxyFailoverDemoResponse>("/api/core/proxies/failover-demo", { method: "POST" }),
  listSchedules: (includeFixtures = false) =>
    request<ScheduledJobItem[]>(`/api/core/schedules?include_fixtures=${includeFixtures}`),
  createSchedule: (payload: {
    name: string;
    source_id: string;
    interval_minutes: number;
    cron_expr?: string;
    keyword_override?: string;
    proxy_mode?: string;
    max_items?: number;
  }) =>
    request<ScheduledJobItem>("/api/core/schedules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  toggleSchedule: (id: string) =>
    request<ScheduledJobItem>(`/api/core/schedules/${id}/toggle`, { method: "POST" }),
  runScheduleNow: (id: string, runInline = false) =>
    request<JobItem>(`/api/core/schedules/${id}/run-now?run_inline=${runInline}`, {
      method: "POST",
    }),
  deleteSchedule: (id: string) =>
    request<void>(`/api/core/schedules/${id}`, { method: "DELETE" }),
  analyzeSingleCreator: (runId: string, recordId: string) =>
    request<{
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
    request<{
      configured: boolean;
      provider: string;
      model: string;
      auto_detected: boolean;
      tools: CopilotToolSpec[];
    }>("/api/copilot/tools"),
  copilotChat: (message: string, history: { role: "user" | "assistant"; content: string }[]) =>
    request<CopilotChatResponse>("/api/copilot/chat", {
      method: "POST",
      body: JSON.stringify({ message, history }),
    }),
};
