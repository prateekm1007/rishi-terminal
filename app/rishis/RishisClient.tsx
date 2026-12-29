'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { ALL_RISHIS } from '../../lib/chat/personas';
import { CHAT_NOTICES, readChatReply } from '../../lib/chat/failureNotice';
import SeedDataBanner from '../../components/shared/SeedDataBanner';
// P4-SECONDARY-ROUTES: starter chips + Live Debate Arena layer on top of
// the existing chat; every existing element above is unchanged.
import DebateArena from '../../components/secondary/DebateArena';
import type { DebateCard } from '../../lib/investors/debateCards';
import { useLanguage } from '../../lib/language';
import '../../components/secondary/p4.css';

/** Starter prompts that prefill the ask box (not persona-flavoured sentences). */
const P4_STARTER_PROMPTS: Array<{ key: string; text: string }> = [
  { key: 'rishis.starter1', text: 'Explain your scoring framework with one concrete example' },
  { key: 'rishis.starter2', text: 'Where does this framework have blind spots?' },
  { key: 'rishis.starter3', text: 'How would this framework read a bank or a lender?' },
];


interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  /** Audit 2026-10-02 (P1): provenance retained with the reply so the UI
   * can say WHICH provider produced it and whether it is grounded — a
   * context-only reply must not look like numerically verified analysis
   * (FD-10 records the open product decision). */
  provenance?: {
    provider: string;
    model: string;
    grounded: boolean;
    /** G3 (audit 2026-10-02): "context-only" = only qualitative claims —
     *  the reply must never read as numerically verified analysis. */
    groundingMode: 'evidence-context' | 'context-only' | 'structured-claims';
  };
}

interface ChatHistory {
  [rishiId: string]: Message[];
}



const RANK_COLORS: Record<string, string> = {
  Legend: 'var(--warn-fg)',
  Master: 'var(--info-cyan)',
};

