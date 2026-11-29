import { ApiError, apiGet, apiPost } from '../../lib/api';
import type { Brief } from './contracts';

export type DataMode = 'demo' | 'partner';
export const platformOptions = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', other: 'Other platform' } as const;
export const deliverableOptions = { video_integration: 'Video integration', dedicated_video: 'Dedicated video', short_video: 'Short video', social_post: 'Social post' } as const;
export const languageOptions = { en: 'English', 'zh-Hant': 'Traditional Chinese', yue: 'Cantonese', mix: 'Mixed language' } as const;
export type Platform = keyof typeof platformOptions;
type Deliverable = keyof typeof deliverableOptions;
type Language = keyof typeof languageOptions;

export interface EvidenceRef {
  dataset_id: string;
  origin: 'synthetic' | 'creator_profile' | 'creator_authored' | 'creator_quote' | 'creator_first_party_performance' | 'creator_opt_in_survey';
  attribution: string;
  row_id: string;
  reference: string;
  source_url?: string | null;
  observed_at: string;
  expires_at: string;
  reviewed?: true;
}
export interface Observed<T> { data: T; evidence: EvidenceRef }
export interface Measure {
  value: string | null;
  status: 'observed' | 'calculated' | 'estimated' | 'predicted' | 'assumed' | 'unavailable';
  observations: number | null;
}
export interface History {
  window_days: 7;
  median_views: Measure;
  median_interactions: Measure;
  interaction_rate: Measure;
  views_consistency?: Measure;
  interaction_consistency?: Measure;
}
export interface Quote {
  platform: Platform;
  deliverable: Deliverable;
  currency: string;
  amount_minor: number | null;
  valid_until: string;
  terms: string;
  quote_type?: 'firm' | 'indicative';
  observed_at?: string;
}
export interface Survey {
  platform: Platform;
  market: string;
  denominator: number | null;
  share: string | null;
  data_status: 'observed' | 'suppressed';
  period_start: string;
  period_end: string;
}
export interface PlatformAccount {
  platform: Platform;
  account_id: string;
  handle?: string;
  canonical_url?: string;
  identity_review?: 'verified-v1';
  reviewed_at?: string;
  review_ref?: string;
}
interface Post {
  id: string;
  platform: Platform;
  published_at: string;
  text: string;
  languages: Language[];
  reviewed_facts: string[];
  account_id?: string;
  format_review?: string;
}
export interface ContentEvidence {
  content: Observed<Post>;
  performance: Observed<{
    views: number | null;
    likes: number | null;
    comments: number | null;
    window_end: string;
    measurement?: {
      scope: 'organic' | 'paid' | 'combined' | 'unknown';
      definition: string | null;
      window_start: string;
    };
  }> | null;
  other_window?: ContentEvidence['performance'];
  non_comparable?: { observation: NonNullable<ContentEvidence['performance']>; reasons: string[] }[];
}
export type MatchBasis = 'name' | 'description' | 'post_text' | 'reviewed_topic' | 'related_content';
export type PerformanceAvailability = 'verified_organic' | 'legacy_unverified' | 'non_comparable' | 'unavailable';
export interface CreatorSummary {
  match_basis?: MatchBasis | null;
  profile: Observed<{ creator_id: string; name: string; description: string; accounts: PlatformAccount[] }>;
  post_count: number;
  pricing: 'available' | 'unknown';
  audience: 'available' | 'unknown';
  comparable_posts?: number;
  performance_availability?: PerformanceAvailability;
  verified_accounts?: number;
  latest_publication?: string | null;
}
export interface CreatorDetail extends CreatorSummary {
  comparison_basis?: 'verified-organic-v1';
  posts: ContentEvidence[];
  historical: History | null;
  historical_by_platform: Partial<Record<Platform, History>>;
  quotes: Observed<Quote>[];
  audiences: Observed<Survey>[];
  performance_basis?: Partial<Record<Platform, {
    scope: 'organic' | 'legacy_unverified'; definition: string | null; observations: number;
    availability?: PerformanceAvailability;
    first_publication: string | null; last_publication: string | null; last_observation: string | null;
  }>>;
  commercial_quotes?: Observed<Quote>[];
  commercial_quote_count?: number;
  past_audiences?: { platform: Platform; market: string; period_end: string; evidence: EvidenceRef }[];
  as_of?: string;
}
export interface CampaignRequest {
  description: string;
  objective: 'awareness' | 'engagement';
  budget_minor: number;
  currency: string;
  platform: Platform;
  deliverable: Deliverable;
  market?: string;
  minimum_market_share?: string;
  language?: Language;
  require_language: boolean;
  required_facts: string[];
  preferred_facts: string[];
  minimum_creators: number;
  maximum_creators: number;
  shortlist?: string[];
  category_labels?: string[];
}
export interface Recommendation {
  creator_id: string;
  name: string;
  profile_evidence: EvidenceRef;
  factors: Record<string, number | null>;
  factor_weights: Record<string, number>;
  evidence: ContentEvidence[];
  requirement_evidence: Record<string, EvidenceRef>;
  market_evidence: Observed<Survey> | null;
  quote: Observed<Quote> | null;
  historical: History;
  eligible: boolean;
  limitations: string[];
}
export interface DecisionStatus {
  decision_policy?: string;
  decision_blockers?: string[];
  comparison_eligible_creators?: number;
  comparison_required_creators?: number;
}

