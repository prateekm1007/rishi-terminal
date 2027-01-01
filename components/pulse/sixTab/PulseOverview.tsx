'use client';

/**
 * PulseOverview — the locked 6-tab "WSJ meets Storybook" design's DEFAULT
 * landing tab (founder TRACK A, 2027-01-01): editorial lead headline +
 * deck, the single-snapshot 6-item tape, the broadsheet story with the
 * Nifty-50 breadth aside, the 10-sector bar figure, and the collapsible
 * 3-lenses drawer (simulated personas).
 *
 * Honesty rules that shape this tab:
 * - A/D Ratio (advances ÷ declines) and Advance Share (advances ÷
 *   (advances + declines + unchanged)) are DISTINCT metrics, each labeled
 *   with its formula (the 2027-01-01 register's "10.00 vs 0.72" — one
 *   formula per label, #742's face).
 * - The sector advance/decline count EXCLUDES the NIFTY 50 benchmark
 *   (the 10 true sector rows reconcile to 9 up / 1 down, never 10/1).
 * - The headline and deck are DERIVED from the same snapshot the tape
 *   reads — no hand-written market commentary (rule 1).
 * - The FX card (CURRENCY IMPACT — INR crosses) rides the Overview aside
 *   so the /pulse first byte keeps the HYD-PINS honest-unavailable
 *   contract (never a stranding loader).
 */
import type { BreadthCountsFace } from '@/lib/pulse/mood';
import type { SectorRow } from '@/components/pulse/SectorBars';

export interface TapeItem {
  sym: string;
  price: string;
  pct: string;
  tone: string;
  /** THIS entry's own observation time, IST — or null when the feed
   *  disclosed none (renders —; never the fetch time, never a shared
   *  snapshot stamp). */
  asof: string | null;
}

export interface LensCard {
  key: string;
  label: string;
  text: string;
}

interface Props {
  t: (k: string) => string;
  tape: TapeItem[];
  headline: string;
  deck: string;
  face: BreadthCountsFace;
  equityTotal: number | null;
  sectorAdvancing: number;
  sectorDeclining: number;
  sectorRows: SectorRow[];
  mood: { label: string; score: number | null; color: string; description: string };
  statusWord: string;
  stamp: string | null;
  lensCards: LensCard[];
  // HYD-PINS: the FX card rides the default tab — the first byte carries
  // the honest unavailable state; hydrated, it settles to labelled pairs.
  currencies: any[] | null;
  fxStarted: boolean;
  jump: (tab: string) => void;
}

function signed(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '—';
  const r = Math.round(n * 100) / 100;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
}

