/**
 * lib/pulse/desk/signalIndex.ts — the ONE lookup behind the v7 signal
 * inspector, the command palette and the brief (token: pulse-v7-desk-chrome).
 *
 * The slide-over inspector opens on `data-inspect="<key>"`, where the key is
 * a display symbol a tab already uses (`NIFTY 50`, `S&P 500`, `USD/INR`,
 * `BTC`, `Metal`, a block-deal symbol). This module resolves that key over
 * the SAME snapshots the tabs render — the pulse's one quote snapshot
 * (`/api/prices`), the NSE sector-index payload (`/api/pulse/breadth`) and
 * the block-deal payload (`/api/pulse/blocks`) — reading each exactly the
 * way its tab does (one extraction per field, one number face per desk).
 * No second vintage, no fabricated row: a key the snapshot does not carry
 * answers null and opens nothing (fail closed).
 *
 * Honest-state discipline (C34/C35/C36):
 *   - a missing price, change or timestamp is null and renders "—" — never 0;
 *   - "Observed" is the upstream's own observation stamp; a row whose wire
 *     carries none withholds (the breadth payload's `generatedAt` is a serve
 *     time, not an observation — it is never shown as one);
 *   - the state tag is the wire's own claim (lib/pricePresentation) or, for
 *     sector rows, the breadth payload's own freshness — never inferred;
 *   - the close-in-range read needs high > low; a degenerate or missing
 *     range withholds.
 *
 * Pure: no clock, no randomness, no I/O.
 */

import { CRYPTO_ASSETS } from "@/data/crypto";
import { FOREX_PAIRS } from "@/data/forex";
import { presentationState } from "@/lib/pricePresentation";
import { classifyMarketRegime } from "@/lib/pulse/marketsRegime";
import { signedPct, tapeAsOf } from "@/lib/pulse/overviewStory";
import { observedChangePct } from "@/lib/pulse/overviewChange";
import {
  cryptoCategoryOf,
  feedTag,
  forexGroupOf,
  fxDecimalPlaces,
  WORLD_ROSTER,
  type GlobalSubView,
  type PulseQuoteEntry,
} from "@/lib/pulse/globalView";
import type { PulseTab } from "@/lib/pulse/pulseTabs";
import { dealsFace, formatCrore, type BlocksPayload, type DealRow } from "@/lib/pulse/dealsFace";

// ── vocabulary ───────────────────────────────────────────────────────────────

/** The palette's "kind" column for a signal. */
export type SignalKind = "ticker" | "sector" | "crypto" | "forex" | "deal";

/** The compare dock's optgroups, in the mockup's order. */
export type CompareGroup = "benchmarks" | "sectors" | "crypto" | "forex" | "deals";

export const COMPARE_GROUP_ORDER: readonly CompareGroup[] = [
  "benchmarks",
  "sectors",
  "crypto",
  "forex",
  "deals",
];

export const COMPARE_GROUP_LABELS: Record<CompareGroup, string> = {
  benchmarks: "Core Benchmarks & Macro",
  sectors: "NSE Sectors",
  crypto: "Crypto",
  forex: "Forex",
  deals: "Block Deals",
};

/** The three pulse-quote commodities the Global desk also plots. */
const COMMODITIES: ReadonlyArray<{ sym: string; aliases: string[] }> = [
  { sym: "GOLD", aliases: ["Gold"] },
  { sym: "SILVER", aliases: ["Silver"] },
  { sym: "WTI", aliases: ["WTI crude", "Crude"] },
];

// ── shapes ───────────────────────────────────────────────────────────────────

/** A session range as the sector-index payload serves it. */
export interface RangeLegs {
  open?: number | null;
  high?: number | null;
  low?: number | null;
  last?: number | null;
}

/** The OHLC block of a sector / index row (all four legs observed). */
export interface SignalOhlc {
  open: number;
  high: number;
  low: number;
  last: number;
  /** (last − low) ÷ (high − low) × 100, clamped 0–100; null on a degenerate range. */
  rangePos: number | null;
  /** (last − open) ÷ open × 100; null when the open is missing or not positive. */
  intradayPct: number | null;
}

