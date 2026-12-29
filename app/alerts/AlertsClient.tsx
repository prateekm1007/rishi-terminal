'use client';

import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../lib/language';
import { KIND_OFF_REASON, OFFERED_KINDS, type TriggerKind } from '../../lib/alerts/kinds';
import type { ReplayDraft } from '../../lib/alerts/sampleRules';
import { LEGACY_ALERTS_KEY, splitLegacyAlerts, type MovableAlert } from '../../lib/alerts/legacyBrowserAlerts';
import type { LastCheck } from '../../lib/alerts/runLog';
import { formatIstStamp, sourceDisplayName } from '../../lib/pricePresentation';

interface Trigger {
  id: string;
  symbol: string;
  kind: TriggerKind;
  threshold: number;
  active: boolean;
}

interface AlertEvent {
  id: string;
  trigger_id: string;
  observed_value: number;
  observed_at: string | null;
  observed_source: string | null;
  created_at: string;
}

interface AlertsPayload {
  triggers: Trigger[];
  events: AlertEvent[];
  lastCheck: LastCheck;
}

type View = { state: 'loading' } | { state: 'signed-out' } | { state: 'error' } | ({ state: 'ready' } & AlertsPayload);

const CONDITION: Record<TriggerKind, string> = {
  price_above: 'Price at or above',
  price_below: 'Price at or below',
  score_above: 'Score at or above',
  score_below: 'Score at or below',
  filing_new: 'New filing',
};

const rupees = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const stamp = (iso: string) => formatIstStamp(new Date(iso));

function describe({ kind, threshold }: Pick<Trigger, 'kind' | 'threshold'>): string {
  if (kind === 'filing_new') return CONDITION[kind];
  return `${CONDITION[kind]} ${kind.startsWith('price') ? rupees(threshold) : threshold}`;
}

function lastCheckText({ state, at }: LastCheck): string {
  if (state === 'unknown') return 'The time of the last check is unavailable.';
  if (state === 'none' || !at) return 'No check has run yet.';
  if (state === 'unfinished') return `The check started ${stamp(at)} did not finish.`;
  return `Last check: ${stamp(at)}.${state === 'partial' ? ' Some alerts could not be checked.' : ''}`;
}

async function send(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, query = ''): Promise<string | null> {
  try {
    const res = await fetch(`/api/alerts${query}`, {
      method,
      ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    if (res.ok) return null;
    const json = await res.json().catch(() => null);
    return json?.error ?? 'That did not work. Try again.';
  } catch {
    return 'We could not reach the server. Try again.';
  }
}

const card: CSSProperties = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 20px',
};
const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, fontSize: 14,
  background: 'var(--bg-primary)', border: '1px solid var(--border)', color: 'var(--text-primary)',
};
const label: CSSProperties = {
  display: 'block', marginBottom: 6, fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
};
const heading: CSSProperties = { fontSize: 16, fontWeight: 700, margin: '32px 0 12px' };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 };
const small: CSSProperties = { fontSize: 13, color: 'var(--text-secondary)' };
const smallButton: CSSProperties = {
  padding: '8px 14px', borderRadius: 8, fontSize: 13, cursor: 'pointer',
  background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-secondary)',
};

