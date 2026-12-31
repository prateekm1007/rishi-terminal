'use client';

// components/replay/ReplayChart.tsx — P3-BAR-REPLAY: inline SVG candlesticks
// (lighter than pulling lightweight-charts into the panel's chunk), a VWAP
// line, the observed support/resistance and a volume sub-pane.
//
// It receives ONLY the bars the panel already sliced to the active bar
// (bars[0..replayIdx] ∩ the visible window) — a future candle cannot be
// drawn because no future bar ever reaches this component. Deterministic:
// no clock, no randomness (Rule 18).
import type { Bar } from '@/lib/bars/types';

interface Props {
  bars: Bar[];
  /** Causal VWAP per bar (null where no volume yet). */
  vwap: Array<number | null>;
  sr: { support: number | null; resistance: number | null };
  /** TRUE while replay is on: the "future hidden" watermark shows. */
  watermark: boolean;
  /** The watermark / S&R texts (i18n, owned by the panel). */
  watermarkText: string;
  supportText: string;
  resistanceText: string;
  vwapText: string;
  ariaLabel: string;
  /** Formats a price level with the instrument's precision contract (S/R labels). */
  formatLevel: (v: number) => string;
}

const W = 640;
const H = 250;
const VOL_H = 52;
const PAD = 6;
const PRICE_H = H - VOL_H - PAD * 2 - 12; // room for the x labels
const UP = 'var(--accent, #22c55e)';
const DOWN = 'var(--neg-fg, #ef4444)';

export function ReplayChart({ bars, vwap, sr, watermark, watermarkText, supportText, resistanceText, vwapText, ariaLabel, formatLevel }: Props) {
  const n = bars.length;
  if (n === 0) {
    return <div className="p3-replay__chart p3-replay__chart--empty" role="img" aria-label={ariaLabel}>—</div>;
  }
  const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  let lo = Infinity;
  let hi = -Infinity;
  let vMax = 0;
  for (const b of bars) {
    if (b.l < lo) lo = b.l;
    if (b.h > hi) hi = b.h;
    if (b.v > vMax) vMax = b.v;
  }
  for (const lvl of [sr.support, sr.resistance, ...vwap]) if (finite(lvl)) { if (lvl < lo) lo = lvl; if (lvl > hi) hi = lvl; }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) lo = hi = 0;
  const span = hi - lo || Math.abs(hi) || 1;
  const pad = span * 0.06;
  lo -= pad;
  hi += pad;
  const range = hi - lo || 1;
  const slot = (W - PAD * 2) / n;
  const candleW = Math.max(1.5, Math.min(14, slot * 0.62));
  const x = (i: number) => PAD + slot * (i + 0.5);
  const y = (p: number) => PAD + ((hi - p) / range) * PRICE_H;
  const volTop = PAD + PRICE_H + 12;
  const vZero = volTop + VOL_H - 2;
  const vH = (v: number) => (vMax > 0 ? (v / vMax) * (VOL_H - 4) : 0);

  const vwapPath = vwap
    .map((v, i) => (finite(v) ? `${i === 0 || !finite(vwap[i - 1]) ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}` : ''))
    .join('');
  const lastIdx = n - 1;
  const labelEvery = Math.max(1, Math.ceil(n / 8));
  const ticks = bars
    .map((b, i) => (i % labelEvery === 0 || i === lastIdx ? b.label : null))
    .filter((l): l is string => l !== null);

  return (
    <svg
      className="p3-replay__chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="xMidYMid meet"
    >
      {bars.map((b, i) => {
        const up = b.c >= b.o;
        const colour = up ? UP : DOWN;
        const top = y(Math.max(b.o, b.c));
        const bottom = y(Math.min(b.o, b.c));
        return (
          <g key={b.ts}>
            <line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={colour} strokeWidth={1} />
            <rect x={x(i) - candleW / 2} y={top} width={candleW} height={Math.max(1, bottom - top)} fill={up ? 'transparent' : colour} stroke={colour} strokeWidth={1} />
            <rect x={x(i) - candleW / 2} y={vZero - vH(b.v)} width={candleW} height={vH(b.v)} fill={colour} opacity={0.45} />
          </g>
        );
      })}
      {finite(sr.support) && (
        <g>
          <line x1={PAD} x2={W - PAD} y1={y(sr.support)} y2={y(sr.support)} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth={1} />
          <text x={W - PAD} y={y(sr.support) - 3} textAnchor="end" className="p3-replay__level">{supportText} {formatLevel(sr.support)}</text>
        </g>
      )}
      {finite(sr.resistance) && (
        <g>
          <line x1={PAD} x2={W - PAD} y1={y(sr.resistance)} y2={y(sr.resistance)} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth={1} />
          <text x={W - PAD} y={y(sr.resistance) - 3} textAnchor="end" className="p3-replay__level">{resistanceText} {formatLevel(sr.resistance)}</text>
        </g>
      )}
      {vwapPath && (
        <g>
          <path d={vwapPath} fill="none" stroke="#f59e0b" strokeWidth={1.5} />
          <text x={PAD} y={PAD + 10} className="p3-replay__level">{vwapText}</text>
        </g>
      )}
      <line x1={PAD} x2={W - PAD} y1={vZero} y2={vZero} stroke="rgba(148,163,184,0.35)" strokeWidth={1} />
      {ticks.map((label) => (
        <text key={label} x={x(bars.findIndex((b) => b.label === label))} y={H - 2} textAnchor="middle" className="p3-replay__tick">{label}</text>
      ))}
      {watermark && (
        <text x={W / 2} y={PAD + PRICE_H / 2} textAnchor="middle" className="p3-replay__watermark">{watermarkText}</text>
      )}
    </svg>
  );
}
