// P2-STORYBOOK-DOCK: pure, null-safe number/date/series helpers for the shell.
// `null` is a real value (C4): nothing here coerces it to 0, trims it, or
// prints a reference-table value as a price (C35 — observedPrice is the only
// sanctioned way to obtain an observed price).
import { formatInstrumentPrice, formatIstDate, formatSignedPercent, type PriceKind } from '@/lib/priceChartContract';
import { formatIstStamp, observedPrice } from '@/lib/pricePresentation';
import type { StorybookAsset } from './assetConfig';

export type Pt = { t: number; v: number };
export function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
/** Fixed decimals, or the em dash for a missing/non-finite value. */
export function num(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits);
}
export function priceText(kind: PriceKind, v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : (formatInstrumentPrice(v, kind)?.text ?? '—');
}
/** "+1.23%" / "-1.23%" (signed, no arrow), or null for a missing change. */
export function signedPct(p: number | null | undefined, digits = 2): string | null {
  return p === null || p === undefined || !Number.isFinite(p) ? null : `${p > 0 ? '+' : p < 0 ? '-' : ''}${Math.abs(p).toFixed(digits)}%`;
}
export function pctOrDash(p: number | null | undefined, digits = 2): string {
  return signedPct(p, digits) ?? '—';
}
/** A plain (unsigned, no unit) percentage at `digits` decimals — "55.26"; a missing
 *  value reads "—". (Dominance and other level percentages; the templates add %.) */
export function plainPct(p: number | null | undefined, digits = 2): string {
  return typeof p === 'number' && Number.isFinite(p) ? p.toFixed(digits) : '—';
}
/** "31 Dec 2026" in IST from a verbatim upstream pubDate (RFC 822 or ISO);
 *  null when absent or unparsable. Replaces `pubDate.slice(0, 10)`, which cut
 *  "Thu, 31 Dec 2026 …" down to "Thu, 31 De" on the live timeline chips
 *  (task replay-story-formatting, 2026-12-31). */
export function eventDate(pubDate: string | null | undefined): string | null {
  if (typeof pubDate !== 'string' || !pubDate) return null;
  const ms = Date.parse(pubDate);
  return Number.isFinite(ms) ? istDate(ms) : null;
}
/** Deterministic IST stamp from a disclosed observation ISO string. */
export function istStamp(iso: string | null | undefined): string | null {
  return typeof iso === 'string' && iso ? formatIstStamp(new Date(Date.parse(iso))) : null;
}
export function istDate(ms: number | null | undefined): string | null {
  return typeof ms === 'number' && Number.isFinite(ms) ? formatIstDate(ms) : null;
}
/** The class display contract for a quote (₹ 2dp / $ 2dp / 4dp FX / numeric). */
export function quoteText(asset: StorybookAsset, v: number | null): string {
  if (v === null) return '—';
  switch (asset) {
    case 'stocks': return priceText('inr-equity', v);
    case 'crypto': return priceText('usd-crypto', v);
    case 'forex': return priceText('fx-rate', v);
    case 'commodities': return priceText('numeric', v);
    case 'bonds': return `${num(v, 2)}%`;
  }
}

export interface WindowFacts {
  high: number; low: number; last: number;
  /** Position of the last point inside [low, high], 0–100. Null for a flat series. */
  positionPct: number | null;
  /** Last point versus the window high, percent (≤ 0). Null when high is unusable. */
  fromHighPct: number | null;
  firstT: number; lastT: number; count: number;
}
/** Facts over ONE observation series (the 52-week clause reads these — never
 *  a registry reference band; C35). Fewer than two finite points → null. */
export function windowFacts(points: ReadonlyArray<Pt>): WindowFacts | null {
  const valid = (Array.isArray(points) ? points : []).filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v));
  if (valid.length < 2) return null;
  let high = -Infinity, low = Infinity;
  for (const p of valid) { if (p.v > high) high = p.v; if (p.v < low) low = p.v; }
  const last = valid[valid.length - 1].v;
  return {
    high, low, last,
    positionPct: high > low ? Math.round(((last - low) / (high - low)) * 1000) / 10 : null,
    fromHighPct: high > 0 ? -Math.round(((high - last) / high) * 10000) / 100 : null,
    firstT: valid[0].t, lastT: valid[valid.length - 1].t, count: valid.length,
  };
}
/** a − b in points, or null when either side is missing. */
export function gapPts(a: number | null | undefined, b: number | null | undefined): number | null {
  const x = finiteOrNull(a), y = finiteOrNull(b);
  return x === null || y === null ? null : Number((x - y).toFixed(4));
}
export interface CommodityFace { price: string; change: string; unit: string }
/** Commodities formatting, null-safe end to end: a STATIC reference value is
 *  never a price; the unit is a string or '' (never `.trim()` on null). */
export function commodityFace(
  entry: { price?: number | null; changePercent24h?: number | null; status?: string | null; source?: string | null } | null | undefined,
  unit: string | null | undefined,
): CommodityFace {
  const p = observedPrice(entry);
  const unitText = typeof unit === 'string' ? unit.trim() : '';
  const change = p !== null && entry && typeof entry.changePercent24h === 'number' && Number.isFinite(entry.changePercent24h)
    ? (formatSignedPercent(entry.changePercent24h) ?? '—') : '—';
  return { price: p === null ? '—' : (formatInstrumentPrice(p, 'numeric')?.numeric ?? '—'), change, unit: unitText };
}