export default function AlertsPage({ draft }: { draft?: ReplayDraft | null }) {
  const { t } = useLanguage();
  const [view, setView] = useState<View>({ state: 'loading' });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // P4-SECONDARY-ROUTES: a Replay hand-off (parseReplayDraft, server-validated
  // shape) prefills the form's symbol and price — the alert kind stays the
  // user's choice and the server re-validates everything on POST.
  const [symbol, setSymbol] = useState(draft?.symbol ?? '');
  const [kind, setKind] = useState<TriggerKind>(OFFERED_KINDS[0]);
  const [price, setPrice] = useState(draft ? String(draft.threshold) : '');
  const [legacy, setLegacy] = useState<{ movable: MovableAlert[]; unsupported: number }>({ movable: [], unsupported: 0 });

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts', { cache: 'no-store' });
      if (res.status === 401) return setView({ state: 'signed-out' });
      if (!res.ok) return setView({ state: 'error' });
      setView({ state: 'ready', ...((await res.json()) as AlertsPayload) });
    } catch {
      setView({ state: 'error' });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() only sets state after a fetch
    void load();
    setLegacy(splitLegacyAlerts(localStorage.getItem(LEGACY_ALERTS_KEY)));
  }, [load]);

  async function act(work: () => Promise<string | null>): Promise<boolean> {
    setBusy(true);
    const error = await work();
    setProblem(error);
    await load();
    setBusy(false);
    return error === null;
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (await act(() => send('POST', { symbol, kind, threshold: Number(price) }))) {
      setSymbol('');
      setPrice('');
    }
  }

  async function moveLegacy() {
    await act(async () => {
      const left = [...legacy.movable];
      while (left.length > 0) {
        const error = await send('POST', left[0]);
        if (error) {
          // Keep what did not move, so a failure loses nothing.
          localStorage.setItem(
            LEGACY_ALERTS_KEY,
            JSON.stringify(left.map((a) => ({ symbol: a.symbol, type: a.kind, targetValue: a.threshold }))),
          );
          setLegacy({ movable: left, unsupported: 0 });
          return `${left[0].symbol} was not moved. ${error}`;
        }
        left.shift();
      }
      clearLegacy();
      return null;
    });
  }

  function clearLegacy() {
    localStorage.removeItem(LEGACY_ALERTS_KEY);
    setLegacy({ movable: [], unsupported: 0 });
  }

  const triggers = view.state === 'ready' ? view.triggers : [];
  const fired = view.state === 'ready' ? view.events : [];
  const byId = new Map(triggers.map((trigger) => [trigger.id, trigger]));

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', padding: '32px 24px', color: 'var(--text-primary)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 32, margin: '0 0 8px' }}>Price alerts</h1>
        <p style={{ ...small, fontSize: 14, margin: 0 }}>
          Our server checks your alerts once each trading day, after the NSE closes. You do not need to keep this page
          open. Alerts appear here; we do not send email yet.
        </p>

        {view.state === 'loading' && <p style={{ ...small, marginTop: 24 }}>Loading your alerts…</p>}
        {view.state === 'signed-out' && (
          <p style={{ ...card, marginTop: 24 }}>
            <Link href="/auth/signin?next=/alerts" style={{ color: 'var(--gold)' }}>Sign in</Link> to set price alerts.
          </p>
        )}
        {view.state === 'error' && (
          <div role="alert" style={{ ...card, marginTop: 24 }}>
            <p style={{ margin: '0 0 12px' }}>We could not load your alerts.</p>
            <button type="button" style={smallButton} onClick={() => void load()}>Try again</button>
          </div>
        )}

        {view.state === 'ready' && (
          <>
            <p data-testid="last-check" style={{ ...small, marginTop: 8 }}>{lastCheckText(view.lastCheck)}</p>

            {legacy.movable.length + legacy.unsupported > 0 && (
              <div style={{ ...card, marginTop: 24 }}>
                <p style={{ margin: '0 0 12px', fontSize: 14 }}>
                  This browser has older alerts that only worked while this page was open.
                  {legacy.movable.length > 0 && ` ${legacy.movable.length} can move to your account.`}
                  {legacy.unsupported > 0 && ` ${legacy.unsupported} cannot, because percent-move and score alerts are not checked on the server.`}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  {legacy.movable.length > 0 && (
                    <button type="button" style={smallButton} disabled={busy} onClick={() => void moveLegacy()}>
                      Move to my account
                    </button>
                  )}
                  <button type="button" style={smallButton} disabled={busy} onClick={clearLegacy}>Remove them</button>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void create(e)} style={{ ...card, marginTop: 24 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
                <div>
                  <label htmlFor="alert-symbol" style={label}>{t('alerts.symbol')}</label>
                  <input id="alert-symbol" style={field} value={symbol} required maxLength={32} placeholder="TCS"
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
                </div>
                <div>
                  <label htmlFor="alert-kind" style={label}>{t('alerts.alertType')}</label>
                  <select id="alert-kind" style={field} value={kind} onChange={(e) => setKind(e.target.value as TriggerKind)}>
                    {OFFERED_KINDS.map((k) => <option key={k} value={k}>{CONDITION[k]}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="alert-price" style={label}>{t('alerts.targetValue')} (₹)</label>
                  <input id="alert-price" style={field} value={price} required type="number" min="0.01" step="0.01"
                    inputMode="decimal" onChange={(e) => setPrice(e.target.value)} />
                </div>
              </div>
              {draft && (
                <p data-replay-draft={draft.symbol} style={{ margin: '12px 0 0', ...small }}>
                  {t('alerts.fromReplay')} · {draft.symbol} · {CONDITION.price_above} {rupees(draft.threshold)}
                </p>
              )}
              {problem && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--red)' }}>{problem}</p>}
              <button type="submit" disabled={busy} style={{
                marginTop: 14, padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer',
                background: 'var(--gold)', color: 'var(--bg-primary)', fontWeight: 700, fontSize: 14,
              }}>
                Create alert
              </button>
            </form>

            {fired.length > 0 && (
              <section aria-labelledby="fired-heading">
                <h2 id="fired-heading" style={heading}>Reached</h2>
                <ul style={list}>
                  {fired.map((event) => {
                    const trigger = byId.get(event.trigger_id);
                    if (!trigger) return null;
                    return (
                      <li key={event.id} style={{ ...card, borderColor: 'var(--border-gold)' }}>
                        <strong>{trigger.symbol}</strong> was{' '}
                        {trigger.kind.startsWith('price') ? rupees(event.observed_value) : event.observed_value} on{' '}
                        {stamp(event.observed_at ?? event.created_at)}.
                        <div style={small}>Your alert: {describe(trigger).toLowerCase()}</div>
                        {event.observed_source && <div style={small}>{sourceDisplayName(event.observed_source)}</div>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <section aria-labelledby="alerts-heading">
              <h2 id="alerts-heading" style={heading}>Your alerts</h2>
              {triggers.length === 0 ? (
                <p style={small}>No alerts yet.</p>
              ) : (
                <ul style={list}>
                  {triggers.map((trigger) => {
                    const offReason = KIND_OFF_REASON[trigger.kind];
                    return (
                      <li key={trigger.id} style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                        <div style={{ flex: '1 1 220px' }}>
                          <strong>{trigger.symbol}</strong>
                          <div style={small}>{describe(trigger)}{!trigger.active && ' (paused)'}</div>
                          {offReason && <div style={{ ...small, color: 'var(--amber)' }}>{offReason}</div>}
                        </div>
                        {!offReason && (
                          <button type="button" style={smallButton} disabled={busy}
                            aria-label={`${trigger.active ? 'Pause' : 'Resume'} ${trigger.symbol} alert`}
                            onClick={() => void act(() => send('PATCH', { id: trigger.id, active: !trigger.active }))}>
                            {trigger.active ? 'Pause' : 'Resume'}
                          </button>
                        )}
                        <button type="button" style={smallButton} disabled={busy}
                          aria-label={`Delete ${trigger.symbol} alert`}
                          onClick={() => void act(() => send('DELETE', undefined, `?id=${trigger.id}`))}>
                          Delete
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
