import { useCallback, useEffect, useRef, useState } from 'react';
import { Panel } from '../../components/studio/Workspace';
import { ApiError } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { cancelAgent, readAgent, type AgentStatus, type AgentStop, type AgentSummary } from './agentResearchClient';
import { amount, date, platformOptions } from './intelligence';
import { CriteriaSummary } from './ResearchCriteriaReview';

const stops: Record<AgentStop, string> = {
  completed: 'Research complete', needs_evidence: 'More evidence needed', no_relevant_results: 'No relevant creators found',
  budget_exhausted: 'Research limit reached', deadline_exceeded: 'Research time limit reached',
  review_required: 'Evidence needs review', authorization_changed: 'Authorization changed', cancelled: 'Research cancelled',
  failed: 'Research interrupted',
};
const toolNames: Record<string, string> = {
  search_creators: 'Search company creators', inspect_creator: 'Inspect creators', read_content_history: 'Review content history',
  compare_creators: 'Compare compatible measurements', evaluate_campaign: 'Evaluate campaign', inspect_catalog_coverage: 'Check catalog coverage',
};
const words = (value: string) => value.replaceAll('_', ' ');

export function agentHeadline(run: Pick<AgentSummary, 'phase' | 'stop_reason'>) {
  if (run.stop_reason) return stops[run.stop_reason];
  return run.phase === 'executing' ? 'Inspecting evidence' : run.phase === 'planning' ? 'Planning next step' : 'Queued';
}

function Findings({ result }: { result: NonNullable<AgentStatus['result']> }) {
  const { leads, inspected, comparison, recommendation, coverage } = result.evidence;
  const name = (id: string) => leads.find((lead) => lead.id === id)?.name ?? id;
  return <>
    {leads.length > 0 && <Panel title="Creator leads" description="Findings cover the creators inspected within this run’s limits.">
      <ul className="rc-agent-list">{leads.map((lead) => {
        const evidence = inspected.find((item) => item.id === lead.id);
        const readiness = recommendation?.creators.find((item) => item.creator_id === lead.id);
        return <li key={lead.id}>
          <strong>{lead.name}</strong>
          <p>{words(lead.basis)} · {lead.evidence.row_id} · {words(lead.evidence.origin)} evidence</p>
          {evidence && <p>{evidence.verified_identity ? 'Verified identity' : 'Unverified identity'} · {evidence.direct_posts} relevant posts · {words(evidence.performance)} performance</p>}
          {evidence && <p>{evidence.audience_available ? 'Target-market audience available' : 'Target-market audience missing'} · {evidence.firm_quote_available ? 'Firm quote available' : 'Firm quote missing'}</p>}
          {readiness && recommendation && <p>{readiness.eligible ? 'Eligible under confirmed campaign criteria' : 'Paid placement unsupported'}
            {readiness.quote_minor !== null && ` · ${amount(readiness.quote_minor, recommendation.currency)}${readiness.quote_valid_until ? ` through ${date(readiness.quote_valid_until)}` : ''}`}
          </p>}
        </li>;
      })}</ul>
    </Panel>}
    {comparison && <Panel title="Creator comparison" description={comparison.metric_definition ?? 'Historical views'}>
      <ul className="rc-agent-list">{comparison.creators.map((creator) => <li key={creator.creator_id}>
        <strong>{name(creator.creator_id)}</strong>
        <p>{creator.historical.median_views.value === null ? 'Unavailable' : Number(creator.historical.median_views.value).toLocaleString()} median views</p>
        {creator.evidence.length > 0 && <p>Measurement records {creator.evidence.map((reference) => reference.row_id).join(', ')}</p>}
      </li>)}</ul>
    </Panel>}
    {recommendation && <Panel title="Campaign recommendation" description={`${recommendation.reviewed_count} creators evaluated using the confirmed criteria.`}>
      {recommendation.comparison_required_creators !== null && <p>{recommendation.comparison_eligible_creators} of {recommendation.comparison_required_creators} required evidence-qualified creators available for comparison.</p>}
      <ul className="rc-agent-list">{([
        ['Full budget', recommendation.full, recommendation.full_cap_minor],
        ['Test budget', recommendation.test, recommendation.test_cap_minor],
      ] as const).map(([label, plan, cap]) => <li key={label}>
        <strong>{label} · {amount(cap, recommendation.currency)}</strong>
        <p>{plan.status === 'optimal' && plan.total_minor !== null
          ? `${amount(plan.total_minor, recommendation.currency)} in current quotes · ${plan.selected.map(name).join(', ')}`
          : 'No supported paid allocation for this budget.'}</p>
      </li>)}</ul>
    </Panel>}
    {coverage && <Panel title="Local catalog coverage">
      <p>{coverage.profiles} permitted profiles · {coverage.campaign_platform_profiles} on the confirmed platform · {coverage.direct_content_profiles} with directly relevant content.</p>
    </Panel>}
    {result.gaps.length > 0 && <Panel title="Evidence gaps and next steps">
      <ul className="rc-agent-list">{result.gaps.map((gap) => <li key={`${gap.creator_id ?? 'run'}/${gap.code}`}>
        <strong>{gap.creator_id ? `${name(gap.creator_id)} · ` : ''}{words(gap.code)}</strong>
        <p>{gap.next_step}</p>
      </li>)}</ul>
    </Panel>}
  </>;
}

