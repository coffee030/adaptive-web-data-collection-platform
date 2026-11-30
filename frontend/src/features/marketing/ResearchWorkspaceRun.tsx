import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Panel } from '../../components/studio/Workspace';
import type { ApiError } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { AgentFindings } from './AgentResearch';
import { ResearchFindings } from './ResearchFindings';
import { CriteriaSummary } from './ResearchCriteriaReview';
import { amount, date, decisionReason, platformOptions, type CampaignRequest } from './intelligence';
import {
  compareWorkspaceCreators, inspectWorkspaceEvidence, modeLabel, readResearchImpact,
  readWorkspace, workspaceCommand, type EvidenceSelector, type RunRef,
  type RunSummary, type WorkspaceMode, type WorkspaceRun,
} from './researchWorkspaceClient';
import { useMarketing } from './workspace';

type Section = 'Overview' | 'Evidence' | 'Compare' | 'Activity';
const sections: Section[] = ['Overview', 'Evidence', 'Compare', 'Activity'];
const labels: Record<RunSummary['lifecycle'], string> = {
  queued: 'Queued', running: 'Reviewing evidence', waiting: 'Waiting for evidence',
  completed: 'Research complete', blocked: 'More evidence needed',
  cancelled: 'Research cancelled', failed: 'Research interrupted', restricted: 'Research restricted',
};
const activityLabels: Record<string, string> = {
  queued: 'Research brief confirmed', planning: 'Reviewing company evidence',
  acquisition_authorized: 'Additional acquisition authorised', collection_queued: 'Waiting for collection',
  collection_running: 'Collecting evidence', publication_pending: 'Validating collected evidence',
  evidence_available: 'Research evidence published', replanned: 'Updating findings', stopped: 'Research ended',
};
const strategyLabels = { full: 'Full budget', test: 'Test budget', comparison: 'Creator comparison' };
const citationRoles: Record<string, string> = {
  decision_basis: 'Decision evidence', comparison_basis: 'Comparison evidence',
  additional_evidence: 'Additional evidence', unconfirmed_basis: 'Decision link unavailable',
  identity_checked: 'Identity checked', ranking_content: 'Content used in ranking',
  qualification_requirement: 'Qualification evidence', historical_comparison: 'Measurement used in comparison',
  audience_checked: 'Audience used in assessment', quotation_checked: 'Quote used in assessment',
  allocation_quote: 'Quote used for allocation',
};
const campaignApplicability = {
  applicable: 'Applicable to the confirmed campaign', not_applicable: 'Outside confirmed campaign scope',
  insufficient_evidence: 'Insufficient campaign evidence', not_evaluated: 'Campaign applicability not evaluated',
};
const measurementCompatibility = {
  comparable: 'Comparable measurement', incompatible: 'Incompatible measurement',
  unknown: 'Measurement compatibility unavailable',
};

function authorityError(error: ApiError | null) {
  return [401, 403, 404, 409].includes(error?.status ?? 0);
}

const evidenceLabels: Record<string, string> = {
  identity: 'Creator identity', creator_content: 'Creator-authored content', performance: 'Reported performance',
  audience: 'Audience evidence', firm_quote: 'Firm quote', public_observation: 'Public observation',
  acquired_research_lead: 'Collected research lead',
};
const words = (value: string) => value.replaceAll('_', ' ');
export const lifecycleLabel = (run: RunSummary) => labels[run.lifecycle];

