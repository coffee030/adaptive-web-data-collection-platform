import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiLocal, getOperatorCredential } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import type { AcquisitionStatus } from '../marketing/agentResearchClient';
import { date, languageOptions, platformOptions } from '../marketing/intelligence';

type Approval = {
  id: string;
  approval: { keyword: string; platform: string; source_id: string; profile_id: string; expires_at: string };
  revoked_at: string | null;
};

const endpoint = '/marketing/operator/agent-acquisition/capabilities';

export function AcquisitionCapabilities({ company }: { company: string }) {
  const [opened, setOpened] = useState(false);
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(false);
  const [operations, setOperations] = useState<AcquisitionStatus[]>();
  const action = useRef<AbortController>(undefined);
  const load = useCallback((signal: AbortSignal) => apiLocal<Approval[]>(
    endpoint + '?' + new URLSearchParams({ company_id: company }), getOperatorCredential(), signal,
  ), [company]);
  const { result, retry } = useResource(load, 0, true, opened);
  useEffect(() => () => action.current?.abort(), []);

  async function request(update: (token: string, signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setActive(true);
    setMessage('');
    setOperations(undefined);
    try {
      await update(getOperatorCredential(), controller.signal);
    } catch {
      if (!controller.signal.aborted) setMessage('The request failed. Check the current operator session, source approval and profile scope.');
    } finally {
      if (!controller.signal.aborted) {
        action.current = undefined;
        setActive(false);
      }
    }
  }

  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const { expiry, acknowledgement: _acknowledgement, ...fields } = values;
    const expires = new Date(String(expiry));
    if (!Number.isFinite(expires.getTime())) return;
    void request(async (token, signal) => {
      await apiLocal(endpoint, token, signal, 'POST', {
        ...fields, company_id: company, expires_at: expires.toISOString(), retention: 'approved_core_storage',
      });
      if (signal.aborted) return;
      form.reset();
      setMessage('Acquisition capability approved for this company.');
      retry();
    });
  }

  return <details className="operator-form-block" onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>Hybrid Research acquisition</summary>
    <p>Grant a company access to an approved static keyword profile for research leads. Each run still needs company consent.</p>
    {opened && <>
      {result.state === 'loading' && <p role="status">Loading reviewed scopes…</p>}
      {result.state === 'error' && <button type="button" onClick={retry}>Retry acquisition scopes</button>}
      {result.state === 'ready' && (result.data.length ? <ul className="rc-agent-list">{result.data.map(item => <li key={item.id}>
        <strong>{item.approval.keyword} · {item.approval.platform}</strong>
        <p>Source {item.approval.source_id} · Profile {item.approval.profile_id}</p>
        <p>{item.revoked_at ? 'Revoked ' + date(item.revoked_at) : 'Expires ' + date(item.approval.expires_at)}</p>
        <button type="button" disabled={active} onClick={() => void request(async (token, signal) => {
          const history = await apiLocal<AcquisitionStatus[]>(endpoint + '/' + item.id + '/operations', token, signal);
          if (!signal.aborted) setOperations(history);
        })}>Inspect linked jobs</button>{' '}
        <button type="button" disabled={active || !!item.revoked_at} onClick={() => void request(async (token, signal) => {
          await apiLocal(endpoint + '/' + item.id + '/revoke', token, signal, 'POST');
          retry();
          setMessage('Acquisition scope revoked.');
        })}>Revoke scope</button>
      </li>)}</ul> : <p>No scopes are registered for this company.</p>)}
      {operations && (operations.length ? <ul className="rc-agent-list">{operations.map(op => <li key={op.id}>
        {op.job_id} · {op.state.replaceAll('_', ' ')} · {op.requests} requests
        {op.error_code ? ' · ' + op.error_code.replaceAll('_', ' ') : ''}
      </li>)}</ul> : <p>This scope has no linked jobs.</p>)}
      <form className="operator-dataset-form" onSubmit={approve}>
        <label>Approved source ID<input name="source_id" required minLength={36} maxLength={36} /></label>
        <label>Approved profile version ID<input name="profile_id" required minLength={36} maxLength={36} /></label>
        <label>Permission reference<input name="permission_reference" required maxLength={64} /></label>
        <label>Approved keyword<input name="keyword" required maxLength={128} /></label>
        <label>Platform<select name="platform">{Object.entries(platformOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Market code<input name="market" required pattern="[A-Z]{2}" maxLength={2} /></label>
        <label>Language<select name="language">{Object.entries(languageOptions).filter(([key]) => key).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Approval expiry<input name="expiry" type="datetime-local" required /></label>
        <label className="operator-dataset-attest"><input type="checkbox" name="acknowledgement" required />I reviewed permission to collect, retain Core evidence and publish research leads for this company.</label>
        <button type="submit" disabled={active}>Approve scope</button>
      </form>
      {message && <p role="status">{message}</p>}
    </>}
  </details>;
}