export function decisionReason(code: string) {
  const labels: Record<string, string> = {
    campaign_market_required: 'Specify the campaign market',
    campaign_outside_bound_policy: 'Campaign criteria fall outside the company decision policy',
    campaign_cap_outside_bound_policy: 'Budget differs from the bound campaign cap',
    eligible_comparison_creators_required: 'More eligible creators are required for comparison',
    verified_creator_account_required: 'Verified creator account required',
    reviewed_relevant_recent_content_required: 'Reviewed relevant recent content required',
    linked_reviewed_content_format_required: 'Linked and reviewed content format required',
    comparable_organic_performance_required: 'Comparable organic performance required',
    observed_market_survey_required: 'Observed market survey required',
    measurement_scope_paid: 'Paid traffic',
    measurement_scope_combined: 'Combined traffic',
    measurement_scope_unknown: 'Unknown traffic scope',
    measurement_purpose_review_required: 'Current purpose review required',
    legacy_measurement_basis: 'Legacy measurement basis',
    measurement_basis_unverified: 'Measurement basis unverified',
    incompatible_metric_definition: 'Incompatible metric definition',
    measurement_account_mismatch: 'Account does not match the publication',
    measurement_window_start_mismatch: 'Window start differs from publication',
    measurement_window_end_mismatch: 'Window end differs from the seven-day cutoff',
    measurement_counts_unavailable: 'Counts unavailable',
    confirmed_quote_unavailable: 'A current firm quote is required for this deliverable and currency',
    quote_exceeds_budget: 'The firm fee exceeds the confirmed budget cap',
    outside_confirmed_shortlist: 'Outside the confirmed candidate selection',
    campaign_platform_unavailable: 'Creator account unavailable for the confirmed platform',
    linked_content_purpose_review_required: 'Linked content requires current purpose review',
  };
  return labels[code] ?? code.replaceAll('_', ' ');
}

export interface CampaignResult extends DecisionStatus {
  allocation_export_receipt?: string | null;
  reviewed_count?: number;
  exclusions?: Record<string,number>;
  revision: string;
  state: 'available' | 'empty' | 'incomplete';
  mode: DataMode;
  as_of: string;
  retrieval: 'granite_int8' | 'character_tfidf';
  indexing: 'ready' | 'preparing' | 'fallback';
  categories: { source: 'suggested' | 'supplied'; labels: string[] };
  recommendations: Recommendation[];
  unavailable_shortlist_ids: string[];
  plan: { status: 'optimal' | 'infeasible' | 'search_limit'; selected: string[]; total_minor: number | null };
  campaign: CampaignRequest;
}
interface ScopeResult { mode: DataMode }
interface CatalogResult extends ScopeResult { page_revision?: string; total?: number; next_offset?: number; retrieval?: 'browse'|'granite_int8'|'character_tfidf'; activity?: { start: string; posts: number }[]; state: 'available' | 'empty'; creators: (CreatorSummary & { preview?: Observed<Post> | null })[] }
export interface ComparisonResult extends ScopeResult { state: 'available' | 'empty' | 'incomplete'; creators: CreatorDetail[]; unavailable_ids: string[] }
interface ProcessingResult extends ScopeResult { revision: string; state: 'empty' | 'preparing' | 'ready' | 'fallback'; eligible_datasets: number; indexed_datasets: number }
export interface ScenarioRequest {
  currency: string; impressions?: number; click_rate?: string; conversion_rate?: string;
  value_per_conversion_minor?: number; advertising_spend_minor?: number; campaign_cost_minor?: number;
  contribution_margin?: string; spend_minor?: number;
}
export interface ScenarioResult {
  basis: 'assumption_based'; assumptions: ScenarioRequest; clicks: Measure; conversions: Measure;
  attributed_revenue_minor: Measure; roas: Measure; roi: Measure;
}

