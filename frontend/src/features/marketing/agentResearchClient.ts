import { apiGet, apiPost } from '../../lib/api';
import type { ConfirmedResearchRequest, ResearchProposal } from './researchClient';

type AgentMode = 'agent' | 'hybrid';
export type ResearchMode = 'legacy' | AgentMode;
export type AgentStop = 'completed' | 'needs_evidence' | 'no_relevant_results' | 'budget_exhausted' |
  'deadline_exceeded' | 'review_required' | 'authorization_changed' | 'cancelled' | 'failed';

type AgentPhase = 'queued' | 'planning' | 'executing' | 'terminal';
type Reference = { dataset_id: string; row_id: string; origin: string; attribution?: string; observed_at?: string };
type Lead = { id: string; name: string; basis: string; evidence: Reference };
type Plan = { status: 'optimal' | 'infeasible' | 'search_limit'; selected: string[]; total_minor: number | null };

export type AcquisitionConsent = { capability_id: string; fingerprint: string };
type Limits = { requests: number; pages: number; records: number; bytes: number };
export type AcquisitionCapability = {
  id: string; fingerprint: string; source_name: string; origin: string; paths: string[]; keyword: string;
  platform: string; limits: Limits; expires_at: string; synthetic: boolean;
};

export type AcquisitionStatus = {
  id: string; job_id: string; gap: string; source_name: string; state: string; job_state: string;
  job_attempt: number; error_code: string | null; approved_at: string; expires_at: string;
  requests: number; pages: number; robots: number; redirects: number; bytes_reserved: number;
  bytes_received: number; records_processed: number; accepted_records: number; invalid_records: number;
  duplicate_records: number; limits: Limits;
};

export interface AgentSummary {
  id: string;
  campaign_id: string | null;
  created_at: string;
  phase: AgentPhase;
  stop_reason: AgentStop | null;
  objective: string;
  mode?: AgentMode;
}

export interface AgentStatus extends Omit<AgentSummary, 'objective'> {
  planner: 'deterministic';
  planner_version: string;
  decision_policy: string | null;
  updated_at: string;
  deadline: string;
  catalog_revision: string | null;
  budget: { tool_attempts: number; planner_decisions: number; query_expansions: number; external_requests: number } | null;
  usage: { tool_attempts: number; planner_decisions: number; query_expansions: number; accepted_results: number; external_requests: number } | null;
  events: { at: string; kind: string; tool?: string; attempt?: number; code?: string }[];
  proposal: ResearchProposal | null;
  current_findings: 'pending' | 'available' | 'restricted' | 'unavailable';
  result: {
    gaps: { code: string; disposition: string; next_step: string; creator_id: string | null }[];
    evidence: {
      leads: Lead[];
      alternatives?: { platform: keyof typeof import('./intelligence').platformOptions; leads: Lead[] }[] | null;
      inspected: {
        id: string; verified_identity: boolean; direct_posts: number; performance: string;
        audience_available: boolean; firm_quote_available: boolean;
      }[];
      coverage: { profiles: number; campaign_platform_profiles: number; direct_content_profiles: number } | null;
      comparison: {
        platform: string; metric_definition: string | null;
        creators: { creator_id: string; historical: { median_views: { value: string | null } }; evidence: Reference[] }[];
      } | null;
      recommendation: {
        currency: string; full_cap_minor: number; test_cap_minor: number; full: Plan; test: Plan;
        reviewed_count: number; comparison_eligible_creators: number | null; comparison_required_creators: number | null;
        creators: { creator_id: string; eligible: boolean; quote_minor: number | null; quote_valid_until: string | null }[];
      } | null;
    };
  } | null;
  acquisition?: AcquisitionStatus | null;
  publication?: {
    id: string; job_id: string; previous_revision: string; revision: string;
    published_at: string; irrelevant: number; duplicates: number;
    records: {
      record_id: string; title: string; source_name: string; source_url: string;
      captured_at: string; published_at: string; category: string; synthetic: boolean;
    }[];
  } | null;
}

const route = '/marketing/companies/agent-research-runs';
export const startAgent = (body: ConfirmedResearchRequest, signal: AbortSignal,
  mode: AgentMode, acquisition?: AcquisitionConsent) =>
  apiPost<AgentStatus>(route, { ...body, mode, planner: 'deterministic', acquisition }, signal);
export const previewAcquisition = (body: ConfirmedResearchRequest, signal: AbortSignal) =>
  apiPost<AcquisitionCapability[]>(route + '/acquisition-capabilities', body, signal);
export const readAgent = (id: string, signal: AbortSignal) => apiGet<AgentStatus>(route + '/' + encodeURIComponent(id), signal);
export const recentAgents = (signal: AbortSignal) => apiGet<AgentSummary[]>(route + '?limit=12', signal);
export const cancelAgent = (id: string, signal: AbortSignal) => apiPost<AgentStatus>(route + '/' + encodeURIComponent(id) + '/cancel', {}, signal);
