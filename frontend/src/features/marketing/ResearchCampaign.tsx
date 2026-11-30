import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader, Panel } from '../../components/studio/Workspace';
import { ThemeSelect } from '../../app/ThemeSelect';
import { ApiError, apiGet } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { campaignFields, date } from './intelligence';
import type { ResearchMode } from './agentResearchClient';
import { BriefForm, type BriefSeed } from './ResearchBriefForm';
import { lifecycleLabel, ResearchWorkspaceRun } from './ResearchWorkspaceRun';
import {
  modeLabel, readWorkspace, readWorkspaceHistory, workspaceMode,
  type HistoryCursor, type RunRef, type WorkspaceMode,
} from './researchWorkspaceClient';
import { useMarketing, type Draft } from './workspace';
import './research-campaign.css';
function SavedCampaignBrief({
  id,
  onOpen,
  onNew,
  onHistory,
}: {
  id: string;
  onOpen: (id: string, mode: ResearchMode) => void;
  onNew: () => void;
  onHistory: () => void;
}) {
  const { path } = useMarketing();
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!id) throw new ApiError('http', 404);
      const key = encodeURIComponent(id);
      const { draft } = await apiGet<{ draft: Draft }>('/marketing/companies/campaigns/' + key, signal);
      const brief: BriefSeed = {
        campaign: draft.evaluation ?? campaignFields(draft.brief),
        campaignCurrencySource: draft.evaluation ? 'evaluation' : 'brief-default',
        product: draft.brief.name || draft.research?.title || '',
        scenario: draft.scenario,
      };
      return { brief, required: draft.brief.required, preferred: draft.brief.preferred };
    },
    [id],
  );
  const { result, retry } = useResource(load);
  if (result.state === 'loading')
    return (
      <p role="status" className="rc-message">
        Opening the saved campaign…
      </p>
    );
  if (result.state === 'error') {
    const unavailable = [403, 404, 422].includes(result.error.status ?? 0);
    return (
      <Panel title={unavailable ? 'Campaign unavailable' : 'Could not open the saved campaign'}>
        <p role="alert" className="rc-inset">
          {unavailable
            ? 'This campaign link is unavailable in your company workspace.'
            : result.error.kind === 'timeout'
              ? 'The company workspace took too long to respond.'
              : 'The campaign details could not be loaded.'}
        </p>
        <div className="rc-actions">
          {!unavailable && (
            <button className="studio-secondary" onClick={retry}>
              Try again
            </button>
          )}
          <Link className="studio-secondary" to={path('campaigns')}>
            Open company campaigns
          </Link>
          <button className="studio-secondary" onClick={onNew}>
            Start a new brief
          </button>
        </div>
      </Panel>
    );
  }
  const { brief, required, preferred } = result.data;
  return (
    <>
      <BriefForm initial={brief} initialDestination={id} query="" onOpen={onOpen} onHistory={onHistory} />
      {(required || preferred) && (
        <details className="rc-method">
          <summary>Campaign notes for manual review</summary>
          {required && (
            <p>
              <strong>Requirements</strong> {required}
            </p>
          )}
          {preferred && (
            <p>
              <strong>Preferences</strong> {preferred}
            </p>
          )}
        </details>
      )}
    </>
  );
}

function parseMode(value: string | null): WorkspaceMode | null {
  return value === 'standard' || value === 'agent' || value === 'hybrid' ? value : null;
}

function ContinuationForm({ parent, onOpen, onBack, onHistory }: {
  parent: RunRef;
  onOpen: (id: string, mode: ResearchMode) => void;
  onBack: () => void;
  onHistory: () => void;
}) {
  const load = useCallback((signal: AbortSignal) => readWorkspace(parent.id, parent.mode, signal), [parent.id, parent.mode]);
  const { result, retry } = useResource(load, 0, true);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') retry(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 60_000);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); window.clearInterval(timer); };
  }, [retry]);
  if (result.state === 'loading') return <p role="status" className="rc-message">Checking the parent research…</p>;
  if (result.state === 'error' || !result.data.actions.includes('continue')) return <Panel title="Continuation unavailable">
    <p role="alert">Open the parent and check its current research status.</p>
    <button className="studio-secondary" onClick={onBack}>Open parent research</button>
  </Panel>;
  const { brief, confirmed_proposal, confirmed_at, campaign_id, run } = result.data;
  const seed: BriefSeed | null = brief ? {
    ...brief, campaignCurrencySource: 'evaluation',
    previous: {
      id: run.id, state: 'ready', created_at: run.created_at, updated_at: run.updated_at,
      campaign_id, brief, sources: [], error: null,
      confirmed_criteria: confirmed_proposal && confirmed_at ? {
        proposal: confirmed_proposal,
        confirmation: { action: 'confirm', version: confirmed_proposal.finalized.version, proposal_fingerprint: confirmed_proposal.fingerprint },
        confirmed_at,
      } : undefined,
    },
  } : null;
  return <>
    <button className="studio-secondary" onClick={onBack}>Back to parent research</button>
    {!brief && <p className="rc-message">The earlier brief is restricted. Supply a current brief for this continuation.</p>}
    <BriefForm key={brief ? 'authorised' : 'restricted'} initial={seed} initialDestination={campaign_id ?? 'standalone'} parent={parent} query="" onOpen={onOpen} onHistory={onHistory} />
  </>;
}

