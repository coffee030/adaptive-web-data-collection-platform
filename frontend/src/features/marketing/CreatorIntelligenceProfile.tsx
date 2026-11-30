import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { apiGet } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { useCatalogRevision } from './CatalogUpdates';
import { HistoricMetrics, IntelligenceError, Pending, QuoteEvidence, SourcePost, SourceRef, SurveyEvidence } from './IntelligenceEvidence';
import { amount, creatorContent, creatorReadiness, date, decisionReason, deliverableOptions, isFresh, languageOptions, platformOptions, visibleFor,
  type CreatorDetail, type DataMode, type Platform } from './intelligence';
import { researchRunsPath, type ResearchRun } from './researchClient';
import { useMarketing } from './workspace';

export function PerformanceContext({ creator, platform }: { creator: CreatorDetail; platform: Platform }) {
  const basis = creator.performance_basis?.[platform];
  const history = creator.historical_by_platform[platform];
  if (basis?.availability === 'non_comparable') return <p>Only non-comparable measurements are available.</p>;
  if (!history || !basis?.observations) return <p>Comparable performance unavailable.</p>;
  return <>
    <p className="hl-note">{basis.scope === 'organic' ? 'Verified organic' : 'Legacy traffic scope unverified'}
      {basis.definition && ' · ' + basis.definition} · {basis.observations} {basis.observations === 1 ? 'publication' : 'publications'}
      {basis.first_publication && basis.last_publication && ' · ' + date(basis.first_publication) + (basis.first_publication !== basis.last_publication ? ' to ' + date(basis.last_publication) : '')}
      {basis.last_observation && ' · Observed through ' + date(basis.last_observation)}</p>
    <HistoricMetrics history={history} />
  </>;
}

export function CampaignReadiness({ ids }: { ids: string[] }) {
  const { campaignReceipt } = useMarketing();
  const campaign = campaignReceipt && campaignReceipt.version > 0 ? campaignReceipt.id : '';
  return <section className="hl-source-post" aria-label="Campaign readiness">
    <h3>Campaign readiness</h3>
    {campaign ? <ConfirmedReadiness key={campaign} campaign={campaign} creatorKeys={ids.join(',')} />
      : <p>Save and confirm a brief in <Link to="/research">Campaign Advisor</Link> to check campaign eligibility.</p>}
  </section>;
}

function ConfirmedReadiness({ campaign, creatorKeys }: { campaign: string; creatorKeys: string }) {
  const [run, setRun] = useState('');
  const revision = useCatalogRevision();
  const loadRuns = useCallback((signal: AbortSignal) =>
    apiGet<ResearchRun[]>(researchRunsPath + '?campaign_id=' + encodeURIComponent(campaign) + '&limit=26', signal), [campaign]);
  const runs = useResource(loadRuns, revision);
  const load = useCallback((signal: AbortSignal) => creatorReadiness(run, creatorKeys.split(','), signal), [run, creatorKeys]);
  const readiness = useResource(load, revision, false, Boolean(run));
  if (runs.result.state === 'loading') return <Pending>Loading confirmed research…</Pending>;
  if (runs.result.state === 'error') return <IntelligenceError error={runs.result.error} retry={runs.retry} />;
  const choices = runs.result.data.filter(item => item.brief && item.confirmed_criteria);
  if (!choices.length) return <p><Link to={'/research?campaign=' + encodeURIComponent(campaign)}>Confirm this campaign’s research criteria</Link> to check eligibility.</p>;
  const current = readiness.result.state === 'ready' ? readiness.result.data : undefined;
  return <>
    <label>Confirmed campaign research<select value={run} onChange={event => setRun(event.target.value)}>
      <option value="">Choose a confirmed brief</option>
      {choices.map(item => <option key={item.id} value={item.id}>
        {item.brief.product} · {date(item.confirmed_criteria!.confirmed_at)} · {item.id.slice(0, 8)}
      </option>)}
    </select></label>
    {run && readiness.result.state === 'loading' && <Pending>Checking current evidence against the confirmed brief…</Pending>}
    {readiness.result.state === 'error' && <IntelligenceError error={readiness.result.error} retry={readiness.retry} />}
    {current && <>
      <p>{platformOptions[current.platform]} · {deliverableOptions[current.deliverable]} · {current.market ?? 'Market unspecified'} · {amount(current.budget_minor, current.currency)} · {current.decision_policy ?? 'Legacy policy'}</p>
      {current.decision_blockers.length > 0 && <ul>{current.decision_blockers.map(code => <li key={code}>{decisionReason(code)}</li>)}</ul>}
      {current.creators.map(item => <div key={item.creator_id}>
        <strong>{current.creators.length > 1 && item.state !== 'unavailable' ? item.creator_id + ' · ' : ''}{{
          eligible: 'Meets creator-level campaign requirements', blocked: 'Missing required evidence',
          unavailable: 'Selected creator unavailable', outside_campaign: 'Outside confirmed campaign scope',
        }[item.state]}</strong>
        {!!item.limitations.length && <ul>{[...new Set(item.limitations)].map(code => <li key={code}>{decisionReason(code)}</li>)}</ul>}
      </div>)}
    </>}
  </>;
}

