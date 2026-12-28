import 'server-only';

import Link from 'next/link';
import type { MoverRow } from '@/lib/movers/types';
import type { GatedMovers } from '@/lib/movers/sessionGate'; // P0: read-time session gate
import { moverRowFace, moversProvenanceLines } from '@/lib/movers/presentation';

/**
 * LIVE-TODAY (founder order, 2026-10-13): the dashboard's Top Winners /
 * Top Losers panels — "add top 5 losers and top 5 winner stocks on
 * dashboard", powered by the unofficial data scrapers' transports
 * (NSE's own live-analysis endpoint first; the shared Yahoo-fed quote
 * cache as the always-available computation — lib/movers/warm.ts).
 *
 * SERVER component — zero first-load JS (the C9 pairing, same class as
 * the TodayPanel it renders inside). The snapshot arrives as a prop
 * from the homepage's ISR regeneration (ONE cheap read of
 * market_movers, never a vendor fetch in the render path — the Y1
 * contract), so a null snapshot renders the honest not-generated state,
 * never a fabricated list.
 *
 * Honesty contract:
 *   - every row carries "Source · IST stamp" or "no source yet" (the
 *     FD-15 wording, derived by the ONE face owner in
 *     lib/movers/presentation);
 *   - the derivation line says HOW the list was produced (NSE endpoint
 *     vs computed from cached observations) and, for the computed path,
 *     how many tracked symbols were observed this session;
 *   - the unofficial-data caveat is rendered on the panel — movers are
 *     raw market display, not advice (the P0-8 price-SCORE gate in
 *     lib/licensing.ts is untouched: nothing here computes a score).
 */

const GOLD = 'var(--accent)';
const GREEN = 'var(--accent)';
const RED = 'var(--neg-fg)';

// P0 (auditor 2026-12-25): the title obeys the session gate — the label
// ("Today" | "Last session: <date>") comes from the gate, never hardcoded.
const TITLE_BY_KIND = {
  gainer: "Top 5 Winners",
  mover: "Top 5 Movers",
  loser: "Top 5 Losers",
} as const;

function MoversList({ rows, kind, label }: { rows: MoverRow[]; kind: 'gainer' | 'loser' | 'mover'; label: string }) {
  const accent = kind === 'gainer' ? GREEN : kind === 'mover' ? GOLD : RED;
  return (
    <div
      data-movers-kind={kind}
      style={{
        flex: '1 1 300px',
        minWidth: 260,
        border: `1px solid ${kind === 'gainer' ? 'var(--accent)' : kind === 'loser' ? 'var(--neg-fg)' : 'var(--border-subtle)'}`,
        borderRadius: 16,
        padding: '14px 16px',
        background: 'var(--bg-surface)',
      }}
    >
      <h3 data-movers-title style={{ fontSize: 14, fontWeight: 700, color: accent, margin: '0 0 10px', letterSpacing: '0.02em' }}>
        {label} {TITLE_BY_KIND[kind]}
      </h3>
      {rows.length === 0 ? (
        <div data-movers-empty style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.7 }}>
          No {kind === 'gainer' ? 'winners' : kind === 'mover' ? 'movers to list' : 'losers'} yet — nothing is shown rather than estimated.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {rows.map((row) => {
            const face = moverRowFace(row);
            const symEl = face.href ? (
              <Link
                href={face.href}
                data-movers-symbol={face.symbol}
                style={{ color: GOLD, textDecoration: 'none', fontWeight: 600, fontSize: 13 }}
              >
                {face.symbol}
              </Link>
            ) : (
              <span data-movers-symbol={face.symbol} style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-secondary)' }}>
                {face.symbol}
              </span>
            );
            return (
              <div
                key={`${kind}-${row.rank}`}
                data-movers-row
                data-movers-source={row.source ?? ''}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '18px 1fr auto',
                  columnGap: 8,
                  alignItems: 'baseline',
                  fontSize: 12.5,
                  lineHeight: 1.55,
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{row.rank}</span>
                <span>
                  {symEl}
                  {face.name ? (
                    <span style={{ color: 'var(--text-muted)' }}> — {face.name}</span>
                  ) : null}
                  <span
                    data-movers-attribution
                    style={{ display: 'block', fontSize: 10.5, color: 'var(--text-muted)' }}
                  >
                    {face.attribution}
                  </span>
                </span>
                <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block' }}>{face.priceText}</span>
                  <span
                    style={{
                      color:
                        face.positive === null
                          ? 'var(--text-muted)'
                          : face.positive
                            ? GREEN
                            : RED,
                      display: 'block',
                      fontSize: 11.5,
                    }}
                  >
                    {face.changeText}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MoversPanel({ movers, screenedUniverse }: { movers: GatedMovers; screenedUniverse?: number }) {
  const snap = movers.snapshot;
  return (
    <section data-movers-panel aria-label="Top movers" style={{ marginTop: 14 }}>
      {snap === null ? (
        <div
          data-movers-notgenerated
          style={{
            border: '1px dashed rgba(100,116,139,0.4)',
            borderRadius: 12,
            padding: '14px 16px',
            fontSize: 12.5,
            color: 'var(--text-muted)',
            lineHeight: 1.7,
          }}
        >
          Top winners and losers: no data yet — the list is generated from live market sources within a
          minute of the next market session (or a forced verification run). Nothing is estimated in the meantime.
        </div>
      ) : (
        <>
          {movers.stale && (
            <div data-movers-stale style={{ marginBottom: 8, fontSize: 11, color: 'var(--text-muted)' }}>
              Showing the last completed session&apos;s lists — the current session has not produced a fresh
              snapshot (the data warmer has not succeeded recently; nothing is estimated in the meantime).
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <MoversList rows={snap.gainers} kind="gainer" label={movers.labelText ?? 'Last session'} />
            <MoversList rows={snap.losers} kind="loser" label={movers.labelText ?? 'Last session'} />
            <MoversList rows={snap.movers} kind="mover" label={movers.labelText ?? 'Last session'} />
          </div>
          <div style={{ marginTop: 8, fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            {/* Audit 2026-12-27: ONE provenance rendering, derived from the
                snapshot object that actually produced the list — never both
                the NSE and the Yahoo line at once, never a zero-observation
                Yahoo line under an NSE-credited card. */}
            {moversProvenanceLines(snap, [...snap.gainers, ...snap.losers, ...snap.movers].map((r) => r.source), screenedUniverse ?? null).map((line, i) => (
              <span key={line} data-movers-derivation={i === 0 ? '' : undefined}>
                {line}{' '}
              </span>
            ))}
            Market data — may be delayed, incomplete, or wrong; each row carries its own source and observation
            time. Not investment advice.
          </div>
        </>
      )}
    </section>
  );
}
