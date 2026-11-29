import { useEffect, useRef, useState, type FormEvent, type FormEventHandler } from 'react';
import { ApiError, apiLocal, getOperatorCredential } from '../../lib/api';
import { platformOptions, type ContentEvidence, type Observed, type PlatformAccount, type Quote } from '../marketing/intelligence';

const origins = {
  profile: 'creator_profile',
  content: 'creator_authored',
  quote: 'creator_quote',
  performance: 'creator_first_party_performance',
  audience: 'creator_opt_in_survey',
} as const;
type Kind = keyof typeof origins;
interface MeasurementWindow {
  status: 'linked' | 'matches' | 'other_window' | 'content_unavailable';
  published_at?: string | null;
  expected_window_end?: string | null;
  reported_window_end?: string | null;
}
interface ReviewedReceipt {
  dataset_id: string;
  imported_at: string;
  performance_window?: MeasurementWindow | null;
}
interface IntakeCreator {
  creator_id: string;
  name: string;
  profile: string;
  profile_dataset: string;
  imported_at: string;
  description: string;
  accounts: PlatformAccount[];
  publications: ContentEvidence['content'][];
  quotes: Observed<Quote>[];
  evidence_versions: Record<string, string>;
}
interface Replacement { dataset: string; version: string; account?: PlatformAccount }
const timestampPattern = String.raw`\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+\-]\d{2}:\d{2})?`;
function sourceTime(value: string) {
  const iso = value.replace(' ', 'T');
  return /(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : iso + '+08:00';
}
const referencePattern = '[A-Za-z0-9][A-Za-z0-9_.\\-]{0,63}';
function Reference({ name, label, list }: { name: string; label: string; list?: string }) {
  return (
    <label>
      {label}
      <input name={name} list={list} pattern={referencePattern} maxLength={64} required />
    </label>
  );
}
function Timestamp({ name, label, required = true }: { name: string; label: string; required?: boolean }) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="text"
        pattern={timestampPattern}
        aria-describedby="evidence-time-format"
        placeholder="YYYY-MM-DD HH:MM:SS"
        autoComplete="off"
        spellCheck={false}
        required={required}
      />
    </label>
  );
}
function Numeric({
  name,
  label,
  required = false,
  max = 1000000000000,
  step = 1,
}: {
  name: string;
  label: string;
  required?: boolean;
  max?: number;
  step?: number;
}) {
  return (
    <label>
      {label}
      <input name={name} type="number" min={0} max={max} step={step} required={required} />
    </label>
  );
}

