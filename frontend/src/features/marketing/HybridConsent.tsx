import { useCallback, useState } from 'react';
import { useResource } from '../../lib/useResource';
import { previewAcquisition, type AcquisitionConsent } from './agentResearchClient';
import { date } from './intelligence';
import type { ResearchPreview } from './researchClient';
import { confirmedRequest } from './useResearchPreparation';

export function HybridConsent({ proposal, onChoice }: {
  proposal: ResearchPreview;
  onChoice: (choice: AcquisitionConsent | null) => void;
}) {
  const [request] = useState(() => confirmedRequest(proposal));
  const load = useCallback((signal: AbortSignal) => previewAcquisition(request, signal), [request]);
  const { result, retry } = useResource(load);
  return <fieldset className="rc-agent-mode">
    <legend>Acquisition consent</legend>
    <p>Hybrid Research checks company evidence first. An approved collection can add research leads for this brief.</p>
    {result.state === 'loading' && <p role="status">Checking approved source capabilities…</p>}
    {result.state === 'error' && <p>Approved source capabilities are unavailable. <button className="studio-secondary" type="button" onClick={retry}>Retry lookup</button></p>}
    {result.state === 'ready' && result.data.length === 0 && <p>Data Operations has no matching approved capability for this topic, platform, market and language.</p>}
    {result.state === 'ready' && result.data.map(cap => <div key={cap.id}>
      <label className="rc-check"><input type="radio" name="hybrid-consent" onChange={() => onChoice({ capability_id: cap.id, fingerprint: cap.fingerprint })} />
        Authorize one collection from {cap.source_name}{cap.synthetic ? ' (synthetic)' : ''}
      </label>
      <p>{cap.origin} · {cap.paths.join(', ')} · Topic “{cap.keyword}” · Approval expires {date(cap.expires_at)}</p>
      <p>Up to {cap.limits.requests} HTTP requests, {cap.limits.pages} pages, {cap.limits.records} records and {cap.limits.bytes.toLocaleString()} response bytes. Eligible records appear as research leads for this run.</p>
    </div>)}
    <label className="rc-check"><input type="radio" name="hybrid-consent" onChange={() => onChoice(null)} /> Continue with existing evidence only</label>
  </fieldset>;
}
