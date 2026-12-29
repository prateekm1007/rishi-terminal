'use client';
// P2-STORYBOOK-DOCK: the sticky Advisor Dock (both modes). Two tabs —
// `Ask Rishi` (default) and `AI Brief & Risks`. The dock body has NO
// min-height and NO pre-filled text: the query box is empty on load and the
// dock's height is its content (storybook.css pins both).
//
// Submit goes through the EXISTING Ask-Rishi path — POST /api/chat with the
// INT-A9 request shape { personaId, message, symbol }. The dock has no A7
// insight artifact, so it sends NO insightRef (an absent reference is plain
// chat; an invented key would be refused). Auth, quota, burst, challenge,
// spend and persona validation stay the route's — nothing here alters them.
// The wire is read as `text` + `provenance` (lib/ai/schemas.ChatWireSchema).
import { useState, type RefObject } from 'react';
import SimulatedPersonaChip from '@/components/shared/SimulatedPersonaChip';
import { buildChatRequestBody, parseChatResponse, MAX_MESSAGE_CHARS } from '@/lib/storybook/askRishi';
import type { DockPersona, StorybookAsset } from '@/lib/storybook/assetConfig';
import type { BriefCard } from '@/lib/storybook/brief';
import type { Tr } from '@/lib/storybook/hero';

export type DockTab = 'ask' | 'brief';
export interface ChatReply { id: number; text: string; detail: string[]; personaName: string; }
export type ChatState = { phase: 'idle' | 'asking' } | { phase: 'refused'; text: string } | { phase: 'unavailable' } | { phase: 'challenge' };

export interface AdvisorDockProps {
  asset: StorybookAsset;
  symbol: string;
  tab: DockTab;
  onTab: (tab: DockTab) => void;
  personas: readonly DockPersona[];
  personaId: string;
  onPersona: (id: string) => void;
  chips: readonly string[];
  question: string;
  onQuestion: (q: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  cards: readonly BriefCard[];
  tr: Tr;
}

export function AdvisorDock({ asset, symbol, tab, onTab, personas, personaId, onPersona, chips, question, onQuestion, textareaRef, cards, tr }: AdvisorDockProps) {
  const [replies, setReplies] = useState<ChatReply[]>([]);
  const [state, setState] = useState<ChatState>({ phase: 'idle' });
  const persona = personas.find((p) => p.id === personaId) ?? null;
  const canSend = persona !== null && persona.chatId !== null && question.trim().length > 0 && state.phase !== 'asking';
  const quick = personas.filter((p) => p.chatId !== null).slice(0, 4);
  const classGroup = personas.filter((p) => p.origin === 'class');
  const registryGroup = personas.filter((p) => p.origin === 'registry');

  async function send() {
    if (!canSend || !persona || !persona.chatId) return;
    const body = buildChatRequestBody({ personaId: persona.chatId, message: question, symbol });
    setState({ phase: 'asking' });
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      const data: unknown = await res.json().catch(() => null);
      const parsed = parseChatResponse(res.status, data);
      if (parsed.phase === 'answered') {
        setReplies((prev) => [...prev, { id: prev.length + 1, text: parsed.text, detail: parsed.detail, personaName: persona.name }].slice(-5));
        setState({ phase: 'idle' });
        onQuestion('');
        return;
      }
      setState(parsed.phase === 'refused' ? { phase: 'refused', text: parsed.text } : { phase: parsed.phase });
    } catch {
      setState({ phase: 'unavailable' });
    }
  }