export function AgentResearch({ id, onRefresh }: { id: string; onRefresh: () => void }) {
  const load = useCallback((signal: AbortSignal) => readAgent(id, signal), [id]);
  const { result, retry } = useResource(load, 0, true);
  const run = result.state === 'ready' ? result.data : undefined;
  const cancellation = useRef<AbortController | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [cancelReceipt, setCancelReceipt] = useState<AgentStatus | null>(null);
  const displayed = run && cancelReceipt && run.updated_at < cancelReceipt.updated_at ? cancelReceipt : run;
  const finished = displayed?.phase === 'terminal';

  useEffect(() => () => cancellation.current?.abort(), []);
  useEffect(() => { if (run?.phase) onRefresh(); }, [run?.phase, onRefresh]);
  useEffect(() => {
    if (!run) return;
    const timer = window.setTimeout(retry, finished ? 15000 : 1000);
    return () => window.clearTimeout(timer);
  }, [run, finished, retry]);
  useEffect(() => {
    if (!finished) return;
    window.addEventListener('focus', retry);
    return () => window.removeEventListener('focus', retry);
  }, [finished, retry]);

  async function cancel() {
    if (cancellation.current) return;
    const controller = new AbortController();
    cancellation.current = controller;
    setCancelling(true);
    setError('');
    try {
      const receipt = await cancelAgent(id, controller.signal);
      if (controller.signal.aborted) return;
      setCancelReceipt(receipt);
      retry();
      onRefresh();
    } catch {
      if (!controller.signal.aborted) setError('Cancellation could not be confirmed. Check the current status and try again.');
    } finally {
      if (!controller.signal.aborted) {
        cancellation.current = null;
        setCancelling(false);
      }
    }
  }

  if (result.state === 'error') return <section className="rc-message">
    <p role="alert">{result.error instanceof ApiError && [401, 403, 404].includes(result.error.status ?? 0)
      ? 'This agent run is unavailable in your current company session.' : 'The agent run could not be opened.'}</p>
    <button className="studio-secondary" onClick={retry}>Retry</button>
  </section>;
  if (!displayed) return <p className="rc-message" role="status">Opening agent research…</p>;
  const brief = displayed.proposal.effective_brief;
  const steps = displayed.events.filter((event) => event.tool || event.kind === 'stopped');
  const currentTool = displayed.phase === 'executing' ? steps.at(-1)?.tool : undefined;
  const headline = currentTool ? toolNames[currentTool] : agentHeadline(displayed);
  return <div className="rc-result">
    <header className="rc-brief-head">
      <h2>{brief?.product ?? 'Agent research'}</h2>
      {brief && <p>{brief.campaign.description}</p>}
      <p className="rc-basics">Agent Research Mode · Deterministic planner{brief && ` · ${platformOptions[brief.campaign.platform]}`}</p>
    </header>
    <Panel title="Research progress">
      <p role="status"><strong>{headline}</strong></p>
      <p>{displayed.usage.tool_attempts} of {displayed.budget.tool_attempts} attempts · {displayed.usage.planner_decisions} of {displayed.budget.planner_decisions} decisions · {displayed.usage.query_expansions} of {displayed.budget.query_expansions} query expansions</p>
      {!finished && <button type="button" className="studio-secondary" disabled={cancelling} onClick={() => void cancel()}>
        {cancelling ? 'Cancelling…' : 'Cancel agent research'}
      </button>}
      {error && <p role="alert">{error}</p>}
      {steps.length > 0 && <details className="rc-method" open>
        <summary>Tool activity</summary>
        <ol>{steps.map((event, index) => <li key={`${event.at}/${index}`}>
          {event.tool ? `${toolNames[event.tool]} · ${event.kind === 'action_accepted' ? 'Recorded' : event.kind === 'action_retry' ? 'Retry scheduled' : 'Started'}`
            : words(event.code ?? 'stopped')}
          {event.kind === 'action_started' && event.code ? ` · ${words(event.code)}` : ''}
        </li>)}</ol>
      </details>}
      {displayed.current_findings === 'restricted' && <p role="alert">Current findings are unavailable because the original authority or catalog evidence changed.</p>}
      {displayed.stop_reason === 'review_required' && <p>Start a new confirmed run to check the current company evidence.</p>}
      <details className="rc-method"><summary>Confirmed criteria</summary><CriteriaSummary resolution={displayed.proposal.finalized} /></details>
    </Panel>
    {displayed.result && <Findings result={displayed.result} />}
  </div>;
}
