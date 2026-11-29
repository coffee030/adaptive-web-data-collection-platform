import { useCatalogRevision } from './CatalogUpdates';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { TableRegion } from '../../components/feedback';
import { useResource } from '../../lib/useResource';
import { Overlay } from './components';
import { IntelligenceError, Pending, QuoteEvidence, RefreshOnFocus, SurveyEvidence } from './IntelligenceEvidence';
import { CampaignReadiness, CreatorRecord, PerformanceContext } from './CreatorIntelligenceProfile';
import { catalog, compareCreators, creatorDetail, processing, visibleFor, isFresh, date, languageOptions, platformOptions, type CreatorDetail,
  type CreatorSummary, type DataMode, type MatchBasis, type Platform } from './intelligence';
import { useMarketing } from './workspace';

const matchLabels: Record<MatchBasis, string> = {
  name: 'Creator name', description: 'Profile description', post_text: 'Historical post text',
  reviewed_topic: 'Reviewed topic evidence', related_content: 'Related historical content',
};

function WorkspaceProcessing({ mode }: { mode: DataMode }) {
  const load = useCallback((signal: AbortSignal) => processing(mode, signal), [mode]);
  const { result, retry } = useResource(load, useCatalogRevision());
  const preparing = result.state === 'ready' && result.data.state === 'preparing';
  useEffect(() => {
    if (!preparing) return;
    const timer = setTimeout(retry, 3000);
    return () => clearTimeout(timer);
  }, [preparing, retry]);
  if (result.state === 'loading') return <p role="status" className="hl-note">Checking research coverage…</p>;
  if (result.state === 'error') return <p className="hl-note">Search coverage unavailable. <button type="button" onClick={retry}>Refresh coverage</button></p>;
  const { data } = result;
  return <p role="status" className="hl-note">{data.state === 'preparing'
    ? 'Updating creator research. Text search is available.'
    : data.state === 'fallback' ? 'Text search is available.'
    : data.state === 'empty' ? 'No approved creator data is available yet.'
    : 'Creator research is ready.'}</p>;
}

function Coverage({ creator }: { creator: CreatorSummary }) {
  return <span className="hl-note">{creator.pricing === 'available' ? 'Current quote available' : 'Quote unavailable'} ·
    {' '}{creator.audience === 'available' ? 'Survey evidence available' : 'Audience data unavailable'}</span>;
}

function RecordInspector({ mode, id, platform, close }: { mode: DataMode; id: string; platform: Platform | ''; close: () => void }) {
  const load = useCallback((signal: AbortSignal) => creatorDetail(mode,id,signal), [mode,id]);
  const request = useResource(load, useCatalogRevision());
  const detail = request.result.state === 'ready' && visibleFor(mode, request.result.data.profile.evidence) ? request.result.data : null;
  return <section className="hl-inspector hl-api-inspector" aria-label="Creator profile">
    <RefreshOnFocus refresh={request.retry} />
    <div className="hl-row-between"><h2>{detail?.profile.data.name ?? 'Creator profile'}</h2><button type="button" onClick={close}>Close profile</button></div>
    {request.result.state === 'loading' ? <Pending>Loading eligible creator evidence…</Pending>
      : request.result.state === 'error' ? <IntelligenceError error={request.result.error} retry={request.retry} />
      : detail ? <CreatorRecord detail={detail} mode={mode} platform={platform} key={id} /> : <p>Creator evidence has expired or is unavailable.</p>}
  </section>;
}