function ContentHistory({ detail, mode, initialPlatform }: { detail: CreatorDetail; mode: DataMode; initialPlatform: Platform | '' }) {
  const [platform, setPlatform] = useState(initialPlatform);
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [page, setPage] = useState<{ offset: number; revision?: string }>({offset: 0});
  const id = detail.profile.data.creator_id;
  const load = useCallback((signal: AbortSignal) => {
    const query = new URLSearchParams();
    if (platform) query.set('platform', platform);
    if (since) query.set('since', since);
    if (until) query.set('until', until);
    if (page.revision) {
      query.set('offset', String(page.offset));
      query.set('page_revision', page.revision);
    }
    return creatorContent(mode, id, query, signal);
  }, [mode, id, page, platform, since, until]);
  const request = useResource(load, useCatalogRevision());
  const result = request.result.state === 'ready' ? request.result.data : undefined;
  return <section aria-label="Content history">
    <div className="hl-connected-filters hl-record-filters">
      <label>Content platform<select value={platform} onChange={event => {setPlatform(event.target.value as Platform | ''); setPage({offset: 0});}}>
        <option value="">All platforms</option>
        {[...new Set(detail.profile.data.accounts.map(account => account.platform))].map(key => <option key={key} value={key}>{platformOptions[key]}</option>)}
      </select></label>
      <label>Published from<input type="date" value={since} onChange={event => {setSince(event.target.value); setPage({offset: 0});}} /></label>
      <label>Published through<input type="date" value={until} onChange={event => {setUntil(event.target.value); setPage({offset: 0});}} /></label>
    </div>
    {request.result.state === 'loading' && <Pending>Loading published content…</Pending>}
    {request.result.state === 'error' && <IntelligenceError error={request.result.error}
      retry={request.result.error.code === 'catalog_changed' ? () => setPage({offset: 0}) : request.retry} />}
    {result && <>
      <p className="hl-note">{result.total ? `Showing ${page.offset + 1}–${page.offset + result.posts.length} of ${result.total} publications` : 'No publications match these dates and platform.'}</p>
      {result.posts.map(post => <SourcePost key={post.content.data.platform + '/' + post.content.data.id} post={post} mode={mode} />)}
      <div className="hl-actions">
        {page.offset > 0 && <button type="button" onClick={() => setPage({offset: Math.max(0, page.offset - 15), revision: result.page_revision})}>Previous content</button>}
        {result.next_offset != null && <button type="button" onClick={() => setPage({offset: result.next_offset!, revision: result.page_revision})}>Next content</button>}
      </div>
    </>}
  </section>;
}