export function ResearchCampaign() {
  const { company, path } = useMarketing();
  const [params, setParams] = useSearchParams();
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const load = useCallback((signal: AbortSignal) => readWorkspaceHistory(signal, cursor), [cursor]);
  const { result: history, retry: refreshHistory } = useResource(load, 0, true, !!company);
  const standard = params.get('run');
  const agent = params.get('agent');
  const selected = standard ?? agent;
  const mode = standard ? 'standard' : parseMode(params.get('mode'));
  const campaign = params.get('campaign');
  const parentId = params.get('continue');
  const parentMode = parseMode(params.get('from'));
  const parent = parentId && parentMode ? { id: parentId, mode: parentMode } : null;
  const open = useCallback((ref: RunRef) => {
    setParams(ref.mode === 'standard' ? { run: ref.id } : { agent: ref.id, mode: ref.mode });
    refreshHistory();
  }, [setParams, refreshHistory]);
  const started = useCallback((id: string, nextMode: ResearchMode) => {
    setCursor(null);
    open({ id, mode: workspaceMode(nextMode) });
  }, [open]);

  if (!company) return <section className="rc-page">
    <PageHeader title="Campaign research" description="Sign in to a company workspace to run research with permitted sources and save your findings." />
    <Link className="studio-primary" to={path()}>Open company access</Link>
  </section>;

  return <section className="rc-page">
    <PageHeader title="Campaign Advisor" actions={<>
      <ThemeSelect />
      {(selected || parent || campaign) && <button className="studio-secondary" onClick={() => setParams({})}>New research</button>}
    </>} />
    <div className="rc-layout">
      <div>
        {parent ? <ContinuationForm key={company.id + '/' + company.username + '/' + parent.mode + '/' + parent.id}
          parent={parent} onOpen={started} onBack={() => open(parent)} onHistory={refreshHistory} /> :
          selected ? <ResearchWorkspaceRun key={company.id + '/' + company.username + '/' + mode + '/' + selected}
            id={selected} mode={mode} onOpen={open}
            onContinue={ref => setParams({ continue: ref.id, from: ref.mode })} onRefresh={refreshHistory} /> :
          campaign !== null ? <SavedCampaignBrief key={campaign} id={campaign}
            onNew={() => setParams({})} onOpen={started} onHistory={refreshHistory} /> :
          <BriefForm key={company.id + '/' + company.username + '/' + (params.get('q') ?? '')}
            query={params.get('q')?.slice(0, 1000) ?? ''} initial={null} initialDestination={null}
            onOpen={started} onHistory={refreshHistory} />}
      </div>
      <aside className="rc-history" aria-label="Research history">
        <h2>Research history</h2>
        {history.state === 'error' ? <button className="studio-secondary" onClick={refreshHistory}>Retry history</button> :
          history.state === 'loading' ? <p role="status">Loading research history…</p> :
          history.data.runs.length === 0 ? <p>Saved research will appear here.</p> : <>
            <ul>{history.data.runs.map(run => <li key={run.mode + '/' + run.id}>
              <button aria-current={selected === run.id ? 'page' : undefined} onClick={() => open(run)}>
                <strong>{modeLabel[run.mode]}{run.parent ? ' · Continuation' : ''}</strong>
                <span>{lifecycleLabel(run)} · {date(run.created_at)} · {run.id.slice(0, 8)}</span>
                {run.findings === 'check_required' && <span>Open to check current findings</span>}
              </button>
            </li>)}</ul>
            <div className="rc-history-pages">
              {cursor && <button className="studio-secondary" onClick={() => setCursor(null)}>Newest research</button>}
              {history.data.next_cursor && <button className="studio-secondary" onClick={() => setCursor(history.data.next_cursor)}>Older research</button>}
            </div>
          </>}
      </aside>
    </div>
  </section>;
}
