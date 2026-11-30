import { Link } from 'react-router';
import { Panel } from '../../components/studio/Workspace';
import { amount, date, platformOptions } from './intelligence';
import type { AgentStatus } from './agentResearchClient';
import { useMarketing } from './workspace';

const words = (value: string) => value.replaceAll('_', ' ');
export function AgentFindings({ result }: { result: NonNullable<AgentStatus['result']> }) {
  const { path } = useMarketing();
  const { leads, inspected, comparison, recommendation, coverage, alternatives } = result.evidence;
  const name = (id: string) => leads.find((lead) => lead.id === id)?.name ?? id;
  const profile = (id: string) => path('creators') + '?' + new URLSearchParams({ creator: id });
  return <>
    {leads.length > 0 && <Panel title="Creator leads" description="Findings cover the creators inspected within this run’s limits.">
      <ul className="rc-agent-list">{leads.map((lead) => {
        const evidence = inspected.find((item) => item.id === lead.id);
        const readiness = recommendation?.creators.find((item) => item.creator_id === lead.id);
        return <li key={lead.id}>
          <strong><Link to={profile(lead.id)}>{lead.name}</Link></strong>
          <p>{words(lead.basis)} · {lead.evidence.attribution ?? words(lead.evidence.origin)} · {lead.evidence.row_id}
            {lead.evidence.observed_at && ` · observed ${date(lead.evidence.observed_at)}`}</p>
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
          ? plan.selected.length ? `${amount(plan.total_minor, recommendation.currency)} in current quotes · ${plan.selected.map(name).join(', ')}` : 'No paid placements selected.'
          : 'No supported paid allocation for this budget.'}</p>
      </li>)}</ul>
    </Panel>}
    {coverage && <Panel title="Local catalog coverage">
      <p>{coverage.profiles} permitted profiles · {coverage.campaign_platform_profiles} on the confirmed platform · {coverage.direct_content_profiles} with directly relevant content.</p>
    </Panel>}
    {!!alternatives?.length && <Panel title="Confirmed alternative channels">
      <ul className="rc-agent-list">{alternatives.map(channel => <li key={channel.platform}>
        <strong>{platformOptions[channel.platform]}</strong>
        {channel.leads.length ? <ul>{channel.leads.map(lead => <li key={lead.id}>
          <Link to={profile(lead.id)}>{lead.name}</Link> · {lead.evidence.attribution ?? lead.evidence.origin} · {lead.evidence.row_id}
        </li>)}</ul> : <p>No matching company evidence was found for this channel.</p>}
      </li>)}</ul>
    </Panel>}
    {result.gaps.length > 0 && <Panel title="Evidence gaps and next steps">
      <ul className="rc-agent-list">{result.gaps.map((gap) => <li key={`${gap.creator_id ?? 'run'}/${gap.code}`}>
        <strong>{gap.creator_id ? `${name(gap.creator_id)} · ` : ''}{words(gap.code)}</strong>
        <p>{gap.next_step}</p>
      </li>)}</ul>
    </Panel>}
  </>;
}

