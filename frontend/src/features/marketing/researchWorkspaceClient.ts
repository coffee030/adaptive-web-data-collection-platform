import { apiGet, apiPost } from '../../lib/api';
import type { AcquisitionConsent, AgentStatus, ResearchMode } from './agentResearchClient';
import type { BusinessBrief, ConfirmedResearchRequest, ResearchPreparation, ResearchPreview, ResearchProposal, ResearchRun } from './researchClient';
import type { ResearchReport } from './ResearchFindings';

export type WorkspaceMode = 'standard' | 'agent' | 'hybrid';
export type RunRef = { id: string; mode: WorkspaceMode };
type Availability = 'pending' | 'available' | 'restricted' | 'unavailable' | 'check_required';
type Lifecycle = 'queued' | 'running' | 'waiting' | 'completed' | 'blocked' | 'cancelled' | 'failed' | 'restricted';
export type RunSummary = RunRef & {
  title: string; created_at: string; updated_at: string; lifecycle: Lifecycle;
  findings: Availability; parent: RunRef | null; synthetic: boolean | null;
};
export type HistoryCursor = Pick<RunSummary, 'id' | 'mode' | 'created_at'>;
export type HistoryPage = { version: 'workspace-v1'; runs: RunSummary[]; next_cursor: HistoryCursor | null };
type AgentEvidence = NonNullable<AgentStatus['result']>;
type AcquiredLead = {
  id: string; title: string; source_name: string; captured_at: string; published_at: string;
  valid_until: string; platform: string; synthetic: boolean;
};
type Acquisition = {
  receipt_id: string | null; job_id: string; source_name: string; state: string; job_state: string;
  requests: number; pages: number; records_processed: number; bytes_received: number; approved_at: string;
  limits: { requests: number; pages: number; records: number; bytes: number };
};
export type WorkspaceRun = {
  version: 'workspace-v1'; run: RunSummary; brief: BusinessBrief | null;
  confirmed_at: string | null; criteria_version: string | null; confirmed_proposal: ResearchProposal | null;
  campaign_id: string | null; decision_policy: string | null; catalog_revision: string | null;
  result_revision: string | null; track_a_revision: string | null; stop_reason: AgentStatus['stop_reason'];
  stage: string; children: RunSummary[]; more_children: boolean;
  actions: ('inspect' | 'compare' | 'impact' | 'continue' | 'start_new' | 'cancel' | 'refresh')[];
  agent: AgentEvidence | null; standard: ResearchReport | null; standard_sources: ResearchRun['sources']; acquisition: Acquisition | null;
  activity: { at: string; kind: string }[]; acquired_leads: AcquiredLead[];
};

export type EvidenceSelector =
  | { kind: 'creator' | 'public_finding' | 'acquired_lead'; id: string }
  | { kind: 'alternative_lead'; id: string; platform: string };

export type EvidenceInspection = {
  title: string; creator_id: string | null; qualification: 'qualified' | 'excluded' | 'research_lead';
  verified_linkage: boolean | null; limitations: string[];
  provenance?: 'linked' | 'limited' | 'no_commercial_assessment';
  strategies?: {
    strategy: 'full' | 'test'; eligible: boolean; selected: boolean; limitations: string[]; blockers: string[];
    plan: 'optimal' | 'infeasible' | 'needs_evidence' | 'search_limit'; placements: number;
    historical_observations: number | null; additional_historical_observations: number;
  }[];
  more_citations?: boolean;
  citations: {
    id: string; dataset_id: string | null; category: string; attribution: string | null;
    observed_at: string | null; captured_at: string | null; published_at: string | null;
    valid_until: string | null; validity: 'current'; synthetic: boolean | null; verified_linkage: boolean | null;
    compatible: boolean | null; observation: { views: number | null; likes: number | null; comments: number | null;
      window_end: string; scope: string | null } | null; excerpt: string | null; limitations: string[];
    measurement_availability?: 'missing' | 'observed' | 'unavailable' | null;
    measurement_compatibility?: 'comparable' | 'incompatible' | 'unknown' | null;
    campaign_applicability?: 'applicable' | 'not_applicable' | 'insufficient_evidence' | 'not_evaluated' | null;
    evidence_role?: 'decision_basis' | 'comparison_basis' | 'additional_evidence' | 'unconfirmed_basis';
    decision_uses?: { strategy: 'full' | 'test' | 'comparison'; role: string; requirement: string | null }[];
  }[];
};

