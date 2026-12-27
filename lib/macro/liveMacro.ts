/**
 * PR-2 — live Economy Plus / Pulse macro values from the licence-safe
 * stored observations (World Bank CC-BY-4.0 + FRED CSV lanes).
 *
 * The static editorial cards in data/economyPlus/macroData.ts carried
 * hardcoded stale values (Forex Reserves $658B, Current Account
 * -0.9%, India 10Y 7.08%). Those three cards now overlay values from
 * `licence_safe_observations`; when a series is unavailable the card
 * renders "—" — the stale number is never shown as current.
 *
 * Also the US-yield stored fallback: lib/livePrice's FRED path falls
 * back to the latest stored fred-csv-yields observation before
 * returning unavailable — hardcoded static yields (4.42/4.28/…)
 * are gone from the US path entirely.
 */
import type { MacroIndicator } from "@/data/economyPlus/macroData";
import { assessFreshness, commentaryVisible, type ReleaseCycleKey } from "./freshness";

// NOTE: this module is imported by the client /pulse page — it must stay
// free of server-only code (the `server-only` guard in supabaseAdmin breaks
// the client build even via dynamic import). DB fetchers live in
// lib/macro/liveMacroServer.ts (server-only), imported only by routes and
// lib/livePrice.

export interface LiveMacroRow {
  feed_id: string;
  symbol: string;
  period: string;
  value: number | string | null;
  unit: string;
  observed_at: string | null;
  fetched_at: string;
}

export interface LiveValue {
  value: number;
  /** Upstream period as stored (year "2025" or ISO date "2026-11-01"). */
  asOf: string;
}

export interface LiveMacro {
  reservesUsdBn: LiveValue | null;
  currentAccountPctGdp: LiveValue | null;
  india10yPct: LiveValue | null;
  fedFundsPct: LiveValue | null;
  usCpiIndex: LiveValue | null;
  usYields: { US2Y: LiveValue | null; US5Y: LiveValue | null; US10Y: LiveValue | null; US30Y: LiveValue | null };
}

export const EMPTY_LIVE_MACRO: LiveMacro = {
  reservesUsdBn: null,
  currentAccountPctGdp: null,
  india10yPct: null,
  fedFundsPct: null,
  usCpiIndex: null,
  usYields: { US2Y: null, US5Y: null, US10Y: null, US30Y: null },
};

export function finiteValue(v: number | string | null): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Latest-period stored value for one observation symbol, or null. */
function latestFor(rows: LiveMacroRow[], symbol: string): LiveValue | null {
  let best: LiveMacroRow | null = null;
  for (const r of rows) {
    if (r.symbol !== symbol) continue;
    if (!best || r.period > best.period) best = r;
  }
  if (!best) return null;
  const v = finiteValue(best.value);
  return v === null ? null : { value: v, asOf: best.period };
}

/** Pure: stored observation rows → the live macro surface. Missing stays null. */
export function liveMacroFromRows(rows: LiveMacroRow[]): LiveMacro {
  const reserves = latestFor(rows, "IN.FI.RES.TOTL.CD");
  const india10y = latestFor(rows, "INDIRLTLT01STM");
  const dgs = (s: string) => latestFor(rows, s);
  return {
    reservesUsdBn: reserves ? { value: reserves.value / 1e9, asOf: reserves.asOf } : null,
    currentAccountPctGdp: latestFor(rows, "IN.BN.CAB.XOKA.GD.ZS"),
    india10yPct: india10y,
    fedFundsPct: latestFor(rows, "FEDFUNDS"),
    usCpiIndex: latestFor(rows, "CPIAUCSL"),
    usYields: { US2Y: dgs("DGS2"), US5Y: dgs("DGS5"), US10Y: dgs("DGS10"), US30Y: dgs("DGS30") },
  };
}

/**
 * Live-read fallback for the two World Bank series.
 *
 * The overlay normally reads stored observations. When the ingest pipeline has
 * not written a row (live QA 2026-12-27: pipeline idle since 2026-12-26T02:19Z
 * while `/api/macro/worldbank` answered 700.07 / −0.52 from the same licensed
 * lane on the same server), the cards read "—" for data the feed can supply.
 * This merge fills ONLY the empty World Bank fields from a fresh licensed read;
 * a stored observation always wins, unusable input stays null, and nothing
 * else is touched (the retired static editorial numbers never come back).
 */