export function PulseOverview({
  t, tape, headline, deck, face, equityTotal, sectorAdvancing, sectorDeclining,
  sectorRows, mood, statusWord, stamp, lensCards, currencies, fxStarted, jump,
}: Props) {
  // A/D ratio from the ONE face (adv ÷ dec); advance share over the
  // constituent total (adv ÷ (adv + dec + unchanged)).
  const adRatio = face.adRatio;
  const advShare = (() => {
    const a = Number(face.advances), d = Number(face.declines), u = Number(face.unchanged);
    if (!Number.isFinite(a) || !Number.isFinite(d) || !Number.isFinite(u)) return null;
    const total = equityTotal ?? a + d + u;
    if (!(total > 0)) return null;
    const share = (a / total) * 100;
    return Number.isFinite(share) ? `${Math.round(share)}%` : null;
  })();

  const barsMax = Math.max(
    ...sectorRows.map((s) => Math.abs(Number(s.changePct) || 0)),
    0.01,
  );

  // The two-tone bar's split is DERIVED from the face (advances over the
  // constituent total) — never a fixed exemplar paint (rule 3: with no
  // observed face the bar would render a made-up proportion, so the
  // unavailable state renders an honest empty track instead).
  const advPct = (() => {
    const a = Number(face.advances), d = Number(face.declines), u = Number(face.unchanged);
    if (!Number.isFinite(a) || !Number.isFinite(d) || !Number.isFinite(u)) return null;
    const total = a + d + u;
    if (!(total > 0)) return null;
    const pct = (a / total) * 100;
    return Number.isFinite(pct) ? pct : null;
  })();

  return (
    <section className="mp-panel" id="panel-overview" role="tabpanel" data-mp-tab="overview">
      <div className="mp-dateline">
        <span className="mp-mono">{stamp ?? '—'}</span>
        <span className={`mp-tag mp-tag-${statusWord === 'LIVE' ? 'live' : 'cached'}`}>{statusWord} · Single snapshot</span>
        <span>Default landing route: <code className="mp-mono">/pulse</code> always opens Overview</span>
      </div>
      <h1 className="mp-h1">{headline}</h1>
      <p className="mp-deck">{deck}</p>

      {/* The 6-item tape — the same snapshot the ticker bar reads */}
      <div className="mp-tape" data-mp-tape>
        {tape.map((it) => (
          <div key={it.sym} className="mp-tape-item">
            <p className="mp-tape-name">{it.sym}</p>
            <p className="mp-tape-price">{it.price}</p>
            <p className="mp-tape-chg" style={{ color: it.tone }}>{it.pct}</p>
            <p className="mp-tape-asof">{it.asof ?? '—'}</p>
          </div>
        ))}
      </div>

      <div className="mp-sec mp-rule-top mp-split-7-5">
        <div>
          <h2 className="mp-h2">What moved the tape, and what stays withheld</h2>
          <p className="mp-body">
            {sectorRows.length > 0 ? (
              <>
                {sectorAdvancing} of {sectorRows.length} NSE sector indices advanced on the session
                {sectorDeclining > 0 ? <>; {sectorDeclining} declined</> : null}.
                The breadth figures below count the NIFTY 50 benchmark separately — the sector
                advance/decline count excludes the NIFTY 50 benchmark, so it reconciles cleanly.
              </>
            ) : (
              <>No sector observations are on record for this snapshot — nothing is estimated.</>
            )}
          </p>
          <p className="mp-body">
            Signals that stay honestly withheld rather than estimated: the monthly macro regime
            awaits datable CPI and RBI policy prints, and forward-return statistics stay blank
            until verified observations accumulate.
          </p>

          <div className="mp-cols-3">
            <div>
              <h3 className="mp-h3">Global divergence</h3>
              <p className="mp-small">US benchmarks and India&apos;s tape read in the Global desk — every index carries its own observation state.</p>
              <button type="button" className="mp-jump" onClick={() => jump('global')}>Open Global →</button>
            </div>
            <div>
              <h3 className="mp-h3">Commodities &amp; crypto</h3>
              <p className="mp-small">GOLD and BTC ride the tape above from the same snapshot; the full crypto desk lives in Global.</p>
              <button type="button" className="mp-jump" onClick={() => jump('global')}>Crypto view →</button>
            </div>
            <div>
              <h3 className="mp-h3">Big money moves</h3>
              <p className="mp-small">NSE block deals for the session, with the as-of stamp the feed disclosed — none estimated.</p>
              <button type="button" className="mp-jump" onClick={() => jump('deals')}>Block Deals →</button>
            </div>
          </div>
        </div>

        <aside className="mp-aside">
          <h3 className="mp-h3">Nifty 50 breadth &amp; mood</h3>
          <p className="mp-small mp-mute">
            {face.advances} advancing · {face.declines} declining · {face.unchanged} unchanged
          </p>
          <div className="mp-aside-metrics">
            <div>
              <p className="mp-big">{adRatio}</p>
              <p className="mp-kpi-sub">A/D ratio — advances / declines</p>
            </div>
            <div>
              <p className="mp-big">{advShare ?? '—'}</p>
              <p className="mp-kpi-sub">advance share — advances / (advances + declines + unchanged)</p>
            </div>
          </div>
          {advPct !== null ? (
            <div className="mp-breadth-bar" role="img"
              aria-label={`${face.advances} advancing, ${face.declines} declining, ${face.unchanged} unchanged`}>
              <div className="mp-seg-adv" style={{ width: `${advPct.toFixed(2)}%` }} />
              <div className="mp-seg-dec" />
            </div>
          ) : (
            <div className="mp-breadth-bar mp-breadth-unavail" role="img" aria-label="Nifty 50 breadth unavailable">
              <span className="mp-small mp-mute">breadth unavailable</span>
            </div>
          )}
          <div className="mp-breadth-legend mp-mono">
            <span className="mp-up">Advancing {face.advances}</span>
            <span className="mp-down">Declining {face.declines}</span>
          </div>
          <p className="mp-small mp-aside-mood">
            <strong style={{ color: mood.score === null ? undefined : mood.color }}>
              Market Mood: {mood.score === null ? '— unavailable' : `${mood.score} / 100 · ${mood.label}`}
            </strong>
            <br />
            Sectors:{' '}
            {sectorRows.length > 0 ? (
              <>
                <span className="mp-up">{sectorAdvancing} up</span> · <span className="mp-down">{sectorDeclining} down</span>
              </>
            ) : (
              <span className="mp-mute">no sector observations</span>
            )}
            <button type="button" className="mp-jump" style={{ marginTop: 6 }} onClick={() => jump('sectors')}>See sector rotation →</button>
          </p>

          {/* HYD-PINS: the CURRENCY IMPACT card keeps the /pulse first-byte
              contract — honest unavailable state, labelled pairs once
              hydrated; never a stranding loader. The heading + card class
              are the smoke specs' stable locators (test/smoke/
              hydration-pins.spec.ts, ssr-content.spec.ts). */}
          <div className="mp-fx-card card" data-mp-fx-card>
            <h3 className="mp-h3">CURRENCY IMPACT – INR SNAPSHOT</h3>
            {currencies === null && !fxStarted ? (
              <p className="mp-small mp-mute">Live currency rates unavailable right now — nothing is shown rather than made-up numbers.</p>
            ) : !currencies || currencies.length === 0 || currencies.every((c: any) => c.error) ? (
              <p className="mp-small mp-mute">Live currency rates unavailable right now — nothing is shown rather than made-up numbers.</p>
            ) : (
              <ul className="mp-fx-list">
                {currencies.filter((c: any) => !c.error).slice(0, 4).map((c: any) => (
                  <li key={c.pair} className="mp-fx-row">
                    <span className="mp-mono">{c.pair}</span>
                    <span className="mp-mono">{typeof c.rate === 'number' ? c.rate.toFixed(4) : '—'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <div className="mp-sec mp-rule-hair">
        <figure>
          <p className="mp-fig-title">
            NSE sector daily returns —{' '}
            {sectorRows.length > 0
              ? `${sectorAdvancing} advancing, ${sectorDeclining} declining`
              : 'no sector observations on this snapshot'}
          </p>
          <svg viewBox="0 0 760 440" width="100%" className="mp-bars-svg" role="img"
            aria-label="NSE sector daily returns horizontal bar chart">
            {sectorRows.map((s, i) => {
              const chg = Number(s.changePct) || 0;
              const w = (Math.abs(chg) / barsMax) * 155;
              const y = 26 + i * 38;
              const up = chg >= 0;
              return (
                <g key={s.sector}>
                  <text x="96" y={y + 15} textAnchor="end" className="mp-svg-label">{s.sector}</text>
                  <rect x={up ? 270 : 270 - w} y={y} width={w} height={19} fill={up ? 'var(--mp-up)' : 'var(--mp-down)'} />
                  <text x={up ? 280 + w : 260 - w} y={y + 15} textAnchor={up ? 'start' : 'end'} className="mp-svg-num" fill={up ? 'var(--mp-up)' : 'var(--mp-down)'}>
                    {signed(chg)}
                  </text>
                </g>
              );
            })}
            <line x1="270" y1="14" x2="270" y2={26 + sectorRows.length * 38 + 8} stroke="var(--mp-ink)" strokeWidth="1.5" />
          </svg>
          <figcaption className="mp-caption">
            10 true NSE sector indices (the NIFTY 50 benchmark is excluded from the sector advancing
            count so the figures reconcile cleanly). {statusWord} · {stamp ?? 'no stamp disclosed'}.
          </figcaption>
        </figure>
      </div>

      {/* The 3 economic lenses — collapsible, zero-JS <details>, clearly
          labeled simulated personas; one card per lens, every line derived
          from the same snapshot (lensTakeaway — no hand-written commentary). */}
      <details className="mp-lenses">
        <summary>
          <span>How 3 economic lenses read this tape</span>
          <span className="mp-mono mp-lenses-note">Expand · Simulated personas</span>
        </summary>
        <div className="mp-lenses-grid">
          {lensCards.map((lens) => (
            <div key={lens.key}>
              <h3 className="mp-h3">{lens.label}</h3>
              <p className="mp-small">{lens.text}</p>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