  return (
    <div className="sb-dock" data-advisor-dock data-asset={asset} data-mode-tab={tab} data-persona={personaId}>
      <div className="sb-dock-tabs" role="tablist" aria-label={tr('tab.label')}>
        <button type="button" role="tab" aria-selected={tab === 'ask'} data-dock-tab="ask" onClick={() => onTab('ask')}>{tr('tab.ask')}</button>
        <button type="button" role="tab" aria-selected={tab === 'brief'} data-dock-tab="brief" onClick={() => onTab('brief')}>{tr('tab.brief')}</button>
      </div>
      <span className="sb-persona-line"><SimulatedPersonaChip /></span>
      {tab === 'ask' && (
        <div className="sb-dock-body" data-advisor-dock-body>
          <label className="sb-field">
            <span>{tr('persona.label')}</span>
            <select aria-label={tr('persona.label')} value={personaId} onChange={(e) => onPersona(e.target.value)}>
              {classGroup.length > 0 && (
                <optgroup label={tr('persona.group.class')}>
                  {classGroup.map((p) => <option key={p.id} value={p.id}>{p.name}{p.chatId === null ? ` · ${tr('persona.lensSuffix')}` : ''}</option>)}
                </optgroup>
              )}
              <optgroup label={tr('persona.group.registry')}>
                {registryGroup.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            </select>
          </label>
          {persona && persona.chatId === null && (
            <p className="sb-warn" data-dock-persona-unresolvable="true">{tr('persona.notResolvable', { name: persona.name })}</p>
          )}
          <div className="sb-persona-grid" role="group" aria-label={tr('persona.quick')}>
            {quick.map((p) => (
              <button key={p.id} type="button" className="sb-persona-card" aria-pressed={p.id === personaId} onClick={() => onPersona(p.id)}>
                <span className="sb-persona-initials" aria-hidden="true">{p.initials}</span>
                <span className="sb-persona-name">{p.name}</span>
                <span className="sb-persona-note">{p.note}</span>
              </button>
            ))}
          </div>
          <div className="sb-chips" role="group" aria-label={tr('chips.label')}>
            {chips.map((c) => (
              <button key={c} type="button" className="sb-chip" onClick={() => { onQuestion(c); textareaRef.current?.focus(); }}>{c}</button>
            ))}
          </div>
          <textarea
            ref={textareaRef}
            className="sb-query"
            data-testid="advisor-dock-query"
            aria-label={tr('ask.send')}
            placeholder={tr('ask.placeholder', { name: persona?.name ?? tr('persona.label') })}
            value={question}
            maxLength={MAX_MESSAGE_CHARS}
            rows={3}
            onChange={(e) => onQuestion(e.target.value.slice(0, MAX_MESSAGE_CHARS))}
            data-handoff-source={question ? 'handoff-or-typing' : 'empty'}
          />
          <div className="sb-send-row">
            <button type="button" className="sb-send" data-ask-rishi-submit disabled={!canSend} onClick={send}>
              {state.phase === 'asking' ? tr('ask.asking') : tr('ask.send')}
            </button>
            <span className="sb-muted">{tr('ask.oneShot')}</span>
          </div>
          {state.phase === 'refused' && <p role="alert" className="sb-refusal" data-ask-rishi-refusal>{state.text}</p>}
          {state.phase === 'unavailable' && <p role="alert" className="sb-muted">{tr('ask.unavailable')}</p>}
          {state.phase === 'challenge' && <p role="alert" className="sb-refusal">{tr('ask.challenge')}</p>}
          {replies.map((r) => (
            <article key={r.id} className="sb-reply" data-ask-rishi-reply>
              <div className="sb-reply-meta">{r.personaName}<SimulatedPersonaChip /></div>
              <p className="sb-reply-text">{r.text}</p>
              <details className="sb-detail">
                <summary>{tr('ask.detail')}</summary>
                <ul>{r.detail.map((d, i) => <li key={i}>{d}</li>)}</ul>
              </details>
            </article>
          ))}
          <p className="sb-honesty">{tr('honesty')}</p>
        </div>
      )}
      {tab === 'brief' && (
        <div className="sb-dock-body" data-advisor-dock-body data-brief-cards={cards.length}>
          {cards.map((c) => (
            <article key={c.kind} className={`sb-brief sb-brief-${c.kind}${c.observed ? '' : ' sb-brief-missing'}`} data-brief-card={c.kind} data-observed={c.observed ? 'true' : 'false'}>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </article>
          ))}
          <p className="sb-honesty">{tr('honesty')}</p>
        </div>
      )}
    </div>
  );
}