export function mergeWorldBankFallback(
  live: LiveMacro,
  rows: Array<{ symbol: string; period: string; value: number | string | null }>,
): LiveMacro {
  const latestForCode = (code: string) => {
    let best: { period: string; value: number } | null = null;
    for (const row of rows) {
      if (row.symbol !== code) continue;
      const value = finiteValue(row.value);
      if (value === null || value <= 0) continue;
      if (!best || row.period > best.period) best = { period: row.period, value };
    }
    return best;
  };

  let reservesUsdBn = live.reservesUsdBn;
  if (reservesUsdBn === null) {
    const reserves = latestForCode("IN.FI.RES.TOTL.CD");
    if (reserves) reservesUsdBn = { value: reserves.value / 1e9, asOf: reserves.period };
  }

  let currentAccountPctGdp = live.currentAccountPctGdp;
  if (currentAccountPctGdp === null) {
    // The current-account series is legitimately negative (deficit) — read it
    // without the positivity filter the reserves series needs.
    let best: { period: string; value: number } | null = null;
    for (const row of rows) {
      if (row.symbol !== "IN.BN.CAB.XOKA.GD.ZS") continue;
      const value = finiteValue(row.value);
      if (value === null) continue;
      if (!best || row.period > best.period) best = { period: row.period, value };
    }
    if (best) currentAccountPctGdp = { value: best.value, asOf: best.period };
  }

  return { ...live, reservesUsdBn, currentAccountPctGdp };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-01" → "Nov 2026"; anything else passes through verbatim. */
function formatAsOf(period: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(period);
  if (!m) return period;
  const mon = MONTHS[Number(m[2]) - 1];
  return mon ? `${mon} ${m[1]}` : period;
}

/** The three cards PR-2 moved from hardcoded to live (EN labels). */
export const LIVE_MACRO_LABELS = ["Forex Reserves", "Current Account", "10Y G-Sec Yield"] as const;

/** Release cadence per card — the freshness rule keys off the series kind. */
const CYCLE_BY_LABEL: Record<string, ReleaseCycleKey> = {
  "Forex Reserves": "annual",
  "Current Account": "annual",
  "10Y G-Sec Yield": "monthlySeries",
};

/**
 * Apply one live observation to a card under the freshness rule: a value
 * outside its release cycle is labelled stale and its commentary is hidden;
 * a missing observation is "—" with NO commentary (never text that describes a
 * number the card is not showing — live audit 2026-12-27).
 */
function liveCard(
  ind: MacroIndicator,
  asOfLabel: string,
  value: string,
  rawAsOf: string,
): MacroIndicator {
  const status = assessFreshness(rawAsOf, CYCLE_BY_LABEL[ind.label] ?? "monthlySeries");
  const visible = commentaryVisible(status);
  return {
    ...ind,
    value,
    asOf: visible ? asOfLabel : `${asOfLabel} · stale`,
    trendValue: "",
    description: visible ? ind.description : "",
    signal: "neutral",
  };
}

/**
 * Pure overlay: replace the three live-wired cards' values with the
 * stored observations. Unavailable → "—"/"unavailable": the stale
 * static number is never presented once this overlay applies.
 */
export function overlayMacroIndicators(indicators: MacroIndicator[], live: LiveMacro): MacroIndicator[] {
  return indicators.map((ind) => {
    // trendValue is cleared on overlaid cards: the static editorial
    // delta text ("-$18Bn from peak") would contradict the live value.
    if (ind.label === "Forex Reserves") {
      return live.reservesUsdBn
        ? liveCard(ind, live.reservesUsdBn.asOf, live.reservesUsdBn.value.toFixed(1), live.reservesUsdBn.asOf)
        : { ...ind, value: "—", asOf: "not sourced", trendValue: "", description: "" };
    }
    if (ind.label === "Current Account") {
      return live.currentAccountPctGdp
        ? liveCard(ind, live.currentAccountPctGdp.asOf, live.currentAccountPctGdp.value.toFixed(2), live.currentAccountPctGdp.asOf)
        : { ...ind, value: "—", asOf: "not sourced", trendValue: "", description: "" };
    }
    if (ind.label === "10Y G-Sec Yield") {
      return live.india10yPct
        ? liveCard(
            ind,
            `${formatAsOf(live.india10yPct.asOf)} · monthly`,
            live.india10yPct.value.toFixed(2),
            live.india10yPct.asOf,
          )
        : { ...ind, value: "—", asOf: "not sourced", trendValue: "", description: "" };
    }
    return ind;
  });
}

/**
 * Locale application: overlay by array index, using the EN list as the
 * label reference (locale datasets mirror EN order — the page selects
 * whole locale objects). Only the three labelled positions change.
 */
export function applyMacroOverlay(
  localized: MacroIndicator[],
  enReference: MacroIndicator[],
  live: LiveMacro,
): MacroIndicator[] {
  const overlaidEn = overlayMacroIndicators(enReference, live);
  return localized.map((ind, i) => {
    const en = enReference[i];
    if (!en || !(LIVE_MACRO_LABELS as readonly string[]).includes(en.label)) return ind;
    return {
      ...ind,
      value: overlaidEn[i].value,
      asOf: overlaidEn[i].asOf,
      trendValue: "",
      description: overlaidEn[i].description,
    };
  });
}

// ── Stored-observation reads (Supabase licence_safe_observations) ─────

type DbResult = Promise<{ data: LiveMacroRow[] | null; error: unknown }>;

export interface LiveMacroDb {
  from(table: string): {
    select(cols: string): {
      eq(col: string, val: string): {
        eq(col: string, val: string): {
          order(col: string, opts: { ascending: boolean }): { limit(n: number): DbResult };
        };
      };
      in(col: string, vals: string[]): {
        order(col: string, opts: { ascending: boolean }): { limit(n: number): DbResult };
      };
    };
  };
}