export function CreatorRecord({ detail, mode, platform }: { detail: CreatorDetail; mode: DataMode; platform: Platform | '' }) {
  const [tab, setTab] = useState<'content' | 'history' | 'audience' | 'readiness'>('content');
  const { draft, toggleShortlist, path, company } = useMarketing();
  const { name, description, creator_id, accounts } = detail.profile.data;
  const shortlisted = draft.shortlist.includes(creator_id);
  const verified = accounts.some(item => detail.profile.evidence.reviewed && item.identity_review === 'verified-v1');
  const quotes = detail.commercial_quotes ?? detail.quotes;
  const currentQuotes = detail.quotes.filter(quote => isFresh(quote.data.valid_until) && visibleFor(mode, quote.evidence));
  const historicalQuotes = quotes.filter(quote => !currentQuotes.some(current => current.evidence.dataset_id === quote.evidence.dataset_id && current.evidence.row_id === quote.evidence.row_id));
  const languages = [...new Set(detail.posts.flatMap(post => post.content.data.languages))];
  const topics = [...new Set(detail.posts.flatMap(post => post.content.data.reviewed_facts))];
  return <>
    {description && <p>{description}</p>}
    <ul className="hl-profile-account-list">
      {accounts.map(account => <li key={account.platform + '/' + account.account_id}>
        <strong>{platformOptions[account.platform]}</strong>{' · '}
        {account.canonical_url ? <a href={account.canonical_url} target="_blank" rel="noopener noreferrer">{account.handle ?? account.account_id}</a> : account.handle ?? account.account_id}
        {account.handle && ' · ' + account.account_id} · {detail.profile.evidence.reviewed && account.identity_review ? 'Verified' : 'Identity review unavailable'}
        {account.reviewed_at && ' · Reviewed ' + date(account.reviewed_at)}{account.review_ref && ' · Evidence ' + account.review_ref}
      </li>)}
    </ul>
    <SourceRef evidence={detail.profile.evidence} />
    <p className="hl-note">{detail.post_count} available {detail.post_count === 1 ? 'publication' : 'publications'}{detail.posts[0] && ' · Latest ' + date(detail.posts[0].content.data.published_at)}
      {languages.length > 0 && ' · Recent languages: ' + languages.map(key => languageOptions[key]).join(', ')}
      {topics.length > 0 && ' · Recent topics: ' + topics.join(', ').replaceAll('_', ' ')}</p>
    <div className="hl-actions hl-record-tabs">
      <button type="button" aria-pressed={shortlisted} onClick={() => toggleShortlist(creator_id)}>{shortlisted ? 'Remove from shortlist' : 'Shortlist ' + name}</button>
      <button type="button" aria-pressed={tab === 'content'} onClick={() => setTab('content')}>Historical content</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Metrics and quotes</button>
      <button type="button" aria-pressed={tab === 'audience'} onClick={() => setTab('audience')}>Audience</button>
      <button type="button" aria-pressed={tab === 'readiness'} onClick={() => setTab('readiness')}>Evidence and readiness</button>
    </div>
    {tab === 'content' && <ContentHistory detail={detail} mode={mode} initialPlatform={platform} />}
    {tab === 'history' && <>
      {Object.keys(detail.historical_by_platform).map(key => <section key={key} className="hl-source-post">
        <h3>{platformOptions[key as Platform]} performance</h3><PerformanceContext creator={detail} platform={key as Platform} />
      </section>)}
      <h3>Current firm quotes</h3>
      {currentQuotes.length ? currentQuotes.map(quote => <QuoteEvidence key={quote.evidence.dataset_id + '/' + quote.evidence.row_id} quote={quote} mode={mode} />) : <QuoteEvidence quote={null} mode={mode} />}
      {historicalQuotes.length > 0 && <details><summary>Indicative, expired and incomplete quotes</summary>
        {historicalQuotes.map(quote => <QuoteEvidence key={quote.evidence.dataset_id + '/' + quote.evidence.row_id} quote={quote} mode={mode} includeHistorical />)}
      </details>}
      {(detail.commercial_quote_count ?? 0) > quotes.length && <p className="hl-note">Showing the latest {quotes.length} quotation records.</p>}
      {!currentQuotes.length && <p>Shortlist the creator to preserve the lead and prepare a rate request in <Link to={path('advisor')}>Campaign Advisor</Link>.</p>}
    </>}
    {tab === 'audience' && <>
      <h3>Audience surveys</h3>
      {detail.audiences.length ? detail.audiences.map(survey => <SurveyEvidence key={survey.evidence.dataset_id + '/' + survey.evidence.row_id} survey={survey} mode={mode} />) : <SurveyEvidence survey={null} mode={mode} />}
      {detail.past_audiences?.filter(row => visibleFor(mode, row.evidence)).map(row => <p key={row.evidence.dataset_id + '/' + row.evidence.row_id}>
        {platformOptions[row.platform]} · {row.market} · Survey outside the current 90-day window (ended {date(row.period_end)}).</p>)}
    </>}
    {tab === 'readiness' && <>
      <h3>{verified && detail.post_count ? 'Evidence available for research' : 'Discovered lead'}</h3>
      <ul>
        {!verified && <li>Reviewed account verification is unavailable.</li>}
        {!detail.post_count && <li>Linked content evidence is unavailable.</li>}
        {!Object.values(detail.performance_basis ?? {}).some(item => item.observations > 0) && <li>Comparable historical performance is unavailable.</li>}
        {detail.audience === 'unknown' && <li>Observed audience evidence is unavailable.</li>}
        {!currentQuotes.length && <li>A current firm quote is unavailable.</li>}
      </ul>
      {company && <CampaignReadiness ids={[creator_id]} />}
    </>}
  </>;
}