export function ResearchWorkspaceRun({
  id, mode, onOpen, onContinue, onRefresh,
}: {
  id: string; mode: WorkspaceMode | null;
  onOpen: (ref: RunRef) => void;
  onContinue: (ref: RunRef) => void;
  onRefresh: () => void;
}) {
  const { path, setDraft, campaignReceipt, openDraft } = useMarketing();
  const navigate = useNavigate();
  const [section, setSection] = useState<Section>('Overview');
  const [chosen, setChosen] = useState<CampaignRequest | null>(null);
  const [command, setCommand] = useState<'cancel' | 'refresh' | null>(null);
  const [actionError, setActionError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const firstPoll = useRef(Date.now());
  const load = useCallback((signal: AbortSignal) => readWorkspace(id, mode, signal), [id, mode]);
  const { result, retry, refreshing } = useResource(load, 0, true);
  const view = result.state === 'ready' ? result.data : null;
  const active = view?.actions.includes('cancel') ?? false;
  const run = view?.run;
  const brief = view?.brief;
  const [checkingRights, setCheckingRights] = useState(false);
  const visible = !checkingRights && (!refreshing || active) ? view : null;
  const recheckRights = useCallback(() => {
    setChosen(null);
    setSection('Overview');
    setCheckingRights(true);
    retry();
  }, [retry]);
  useEffect(() => {
    if (!refreshing) setCheckingRights(false);
  }, [refreshing]);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (run) onRefresh();
  }, [run?.lifecycle, onRefresh]);
  useEffect(() => {
    if (!active || !view || refreshing || Date.now() - firstPoll.current >= 960_000) return;
    const timer = window.setTimeout(retry, 2200);
    return () => window.clearTimeout(timer);
  }, [active, retry, view, refreshing]);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') retry(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const timer = view?.run.findings === 'available' ? window.setInterval(check, 60_000) : undefined;
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, [retry, view?.run.findings]);

  useEffect(() => {
    if (!chosen || !view || !brief || refreshing || view.run.findings !== 'available' ||
        (view.campaign_id && view.campaign_id !== campaignReceipt?.id)) return;
    setDraft(old => ({
      ...old, saved: true,
      brief: {
        ...old.brief, name: old.brief.name || brief.product, description: chosen.description,
        budget: chosen.budget_minor / 100, platform: chosen.platform, deliverable: chosen.deliverable,
        objective: chosen.objective,
        ...(view.criteria_version && {
          language: chosen.language ?? '', requireCantonese: chosen.require_language,
          market: chosen.market ?? '', minAudience: Number(chosen.minimum_market_share ?? 0) * 100,
          creatorCount: chosen.minimum_creators, requiredFacts: chosen.required_facts.join(', '),
          preferredFacts: chosen.preferred_facts.join(', '), categoryLabels: chosen.category_labels?.join(', ') ?? '',
        }),
      },
      evaluation: chosen,
    }));
    setChosen(null);
    navigate(path('plan'));
  }, [chosen, view, brief, refreshing, campaignReceipt?.id, setDraft, navigate, path]);

  async function send(action: 'cancel' | 'refresh') {
    if (!run || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setCommand(action);
    setActionError('');
    try {
      await workspaceCommand(run, action, controller.signal);
      if (controller.signal.aborted) return;
      firstPoll.current = Date.now();
      retry();
      onRefresh();
    } catch {
      if (!controller.signal.aborted) {
        setActionError('The action could not be confirmed. Check the current research state.');
        retry();
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setCommand(null);
      }
    }
  }

  if (result.state === 'error') return <section className="rc-message">
    <p role="alert">{[401, 403, 404].includes(result.error.status ?? 0) ?
      'This research is unavailable in your company workspace.' : 'The current research could not be loaded.'}</p>
    <button className="studio-secondary" onClick={retry}>Retry</button>
  </section>;
  if (!visible || !run) return <p className="rc-message" role="status">Checking current research access…</p>;
  const canContinue = visible.actions.includes('continue');
  const canRefresh = visible.actions.includes('refresh');
  const candidates = comparisonCandidates(visible);

  return <article className="rc-result">
    <header className="rc-brief-head">
      <div className="rc-workspace-kicker"><span>{modeLabel[run.mode]}</span>{run.synthetic && <span>Synthetic fixture</span>}</div>
      <h2>{run.title}</h2>
      <p className="rc-workspace-status" role="status">{lifecycleLabel(run)}</p>
      {brief && <div className="rc-workspace-brief">
        <p>{brief.campaign.description}</p>
        <p className="rc-basics">{amount(brief.campaign.budget_minor, brief.campaign.currency)} budget · {platformOptions[brief.campaign.platform]} · {words(brief.campaign.deliverable)} · {brief.campaign.market ?? 'Market unspecified'}</p>
        {visible.confirmed_proposal && <details className="rc-method">
          <summary>Confirmed brief</summary>
          <CriteriaSummary resolution={visible.confirmed_proposal.finalized} />
        </details>}
        {!visible.confirmed_at && <p className="rc-footnote">This earlier brief has no criteria confirmation receipt.</p>}
      </div>}
      <div className="rc-workspace-controls">
        {canContinue && <button className="studio-primary" onClick={() => onContinue(run)}>Continue research</button>}
        {active && <button className="studio-secondary" disabled={!!command} onClick={() => void send('cancel')}>Cancel research</button>}
        <button className="studio-secondary" onClick={retry}>Check current status</button>
        {visible.campaign_id && <Link className="studio-secondary" to={path('campaigns') + '/' + visible.campaign_id}>Open saved campaign</Link>}
      </div>
      {actionError && <p role="alert">{actionError}</p>}
    </header>

    {(run.parent || visible.children.length > 0) && <section className="rc-related" aria-label="Related research">
      {run.parent && <button className="studio-secondary" onClick={() => onOpen(run.parent!)}>Open parent research · {modeLabel[run.parent.mode]}</button>}
      {visible.children.map(child => <button className="studio-secondary" key={child.id} onClick={() => onOpen(child)}>
        Open continuation · {modeLabel[child.mode]} · {date(child.created_at)}
      </button>)}
      {visible.more_children && <p>Open Research history for older continuations.</p>}
    </section>}

    <nav className="rc-switch rc-workspace-switch" aria-label="Research views">
      {sections.map(name => <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>{name}</button>)}
    </nav>

    {run.findings === 'restricted' && <section className="rc-message" role="alert">
      The original authority or catalog evidence changed. Current rights restrict this research detail.
      {canContinue && ' Prepare a new brief to review evidence under current permissions.'}
      {canRefresh && <button className="studio-secondary" disabled={!!command} onClick={() => void send('refresh')}>Refresh evidence for this run</button>}
    </section>}

    {section === 'Overview' && run.findings !== 'restricted' && <>
      {run.findings === 'pending' && <Panel title="Research progress"><p>{stageDescription(visible)}</p></Panel>}
      {run.findings === 'unavailable' && <Panel title="Findings unavailable"><p>{run.lifecycle === 'cancelled' ?
        'The brief and cancellation remain in research history.' : 'This run did not produce current findings.'}</p></Panel>}
      {visible.agent && <AgentFindings result={visible.agent} />}
      {visible.agent && !visible.agent.evidence.recommendation && <Panel title="Commercial evidence">
        <p>Paid allocation requires independently reviewed account linkage, compatible performance, audience evidence and current firm quotes.</p>
      </Panel>}
      {visible.acquired_leads.length > 0 && <Panel title="Research evidence from collection">
        <p>{visible.acquired_leads.length} new research {visible.acquired_leads.length === 1 ? 'lead' : 'leads'}. Commercial qualification uses independently reviewed evidence.</p>
        <button className="studio-secondary" onClick={() => setSection('Evidence')}>Inspect collected evidence</button>
      </Panel>}
      {visible.actions.includes('impact') && <Panel title="Research impact">
        <p>Review the change attributable to the linked acquisition and the remaining evidence requirements.</p>
        <button className="studio-secondary" onClick={() => setSection('Compare')}>Review acquisition impact</button>
      </Panel>}
      {visible.standard && brief && <ResearchFindings
        report={visible.standard}
        brief={brief}
        proposal={visible.confirmed_proposal}
        sources={visible.standard_sources}
        onRefreshEvidence={canRefresh ? () => void send('refresh') : undefined}
        refreshing={!!command}
        onAdjust={() => onContinue(run)}
        onUse={(platform, budget_minor) => {
          if (visible.campaign_id && visible.campaign_id !== campaignReceipt?.id) openDraft(visible.campaign_id);
          setChosen({ ...brief.campaign, platform, budget_minor });
        }}
      />}
    </>}

    {section === 'Evidence' && run.findings !== 'restricted' && <EvidenceView view={visible} candidates={candidates} onRightsChange={recheckRights} />}
    {section === 'Compare' && run.findings !== 'restricted' && <>
      <CompareView view={visible} candidates={candidates} onRightsChange={recheckRights} />
      {run.mode === 'hybrid' && <ImpactView id={run.id} enabled={visible.actions.includes('impact')} onRightsChange={recheckRights} />}
    </>}
    {section === 'Activity' && run.findings !== 'restricted' && <ActivityView view={visible} />}
  </article>;
}