const prefix = (mode: DataMode) => '/marketing/intelligence/' + mode;
function scoped<T extends ScopeResult>(result: T, mode: DataMode) {
  if (result?.mode !== mode) throw new ApiError('invalid-response');
  return result;
}
export const catalog = async (mode: DataMode, search: URLSearchParams, signal: AbortSignal) =>
  scoped(await apiGet<CatalogResult>(prefix(mode) + '/creators?' + search, signal), mode);
interface BriefOptions extends ScopeResult {
  platforms?: Partial<Record<Platform, {creators:number; posts:number; firm_quotes:number; measured_posts:number}>>;
  reviewed_facts: string[];
  quoted_deliverables: Deliverable[];
}
export const briefOptions = async (mode: DataMode, platform: Platform | '', signal: AbortSignal) =>
  scoped(await apiGet<BriefOptions>(prefix(mode) + '/brief-options' + (platform ? '?platform='+encodeURIComponent(platform) : ''), signal), mode);
export const creatorDetail = (mode: DataMode, id: string, signal: AbortSignal) =>
  apiGet<CreatorDetail>(prefix(mode) + '/creators/' + encodeURIComponent(id), signal);
export const compareCreators = async (mode: DataMode, ids: string[], signal: AbortSignal, platform?: Platform) =>
  scoped(await apiPost<ComparisonResult>(prefix(mode) + '/creators/compare', { creator_ids: ids, platform }, signal), mode);
interface ContentPage {
  posts: ContentEvidence[]; total: number; page_revision: string; next_offset: number | null;
}
export const creatorContent = (mode: DataMode, id: string, query: URLSearchParams, signal: AbortSignal) =>
  apiGet<ContentPage>(prefix(mode) + '/creators/' + encodeURIComponent(id) + '/content?' + query, signal);
interface ReadinessResult {
  as_of: string; decision_policy: string | null; platform: Platform; deliverable: Deliverable;
  market: string | null; budget_minor: number; currency: string; decision_blockers: string[];
  creators: { creator_id: string; state: 'eligible' | 'blocked' | 'unavailable' | 'outside_campaign'; limitations: string[] }[];
}
export const creatorReadiness = (id: string, ids: string[], signal: AbortSignal) =>
  apiPost<ReadinessResult>('/marketing/companies/research-runs/' + encodeURIComponent(id) + '/creator-readiness', { creator_ids: ids }, signal);
export async function runCampaign(mode: DataMode, input: CampaignRequest, signal: AbortSignal) {
  const report = scoped(await apiPost<CampaignResult>(prefix(mode) + '/campaign-briefs', input, signal, 30_000), mode);
  const visible = report.recommendations.every(candidate => visibleFor(mode, candidate.profile_evidence)
    && candidate.evidence.every(post => visibleFor(mode, post.content.evidence)
      && (!post.performance || visibleFor(mode, post.performance.evidence))
      && (!post.other_window || visibleFor(mode, post.other_window.evidence))
      && (post.non_comparable ?? []).every(item => visibleFor(mode, item.observation.evidence)))
    && Object.values(candidate.requirement_evidence).every(item => visibleFor(mode, item))
    && (!candidate.market_evidence || visibleFor(mode, candidate.market_evidence.evidence))
    && (!candidate.quote || (visibleFor(mode, candidate.quote.evidence) && isFresh(candidate.quote.data.valid_until))));
  if (!visible) throw new ApiError('http', 409, 'catalog_changed');
  return report;
}
export const processing = async (mode: DataMode, signal: AbortSignal) =>
  scoped(await apiGet<ProcessingResult>(prefix(mode) + '/processing', signal), mode);
export const calculateScenario = (mode: DataMode, input: ScenarioRequest, signal: AbortSignal) =>
  apiPost<ScenarioResult>(prefix(mode) + '/scenarios', input, signal);

