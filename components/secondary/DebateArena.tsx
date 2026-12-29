'use client';

// P4-SECONDARY-ROUTES: Live Debate Arena — any two Rishis side by side, each
// card showing a STANCE and a BLIND SPOT copied from documented data (the
// persona record + the methodology doc — see lib/investors/debateCards.ts;
// no record with a limitation → "Not documented", never an invented one).
// "Send Debate →" calls the EXISTING chat debate mode: two /api/chat POSTs,
// each Rishi answering through its OWN persona (the stock page's debate
// call), read through the shared safe reader. No system prompt travels and
// the route's quota/challenge gates are untouched. No score is rendered.
import { useState } from 'react';
import SimulatedPersonaChip from '@/components/shared/SimulatedPersonaChip';
import { CHAT_NOTICES, readChatReply } from '@/lib/chat/failureNotice';
import { useLanguage } from '@/lib/language';
import type { DebateCard } from '@/lib/investors/debateCards';
import { buildDebateMessages, isValidPair, NOT_DOCUMENTED } from '@/lib/investors/debateCards';
import './p4.css';

export interface DebateReply { rishi: string; text: string; provenance?: string }

interface Props {
  cards: Record<string, DebateCard>;
  /** Ordered roster ids (the existing 21). */
  ids: string[];
  providerOnline: boolean;
}

export default function DebateArena({ cards, ids, providerOnline }: Props) {
  const { t } = useLanguage();
  const first = ids.find(id => cards[id]) ?? '';
  const second = ids.find(id => cards[id] && id !== first) ?? '';
  const [a, setA] = useState(first);
  const [b, setB] = useState(second);
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [replies, setReplies] = useState<DebateReply[]>([]);

  const cardA = cards[a];
  const cardB = cards[b];
  const canSend = providerOnline && !loading && isValidPair(a, b) && topic.trim().length > 0 && Boolean(cardA) && Boolean(cardB);

  async function send() {
    if (!cardA || !cardB || !canSend) return;
    setLoading(true);
    setNotice(null);
    setReplies([]);
    const bodies = buildDebateMessages(cardA, cardB, topic);
    const settled = await Promise.allSettled(
      bodies.map(async (body) => {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ personaId: body.personaId, history: [], message: body.message }),
        });
        const reply = await readChatReply(res);
        if (!reply.ok) return { failed: true, notice: reply.notice } as const;
        const prov = reply.provenance
          ? `${reply.provenance.provider} ${reply.provenance.model} · ${reply.provenance.grounded ? 'evidence-grounded' : 'context-only · not numerically verified'}`
          : undefined;
        return { failed: false, value: { rishi: body.personaId, text: reply.text, provenance: prov } as DebateReply } as const;
      }),
    );
    const landed = settled.flatMap(r => (r.status === 'fulfilled' && !r.value.failed ? [r.value.value] : []));
    if (landed.length === 0) {
      // Both legs failed — honest unavailable state, no pseudo-answers.
      const firstFailure = settled[0];
      setNotice(firstFailure && firstFailure.status === 'fulfilled' && firstFailure.value.failed ? firstFailure.value.notice : CHAT_NOTICES.network);
    } else {
      // A failed leg leaves an honest gap — never a half-debate pretending to be whole.
      if (landed.length < bodies.length) setNotice(t('rishis.debatePartial'));
      setReplies(landed);
    }
    setLoading(false);
  }

  const side = (id: string, set: (v: string) => void, card: DebateCard | undefined) => (
    <div className="p4-arena-card">
      <select className="p4-arena-select" aria-label={t('rishis.debateSelect')} value={id} onChange={e => { set(e.target.value); setReplies([]); }}>
        {ids.filter(cid => cards[cid]).map(cid => <option key={cid} value={cid}>{cards[cid]!.fullName}</option>)}
      </select>
      {card && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <strong style={{ fontSize: 13 }}>{card.fullName}</strong>
            <SimulatedPersonaChip />
          </div>
          <div className="p4-arena-label">{t('rishis.stance')}</div>
          <p className="p4-arena-text">{card.stance}</p>
          <div className="p4-arena-label">{t('rishis.blindSpot')}</div>
          <p className={`p4-arena-text${card.blindSpot === null ? ' p4-muted' : ''}`}>{card.blindSpot ?? `${NOT_DOCUMENTED} · ${t('rishis.notDocumented')}`}</p>
          <div className="p4-arena-source">{card.blindSpotSource ?? t('rishis.stanceSource')}</div>
        </div>
      )}
    </div>
  );

  return (
    <section className="p4-arena" aria-labelledby="p4-debate-title" data-testid="debate-arena">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h2 id="p4-debate-title" data-testid="p4-debate-title" style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--accent-gold)' }}>⚔️ {t('rishis.debateTitle')}</h2>
        <span style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{t('rishis.debateNote')}</span>
      </div>
      <div className="p4-arena-grid">{side(a, setA, cardA)}{side(b, setB, cardB)}</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          className="p4-arena-input"
          value={topic}
          maxLength={500}
          onChange={e => setTopic(e.target.value)}
          placeholder={t('rishis.debatePlaceholder')}
          aria-label={t('rishis.debatePlaceholder')}
        />
        <button type="button" className="p4-send-pill" onClick={() => void send()} disabled={!canSend}>
          {loading ? '...' : `${t('rishis.sendDebate')} →`}
        </button>
      </div>
      {!providerOnline && <div role="status" className="p4-note">BLOCKED: Provider Offline — Send is disabled until an approved LLM provider is configured.</div>}
      {a === b && <div role="status" className="p4-note">{t('rishis.debatePair')}</div>}
      {notice && <div role="alert" className="p4-note">⚠️ {notice}</div>}
      {replies.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }} aria-live="polite">
          {replies.map(r => (
            <blockquote key={r.rishi} className="p4-reply">
              <strong style={{ fontSize: 10, fontFamily: 'monospace', display: 'block', marginBottom: 4 }}>{cards[r.rishi]?.fullName ?? r.rishi} · <SimulatedPersonaChip /></strong>
              {r.text}
              {r.provenance && <div className="p4-prov">{r.provenance}</div>}
            </blockquote>
          ))}
        </div>
      )}
    </section>
  );
}