type Comparison = NonNullable<AgentEvidence['evidence']['comparison']>;
export type WorkspaceComparison = { comparison: Comparison; unavailable: Record<string, 'missing' | 'incompatible'> };
export type ResearchImpact = {
  disposition: 'available' | 'not_applicable' | 'unavailable' | 'restricted' | 'historical_baseline_unavailable';
  receipt_id: string | null; published_at: string | null; valid_until: string | null;
  prior_track_a: string | null; resulting_track_a: string | null; prior_track_b: string | null; resulting_track_b: string | null;
  prior_local_leads: number | null; resulting_local_leads: number | null; new_research_leads: AcquiredLead[];
  duplicates: number | null; irrelevant: number | null; charged_requests: number | null;
  acquisition_state: string | null; resolved_research_gap: string | null; remaining_gaps: AgentEvidence['gaps'];
};
export type Change = { field: string; previous: unknown; proposed: unknown };
export type FollowupPreview = {
  parent: RunRef; mode: WorkspaceMode; proposal: ResearchPreview; request_key: string;
  review_token: string | null; changes: Change[] | null;
};

export const workspacePath = '/marketing/companies/research-workspace';
const runPath = (ref: RunRef) => workspacePath + '/' + ref.mode + '/' + encodeURIComponent(ref.id);
export const workspaceMode = (mode: ResearchMode): WorkspaceMode => mode === 'legacy' ? 'standard' : mode;
export const preparationMode = (mode: WorkspaceMode): ResearchMode => mode === 'standard' ? 'legacy' : mode;

export const modeLabel: Record<WorkspaceMode, string> = {
  standard: 'Standard Research', agent: 'Local Agent Research', hybrid: 'Hybrid Research',
};

export const readWorkspaceHistory = (signal: AbortSignal, cursor?: HistoryCursor | null) =>
  apiGet<HistoryPage>(workspacePath + (cursor ? '?' + new URLSearchParams({
    before_at: cursor.created_at, before_id: cursor.id, before_mode: cursor.mode,
  }) : ''), signal);
export const readWorkspace = (id: string, mode: WorkspaceMode | null, signal: AbortSignal) =>
  apiGet<WorkspaceRun>(mode ? runPath({ id, mode }) : workspacePath + '/' + encodeURIComponent(id), signal, 60_000);
export const workspaceCommand = (ref: RunRef, command: 'cancel' | 'refresh', signal: AbortSignal) =>
  apiPost<RunRef>(runPath(ref) + '/' + command, {}, signal);
export const inspectWorkspaceEvidence = (ref: RunRef, selector: EvidenceSelector, signal: AbortSignal) =>
  apiPost<EvidenceInspection>(runPath(ref) + '/evidence', selector, signal, 60_000);
export const compareWorkspaceCreators = (ref: RunRef, ids: string[], signal: AbortSignal) =>
  apiPost<WorkspaceComparison>(runPath(ref) + '/compare', { creator_ids: ids }, signal, 60_000);
export const readResearchImpact = (ref: RunRef, signal: AbortSignal) =>
  apiGet<ResearchImpact>(runPath(ref) + '/impact', signal);
export const prepareWorkspaceFollowup = (ref: RunRef, mode: ResearchMode, body: ResearchPreparation, signal: AbortSignal) =>
  apiPost<FollowupPreview>(runPath(ref) + '/followups/prepare', {
    mode: workspaceMode(mode), request_key: crypto.randomUUID(), preparation: body,
  }, signal, 60_000);
export const startWorkspaceFollowup = (ref: RunRef, mode: ResearchMode, request: ConfirmedResearchRequest,
  reviewToken: string, acquisition: AcquisitionConsent | undefined, signal: AbortSignal) =>
  apiPost<RunRef>(runPath(ref) + '/followups/start', { mode: workspaceMode(mode), request, review_token: reviewToken, acquisition }, signal);