export default function ChatWithRishisPage({ providerOnline: initialOnline = false, debateCards }: { providerOnline?: boolean; debateCards?: Record<string, DebateCard> }) {
  const { t } = useLanguage();
  const [providerOnline, setProviderOnline] = useState(initialOnline);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/runtime/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        // Offline only when runtime status explicitly reports
        // chatConfigured === false. A failed/unreadable fetch must not
        // override a live server prop or a previously configured state.
        if (!cancelled && d && d.chatConfigured === false) {
          setProviderOnline(false);
        } else if (!cancelled && d && d.chatConfigured === true) {
          setProviderOnline(true);
        }
      })
      .catch(() => {
        /* keep the server-provided chatConfigured value */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const [selectedRishi, setSelectedRishi] = useState(ALL_RISHIS[0]);
  // P4-SECONDARY-ROUTES: chips prefill the ask box (three starters); the
  // arena's documented cards come from the server page.
  const prefills = P4_STARTER_PROMPTS.map(p => t(p.key));
  const debateCardsSafe = debateCards ?? {};
  const fill = (text: string) => {
    setInput(text);
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 100);
  };
  const [chatHistories, setChatHistories]   = useState<ChatHistory>({});
  const [input, setInput]                   = useState('');
  const [isLoading, setIsLoading]           = useState(false);
  const [error, setError]                   = useState<string | null>(null);
  const [search, setSearch]                 = useState('');
  const messagesEndRef                       = useRef<HTMLDivElement>(null);
  const inputRef                             = useRef<HTMLTextAreaElement>(null);

  const currentMessages = chatHistories[selectedRishi.id] || [];
  // ENG-6 (round 55): the scroll effect's dependency is the ARRAY IDENTITY
  // the logical expression builds — pinning `chatHistories` + the selected
  // rishi (the two things that produce it) satisfies exhaustive-deps without
  // the unstable-expression warning, and the behavior is identical (the
  // scroll fires exactly when either input changes).
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistories, selectedRishi, isLoading]);

  // The most recent assistant reply's actual model (provenance rides on
  // every reply) — never an invented vendor name. When no reply with
  // provenance exists yet, the label says so honestly (Commit M7 §4: a
  // model name is presented only when the server's provenance supplied
  // it — no hardcoded vendor claims).
  const lastProvenance = [...currentMessages].reverse().find(m => m.role === 'assistant')?.provenance;
  const lastModelLabel = lastProvenance
    ? `${lastProvenance.provider} ${lastProvenance.model}`
    : providerOnline
      ? 'Live AI · model shown on reply'
      : 'BLOCKED: Provider Offline';

  const filteredRishis = useMemo(() =>
    ALL_RISHIS.filter(r =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.label.toLowerCase().includes(search.toLowerCase())
    ), [search]);

  const selectRishi = (rishi: typeof ALL_RISHIS[0]) => {
    setSelectedRishi(rishi);
    setInput('');
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading || !providerOnline) return;

    setError(null);
    const userMsg: Message = { role: 'user', content: trimmed, timestamp: new Date() };

    const updatedHistory = [...currentMessages, userMsg];
    setChatHistories(prev => ({ ...prev, [selectedRishi.id]: updatedHistory }));
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personaId: selectedRishi.id,
          history: currentMessages,
          message: trimmed,
        }),
      });

      // P0 (audit 2026-12-27): a failed round trip used to reach the user as
      // the parser's own words — `res.json()` on an empty/HTML/truncated
      // body threw `SyntaxError: Unexpected end of JSON input`, and the catch
      // block printed `err.message` verbatim. readChatReply reads the body as
      // TEXT first and returns either the reply or one human notice; it can
      // never throw parser output at the UI.
      const reply = await readChatReply(res);

      if (!reply.ok) {
        setError(reply.notice);
        // Keep the draft intact: the text the user typed goes back into the
        // box, and the failed turn leaves no half-written history behind.
        setInput(trimmed);
        setChatHistories(prev => ({ ...prev, [selectedRishi.id]: currentMessages }));
        return;
      }

      const assistantMsg: Message = {
        role: 'assistant',
        content: reply.text,
        timestamp: new Date(),
        provenance: reply.provenance,
      };
      setChatHistories(prev => ({
        ...prev,
        [selectedRishi.id]: [...updatedHistory, assistantMsg],
      }));
    } catch {
      // Only a fetch-level failure gets here (no response object at all).
      setError(CHAT_NOTICES.network);
      setInput(trimmed);
      setChatHistories(prev => ({ ...prev, [selectedRishi.id]: currentMessages }));
    } finally {
      setIsLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    setChatHistories(prev => ({ ...prev, [selectedRishi.id]: [] }));
    setError(null);
  };

  const rankColor = RANK_COLORS[selectedRishi.rank] || 'var(--text-secondary)';

  return (
    <>
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 160px)', background: 'var(--bg-canvas)', color: 'var(--text-primary)', overflow: 'hidden' }}>
      <SeedDataBanner suffix="persona cards are simulated frameworks, not live market observations" />
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

      {/* ── LEFT PANEL: Rishi List ── */}
      <div style={{ width: 280, borderRight: '1px solid var(--border-primary)', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>

        {/* Header */}
        <div style={{ padding: '16px 14px 10px', borderBottom: '1px solid var(--border-primary)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 2, fontFamily: 'monospace', marginBottom: 8 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'underline' }}>HOME</Link>
            {' > '}CHAT WITH RISHIS
          </div>
          <h1 style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent-gold)', marginBottom: 10, letterSpacing: 1 }}>
            🧘 Chat with Rishis
          </h1>
          {/* Round-5 audit (finding 7): persona disclosure. These Rishis are
              AI simulations — fictional interpretations of real investors,
              not the real persons and not their views. Saying so next to the
              chat is the minimum honest labelling. */}
          <div style={{ fontSize: 9.5, color: 'var(--text-muted)', lineHeight: 1.5, padding: '6px 8px', marginBottom: 8, background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.25)', borderRadius: 6, fontFamily: 'monospace' }}>
            AI SIMULATIONS — fictional interpretations for education, not the real persons. Not investment advice.
          </div>
          <input
            type="text"
            placeholder="Search rishis..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%', padding: '8px 10px', borderRadius: 6, fontSize: 12,
              background: 'var(--bg-secondary)', border: '1px solid var(--border-primary)',
              color: 'var(--text-primary)', fontFamily: 'monospace', boxSizing: 'border-box',
            }}
          />
        </div>

        {/* Rishi List */}
        <div role="region" aria-label="Rishi list" tabIndex={0} style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {filteredRishis.map(rishi => {
            const isActive  = selectedRishi.id === rishi.id;
            const hasChat   = (chatHistories[rishi.id] || []).length > 0;
            const tColor    = RANK_COLORS[rishi.rank] || 'var(--text-secondary)';
            return (
              <div
                key={rishi.id}
                onClick={() => selectRishi(rishi)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 14px', cursor: 'pointer',
                  background: isActive ? 'var(--bg-hover)' : 'transparent',
                  borderLeft: isActive ? `3px solid ${tColor}` : '3px solid transparent',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ fontSize: 22, flexShrink: 0 }}>{rishi.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: isActive ? tColor : 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {rishi.name}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                    {rishi.label}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0 }}>
                  <span style={{ fontSize: 8, padding: '1px 5px', borderRadius: 10, background: tColor + '20', color: tColor, fontWeight: 700, fontFamily: 'monospace' }}>
                    {rishi.rank.toUpperCase()}
                  </span>
                  {/* Rishi decision (founder, 12 Oct 2026): the chat-only
                      persona is marked — simulated, never scored. */}
                  {rishi.chatOnly && (
                    <span style={{ fontSize: 8, padding: '1px 5px', borderRadius: 10, background: 'var(--bg-secondary)', color: 'var(--text-muted)', fontWeight: 700, fontFamily: 'monospace', border: '1px solid var(--border-primary)' }}>
                      CHAT-ONLY
                    </span>
                  )}
                  {hasChat && (
                    <span style={{ fontSize: 8, color: 'var(--accent)' }}>● active</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── RIGHT PANEL: Chat ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>

        {!providerOnline && (
          <div
            role="status"
            style={{
              margin: 12,
              padding: '10px 14px',
              border: '1px solid var(--neg-fg)',
              borderRadius: 8,
              color: 'var(--neg-fg)',
              background: 'var(--neg-bg)',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            BLOCKED: Provider Offline — Send is disabled until an approved LLM provider is configured.
          </div>
        )}

        {/* Chat Header */}
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 32 }}>{selectedRishi.emoji}</span>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: rankColor }}>{selectedRishi.name}</span>
                <span style={{ fontSize: 9, padding: '2px 7px', borderRadius: 10, background: rankColor + '20', color: rankColor, fontWeight: 700, fontFamily: 'monospace' }}>
                  {selectedRishi.rank.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                {selectedRishi.label} · {selectedRishi.origin}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', textAlign: 'right' }}>
              <div>{selectedRishi.bestFor.join(' · ')}</div>
            </div>
            {currentMessages.length > 0 && (
              <button onClick={clearChat} style={{ padding: '5px 12px', borderRadius: 5, background: 'transparent', border: '1px solid var(--border-primary)', color: 'var(--text-muted)', fontSize: 11, cursor: 'pointer', fontFamily: 'monospace' }}>
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div role="region" aria-label="Rishi chat messages" tabIndex={0} style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Empty state */}
          {currentMessages.length === 0 && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: 'var(--text-muted)', padding: '40px 20px' }}>
              <div style={{ fontSize: 56, marginBottom: 16 }}>{selectedRishi.emoji}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: rankColor, marginBottom: 8 }}>{selectedRishi.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 380, lineHeight: 1.6, marginBottom: 24 }}>
                {selectedRishi.bio}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', background: 'var(--bg-secondary)', padding: '12px 20px', borderRadius: 8, maxWidth: 420, lineHeight: 1.7, textAlign: 'left' }}>
                <div style={{ marginBottom: 6, color: rankColor, fontWeight: 700 }}>FORMULA</div>
                {selectedRishi.formula}
              </div>
              <div style={{ marginTop: 20, fontSize: 11, color: 'var(--text-muted)' }}>
                Ask anything about stocks, markets or investing ↓
              </div>
              {/* A11y (axe wcag2aa): 9px text must hold 4.5:1 — the dimmed
                  muted variant measured 4.37:1 on the dark background. The
                  full-opacity muted tone passes and keeps the disclosure
                  quiet. */}
              <div style={{ marginTop: 8, fontSize: 9, color: 'var(--text-muted)', maxWidth: 380, lineHeight: 1.5 }}>
                Simulated persona — a framework illustration, not the real investor. Replies carry their model provenance — no model is named until one answers.
              </div>
            </div>
          )}

          {/* Messages */}
          {currentMessages.map((msg, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start', gap: 4 }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', marginBottom: 2 }}>
                {msg.role === 'user' ? 'YOU' : selectedRishi.name.toUpperCase()}
              </div>
              <div style={{
                maxWidth: '75%', padding: '12px 16px', borderRadius: 12,
                background: msg.role === 'user'
                  ? rankColor
                  : 'var(--bg-secondary)',
                color: msg.role === 'user' ? '#000' : 'var(--text-primary)',
                fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                borderTopRightRadius: msg.role === 'user' ? 4 : 12,
                borderTopLeftRadius: msg.role === 'user' ? 12 : 4,
                border: msg.role === 'assistant' ? '1px solid var(--border-subtle)' : 'none',
              }}>
                {msg.content}
              </div>
              {msg.role === 'assistant' && msg.provenance && (
                <div style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 3, lineHeight: 1.5 }}>
                  {msg.provenance.provider}/{msg.provenance.model} ·{' '}
                  <span style={{ color: msg.provenance.grounded ? 'var(--accent-green)' : 'var(--text-muted)' }}>
                    {msg.provenance.grounded ? 'evidence-grounded · numbers checked' : 'context-only · not numerically verified'}
                  </span>
                </div>
              )}
            </div>
          ))}

          {/* Typing indicator */}
          {isLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                {selectedRishi.name.toUpperCase()}
              </div>
              <div style={{ padding: '12px 16px', borderRadius: 12, borderTopLeftRadius: 4, background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {[0,1,2].map(i => (
                    <div key={i} style={{
                      width: 6, height: 6, borderRadius: '50%', background: rankColor,
                      animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite`,
                    }} />
                  ))}
                </div>
              </div>
            </div>
          )}
          {error && (
            <div style={{
              padding: '12px 16px', borderRadius: 8, background: 'var(--neg-bg)',
              border: '1px solid var(--neg-fg)', color: 'var(--neg-fg)', fontSize: 12, fontFamily: 'monospace',
            }}>
              ⚠️ {error}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
          {/* P4-SECONDARY-ROUTES: three starter prompt chips that prefill the box. */}
          <div data-testid="starter-chips" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {prefills.map((text, i) => (
              <button key={i} type="button" className="p4-chip" disabled={isLoading} onClick={() => fill(text)}>{text}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              placeholder={`Ask ${selectedRishi.name} anything... (Enter to send, Shift+Enter for new line)`}
              rows={2}
              style={{
                flex: 1, padding: '10px 14px', borderRadius: 8, fontSize: 13,
                background: 'var(--bg-card)', border: '1px solid var(--border-primary)',
                color: 'var(--text-primary)', fontFamily: 'inherit', resize: 'none',
                outline: 'none', lineHeight: 1.5,
              }}
            />
            <button
              onClick={sendMessage}
              disabled={isLoading || !input.trim() || !providerOnline}
              className="p4-send-pill"
              style={{ height: 'fit-content' }}
            >
              {isLoading ? '...' : 'Send →'}
            </button>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6, fontFamily: 'monospace' }}>
            {/* Round-5 audit (finding 7): "Agnes 2.5 Flash" was an invented
                vendor name. The footer now reports the model that actually
                produced the latest reply (provenance from /api/chat), with
                the router's real default as fallback. */}
            Powered by {lastModelLabel} · {currentMessages.length} messages · Chat history preserved per Rishi
          </div>
        </div>
      </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50%       { opacity: 1;   transform: scale(1.2); }
        }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: var(--border-primary); border-radius: 2px; }
      `}</style>
    </div>
    {/* P4-SECONDARY-ROUTES: Live Debate Arena — layered BELOW the chat, which
        keeps its exact fixed-height layout above (nothing hidden/regressed). */}
    <DebateArena cards={debateCardsSafe} ids={ALL_RISHIS.map(r => r.id)} providerOnline={providerOnline} />
    </>
  );
}