export interface DeskSignal {
  /** The display key the tabs use in `data-inspect` / `data-pin`. */
  id: string;
  title: string;
  /** The mono sub-line under the state tag. */
  sub: string;
  kind: SignalKind;
  group: CompareGroup;
  price: number | null;
  /** The print in the owning desk's number face; "—" when unobserved. */
  priceText: string;
  changePct: number | null;
  /** The wire's own state label (LIVE / CACHED / …) or null when withheld. */
  stateLabel: string | null;
  stateCls: string | null;
  /** The upstream observation time (ISO) — never the fetch or serve time. */
  observedAt: string | null;
  /** The "Observed" cell's text (an IST stamp, or a provider's own disclosure). */
  observedText: string | null;
  /** The desk that owns the row — the "Open in <Desk>" target. */
  tab: PulseTab;
  subTab: GlobalSubView | null;
  /** Present for sector / index rows whose range legs are all observed. */
  ohlc: SignalOhlc | null;
  /** The Snapshot Context sentence — templated from observed values only. */
  context: string;
  /** True when the signal carries a figure (the palette lists only these). */
  observable: boolean;
}

/** A sector-index row as the breadth wire serves it (the Sectors tab's shape). */
export interface SectorIndexRow extends RangeLegs {
  sector: string;
  changePct?: number | null;
}

export interface SignalIndexInput {
  /** The pulse's ONE quote snapshot (the page's single /api/prices fetch). */
  prices: Readonly<Record<string, PulseQuoteEntry>> | null;
  /** The breadth payload (its `sectors` rows carry the NSE ranges). */
  breadth: { sectors?: SectorIndexRow[] | null } | null;
  /** The breadth payload's own freshness, as the masthead badge computes it. */
  breadthStatus?: string | null;
  /** The block-deal payload (the Deals tab's single fetch). */
  blocks: BlocksPayload | null;
}

export interface CompareOptionGroup {
  group: CompareGroup;
  label: string;
  options: DeskSignal[];
}

export interface SignalComparison {
  a: DeskSignal;
  b: DeskSignal;
  /** a.changePct − b.changePct in percentage points; null when either is null. */
  spreadPp: number | null;
  spreadText: string;
}

export interface SignalIndex {
  signals: DeskSignal[];
  /** Resolve a display key (case-insensitive, trimmed); unknown keys answer null. */
  byKey(key: string | null | undefined): DeskSignal | null;
}

// ── number faces (one per desk — parity with the tab that owns the row) ──────

