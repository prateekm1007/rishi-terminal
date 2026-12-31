// P2-STORYBOOK-DOCK: pure, null-safe number/date/series helpers for the shell.
// `null` is a real value (C4): nothing here coerces it to 0, trims it, or
// prints a reference-table value as a price (C35 — observedPrice is the only
// sanctioned way to obtain an observed price).
//
// story-snapshot (v8.8.4): ONE canonical instrument snapshot per page. The
// classes that own a detail bundle (stocks, commodities) read the Story's
// quote and 52-week range from THAT bundle — the same body the page's chart
// panel, metrics and Evidence table read — and from nothing else; see
// storyQuoteFromBundle / storyRangeFromBundle / storySnapshot at the end.
import { formatInstrumentPrice, formatIstDate, formatSignedPercent, type PriceKind } from '@/lib/priceChartContract';
import { formatIstStamp, observedPrice, presentationState } from '@/lib/pricePresentation';
import { DETAIL_BUNDLE_ASSETS, type StorybookAsset } from './assetConfig';
// Type-only: hero.ts reads VALUES from this module, so QuoteFacts flows back as a type.
import type { QuoteFacts } from './hero';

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
  /** The window's first point time. Null when the source discloses only the
   *  window's newest bar time (the detail bundle's 52-week range) — nothing is
   *  invented in its place. */
  firstT: number | null;
  lastT: number; count: number;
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

// ── story-snapshot (v8.8.4): the page's ONE canonical instrument snapshot ────
// The two classes whose page owns a detail bundle — stocks
// (GET /api/stock-detail/<SYMBOL> → `quote` + `range`) and commodities
// (GET /api/commodity-detail/<SYMBOL> → `quote` + `range_52w`) — read the
// Story's quote and 52-week range from THAT bundle, the same body the page's
// chart panel, metrics and Evidence table read. Never from /api/prices/batch
// (the Yahoo regular-market print — a different price from the bundle's last
// daily close) and never from min/max of the 1Y /api/history series (weekly
// CLOSES, not the daily HIGH/LOW the range is computed from).

/** The bundle blocks the Story reads. The field names are the wire's; the
 *  shapes are structural so either bundle satisfies them. */
export interface StoryBundleQuote {
  status?: string | null;
  /** Commodities: "observed" | "derived" | "unavailable". */
  value_type?: string | null;
  /** Equities carry the transport on the quote; commodities name it on `price_series`. */
  source?: string | null;
  /** Epoch ms — the observation instant, never the fetch time. */
  observed_at?: number | null;
  ltp?: number | null;
  absolute_change?: number | null;
  percentage_change?: number | null;
}
export interface StoryBundleRange {
  status?: string | null;
  low_52w?: number | null;
  high_52w?: number | null;
  /** The newest bar's own time (epoch ms). */
  as_of?: number | null;
  bars_used?: number;
  /** (ltp − low) / (high − low) × 100, RAW — the bundle clamps only for rendering. */
  range_position_pct?: number | null;
}
export interface StoryBundle {
  symbol: string;
  quote?: StoryBundleQuote | null;
  /** Equities name the block `range`; commodities `range_52w`. */
  range?: StoryBundleRange | null;
  range_52w?: StoryBundleRange | null;
  price_series?: { source?: string | null } | null;
}

/** A `/api/prices/batch` entry (hooks/useLivePrices PriceData) — the quote
 *  source ONLY for the three classes without a detail bundle. */
export interface BatchQuoteEntry {
  price?: number | null; changePercent24h?: number | null; changeAbs?: number | null;
  lastUpdated?: string | null; status?: string | null; source?: string | null; referencePrice?: number | null;
}