export function campaignFields(brief: Brief) {
  const list = (text?: string) => [...new Set((text ?? '').split(',').map(value => value.trim()).filter(Boolean))];
  const platform = brief.platform.toLowerCase() as Platform;
  const deliverable = brief.deliverable as Deliverable;
  const market = brief.market.trim().toLowerCase() === 'hong kong' ? 'HK' : brief.market.trim().toUpperCase();
  const language = (brief.language === 'Cantonese' ? 'yue' : brief.language) as Language;
  const required_facts = list(brief.requiredFacts), preferred_facts = list(brief.preferredFacts);
  const category_labels = list(brief.categoryLabels);
  return {
    description: brief.description,
    objective: brief.objective.trim().toLowerCase() === 'engagement' ? 'engagement' as const : 'awareness' as const,
    budget_minor: Math.round(brief.budget * 100), currency: 'HKD' as const,
    platform: Object.hasOwn(platformOptions, platform) ? platform : undefined,
    deliverable: Object.hasOwn(deliverableOptions, deliverable) ? deliverable : undefined,
    market: market || undefined, minimum_market_share: brief.minAudience > 0 ? String(brief.minAudience / 100) : undefined,
    language: Object.hasOwn(languageOptions, language) ? language : undefined,
    require_language: brief.requireCantonese, required_facts, preferred_facts,
    minimum_creators: brief.creatorCount, maximum_creators: brief.creatorCount,
    category_labels: category_labels.length ? category_labels : undefined,
  };
}

export function campaignInput(brief: Brief): CampaignRequest {
  const fields = campaignFields(brief);
  const { platform, deliverable, market, language, required_facts, preferred_facts, category_labels } = fields;
  if (brief.description.length < 2 || !platform || !deliverable) {
    throw Error('Enter a campaign description, platform and deliverable.');
  }
  if (brief.creatorCount < 1 || brief.creatorCount > 8) throw Error('Choose between one and eight creators.');
  if (market && !/^[A-Z]{2}$/.test(market)) throw Error('Use Hong Kong or a two-letter market code.');
  if (brief.minAudience > 0 && !market) throw Error('Choose a market for the audience minimum.');
  if ((brief.language || brief.requireCantonese) && !language) {
    throw Error('Choose a supported campaign language.');
  }
  if ([required_facts, preferred_facts].some(facts => facts.length > 10 || facts.some(fact => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(fact)))) {
    throw Error('Use up to ten comma-separated reviewed fact identifiers in each field.');
  }
  if (category_labels && (category_labels.length > 9 || category_labels.some(label => label.length > 120))) {
    throw Error('Use up to nine category labels of 120 characters each.');
  }
  return { ...fields, platform, deliverable };
}

export const amount = (minor: number, currency = 'HKD') =>
  new Intl.NumberFormat('en-HK', { style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100);
export const date = (value: string) => new Date(value).toLocaleDateString('en-HK', { dateStyle: 'medium', timeZone: 'Asia/Hong_Kong' });
export const isFresh = (expires: string) => Date.parse(expires) > Date.now();
export const visibleFor = (mode: DataMode, evidence: EvidenceRef) =>
  isFresh(evidence.expires_at) && (mode === 'demo' ? evidence.origin === 'synthetic'
    : ['creator_profile', 'creator_authored', 'creator_quote', 'creator_first_party_performance', 'creator_opt_in_survey'].includes(evidence.origin));

export function campaignExpiry(report: CampaignResult) {
  const times = report.recommendations.flatMap(candidate => [
    candidate.profile_evidence.expires_at,
    ...candidate.evidence.flatMap(post => [
      post.content.evidence.expires_at, post.performance?.evidence.expires_at, post.other_window?.evidence.expires_at,
      ...(post.non_comparable ?? []).map(item => item.observation.evidence.expires_at),
    ]),
    ...Object.values(candidate.requirement_evidence).map(evidence => evidence.expires_at),
    candidate.market_evidence?.evidence.expires_at, candidate.quote?.evidence.expires_at, candidate.quote?.data.valid_until,
  ]).map(value => Date.parse(value ?? '')).filter(Number.isFinite);
  for (const candidate of report.recommendations) {
    if (candidate.market_evidence) {
      const ends = Date.parse(candidate.market_evidence.data.period_end);
      if (Number.isFinite(ends)) times.push(ends + 90 * 86_400_000);
    }
  }
  return times.length ? Math.min(...times) : undefined;
}