function finite(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

const DASH = "—";

/** en-IN grouping at 2dp — indices, sectors, deals and the Overview's commodities. */
function fmtIndex(v: number | null): string {
  return v === null ? DASH : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** The crypto table's face: en-US, up to 2dp. */
function fmtCrypto(v: number | null): string {
  return v === null ? DASH : `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
/** Decimals follow the magnitude (lib/pulse/globalView.fxDecimalPlaces). */
function fmtFx(v: number | null): string {
  return v === null ? DASH : v.toFixed(fxDecimalPlaces(v));
}

// ── quote extraction (the Global tab's three readers, verbatim) ──────────────

function obsPrice(e: PulseQuoteEntry | null | undefined): number | null {
  return e && typeof e.price === "number" && Number.isFinite(e.price) ? e.price : null;
}
function obsChange(e: PulseQuoteEntry | null | undefined): number | null {
  // The ONE percent extraction (observedChangePct) reads a record type; the
  // spread lifts the wire entry into one without altering a value.
  return observedChangePct(e ? { ...e } : null);
}
function obsAt(e: PulseQuoteEntry | null | undefined): string | null {
  const iso = e?.observedAt ?? e?.lastUpdated ?? null;
  return typeof iso === "string" && iso ? iso : null;
}

// ── the close-in-range read ──────────────────────────────────────────────────

/**
 * rangePos = (last − low) ÷ (high − low) × 100, clamped to 0–100. Any
 * missing leg, or a degenerate range (high ≤ low), answers null.
 */
export function closeInRangePos(legs: RangeLegs): number | null {
  const last = finite(legs.last);
  const low = finite(legs.low);
  const high = finite(legs.high);
  if (last === null || low === null || high === null || high <= low) return null;
  return Math.max(0, Math.min(100, ((last - low) / (high - low)) * 100));
}

/** The OHLC block when all four legs are observed; null otherwise. */
function ohlcOf(row: SectorIndexRow): SignalOhlc | null {
  const open = finite(row.open);
  const high = finite(row.high);
  const low = finite(row.low);
  const last = finite(row.last);
  if (open === null || high === null || low === null || last === null) return null;
  const intradayPct = open > 0 ? ((last - open) / open) * 100 : null;
  return { open, high, low, last, rangePos: closeInRangePos(row), intradayPct };
}

const pct1 = (v: number) => v.toFixed(1);

// ── context sentences (templated; an unobserved input withholds its clause) ──

function sectorContext(row: SectorIndexRow, ohlc: SignalOhlc | null): string {
  const change = finite(row.changePct);
  if (ohlc === null || ohlc.rangePos === null) {
    return "The session range is not observed for this row — the close-in-range read is withheld.";
  }
  const band = `${fmtIndex(ohlc.low)} – ${fmtIndex(ohlc.high)}`;
  if (ohlc.rangePos >= 95) {
    return `Closed right near its session high (${pct1(ohlc.rangePos)}% of its day range; ${band}).`;
  }
  if (change !== null && change < 0) {
    return `Closed lower on the session (${signedPct(change)}) at ${pct1(ohlc.rangePos)}% of its Low–High band (${band}).`;
  }
  return `Closed at ${pct1(ohlc.rangePos)}% of its Low–High range (${band}).`;
}

function quoteContext(kind: SignalKind, changePct: number | null, region: string | null): string {
  switch (kind) {
    case "ticker":
      if (region !== null) {
        return changePct === null
          ? "The day change is not observed for this index — no regime classification is made. Non-simultaneous regional close."
          : `Regime classification: ${classifyMarketRegime(changePct)}. Non-simultaneous regional close.`;
      }
      return "India benchmark print from the pulse quote snapshot; prints across desks are not simultaneous.";
    case "crypto":
      return "Crypto print from the pulse quote snapshot; market aggregates live on the Crypto desk.";
    case "forex":
      return changePct === null
        ? "Indicative spot rate cached; the daily percentage delta is withheld when the session print is unavailable."
        : "Indicative spot feed — bid/ask spreads stay withheld (—) until live quote depth connects.";
    default:
      return "Commodity print from the pulse quote snapshot; prints across desks are not simultaneous.";
  }
}

// ── the index ────────────────────────────────────────────────────────────────

const normalizeKey = (key: unknown): string => (typeof key === "string" ? key.trim().toLowerCase() : "");

/**
 * Build the index over the three payloads. Deterministic: signals keep a
 * stable order (India benchmarks, world indices, commodities, NSE sectors,
 * crypto, forex, block deals) whatever the payload's key order.
 */
export function buildSignalIndex(input: SignalIndexInput): SignalIndex {
  const prices = input.prices ?? null;
  const quote = (sym: string): PulseQuoteEntry | null => prices?.[sym] ?? null;
  const sectorRows: SectorIndexRow[] = Array.isArray(input.breadth?.sectors) ? input.breadth.sectors : [];
  const rowByName = new Map<string, SectorIndexRow>();
  for (const row of sectorRows) {
    const name = typeof row?.sector === "string" ? row.sector.trim() : "";
    if (name && !rowByName.has(name.toLowerCase())) rowByName.set(name.toLowerCase(), row);
  }
  const sectorState =
    input.breadthStatus === "LIVE"
      ? { label: "LIVE", cls: "pb-tag-live" }
      : input.breadthStatus === "CACHED"
        ? { label: "CACHED", cls: "pb-tag-cached" }
        : null;

  const signals: DeskSignal[] = [];
  const aliases = new Map<string, DeskSignal>();
  const add = (signal: DeskSignal, keys: string[]) => {
    signals.push(signal);
    for (const k of [signal.id, ...keys]) {
      const norm = normalizeKey(k);
      if (norm && !aliases.has(norm)) aliases.set(norm, signal);
    }
  };

  /** A signal whose print, change, state and stamp all come from ONE quote entry. */
  const quoteSignal = (spec: {
    id: string;
    sym: string;
    title: string;
    sub: string;
    kind: SignalKind;
    group: CompareGroup;
    tab: PulseTab;
    subTab: GlobalSubView | null;
    region?: string;
    format: (v: number | null) => string;
  }): DeskSignal => {
    const e = quote(spec.sym);
    const price = obsPrice(e);
    const changePct = obsChange(e);
    const tag = feedTag(presentationState(e));
    const observedAt = obsAt(e);
    return {
      id: spec.id,
      title: spec.title,
      sub: spec.sub,
      kind: spec.kind,
      group: spec.group,
      price,
      priceText: spec.format(price),
      changePct,
      stateLabel: tag?.label ?? null,
      stateCls: tag?.cls ?? null,
      observedAt,
      observedText: tapeAsOf(observedAt),
      tab: spec.tab,
      subTab: spec.subTab,
      ohlc: null,
      context: quoteContext(spec.kind, changePct, spec.region ?? null),
      observable: price !== null || changePct !== null,
    };
  };

  // 1. India benchmarks — the NIFTY 50 row merges the quote (print, change,
  //    state, stamp) with the sector-index payload's session range.
  {
    const niftyRow = rowByName.get("nifty 50") ?? null;
    const base = quoteSignal({
      id: "NIFTY 50",
      sym: "NIFTY50",
      title: "NIFTY 50",
      sub: "India Equity Index",
      kind: "ticker",
      group: "benchmarks",
      tab: "sectors",
      subTab: null,
      format: fmtIndex,
    });
    const rowPrice = niftyRow ? finite(niftyRow.last) : null;
    const rowChange = niftyRow ? finite(niftyRow.changePct) : null;
    const ohlc = niftyRow ? ohlcOf(niftyRow) : null;
    // No quote observed: the sector-index row is the print's own source.
    const fromRow = base.price === null && rowPrice !== null;
    add(
      {
        ...base,
        price: fromRow ? rowPrice : base.price,
        priceText: fromRow ? fmtIndex(rowPrice) : base.priceText,
        changePct: base.changePct ?? rowChange,
        stateLabel: fromRow ? (sectorState?.label ?? null) : base.stateLabel,
        stateCls: fromRow ? (sectorState?.cls ?? null) : base.stateCls,
        ohlc,
        context: niftyRow && ohlc ? sectorContext(niftyRow, ohlc) : base.context,
        observable: base.price !== null || rowPrice !== null || base.changePct !== null || rowChange !== null,
      },
      ["NIFTY50", "Nifty 50"],
    );
    add(
      quoteSignal({
        id: "SENSEX",
        sym: "SENSEX",
        title: "SENSEX",
        sub: "India Equity Index",
        kind: "ticker",
        group: "benchmarks",
        tab: "global",
        subTab: "world",
        format: fmtIndex,
      }),
      ["Sensex"],
    );
    add(
      quoteSignal({
        id: "BANK NIFTY",
        sym: "BANK_NIFTY",
        title: "BANK NIFTY",
        sub: "India Sector Index",
        kind: "ticker",
        group: "benchmarks",
        tab: "sectors",
        subTab: null,
        format: fmtIndex,
      }),
      ["BANK_NIFTY"],
    );
  }

  // 2. World indices (the Global desk's roster; the two India rows are above).
  for (const w of WORLD_ROSTER) {
    if (w.sym === "NIFTY50" || w.sym === "SENSEX") continue;
    add(
      quoteSignal({
        id: w.label,
        sym: w.sym,
        title: w.label,
        sub: `${w.region} Index`,
        kind: "ticker",
        group: "benchmarks",
        tab: "global",
        subTab: "world",
        region: w.region,
        format: fmtIndex,
      }),
      [w.sym],
    );
  }

  // 3. Commodities (the Overview's dollar face).
  for (const c of COMMODITIES) {
    add(
      quoteSignal({
        id: c.sym,
        sym: c.sym,
        title: c.sym,
        sub: "Commodity",
        kind: "ticker",
        group: "benchmarks",
        tab: "global",
        subTab: "world",
        format: (v) => (v === null ? DASH : `$${fmtIndex(v)}`),
      }),
      c.aliases,
    );
  }

  // 4. NSE sector rows — the Sectors tab's own rows, with their ranges.
  for (const row of sectorRows) {
    const name = typeof row?.sector === "string" ? row.sector.trim() : "";
    if (!name || name.toLowerCase() === "nifty 50") continue;
    const last = finite(row.last);
    const changePct = finite(row.changePct);
    const ohlc = ohlcOf(row);
    add(
      {
        id: name,
        title: name,
        sub: "NSE Sector Index",
        kind: "sector",
        group: "sectors",
        price: last,
        priceText: fmtIndex(last),
        changePct,
        stateLabel: sectorState?.label ?? null,
        stateCls: sectorState?.cls ?? null,
        observedAt: null,
        observedText: null,
        tab: "sectors",
        subTab: null,
        ohlc,
        context: sectorContext(row, ohlc),
        observable: last !== null || changePct !== null,
      },
      [],
    );
  }

  // 5. Crypto — the Global desk's tracked universe.
  for (const c of CRYPTO_ASSETS) {
    add(
      quoteSignal({
        id: c.symbol,
        sym: c.symbol,
        title: `${c.symbol} · ${c.name}`,
        sub: `Crypto · ${cryptoCategoryOf(c.sector)}`,
        kind: "crypto",
        group: "crypto",
        tab: "global",
        subTab: "crypto",
        format: fmtCrypto,
      }),
      [c.name],
    );
  }

  // 6. Forex — the tracked pairs (INR crosses and G10 majors).
  for (const p of FOREX_PAIRS) {
    add(
      quoteSignal({
        id: p.pair,
        sym: p.pair,
        title: p.pair,
        sub: `Forex · ${forexGroupOf(p) === "INR" ? "INR Cross" : "G10 Major"}`,
        kind: "forex",
        group: "forex",
        tab: "global",
        subTab: "forex",
        format: fmtFx,
      }),
      [],
    );
  }

  // 7. Block deals — one signal per symbol (several prints of one symbol
  //    merge; the context states how many).
  {
    const deals = Array.isArray(input.blocks?.deals) ? input.blocks.deals : [];
    const face = dealsFace(input.blocks);
    const bySymbol = new Map<string, DealRow[]>();
    for (const d of deals) {
      const sym = typeof d?.symbol === "string" ? d.symbol.trim() : "";
      if (!sym) continue;
      const list = bySymbol.get(sym) ?? [];
      list.push(d);
      bySymbol.set(sym, list);
    }
    for (const [sym, prints] of bySymbol) {
      const first = prints[0];
      const price = finite(first.price);
      const changePct = finite(first.changePct);
      const qty = finite(first.quantity);
      const value = finite(first.value);
      const total = face.totalValueCr !== null ? formatCrore(face.totalValueCr) : DASH;
      const context =
        `Block print of ${qty !== null ? qty.toLocaleString("en-IN") : DASH} shares totaling ${
          value !== null ? formatCrore(value) : DASH
        }, flow tag ${first.side ?? DASH}. Combined session block total is ${total} (${
          face.totalDeals ?? DASH
        } deal${face.totalDeals === 1 ? "" : "s"}${prints.length > 1 ? `; ${prints.length} prints of ${sym}` : ""}).`;
      add(
        {
          id: sym,
          title: sym,
          sub: `NSE Block Deal${typeof first.series === "string" && first.series ? ` · Series ${first.series}` : ""}`,
          kind: "deal",
          group: "deals",
          price,
          priceText: price === null ? DASH : `₹${fmtIndex(price)}`,
          changePct,
          stateLabel: null,
          stateCls: null,
          observedAt: null,
          observedText: face.asOf,
          tab: "deals",
          subTab: null,
          ohlc: null,
          context,
          observable: true,
        },
        [],
      );
    }
  }

  return {
    signals,
    byKey(key) {
      const norm = normalizeKey(key);
      return norm ? aliases.get(norm) ?? null : null;
    },
  };
}

// ── the compare dock ─────────────────────────────────────────────────────────

/** Δ = a − b in percentage points; null when either change is null (C36). */
export function relativeSpreadPp(a: number | null, b: number | null): number | null {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a - b;
}

/** "+3.70 pp" / "−1.30 pp" / "0.00 pp" — a true minus sign; null answers "—". */
export function formatPp(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return DASH;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} pp`;
}

/**
 * The compare dock's optgroups: every observable signal except the one
 * being inspected, grouped and ordered as the mockup lists them.
 */
export function compareOptionsOf(index: SignalIndex, excludeId: string): CompareOptionGroup[] {
  return COMPARE_GROUP_ORDER.map((group) => ({
    group,
    label: COMPARE_GROUP_LABELS[group],
    options: index.signals.filter((s) => s.group === group && s.id !== excludeId && s.observable),
  }));
}

/** Both prints and their relative spread; null when either side is unknown or both are the same signal. */
export function signalCompare(index: SignalIndex, aId: string, bId: string): SignalComparison | null {
  const a = index.byKey(aId);
  const b = index.byKey(bId);
  if (!a || !b || a.id === b.id) return null;
  const spreadPp = relativeSpreadPp(a.changePct, b.changePct);
  return { a, b, spreadPp, spreadText: formatPp(spreadPp) };
}