/** The bundle's status vocabulary (lib/lab/metricRegistry ProvenanceState) is
 *  wider than the presentation owner's: a Yahoo observation is DELAYED or STALE,
 *  never LIVE, and STALE is an aged DELAYED observation (lib/commodityDetail/
 *  freshness.ts — "DELAYED inside the observation's own session, STALE once a
 *  newer session has opened without it"). The owner has no stale STATE — its
 *  stale wording is the observation-line marker (observationLabel) — so STALE
 *  is handed to it as DELAYED. Every other status passes through unchanged and
 *  fails closed inside the owner (anything unrecognised → unavailable). */
function presentationStatus(status: string | null | undefined): string | null | undefined {
  return status === 'STALE' ? 'DELAYED' : status;
}

/** The ISO string of an epoch-ms instant, or null when it is missing or outside
 *  Date's range (toISOString would throw). A conversion, never a clock. */
function isoFromMs(ms: number | null | undefined): string | null {
  return typeof ms === 'number' && Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? new Date(ms).toISOString() : null;
}

/** The Story's quote from the page's detail bundle, or null when the bundle
 *  carries no observed quote: no bundle, an UNAVAILABLE block (the 503 reason
 *  carrier), no usable ltp, or a status the presentation owner does not
 *  recognise. The price is the bundle's `ltp` through the owner's
 *  observedPrice; the absolute and the percentage change are the bundle's two
 *  separate fields (C36 — neither is derived here); the observation time is the
 *  bundle's own instant; the state is the owner's. Never a seed, a reference
 *  table, or a sibling block's number. */
export function storyQuoteFromBundle(bundle: StoryBundle | null | undefined): QuoteFacts | null {
  const q = bundle?.quote;
  if (!q || q.status === 'UNAVAILABLE' || q.value_type === 'unavailable') return null;
  const ltp = finiteOrNull(q.ltp);
  if (ltp === null || ltp <= 0) return null;
  const source = q.source ?? bundle?.price_series?.source ?? null;
  const entry = { price: ltp, status: presentationStatus(q.status), source };
  const price = observedPrice(entry);
  if (price === null) return null;
  return {
    price,
    changePct: finiteOrNull(q.percentage_change),
    changeAbs: finiteOrNull(q.absolute_change),
    observedAt: isoFromMs(q.observed_at),
    source,
    state: presentationState(entry),
  };
}

/** The Story's 52-week window from the bundle's range block: the daily low and
 *  high, the bundle's own RAW position of the ltp inside it (kept to one
 *  decimal, never recomputed from low/high and never clamped — clamping is a
 *  render concern), the window's newest bar time and its bar count. Null when
 *  any of that is missing: the builders print a range only together with its
 *  position, so a range the bundle has no position for is not a Story range.
 *  `firstT` stays null — the bundle discloses only the window's newest bar
 *  time, and nothing is invented in its place. */
export function storyRangeFromBundle(bundle: StoryBundle | null | undefined): WindowFacts | null {
  const r = bundle?.range ?? bundle?.range_52w ?? null;
  if (!r || r.status === 'UNAVAILABLE') return null;
  const low = finiteOrNull(r.low_52w), high = finiteOrNull(r.high_52w);
  const raw = finiteOrNull(r.range_position_pct), asOf = finiteOrNull(r.as_of);
  const last = storyQuoteFromBundle(bundle)?.price ?? null;
  if (low === null || high === null || high < low || raw === null || asOf === null || last === null) return null;
  return {
    high, low, last,
    positionPct: Math.round(raw * 10) / 10,
    fromHighPct: high > 0 ? -Math.round(((high - last) / high) * 10000) / 100 : null,
    firstT: null, lastT: asOf, count: finiteOrNull(r.bars_used) ?? 0,
  };
}

/** The quote the three classes WITHOUT a detail bundle read — the batch entry
 *  through the presentation owner (the P2 shell's derivation, unchanged). */
export function quoteFromBatchEntry(entry: BatchQuoteEntry | null | undefined): QuoteFacts {
  return {
    price: observedPrice(entry), changePct: entry?.changePercent24h ?? null, changeAbs: entry?.changeAbs ?? null,
    observedAt: entry?.lastUpdated ?? null, source: entry?.source ?? null, state: presentationState(entry),
  };
}

