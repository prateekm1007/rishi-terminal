'use client';

// N1 (round 3): interactive half of /chat. Receives the slim index via
// RSC props; fetches the selected symbol's free display record from
// GET /api/stock/[symbol] (the seed dataset is server-only now).
import { Suspense, useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Stock } from '@/lib/types';
import type { ScreenerPickerRow } from '@/lib/transport/slimWire';
import RishiChat from './RishiChat';
import SeedDataBanner from '@/components/shared/SeedDataBanner'; // N3: seed-derived context in chat
import { DataValue } from '@/components/DataValue'; // P0-06: provenance for the displayed metrics

// P1-GLOBAL-COMMAND: the ONLY reader of /chat?q=. It mounts the chat with the
// URL's question ALREADY in hand (useSearchParams is synchronous inside a
// client-rendered Suspense boundary), so RishiChat's initial state carries
// the draft on its FIRST render — an effect-delivered draft would arrive after
// mount and never land. Isolated under Suspense so useSearchParams cannot
// deopt the page's first-byte HTML (the repo's own StockTabSync pattern). It
// PREFILLS the composer and never sends — the user does. Pricing / auth /
// quota logic is untouched.
function PrefilledChat({ stock }: { stock: Stock }) {
  const searchParams = useSearchParams();
  const raw = searchParams.get('q');
  return <RishiChat stock={stock} initialDraft={raw ? raw.slice(0, 2000) : null} />;
}

interface Props {
  rows: ScreenerPickerRow[];
}

export function ChatClient({ rows }: Props) {
  const [selectedSymbol, setSelectedSymbol] = useState('TCS');
  const [searchQuery, setSearchQuery] = useState('');
  // Keyed by symbol so a stale record never renders for a new selection
  // without a synchronous setState in the effect.
  const [record, setRecord] = useState<{ symbol: string; stock: Stock } | null>(null);
  const selectedRecord = record !== null && record.symbol === selectedSymbol ? record.stock : null;

  const selectedRow = useMemo(
    () => rows.find(r => r.symbol === selectedSymbol) ?? null,
    [rows, selectedSymbol],
  );

  // Selected symbol's display record (free fields; cached hard at the
  // edge by the route, so switching symbols is cheap).
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/stock/${encodeURIComponent(selectedSymbol)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!cancelled && data?.stock) {
          setRecord({ symbol: selectedSymbol, stock: data.stock as Stock });
        }
      })
      .catch(() => {
        // network failure: picker keeps working, chat panel waits
      });
    return () => { cancelled = true; };
  }, [selectedSymbol]);

  const filteredStocks = useMemo(() => {
    if (!searchQuery) return rows.slice(0, 50);
    const q = searchQuery.toLowerCase();
    return rows.filter(s =>
      s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    ).slice(0, 30);
  }, [rows, searchQuery]);

  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)', padding: '32px 24px', color: 'var(--text-primary)' }}>
      <div style={{ maxWidth: 1400, margin: '0 auto' }}>


        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 40, color: 'var(--text-primary)', marginBottom: 8 }}>
            💬 Chat with Rishis
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Have philosophical conversations with 21 Rishis: 20 frameworks, Jim Chanos chat-only. Factual market data and analysis in their distinct voice.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 24, height: 'calc(100vh - 200px)' }}>

          {/* Stock Selector */}
          <div style={{
            background: 'var(--bg-card)', border: '1px solid var(--border-primary)',
            borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 16,
            overflow: 'hidden',
          }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.1em', marginBottom: 8 }}>
                SEARCH STOCKS
              </div>
              <input
                type="text"
                placeholder="TCS, RELIANCE, INFY..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 8,
                  background: 'rgba(17,23,42,0.8)', border: '1px solid rgba(51,65,85,0.6)',
                  color: '#F8FAFC', fontSize: 13,
                }}
              />
            </div>

            {/* Stock List */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {filteredStocks.map(s => (
                <button
                  key={s.symbol}
                  onClick={() => setSelectedSymbol(s.symbol)}
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 8, marginBottom: 6,
                    background: selectedSymbol === s.symbol ? 'rgba(212,175,55,0.1)' : 'rgba(31,41,59,0.5)',
                    border: selectedSymbol === s.symbol ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
                    color: selectedSymbol === s.symbol ? '#D4AF37' : '#E2E8F0',
                    textAlign: 'left', fontSize: 12, fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <div>{s.symbol}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{s.name}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Chat Interface */}
          {selectedRow && selectedRecord && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
              {/* N3 (round 3): the stock context (score, PE/ROE) and the
                  assistant's seed-grounded replies must carry the label. */}
              <SeedDataBanner suffix="stock context and seed-grounded replies are illustrative placeholders" />
              {/* Stock Info Bar */}
              <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border-primary)',
                borderRadius: 12, padding: '14px 16px',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#D4AF37' }}>{selectedRow.symbol}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{selectedRow.name} • {selectedRow.sector}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: selectedRow.consensus !== null && selectedRow.consensus >= 70 ? '#22C55E' : '#F59E0B' }}>
                    {selectedRow.consensus === null ? '\u2014' : `${selectedRow.consensus}/100`}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    PE <DataValue sourced={{ value: selectedRecord.pe ?? null, source: 'seed', asOf: null }} digits={1} unit="x" />
                    {' | '}
                    ROE <DataValue sourced={{ value: selectedRecord.roe ?? null, source: 'seed', asOf: null }} digits={1} unit="%" />
                  </div>
                </div>
              </div>

              {/* Chat Component */}
              {/* P1-GLOBAL-COMMAND: the server render and the client fallback both
                  show the EMPTY composer; on the client the boundary resolves with
                  the /chat?q= draft applied at mount. */}
              <Suspense fallback={<RishiChat stock={selectedRecord} />}>
                <PrefilledChat stock={selectedRecord} />
              </Suspense>
            </div>
          )}

        </div>

      </div>
    </main>
  );
}