function stageDescription(view: WorkspaceRun) {
  if (view.acquisition) return activityLabels[view.acquisition.state] ?? 'Reviewing the linked collection outcome.';
  if (view.run.mode === 'standard' && view.stage === 'collecting') return 'Checking eligible research sources.';
  return view.stage === 'queued' ? 'The confirmed brief is waiting for processing.' : 'Reviewing evidence against the confirmed brief.';
}

function comparisonCandidates(view: WorkspaceRun) {
  if (view.agent) return view.agent.evidence.leads.map(({ id, name }) => ({ id, name }));
  const candidates = new Map<string, { id: string; name: string }>();
  for (const strategy of view.standard?.strategies ?? []) {
    if (strategy.platform !== view.brief?.campaign.platform) continue;
    for (const { id, name } of strategy.candidates) candidates.set(id, { id, name });
  }
  return [...candidates.values()];
}

type Candidate = ReturnType<typeof comparisonCandidates>[number];
function EvidenceView({ view, candidates, onRightsChange }: { view: WorkspaceRun; candidates: Candidate[]; onRightsChange: () => void }) {
  const [selected, setSelected] = useState<EvidenceSelector | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const load = useCallback((signal: AbortSignal) => inspectWorkspaceEvidence(view.run, selected!, signal), [view.run.mode, view.run.id, selected]);
  const { result } = useResource(load, 0, false, !!selected);
  const detail = useRef<HTMLElement | null>(null);
  const error = result.state === 'error' ? result.error : null;
  const { path } = useMarketing();
  useEffect(() => { if (selected) detail.current?.focus(); }, [selected]);
  useEffect(() => { if (authorityError(error)) onRightsChange(); }, [error, onRightsChange]);

  function close() {
    setSelected(null);
    origin.current?.focus();
  }
  function button(selector: EvidenceSelector, title: string) {
    return <button className="studio-secondary" onClick={event => {
      origin.current = event.currentTarget;
      setSelected(selector);
    }}>Inspect {title}</button>;
  }
  return <div className="rc-workspace-stack">
    {selected && <section className="rc-inspector" ref={detail} tabIndex={-1} aria-label="Evidence inspector"
      onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      <header><h3>Evidence inspector</h3><button className="studio-secondary" onClick={close}>Close inspector</button></header>
      {result.state === 'loading' && <p role="status">Checking current evidence rights…</p>}
      {result.state === 'error' && <p role="alert">This evidence is unavailable for the selected research.</p>}
      {result.state === 'ready' && <div className="rc-workspace-stack">
        <div>
          <h4>{result.data.title}</h4>
          <p>{result.data.qualification === 'qualified' ? 'Qualified under the confirmed criteria' : result.data.qualification === 'excluded' ? 'Excluded from paid allocation' : 'Research lead'}</p>
          <p>{result.data.verified_linkage === null ? 'Account verification unavailable' : result.data.verified_linkage ? 'Verified account linkage' : 'Unverified account linkage'}</p>
          {result.data.provenance === 'limited' && <p>The saved research has limited decision provenance. Citations may include contextual evidence.</p>}
          {result.data.strategies?.map(strategy => <section key={strategy.strategy}>
            <h5>{strategyLabels[strategy.strategy]}</h5>
            <p>{strategy.eligible ? 'Meets creator eligibility' : 'Ineligible under this strategy'} · {strategy.selected ? 'Selected' : 'No placement for this creator'}</p>
            <p>{strategy.plan === 'optimal' ? 'Completed allocation' : strategy.plan === 'search_limit' ? 'Allocation search limit reached' : 'No feasible allocation'} · {strategy.placements} {strategy.placements === 1 ? 'placement' : 'placements'} in the plan</p>
            {[...new Set([...strategy.limitations, ...strategy.blockers])].map(code => <p key={code}>{decisionReason(code)}</p>)}
            {strategy.additional_historical_observations > 0 && <p>{strategy.additional_historical_observations} more observations contributed to the historical measures.</p>}
          </section>)}
          {!result.data.strategies?.length && !!result.data.limitations.length && <ul>{result.data.limitations.map(code => <li key={code}>{decisionReason(code)}</li>)}</ul>}
          {result.data.creator_id && <Link to={path('creators') + '?' + new URLSearchParams({ creator: result.data.creator_id })}>Open in Creator Explorer</Link>}
        </div>
        <ul className="rc-evidence">
          {result.data.citations.map((item, index) => <li key={item.category + item.id + index}>
            <strong>{evidenceLabels[item.category]} · {item.validity === 'current' ? 'Current' : 'Unavailable'}</strong>
            <p>{item.attribution ?? 'Source attribution unavailable'} · {item.id}
              {item.synthetic === true && ' · Synthetic fixture'}</p>
            {item.evidence_role && <p>{citationRoles[item.evidence_role]}</p>}
            {!!item.decision_uses?.length && <ul>{item.decision_uses.map((use, index) => <li key={index}>
              {strategyLabels[use.strategy]} · {citationRoles[use.role]}
              {use.requirement && ' · ' + decisionReason(use.requirement)}
            </li>)}</ul>}
            {item.excerpt && <p>{item.excerpt}</p>}
            <p className="rc-caption">{[
              item.published_at && 'Published ' + date(item.published_at),
              item.captured_at && 'Captured ' + date(item.captured_at),
              item.observed_at && 'Observed ' + date(item.observed_at),
              item.valid_until && 'Valid through ' + date(item.valid_until),
            ].filter(Boolean).join(' · ') || 'No timestamp available'}</p>
            {item.verified_linkage !== null && <p>{item.verified_linkage ? 'Verified linkage' : 'Unverified linkage'}</p>}
            {item.campaign_applicability && <p>{campaignApplicability[item.campaign_applicability]}</p>}
            {item.measurement_availability === 'missing' && <p>No performance observation recorded</p>}
            {item.observation && <p>{item.measurement_compatibility && measurementCompatibility[item.measurement_compatibility]} ·
              {' '}{measurement(item.observation.views, 'views')} · {measurement(item.observation.likes, 'likes')} · {measurement(item.observation.comments, 'comments')}
            </p>}
            {!!item.limitations.length && <p>{item.limitations.map(decisionReason).join(' · ')}</p>}
          </li>)}
        </ul>
        {result.data.more_citations && <p>Additional observations exist. This view shows the linked references and a bounded evidence sample.</p>}
      </div>}
    </section>}
    <Panel title="Track A · Research intelligence">
      {view.acquired_leads.length === 0 && !view.standard?.research.examples.length && !view.agent?.evidence.leads.length && !view.agent?.evidence.alternatives?.some(item => item.leads.length) &&
        <p>No current research leads are available.</p>}
      <ul className="rc-agent-list">
        {view.acquired_leads.map(lead => <li key={lead.id}><strong>{lead.title}</strong><p>{lead.source_name} · {lead.synthetic ? 'Synthetic fixture' : 'Publisher evidence'}</p>
          {button({ kind: 'acquired_lead', id: lead.id }, lead.title)}</li>)}
        {view.standard?.research.examples.map(item => <li key={item.id}><strong>{item.title}</strong><p>{item.attribution ?? item.platform}</p>
          {button({ kind: 'public_finding', id: item.id }, item.title)}</li>)}
        {view.agent?.evidence.leads.map(item => <li key={item.id}><strong>{item.name}</strong><p>{item.evidence.attribution ?? words(item.evidence.origin)}</p></li>)}
        {view.agent?.evidence.alternatives?.flatMap(item => item.leads.map(lead => <li key={item.platform + '/' + lead.id}>
          <strong>{lead.name} · {platformOptions[item.platform]}</strong>
          {button({ kind: 'alternative_lead', platform: item.platform, id: lead.id }, lead.name)}
        </li>))}
      </ul>
    </Panel>
    <Panel title="Track B · Commercial evidence">
      {!view.criteria_version ? <p>A new confirmation is required to inspect the commercial evidence for an older brief.</p> :
        candidates.length === 0 ? <p>No commercial candidates are available for this run.</p> :
          <ul className="rc-agent-list">{candidates.map(item => <li key={item.id}>
            <strong>{item.name}</strong>{button({ kind: 'creator', id: item.id }, item.name)}
          </li>)}</ul>}
    </Panel>
  </div>;
}