function CompareRecords({ mode, ids, initialPlatform, close }: { mode: DataMode; ids: string[]; initialPlatform: Platform | ''; close: () => void }) {
  const { company, path, toggleShortlist } = useMarketing();
  const [platform, setPlatform] = useState(initialPlatform);
  const load = useCallback((signal: AbortSignal) => compareCreators(mode, ids, signal, platform || undefined), [mode, ids, platform]);
  const request = useResource(load, useCatalogRevision());
  const result = request.result.state === 'ready' ? request.result.data : undefined;
  const creators = result?.creators.filter(row => visibleFor(mode, row.profile.evidence)) ?? [];
  return <Overlay title="Compare shortlisted creators" close={close} wide>
    <RefreshOnFocus refresh={request.retry} />
    <div className="hl-actions hl-compare-tools">
      <label>Comparison platform<select value={platform} onChange={event => setPlatform(event.target.value as Platform | '')}>
        <option value="">All platforms</option>
        {Object.entries(platformOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <Link className="hl-button" to={path('advisor')}>Continue to Campaign Advisor</Link>
    </div>
    {request.result.state === 'loading' && <Pending>Loading the current comparison…</Pending>}
    {request.result.state === 'error' && <IntelligenceError error={request.result.error} retry={request.retry} />}
    {result && <>
      {result.unavailable_ids.length > 0 && <div className="hl-source-post">
        <p role="status">{result.unavailable_ids.length} selected creators are unavailable in this workspace.</p>
        <button type="button" onClick={() => result.unavailable_ids.forEach(toggleShortlist)}>Remove unavailable entries from shortlist</button>
      </div>}
      {creators.length === 0 ? <p>No current comparison records are available.</p> :
        <TableRegion label="Creator comparison"><table className="hl-comparison hl-intelligence-compare">
          <thead><tr><th scope="col">Evidence</th>{creators.map(creator =>
            <th scope="col" key={creator.profile.data.creator_id}>{creator.profile.data.name}</th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">Account identity</th>{creators.map(creator => <td key={creator.profile.data.creator_id}>
              {creator.profile.data.accounts.filter(account => !platform || account.platform === platform).map(account =>
                <p key={account.platform + '/' + account.account_id}>{platformOptions[account.platform]} · {account.handle ?? account.account_id} · {creator.profile.evidence.reviewed && account.identity_review ? 'Verified' : 'Review unavailable'}</p>)}
              {platform && !creator.profile.data.accounts.some(account => account.platform === platform) && 'Account unavailable'}
            </td>)}</tr>
            <tr><th scope="row">Recent published content</th>{creators.map(creator => <td key={creator.profile.data.creator_id}>
              {creator.posts.length ? creator.posts.slice(0, 2).map(({content}) => <div key={content.data.platform + '/' + content.data.id}>
                <p>{content.data.text}</p><p className="hl-note">{platformOptions[content.data.platform]} · {date(content.data.published_at)} · {content.data.format_review?.replace(/-v1$/, '').replaceAll('-', ' ') ?? 'Format unreviewed'}</p>
                <p className="hl-note">{content.data.languages.map(key => languageOptions[key]).join(', ') || 'Language unavailable'} · {content.data.reviewed_facts.join(', ').replaceAll('_', ' ') || 'Reviewed topics unavailable'}</p>
              </div>) : 'Content unavailable'}</td>)}</tr>
            <tr><th scope="row">Historical performance</th>{creators.map(creator => <td key={creator.profile.data.creator_id}>
              {platform ? <PerformanceContext creator={creator} platform={platform} /> : 'Choose a platform to compare measurements.'}</td>)}</tr>
            <tr><th scope="row">Audience evidence</th>{creators.map(creator => <td key={creator.profile.data.creator_id}>
              {creator.audiences.length ? creator.audiences.map(row => <SurveyEvidence key={row.evidence.dataset_id + '/' + row.evidence.row_id} survey={row} mode={mode} />) : 'Audience evidence unavailable'}
            </td>)}</tr>
            <tr><th scope="row">Current firm quotes</th>{creators.map(creator => <td key={creator.profile.data.creator_id}>
              {creator.quotes.filter(quote => visibleFor(mode, quote.evidence) && isFresh(quote.data.valid_until)).length ? creator.quotes.map(quote =>
                <QuoteEvidence key={quote.evidence.dataset_id + '/' + quote.evidence.row_id} quote={quote} mode={mode} />) : 'Current firm quote unavailable'}
            </td>)}</tr>
          </tbody>
        </table></TableRegion>}
      {company && creators.length > 0 && <CampaignReadiness ids={creators.map(row => row.profile.data.creator_id)} />}
    </>}
  </Overlay>;
}

export function ConnectedExplorer({ mode }: { mode: DataMode }) {
  const { draft, setDraft, path, toggleShortlist } = useMarketing();
  const [params,setParams] = useSearchParams();
  const [compare,setCompare] = useState<string[]>();
  const offset = Number(params.get('offset')) || 0;
  const inspector = useRef<HTMLDivElement>(null);
  const serial = params.toString();
  const view = params.get('view') === 'gallery' ? 'gallery' : 'desk';
  const selected = params.get('creator');
  const platform = params.get('platform') as Platform | null;
  const query = params.get('q') ?? '';
  const savedOnly = params.get('shortlist') === '1';
  const savedRefs = savedOnly ? draft.shortlist.join(',') : null;
  const filters = useMemo(() => {
    const prior = new URLSearchParams(serial);
    const next = new URLSearchParams({limit:'20'});
    for (const [key, field] of [['q','query'],['platform','platform'],['language','language'],['market','market'],
      ['topic','topic'],['recent_days','recent_days'],['verified','verified'],['comparable','comparable'],
      ['audience','audience'],['firm_quote','firm_quote'],['sort','sort'],['offset','offset'],['page_revision','page_revision']] as const) {
      const value = prior.get(key);
      if (value) next.set(field, value);
    }
    if (savedRefs != null) next.set('shortlist', savedRefs);
    return next.toString();
  }, [serial, savedRefs]);
  const load = useCallback((signal: AbortSignal) => catalog(mode,new URLSearchParams(filters),signal), [mode,filters]);
  const request = useResource(load, useCatalogRevision());
  useEffect(() => {
    setDraft(old => old.explorer === serial ? old : { ...old, explorer: serial });
  }, [serial,setDraft]);

  useEffect(() => {
    if (selected && inspector.current && matchMedia('(max-width: 760px)').matches) {
      inspector.current.focus({ preventScroll: true });
      inspector.current.scrollIntoView({ block: 'start' });
    }
  }, [selected, request.result.state]);

  const data = request.result.state === 'ready' ? request.result.data : undefined;
  const rows = data?.creators.filter(row => visibleFor(mode,row.profile.evidence)) ?? [];
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (!['creator', 'view'].includes(key)) {
      next.delete('creator');
      next.delete('offset');
      next.delete('page_revision');
      if (key === 'platform' && !value && next.get('sort') === 'views') next.delete('sort');
    }
    if (value) next.set(key,value); else next.delete(key);
    setParams(next,{ preventScrollReset:true });
  }
  function movePage(position: number, revision?: string) {
    const next = new URLSearchParams(params);
    if (!position || !revision) {
      next.delete('offset');
      next.delete('page_revision');
    } else {
      next.set('offset', String(position));
      next.set('page_revision', revision);
    }
    next.delete('creator');
    setParams(next, {preventScrollReset:true});
  }
  function closeProfile() {
    change('creator','');
    window.requestAnimationFrame(() => document.getElementById('profile-trigger-' + selected)?.focus());
  }
  function save(creator: CreatorSummary) {
    const { creator_id: id, name } = creator.profile.data;
    const saved = draft.shortlist.includes(id);
    return <button type="button" aria-pressed={saved} aria-label={(saved ? 'Shortlisted ' : 'Shortlist ') + name} onClick={() => toggleShortlist(id)}>{saved ? 'Shortlisted' : 'Shortlist'}</button>;
  }
  return <div className="hl-page hl-explore"><RefreshOnFocus refresh={request.retry} />
    <div className="hl-page-heading"><div><h1>Creator Explorer</h1><p>Find creators by name, topic or published evidence.</p></div>
      <div className="hl-views"><button type="button" aria-pressed={view === 'desk'} onClick={() => change('view','desk')}>Research desk</button>
        <button type="button" aria-pressed={view === 'gallery'} onClick={() => change('view','gallery')}>Content gallery</button></div></div>
    <div className="hl-explore-tools"><form role="search" aria-label="Search creators" onSubmit={event => {
      event.preventDefault(); change('q',String(new FormData(event.currentTarget).get('q') ?? '').trim());
    }}><input key={query} name="q" aria-label="Creator name or content topic" minLength={2} maxLength={120} defaultValue={query} placeholder="Creator name or content topic" /><button type="submit" className="hl-primary">Search</button></form></div>
    <details className="hl-explorer-options" open={Boolean(platform || ['market','language','topic','recent_days','verified','comparable','audience','firm_quote','sort'].some(key => params.has(key)) || savedOnly) || undefined}><summary>Filters and sort</summary><div className="hl-connected-filters">
      <label>Platform<select value={platform ?? ''} onChange={event => change('platform',event.target.value)}><option value="">All platforms</option>
        {Object.entries(platformOptions).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Language<select value={params.get('language') ?? ''} onChange={event => change('language',event.target.value)}><option value="">All languages</option>
        {Object.entries(languageOptions).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Market<select value={params.get('market') ?? ''} onChange={event => change('market',event.target.value)}><option value="">All markets</option><option value="HK">Hong Kong survey evidence</option></select></label>
      <label>Reviewed topic<select value={params.get('topic') ?? ''} onChange={event => change('topic', event.target.value)}>
        <option value="">All reviewed topics</option><option value="affordable_neighbourhood_restaurant">Affordable neighbourhood restaurants</option><option value="skincare_sunscreen_review">Skincare and sunscreen reviews</option><option value="affordable_local_lunch">Affordable local lunch</option></select></label>
      <label>Publication recency<select value={params.get('recent_days') ?? ''} onChange={event => change('recent_days', event.target.value)}>
        <option value="">Any date</option><option value="30">Past 30 days</option><option value="90">Past 90 days</option><option value="365">Past year</option></select></label>
      <label>Account review<select value={params.get('verified') ?? ''} onChange={event => change('verified', event.target.value)}>
        <option value="">Any review status</option><option value="true">Verified account</option><option value="false">Verification unavailable</option></select></label>
      <label>Sort<select value={params.get('sort') ?? ''} onChange={event => change('sort',event.target.value)}><option value="">{query ? 'Best evidence match' : 'Default order'}</option><option value="name">Name</option><option value="recent">Latest matching publication</option><option value="posts">Matching content count</option><option value="quote">Firm quote first</option>{platform && <option value="views">Median comparable views</option>}</select></label>
    </div>
    <div className="hl-actions">
      {([['comparable','Comparable performance'],['audience','Observed audience evidence'],['firm_quote','Current firm quote']] as const).map(([key, label]) =>
        <label className="hl-check" key={key}><input type="checkbox" checked={params.get(key) === 'true'}
          onChange={event => change(key, event.target.checked ? 'true' : '')} />{label}</label>)}
    </div>
    <label className="hl-check"><input type="checkbox" checked={savedOnly}
      onChange={event => change('shortlist', event.target.checked ? '1' : '')} />Only shortlisted creators</label></details>
    {request.result.state === 'loading' && <Pending>Loading creator results…</Pending>}
    {request.result.state === 'error' && <IntelligenceError error={request.result.error} retry={offset && request.result.error.code === 'catalog_changed' ? () => movePage(0) : request.retry} />}
    {data && <div className={selected ? 'hl-explore-body hl-has-inspector' : 'hl-explore-body'}>
      <div className="hl-results">
        {query && data.retrieval && data.retrieval!=='browse' && <p className="hl-note">{data.retrieval==='granite_int8'?'Multilingual content search':'Text similarity search'} · {data.total ?? rows.length} {(data.total ?? rows.length)===1?'creator':'creators'}</p>}
        {rows.length === 0 ? <div className="hl-empty"><h2>{!query && filters === 'limit=20' ? 'No creator data is available' : 'No matching creators'}</h2><p>{query ? <>No results for “{query}” with these filters. Try a creator name or a specific word from a post.</> : 'Broaden the filters or turn off the shortlist filter.'}</p>
          {mode === 'partner' && <Link to={path('directory')+(query ? '?q='+encodeURIComponent(query) : '')}>Search the public directory</Link>}
          {mode === 'demo' && __HARBOURLINE_INSTALLATION__==='demo' && query && <Link to={path('directory')+'?q='+encodeURIComponent(query)}>Research this topic in published works</Link>}
          <button type="button" onClick={() => setParams({}, { preventScrollReset:true })}>Clear search and filters</button></div>
          : view === 'desk' ? <TableRegion label="Eligible creator results"><table className="hl-api-table"><thead><tr>
            <th scope="col">Creator</th><th scope="col">Evidence coverage</th><th scope="col">Shortlist</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.profile.data.creator_id}><th scope="row"><button type="button" className="hl-text-button"
              id={'profile-trigger-' + row.profile.data.creator_id} onClick={() => change('creator',row.profile.data.creator_id)}>{row.profile.data.name}</button>{query && row.match_basis && <small className="hl-result-excerpt">{matchLabels[row.match_basis]}</small>}{row.preview && visibleFor(mode,row.preview.evidence) && <span className="hl-result-excerpt">{platformOptions[row.preview.data.platform]} · {date(row.preview.data.published_at)} · {row.preview.data.text}</span>}</th>
              <td>{row.post_count} matching posts{row.latest_publication && <small className="hl-result-excerpt">Latest {date(row.latest_publication)}</small>}
              <small className="hl-result-excerpt">{row.verified_accounts ? 'Verified account' : 'Account review unavailable'} · {row.comparable_posts ? 'Comparable performance' : 'Performance unavailable'}</small>
              <Coverage creator={row} /></td><td>{save(row)}</td></tr>)}</tbody></table></TableRegion>
          : <div className="hl-gallery hl-text-gallery">{rows.map(row => <article key={row.profile.data.creator_id}>
            <h2>{row.profile.data.name}</h2>{query && row.match_basis && <small>{matchLabels[row.match_basis]}</small>}{row.preview && visibleFor(mode,row.preview.evidence) ? <>
              <p className="hl-note">{platformOptions[row.preview.data.platform]} · {date(row.preview.data.published_at)}</p>
              <blockquote>{row.preview.data.text}</blockquote>
            </> : <p>Historical post preview unavailable.</p>}
            <p>{row.post_count} historical {row.post_count === 1 ? 'post' : 'posts'}</p><Coverage creator={row} /><div className="hl-actions"><button type="button"
              id={'profile-trigger-' + row.profile.data.creator_id} onClick={() => change('creator',row.profile.data.creator_id)}>Inspect content</button>{save(row)}</div>
          </article>)}</div>}
        {data.total != null && data.total > 0 && <nav className="hl-actions hl-pagination" aria-label="Creator results pages">
          <span role="status">{offset + 1}–{offset + rows.length} of {data.total} creators</span>
          {offset > 0 && <button type="button" onClick={() => movePage(Math.max(0, offset - 20), data.page_revision)}>Previous results</button>}
          {data.next_offset != null && <button type="button" onClick={() => movePage(data.next_offset!, data.page_revision)}>Next results</button>}
        </nav>}
      </div>
      {selected && <div className="hl-inspector-slot" tabIndex={-1} ref={inspector}><RecordInspector mode={mode} id={selected} platform={platform ?? ''} close={closeProfile} /></div>}
    </div>}
    <WorkspaceProcessing mode={mode}/>
    {data && <div className="hl-short-bar" data-active={draft.shortlist.length > 0 && !selected}><strong>{draft.shortlist.length} shortlisted{draft.shortlist.length > 12 && ' · Keep up to 12 to compare'}</strong><div className="hl-actions">
      <button type="button" disabled={draft.shortlist.length < 2 || draft.shortlist.length > 12} onClick={() => setCompare([...draft.shortlist])}>Compare shortlist</button>
      <Link className="hl-button" to={path('advisor')}>Open Campaign Advisor</Link></div></div>}
    {compare && <CompareRecords ids={compare} mode={mode} initialPlatform={platform ?? ''} close={() => setCompare(undefined)} />}
  </div>;
}