/** What the Story shows for an instrument with no observed quote. */
export const QUOTE_NOT_OBSERVED: QuoteFacts = Object.freeze({ price: null, changePct: null, changeAbs: null, observedAt: null, source: null, state: 'unavailable' });

export interface StorySnapshotSources {
  /** The instrument the page names. A bundle bound to another symbol is not its snapshot (C34). */
  symbol: string;
  /** The page's detail bundle — null until it lands, and when it is unavailable. */
  bundle: StoryBundle | null | undefined;
  /** The batch entry and the 1Y series — read ONLY for the classes without a bundle. */
  entry: BatchQuoteEntry | null | undefined;
  points: ReadonlyArray<Pt>;
}

/** The ONE routing rule (story-snapshot). Stocks and commodities read their
 *  detail bundle and nothing else — with no bundle the Story is honestly
 * not-observed rather than falling back to a second price path. Crypto, forex
 *  and bonds have no bundle and keep the batch quote and the 1Y window. */
export function storySnapshot(asset: StorybookAsset, src: StorySnapshotSources): { quote: QuoteFacts; range: WindowFacts | null } {
  if (DETAIL_BUNDLE_ASSETS[asset]) {
    const own = src.bundle && src.bundle.symbol === src.symbol ? src.bundle : null;
    return { quote: storyQuoteFromBundle(own) ?? QUOTE_NOT_OBSERVED, range: storyRangeFromBundle(own) };
  }
  return { quote: quoteFromBatchEntry(src.entry), range: windowFacts(src.points) };
}

// ── story-snapshot: the bundle comes from the PAGE, never a second request ───
// Both detail workspaces fetch their bundle client-side, so a server page holds
// no bundle to pass down — and the shell must not fetch a second copy (the
// commodity workspace's contract is exactly one /api/commodity-detail request
// per interval). A page therefore hands down what it DOES hold at SSR, and the
// shell's own fetch stays only as the fallback for a mount without the prop.

/** A page's SSR quote face — the header's first paint
 *  (components/stock/detail/quoteFace.ts WorkspaceQuote). */
export interface QuoteFace {
  price: number | null; changePct: number | null; changeAbs: number | null;
  source: string | null; status: string | null; observedAt: string | null;
}

/** The bundle a page hands the Story from its SSR quote face: the face as the
 *  `quote` block (the two changes stay separate fields — C36) and NO range —
 *  the page holds no 52-week observation at SSR, so none is invented.
 *  storyQuoteFromBundle applies the same rules to it as to a fetched quote: a
 *  STATIC face is a reference and carries no price. */
export function storyBundleFromQuoteFace(symbol: string, face: QuoteFace): StoryBundle {
  const ms = typeof face.observedAt === 'string' ? Date.parse(face.observedAt) : Number.NaN;
  return {
    symbol,
    quote: {
      status: face.status, source: face.source, ltp: face.price,
      absolute_change: face.changeAbs, percentage_change: face.changePct,
      observed_at: Number.isFinite(ms) ? ms : null,
    },
    range: null,
  };
}

/** How the shell obtains a class's bundle:
 *   'prop'  — the page handed the prop down. An object, OR null meaning the page
 *             holds no bundle at SSR: either way the shell issues NO request.
 *   'fetch' — the page passed no prop (another mount, a test): the shell makes
 *             the page's own bundle GET itself.
 *   'none'  — the class has no detail bundle. */
export type StoryBundleSource = 'prop' | 'fetch' | 'none';
export function storyBundleSource(asset: StorybookAsset, initialDetailBundle: StoryBundle | null | undefined): StoryBundleSource {
  if (!DETAIL_BUNDLE_ASSETS[asset]) return 'none';
  return initialDetailBundle === undefined ? 'fetch' : 'prop';
}
