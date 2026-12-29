'use client';

// P4-SECONDARY-ROUTES: Diversification Shield (0%–50% into G-Secs & Gold) —
// an ILLUSTRATIVE simulation of the portfolio's own weights (lib/lab/labStory
// pure mapping; the 70/30 shield split is a stated assumption, not a measured
// allocation). The India 10Y G-Sec yield and the gold price render ONLY when
// the page's existing quote hook (useLivePrices → /api/prices/batch) actually
// observed them; otherwise "—" + UNAVAILABLE. Not advice.
import { useMemo, useState, type CSSProperties } from 'react';
import { useLivePrices } from '@/hooks/useLivePrices';
import { useLanguage } from '@/lib/language';
import {
  mapShieldSleeves, SHIELD_ASSUMPTION_TEXT, SHIELD_GSEC_SHARE, SHIELD_GOLD_SHARE, SHIELD_MAX_PCT,
  type SleeveInput,
} from '@/lib/lab/labStory';
import './p4.css';

interface Props {
  /** Sleeve values come from the caller's live-priced holdings. */
  holdings: SleeveInput[];
  t: (key: string) => string;
}

const R = 42; const C = 2 * Math.PI * R;

/** 12 distinct, theme-neutral sleeve colours (stable per position). */
const PALETTE = ['#60A5FA', '#F59E0B', '#34D399', '#F472B6', '#A78BFA', '#F87171', '#22D3EE', '#FBBF24', '#4ADE80', '#C084FC', '#FB923C', '#94A3B8'];
const colorFor = (i: number) => PALETTE[i % PALETTE.length]!;

function Doughnut({ pcts }: { pcts: number[] }) {
  // Prefix sums computed without mutation (pure render): arc i starts where i-1 ended.
  // Prefix sums by reduce (no reassignment during render): arc i starts where i-1 ended.
  const arcs = pcts.reduce<Array<{ len: number; start: number }>>((out, p) => {
    const start = out.length === 0 ? 0 : out[out.length - 1]!.start + out[out.length - 1]!.len;
    return [...out, { len: (p / 100) * C, start }];
  }, []);
  return (
    <svg width="120" height="120" viewBox="0 0 100 100" role="img" aria-label="Sleeve weights doughnut">
      <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="14" />
      {arcs.map((a, i) => (
        <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={colorFor(i)} strokeWidth="14"
          strokeDasharray={`${a.len} ${C - a.len}`} strokeDashoffset={-a.start} transform="rotate(-90 50 50)" />
      ))}
    </svg>
  );
}

export default function DiversificationShield({ holdings, t }: Props) {
  const [shieldPct, setShieldPct] = useState(0);
  const { t: tl } = useLanguage();
  const tSafe = t ?? tl;
  // The existing quote hook serves every registry symbol; these two are read
  // from the OBSERVATION channel only (`price`) — a STATIC reference never
  // passes as a live yield/price.
  const { prices } = useLivePrices(['IN10YS', 'GOLD']);
  const gsecYield = prices.IN10YS?.price ?? null;
  const goldPrice = prices.GOLD?.price ?? null;

  const mapping = useMemo(() => mapShieldSleeves(holdings, shieldPct), [holdings, shieldPct]);

  return (
    <section aria-labelledby="p4-shield-title" data-testid="diversification-shield">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div id="p4-shield-title" style={{ fontSize: 16, fontWeight: 700 }}>{tSafe('overview.shieldTitle')}</div>
        <span className="p4-callout">Illustrative simulation · not advice</span>
      </div>
      <p style={{ ...small, marginTop: 8 }}>{tSafe('overview.shieldAssumption')}</p>
      <p className="p4-note" style={{ margin: '4px 0 12px' }}>{SHIELD_ASSUMPTION_TEXT} · G-Sec {Math.round(SHIELD_GSEC_SHARE * 100)}% / Gold {Math.round(SHIELD_GOLD_SHARE * 100)}%</p>

      <div className="p4-shield-grid">
        <div>
          <label htmlFor="p4-shield-range" style={{ ...small, display: 'block', marginBottom: 6 }}>
            {tSafe('overview.shieldSlider')}: <strong data-testid="shield-pct">{mapping.shieldPct}%</strong>
          </label>
          <input
            id="p4-shield-range"
            type="range"
            min={0}
            max={SHIELD_MAX_PCT}
            step={1}
            value={mapping.shieldPct}
            onChange={e => setShieldPct(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#059669' }}
          />
          <div className="p4-shield-row" style={{ marginTop: 12 }}>
            <span>{tSafe('overview.shieldYield')}: <strong>{gsecYield === null ? '—' : `${gsecYield.toFixed(2)}%`}</strong></span>
            <span>{tSafe('overview.shieldGold')}: <strong>{goldPrice === null ? '—' : goldPrice.toFixed(2)}</strong></span>
            {(gsecYield === null || goldPrice === null) && <span className="p4-unavailable">UNAVAILABLE</span>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          {mapping.available ? (
            <Doughnut pcts={mapping.sleeves.map(s => s.pct ?? 0)} />
          ) : (
            <div style={{ width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }} className="p4-unavailable">—</div>
          )}
          <ul className="p4-legend">
            {mapping.sleeves.map((s, i) => (
              <li key={s.label}>
                <span className="p4-swatch" style={{ '--swatch': colorFor(i) } as CSSProperties} />
                <span>{s.label}</span>
                <strong style={{ marginLeft: 'auto' }}>{s.pct === null ? '—' : `${s.pct}%`}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {!mapping.available && <p className="p4-unavailable" style={{ marginTop: 8 }}>{tSafe('overview.shieldUnavailable')}</p>}
    </section>
  );
}

const small = { fontSize: 11, color: 'var(--text-secondary)' } as const;