export function FirstPartyEvidence({ company }: { company: string }) {
  const [kind, setKind] = useState<Kind>('profile');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState<IntakeCreator[]>();
  const [creator, setCreator] = useState<IntakeCreator>();
  const [replacement, setReplacement] = useState<Replacement>();
  const [preview, setPreview] = useState('');
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [platformChoice, setPlatformChoice] = useState('instagram');
  const directory = useRef<AbortController>(undefined);
  const [receipt, setReceipt] = useState<ReviewedReceipt | null>(null);
  const [linked, setLinked] = useState<MeasurementWindow | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const lookupRequest = useRef<AbortController | undefined>(undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      flight.current?.abort();
      lookupRequest.current?.abort();
      directory.current?.abort();
    },
    [],
  );
  function applyFields(values: Record<string, string>) {
    for (const [field, value] of Object.entries(values)) {
      const control = formRef.current?.elements.namedItem(field);
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) control.value = value;
    }
    if (values.platform) setPlatformChoice(values.platform);
    setPreview('');
    setReceipt(null);
    setError('');
  }
  async function findCreator(id?: string) {
    directory.current?.abort();
    const controller = new AbortController();
    directory.current = controller;
    setDirectoryBusy(true);
    setError('');
    const params = new URLSearchParams({company, ...(id ? {creator_id: id} : {q: search.trim()})});
    try {
      const next = await apiLocal<IntakeCreator[]>('/marketing/intelligence/operator/partner/creator-lookup?' + params,
        getOperatorCredential(), controller.signal);
      if (controller.signal.aborted) return;
      if (!id) setMatches(next);
      else if (!next[0]) setError('The selected creator is no longer available.');
      else {
        setCreator(next[0]);
        setReplacement(undefined);
        applyFields({creator: next[0].creator_id, record: ''});
      }
    } catch {
      if (!controller.signal.aborted) setError('Creator lookup is unavailable. Check the destination and try again.');
    } finally {
      if (!controller.signal.aborted) setDirectoryBusy(false);
    }
  }
  function editProfile(account?: PlatformAccount) {
    if (!creator) return;
    setReplacement({dataset: creator.profile_dataset, version: creator.imported_at, account});
    applyFields({
      creator: creator.creator_id, record: creator.profile, name: creator.name, description: creator.description,
      platform: account?.platform ?? platformChoice, account: account?.account_id ?? '',
      handle: account?.handle ?? '', canonical: account?.canonical_url ?? '', review_date: '', account_proof: '',
    });
    const check = formRef.current?.elements.namedItem('identity_review');
    if (check instanceof HTMLInputElement) check.checked = false;
  }
  function choosePublication(id: string) {
    const row = creator?.publications.find(item => item.data.id === id && item.data.platform === platformChoice);
    if (!row || !creator) return;
    if (kind === 'performance') {
      applyFields({post: id, account: row.data.account_id ?? '', window_start: row.data.published_at});
      setLinked(null);
      return;
    }
    setReplacement({dataset: row.evidence.dataset_id, version: creator.evidence_versions[row.evidence.dataset_id]!});
    applyFields({
      record: id, account: row.data.account_id ?? '', published: row.data.published_at,
      text: row.data.text, language: row.data.languages[0] ?? '', format_review: row.data.format_review ?? '',
      facts: row.data.reviewed_facts.join(', '), url: row.evidence.source_url ?? '',
    });
  }
  function chooseQuote(key: string) {
    const quote = creator?.quotes.find(item => item.evidence.dataset_id + '/' + item.evidence.row_id === key);
    if (!quote || !creator) return;
    setReplacement({dataset: quote.evidence.dataset_id, version: creator.evidence_versions[quote.evidence.dataset_id]!});
    applyFields({
      record: quote.evidence.row_id, platform: quote.data.platform, deliverable: quote.data.deliverable,
      currency: quote.data.currency, fee: quote.data.amount_minor === null ? '' : String(quote.data.amount_minor / 100),
      quote_type: quote.data.quote_type ?? 'firm', terms: quote.data.terms, valid: quote.data.valid_until,
      url: quote.evidence.source_url ?? '',
    });
  }
  async function checkContent() {
    const form = formRef.current;
    if (!form) return;
    const fields = new FormData(form);
    const query = new URLSearchParams({ company });
    for (const [field, parameter] of [
      ['creator', 'creator_id'],
      ['platform', 'platform'],
      ['post', 'post_id'],
    ] as const) {
      const control = form.elements.namedItem(field) as HTMLInputElement | HTMLSelectElement;
      if (!control.reportValidity()) return;
      query.set(parameter, String(fields.get(field) ?? '').trim());
    }
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookupBusy(true);
    setLinked(null);
    setError('');
    try {
      const result = await apiLocal<MeasurementWindow>(
        '/marketing/intelligence/operator/partner/performance-window?' + query,
        getOperatorCredential(),
        controller.signal,
      );
      if (!controller.signal.aborted) setLinked(result);
    } catch {
      if (!controller.signal.aborted)
        setError('The linked content could not be checked. Check the references and try again.');
    } finally {
      if (!controller.signal.aborted) setLookupBusy(false);
    }
  }
  const change: FormEventHandler<HTMLFormElement> = (event) => {
    setError('');
    setReceipt(null);
    setPreview('');
    const field = (event.target as HTMLInputElement).name;
    if (field === 'kind' || field === 'creator' || field === 'record') setReplacement(undefined);
    if (field === 'creator') setCreator(undefined);
    if (['kind', 'creator', 'platform', 'post'].includes((event.target as HTMLInputElement).name)) {
      lookupRequest.current?.abort();
      setLookupBusy(false);
      setLinked(null);
    }
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (flight.current) return;
    const checking = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'preview';
    const form = e.currentTarget,
      fields = new FormData(form);
    const get = (key: string) => String(fields.get(key) ?? '').trim();
    const time = (key: string) => sourceTime(get(key));
    const record: Record<string, unknown> = {
      kind,
      id: get('record'),
      creator_id: get('creator'),
      observed_at: time('observed'),
      evidence_ref: get('evidence'),
    };
    const platform = get('platform');
    if (get('url')) record.source_url = get('url');
    if (kind === 'profile') {
      const original = replacement?.account;
      if (original && (original.account_id !== get('account') || original.platform !== platform)) {
        setError('Keep the existing account identifier and platform when correcting its metadata.');
        return;
      }
      const account = {
        platform, account_id: get('account'),
        ...(get('handle') ? {handle: get('handle')} : {}),
        ...(get('canonical') ? {canonical_url: get('canonical')} : {}),
        ...(fields.has('identity_review') ? {
          identity_review: 'verified-v1',
          ...(get('review_date') ? {reviewed_at: time('review_date')} : {}),
          review_ref: get('account_proof') || get('evidence'),
        } : {}),
      };
      const retained = replacement && creator ? creator.accounts.filter(item =>
        item.platform !== platform || item.account_id !== account.account_id) : [];
      Object.assign(record, {name: get('name'), description: get('description'), accounts: [...retained, account]});
    }
    if (kind === 'content')
      Object.assign(record, {
        platform,
        account_id: get('account'),
        published_at: time('published'),
        text: get('text'),
        languages: get('language') ? [get('language'), ...(
          replacement ? creator?.publications.find(item => item.data.id === get('record') && item.data.platform === platform)?.data.languages.slice(1) ?? [] : []
        ).filter(language => language !== get('language'))] : [],
        ...(get('format_review') ? { format_review: get('format_review') } : {}),
        reviewed_facts: get('facts')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
    if (kind === 'quote')
      Object.assign(record, {
        platform,
        deliverable: get('deliverable'),
        currency: get('currency').toUpperCase(),
        amount_minor: get('fee') === '' ? null : Math.round(Number(get('fee')) * 100),
        quote_type: get('quote_type'),
        valid_until: time('valid'),
        terms: get('terms'),
      });
    if (kind === 'audience')
      Object.assign(record, {
        platform,
        market: get('survey_market').toUpperCase(),
        period_start: time('start'),
        period_end: time('end'),
        data_status: 'observed',
        basis: 'opt_in_survey_respondents',
        denominator: Number(get('denominator')),
        share: Number(get('share')) / 100,
      });
    if (kind === 'performance') {
      Object.assign(record, {
        platform, post_id: get('post'), window_end: time('window'),
        measurement: {
          account_id: get('account'),
          window_start: time('window_start'),
          scope: get('measurement_scope'),
          definition: get('definition') || null,
          review: fields.has('measurement_review') ? 'independent-v1' : null,
        },
      });
      for (const key of ['views', 'likes', 'comments'])
        if (get(key) !== '') record[key] = Number(get(key));
      if (record.views == null && record.likes == null && record.comments == null) {
        setError('Enter at least one measured figure.');
        return;
      }
    }
    const grant = {
      owner_ref: get('creator'),
      origin: origins[kind],
      authorization_ref: get('permission'),
      attribution: get('credit'),
      expires_at: time('expires'),
      commercial_display: fields.has('display'),
      pilot_analytics: fields.has('analytics'),
      company_plan_export: fields.has('export'),
      reviewed_purposes: {
        version: 'commercial-lexical-v1',
        company_id: company,
        lexical_index_and_retrieval: fields.has('lexical'),
        local_analytics: fields.has('analytics'),
        commercial_recommendation: fields.has('recommendation'),
        customer_display: fields.has('display'),
        authenticated_mcp_disclosure: fields.has('mcp'),
        local_embeddings: false,
      },
    };
    const ctrl = new AbortController();
    flight.current = ctrl;
    setError('');
    setReceipt(null);
    setPreview('');
    setBusy(true);
    try {
      const params = new URLSearchParams({company, guided: 'true'});
      if (checking) params.set('preview', 'true');
      if (replacement) {
        params.set('dataset_id', replacement.dataset);
        params.set('expected_imported_at', replacement.version);
      }
      const added = await apiLocal<ReviewedReceipt>(
        '/marketing/intelligence/operator/partner/receipts?' + params,
        getOperatorCredential(),
        ctrl.signal,
        'POST',
        { grant, records: [record] },
      );
      if (!ctrl.signal.aborted) {
        if (checking) setPreview(added.performance_window?.status === 'other_window'
          ? 'Validation passed. This observation falls outside the comparable seven-day window.'
          : 'Validation passed. Review the evidence and permissions before submitting.');
        else {
          setReceipt(added);
          if (replacement) {
            setReplacement({...replacement, version: added.imported_at});
            setCreator(undefined);
            setMatches(undefined);
          }
        }
      }
    } catch (cause) {
      if (!ctrl.signal.aborted) {
        const messages: Record<string, string> = {
          receipt_exists: 'A reviewed record already uses this identifier. Select its current receipt before replacing it.',
          duplicate_creator_identity: 'A profile already uses this creator identifier. Select that creator to review the existing profile.',
          account_identity_conflict: 'This account belongs to another creator. Review the identity conflict before continuing.',
          duplicate_post_identity: 'This publication already exists on the platform. Use the existing record to make a correction.',
          profile_link_required: 'Register or select this creator’s account for the chosen platform.',
          account_link_required: 'Select the publication’s linked account for this creator.',
          publication_link_required: 'Select the published content and its linked account before entering performance.',
          replacement_conflict: 'The dataset changed or requires a multi-record delivery. Inspect its current receipt in dataset management.',
          identity_conflict: 'The edit changes an established identity or linkage. Escalate the conflict for operator review.',
          future_observation: 'The observation timestamp is in the future.',
          grant_expired: 'The permission has expired. Obtain current permission before submitting.',
          dataset_withdrawn: 'This dataset was withdrawn. Review the withdrawal before continuing.',
        };
        setError(cause instanceof ApiError
          ? messages[cause.code ?? ''] ?? (cause.status === 403
            ? 'Review the company policy and the permissions for every listed use.'
            : 'Check the record references, timestamps, permission dates and figures.')
          : 'The record could not be submitted. Try again.');
      }
    } finally {
      flight.current = undefined;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  return (
    <details className="first-party-entry">
      <summary>Record creator-supplied evidence</summary>
      <p>
        Use an opaque permission reference for each evidence type. The supported company review
        uses lexical search and excludes embeddings. Keep private proof in the approved private store.
      </p>
      <div className="operator-research-toolbar">
        <label>Find a registered creator<input type="search" maxLength={120} value={search}
          onChange={event => setSearch(event.target.value)} onKeyDown={event => {
            if (event.key === 'Enter') {event.preventDefault(); void findCreator();}
          }} /></label>
        <button type="button" disabled={directoryBusy || busy} onClick={() => void findCreator()}>Find creators</button>
        {matches && <label>Registered creator<select value={creator?.creator_id ?? ''} disabled={directoryBusy || busy}
          onChange={event => {if (event.target.value) void findCreator(event.target.value);}}>
          <option value="">{matches.length ? 'Select a creator' : 'No matching creators'}</option>
          {matches.map(item => <option key={item.creator_id} value={item.creator_id}>{item.name} · {item.creator_id}</option>)}
        </select></label>}
      </div>
      {creator && <p>Selected creator: {creator.name} · {creator.creator_id}</p>}
      <form ref={formRef} className="period-form" onSubmit={submit} onChange={change}>
        <fieldset disabled={busy}>
          <legend>Source record</legend>
          <p id="evidence-time-format">
            Dates use Hong Kong time unless you include a UTC offset or Z. Paste the source time
            with its seconds and any fractional seconds, for example
            2026-11-23T08:30:45.123456+08:00.
          </p>
          <div className="form-pair">
            <label>
              Evidence type
              <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                <option value="profile">Creator profile</option>
                <option value="content">Published content</option>
                <option value="quote">Commercial quote</option>
                <option value="performance">Post performance</option>
                <option value="audience">Audience survey</option>
              </select>
            </label>
            <label>
              Platform
              <select name="platform" value={platformChoice} onChange={event => setPlatformChoice(event.target.value)}>
                {['instagram', 'youtube', 'tiktok', 'facebook', 'other'].map((p) => (
                  <option key={p} value={p}>
                    {
                      (
                        {
                          instagram: 'Instagram',
                          youtube: 'YouTube',
                          tiktok: 'TikTok',
                          facebook: 'Facebook',
                          other: 'Other',
                        } as Record<string, string>
                      )[p]
                    }
                  </option>
                ))}
              </select>
            </label>
            <Reference name="creator" label="Creator reference" />
            <Reference name="record" label="Record identifier" />
            <Reference name="evidence" label="Evidence reference" />
            <Timestamp name="observed" label="Observed or received at" />
          </div>
          <p>
            Reuse the same creator reference across their records. References accept letters,
            digits, periods, underscores and hyphens.
          </p>
          <label>
            Source link (optional)
            <input type="url" name="url" maxLength={2048} />
          </label>
          {replacement && <p role="status">Replacing dataset <code>{replacement.dataset}</code> from the inspected revision. Recheck the evidence and current permission before submitting.</p>}
          {creator && kind === 'profile' && <div className="hl-actions">
            {creator.accounts.map(account => <button type="button" key={account.platform + '/' + account.account_id}
              onClick={() => editProfile(account)}>Review {platformOptions[account.platform]} {account.handle ?? account.account_id}</button>)}
            {creator.accounts.length < 5 && <button type="button" onClick={() => editProfile()}>Add platform account</button>}
          </div>}
          {creator && (kind === 'content' || kind === 'performance') && <label>Existing publication
            <select value="" onChange={event => {if (event.target.value) choosePublication(event.target.value);}}>
              <option value="">Choose a publication on this platform</option>
              {creator.publications.filter(item => item.data.platform === platformChoice).map(item =>
                <option key={item.data.id} value={item.data.id}>{item.data.id} · {item.data.published_at.slice(0, 10)} · {item.data.text.slice(0, 80)}</option>)}
            </select>
          </label>}
          {creator && kind === 'quote' && <label>Existing quote
            <select value="" onChange={event => {if (event.target.value) chooseQuote(event.target.value);}}>
              <option value="">Choose a quote to review</option>
              {creator.quotes.map(item => <option key={item.evidence.dataset_id + '/' + item.evidence.row_id} value={item.evidence.dataset_id + '/' + item.evidence.row_id}>
                {platformOptions[item.data.platform]} · {item.data.deliverable.replaceAll('_', ' ')} · {item.data.currency} · {item.evidence.row_id}</option>)}
            </select></label>}
          <div className="form-pair" key={kind}>
            {(kind === 'profile' || kind === 'content' || kind === 'performance') && (
              <Reference name="account" label="Platform account identifier" list={creator && !replacement?.account ? 'evidence-account-options' : undefined} />
            )}
            <datalist id="evidence-account-options">{creator?.accounts.filter(account => account.platform === platformChoice).map(account =>
              <option key={account.account_id} value={account.account_id}>{account.handle ?? account.account_id} · {account.identity_review ? 'Verified' : 'Review unavailable'}</option>)}</datalist>
            {kind === 'profile' && (
              <>
                <label>
                  Creator name
                  <input name="name" maxLength={120} required />
                </label>
                <label>
                  Profile description
                  <textarea name="description" maxLength={1000} />
                </label>
                <label>Account handle (optional)<input name="handle" maxLength={120} /></label>
                <label>Public canonical account URL (optional)<input name="canonical" type="url" /></label>
                <Timestamp name="review_date" label="Account reviewed at (optional)" required={false} />
                <label>Account proof reference (optional)<input name="account_proof" pattern={referencePattern} maxLength={64} /></label>
                <label className="check-line">
                  <input type="checkbox" name="identity_review" />
                  The linked evidence verifies this creator and platform account.
                </label>
              </>
            )}
            {kind === 'content' && (
              <>
                <Timestamp name="published" label="Published at" />
                <label>
                  Permitted post text
                  <textarea required name="text" minLength={2} maxLength={1800} />
                </label>
                <label>
                  Content language
                  <select name="language">
                    <option value="">Unverified</option>
                    <option value="yue">Cantonese</option>
                    <option value="zh-Hant">Traditional Chinese</option>
                    <option value="en">English</option>
                    <option value="mix">Mixed</option>
                  </select>
                </label>
                <label>
                  Reviewed fact references (optional)
                  <input name="facts" placeholder="Comma-separated" />
                </label>
                <label>
                  Reviewed publication format
                  <select name="format_review">
                    <option value="">Unverified</option>
                    <option value="standard-video-v1">Standard video</option>
                    <option value="short-video-v1">Short video</option>
                    <option value="social-post-v1">Social post</option>
                  </select>
                </label>
              </>
            )}
            {kind === 'quote' && (
              <>
                <label>Currency<input name="currency" defaultValue="HKD" required pattern="[A-Z]{3}" maxLength={3} /></label>
                <Numeric name="fee" label="Quoted fee in the selected currency" max={10000000} step={0.01} />
                <label>
                  Quote type
                  <select name="quote_type" required defaultValue="">
                    <option value="" disabled>
                      Choose type
                    </option>
                    <option value="firm">Firm</option>
                    <option value="indicative">Indicative</option>
                  </select>
                </label>
                <label>
                  Deliverable
                  <select name="deliverable">
                    <option value="short_video">Short video</option>
                    <option value="social_post">Social post</option>
                    <option value="video_integration">Video integration</option>
                    <option value="dedicated_video">Dedicated video</option>
                  </select>
                </label>
                <Timestamp name="valid" label="Quote valid until" />
                <label>
                  Quote terms
                  <input required maxLength={120} name="terms" />
                </label>
              </>
            )}
            {kind === 'performance' && (
              <>
                <Reference name="post" label="Published content record identifier" />
                <Timestamp name="window_start" label="Measurement window started" />
                <Timestamp name="window" label="Measurement window ended" />
                <label>
                  Measurement scope
                  <select name="measurement_scope">
                    <option value="unknown">Unknown or unverified</option>
                    <option value="organic">Organic</option>
                    <option value="paid">Paid</option>
                    <option value="combined">Combined</option>
                  </select>
                </label>
                <label>
                  Metric definition
                  <select name="definition">
                    <option value="">Unverified</option>
                    <option value="youtube-video-views-v1">YouTube video views</option>
                    <option value="youtube-engaged-views-v1">YouTube engaged views</option>
                    <option value="instagram-reel-views-v1">Instagram Reel views</option>
                    <option value="tiktok-video-views-v1">TikTok video views</option>
                    <option value="facebook-video-views-v1">Facebook video views</option>
                  </select>
                </label>
                <label className="check-line">
                  <input type="checkbox" name="measurement_review" />
                  The independent source verifies this scope, definition and window.
                </label>
                <div className="first-party-window">
                  <p>
                    Record the actual end of the source’s measurement window. Historical comparisons
                    use the interval ending exactly seven days after publication.
                  </p>
                  <button
                    type="button"
                    className="studio-secondary"
                    disabled={lookupBusy}
                    onClick={checkContent}
                  >
                    {lookupBusy ? 'Checking linked content…' : 'Check linked content'}
                  </button>
                  {linked?.status === 'content_unavailable' && (
                    <p role="status">
                      No eligible linked publication was found. Check the company, creator, platform
                      and content identifier, and the profile and content permissions.
                    </p>
                  )}
                  {linked?.expected_window_end && (
                    <>
                      <p role="status">
                        Published <time>{linked.published_at}</time>. Seven-day cutoff{' '}
                        <time>{linked.expected_window_end}</time>.
                      </p>
                      <p>
                        Use this cutoff only when the source confirms this exact measurement window.
                      </p>
                      <button
                        type="button"
                        className="studio-secondary"
                        onClick={() => {
                          const field = formRef.current?.elements.namedItem(
                            'window',
                          ) as HTMLInputElement | null;
                          if (field && linked.expected_window_end) {
                            field.value = linked.expected_window_end;
                            field.focus();
                            setReceipt(null);
                            setError('');
                          }
                        }}
                      >
                        Use confirmed seven-day cutoff
                      </button>
                    </>
                  )}
                </div>
                {['views', 'likes', 'comments'].map((key) => (
                  <Numeric key={key} name={key} label={key[0]!.toUpperCase() + key.slice(1)} />
                ))}
              </>
            )}
            {kind === 'audience' && (
              <>
                <Timestamp name="start" label="Survey started" />
                <Timestamp name="end" label="Survey ended" />
                <label>
                  Opt-in respondents
                  <input name="denominator" type="number" min={30} max={1000000000000} required />
                </label>
                <label>Survey market code<input name="survey_market" defaultValue="HK" required pattern="[A-Z]{2}" maxLength={2} /></label>
                <Numeric name="share" label="Market share (%)" max={100} step={0.01} required />
              </>
            )}
          </div>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Permission for this record</legend>
          <div className="form-pair">
            <Reference name="permission" label="Permission record identifier" />
            <label>
              Required attribution
              <input name="credit" maxLength={120} required />
            </label>
            <Timestamp name="expires" label="Permission expires" />
          </div>
          <label className="check-line">
            <input type="checkbox" name="analytics" required />
            Company analysis is authorized.
          </label>
          <label className="check-line">
            <input type="checkbox" name="display" required />
            Display in this commercial workspace is authorized.
          </label>
          <label className="check-line">
            <input type="checkbox" name="lexical" required />
            Lexical indexing and retrieval are authorized.
          </label>
          <label className="check-line">
            <input type="checkbox" name="recommendation" required />
            Commercial recommendation and allocation are authorized.
          </label>
          <label className="check-line">
            <input type="checkbox" name="mcp" required />
            Disclosure through authenticated company MCP clients is authorized.
          </label>
          <label className="check-line">
            <input type="checkbox" name="export" />
            Including this evidence in company plan exports is authorized.
          </label>
        </fieldset>
        <div className="operator-research-toolbar">
          <button type="submit" value="submit" className="studio-primary" disabled={busy}>{replacement ? 'Replace reviewed evidence' : 'Register reviewed evidence'}</button>
          <button type="submit" value="preview" disabled={busy}>Validate evidence</button>
        </div>
        {preview && <p role="status">{preview}</p>}
        {error && <p role="alert">{error}</p>}
        {receipt && (
          <p role="status">
            Evidence registered for the selected company. Reference{' '}
            <code>{receipt.dataset_id}</code>.
            {receipt.performance_window?.status === 'matches' && (
              <>
                {' '}
                The reported window matches the linked publication’s seven-day cutoff at{' '}
                <time>{receipt.performance_window.expected_window_end}</time>. Scope, review and
                metric definition determine comparison eligibility.
              </>
            )}
            {receipt.performance_window?.status === 'other_window' && (
              <>
                {' '}
                Saved with its actual end at{' '}
                <time>{receipt.performance_window.reported_window_end}</time>, outside the seven-day
                comparison. The eligible cutoff is{' '}
                <time>{receipt.performance_window.expected_window_end}</time>. A separate
                source-confirmed observation ending then can enter that comparison.
              </>
            )}
            {receipt.performance_window?.status === 'content_unavailable' && (
              <>
                {' '}
                The observation is saved. Its seven-day comparison needs a matching authorized
                profile and publication for this creator, platform and content identifier.
              </>
            )}
          </p>
        )}
      </form>
    </details>
  );
}