function measurement(value: number | null, unit: string) {
  return value === null ? unit + ' unavailable' : value.toLocaleString() + ' ' + unit;
}

function CompareView({ view, candidates, onRightsChange }: { view: WorkspaceRun; candidates: Candidate[]; onRightsChange: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<string[] | null>(null);
  const load = useCallback((signal: AbortSignal) => compareWorkspaceCreators(view.run, submitted!, signal), [view.run.mode, view.run.id, submitted]);
  const { result } = useResource(load, 0, false, submitted !== null);
  const error = result.state === 'error' ? result.error : null;
  useEffect(() => { if (authorityError(error)) onRightsChange(); }, [error, onRightsChange]);
  return <Panel title="Creator comparison" description="Compare up to four creators on the confirmed platform using compatible observations.">
    {!view.actions.includes('compare') || candidates.length < 2 ? <p>At least two current creator leads are needed for comparison.</p> : <>
      <fieldset className="rc-agent-mode">
        <legend>Creators to compare</legend>
        {candidates.map(({ id, name }) => <label key={id} className="rc-check">
          <input type="checkbox" checked={selected.includes(id)} disabled={selected.length >= 4 && !selected.includes(id)}
            onChange={event => {
              setSubmitted(null);
              setSelected(previous => event.target.checked ? [...previous, id] : previous.filter(value => value !== id));
            }} /> {name}
        </label>)}
      </fieldset>
      <button className="studio-secondary" disabled={selected.length < 2 || (submitted !== null && result.state === 'loading')}
        onClick={() => setSubmitted([...selected])}>Compare selected creators</button>
    </>}
    {submitted && result.state === 'loading' && <p role="status">Checking compatible observations…</p>}
    {result.state === 'error' && <p role="alert">The selected creators could not be compared under current research rights.</p>}
    {result.state === 'ready' && <>
      <p>{result.data.comparison.metric_definition ?? 'Seven-day reviewed measurement'}</p>
      <ul className="rc-agent-list">{result.data.comparison.creators.map(item => <li key={item.creator_id}>
        <strong>{candidates.find(candidate => candidate.id === item.creator_id)?.name ?? 'Creator'}</strong>
        <p>{item.historical.median_views.value !== null ? 'Median views · ' + Number(item.historical.median_views.value).toLocaleString() :
          result.data.unavailable[item.creator_id] === 'incompatible' ? 'Incompatible observations' : 'Measurement unavailable'}</p>
        {item.evidence.length > 0 && <p className="rc-caption">Measurement records · {item.evidence.map(reference => reference.row_id).join(', ')}</p>}
      </li>)}</ul>
    </>}
  </Panel>;
}

function ImpactView({ id, enabled, onRightsChange }: { id: string; enabled: boolean; onRightsChange: () => void }) {
  const load = useCallback((signal: AbortSignal) => readResearchImpact({ mode: 'hybrid', id }, signal), [id]);
  const { result } = useResource(load, 0, false, enabled);
  const impact = result.state === 'ready' ? result.data : null;
  const error = result.state === 'error' ? result.error : null;
  const restricted = impact?.disposition === 'restricted';
  useEffect(() => { if (restricted || authorityError(error)) onRightsChange(); }, [restricted, error, onRightsChange]);
  return <Panel title="Research impact">
    {!enabled ? <p>No completed acquisition comparison is available for this run.</p> :
      result.state === 'loading' ? <p role="status">Checking the publication receipt…</p> :
      impact?.disposition === 'available' ? <>
        <p>Track B stayed unchanged. Paid allocation still follows the original commercial evidence review.</p>
        <dl className="rc-workspace-facts">
          <dt>Local creator leads</dt><dd>{impact.prior_local_leads} before · {impact.resulting_local_leads} after</dd>
          <dt>New research leads</dt><dd>{impact.new_research_leads.length}</dd>
          <dt>Publication dispositions</dt><dd>{impact.duplicates} duplicate · {impact.irrelevant} irrelevant</dd>
          <dt>Charged HTTP attempts</dt><dd>{impact.charged_requests}</dd>
          <dt>Publication</dt><dd>{impact.published_at && date(impact.published_at)} · {impact.receipt_id}</dd>
        </dl>
        <details className="rc-method">
          <summary>Evidence revisions and receipt</summary>
          <dl className="rc-workspace-facts">
            <dt>Before Track A</dt><dd>{impact.prior_track_a}</dd>
            <dt>After Track A</dt><dd>{impact.resulting_track_a}</dd>
            <dt>Before and after Track B</dt><dd>{impact.resulting_track_b}</dd>
            <dt>Acquisition disposition</dt><dd>{impact.acquisition_state && words(impact.acquisition_state)}</dd>
          </dl>
        </details>
        {impact.resolved_research_gap && <p>Resolved discovery requirement · {words(impact.resolved_research_gap)}</p>}
        {!!impact.remaining_gaps.length && <section><h3>Remaining evidence requirements</h3>
          <ul>{impact.remaining_gaps.map(gap => <li key={gap.code + (gap.creator_id ?? '')}>{gap.next_step}</li>)}</ul>
        </section>}
      </> : <p role={impact?.disposition === 'restricted' || result.state === 'error' ? 'alert' : undefined}>
        {impact?.disposition === 'historical_baseline_unavailable' ? 'This historical publication has no verified before-state.' :
          impact?.disposition === 'restricted' ? 'Current evidence rights restrict the comparison.' : 'Comparison unavailable.'}
      </p>}
  </Panel>;
}

function ActivityView({ view }: { view: WorkspaceRun }) {
  const acquisition = view.acquisition;
  return <div className="rc-workspace-stack">
    <Panel title="Research activity">
      {view.activity.length ? <ol className="rc-agent-list">{view.activity.map((event, index) => <li key={event.at + event.kind + index}>
        <strong>{activityLabels[event.kind]}</strong><p>{date(event.at)}</p>
      </li>)}</ol> : <p>{view.run.findings === 'pending' ? stageDescription(view) : lifecycleLabel(view.run)}</p>}
      {!acquisition && view.run.mode === 'agent' && <p>Local Agent Research uses zero external HTTP requests.</p>}
      {!acquisition && view.run.mode === 'hybrid' && <p>No linked collection is available for this run.</p>}
    </Panel>
    {acquisition && <Panel title="Linked acquisition" description={acquisition.source_name}>
      <p>{stageDescription(view)} · {words(acquisition.job_state)}</p>
      <dl className="rc-workspace-facts">
        <dt>Charged HTTP attempts</dt><dd>{acquisition.requests} / {acquisition.limits.requests}</dd>
        <dt>Pages started</dt><dd>{acquisition.pages} / {acquisition.limits.pages}</dd>
        <dt>Candidate records</dt><dd>{acquisition.records_processed} / {acquisition.limits.records}</dd>
      </dl>
      <details className="rc-method"><summary>Publication receipt and collection details</summary>
        <dl className="rc-workspace-facts">
          <dt>Collection job</dt><dd>{acquisition.job_id}</dd>
          <dt>Publication receipt</dt><dd>{acquisition.receipt_id ?? 'No receipt available'}</dd>
          <dt>Decoded response bytes received</dt><dd>{acquisition.bytes_received}</dd>
          <dt>Authorised</dt><dd>{date(acquisition.approved_at)}</dd>
        </dl>
      </details>
    </Panel>}
  </div>;
}

