/**
 * lib/today/v8.ts — the v8 edition's pure additions (token:
 * today-v8-integrated-today): the conviction readiness gate, market
 * coverage, the price-band caution, the legacy-key fallbacks and the
 * one-time legacy-note migration. Pure: no clock, no storage, no I/O.
 */

/** The existing conviction gate: no ranked list before five eligible verdicts. */
export const CONVICTION_NEEDED = 5;

export interface ConvictionReadiness {
  /** min(count, needed) — the "x of 5" the card shows. */
  shown: number;
  needed: number;
  count: number;
  label: string;
  /** Width of the readiness bar, 0–100. */
  pct: number;
  complete: boolean;
}

/** "3 / 5 READY" — never more than the gate, never a ranked list. */
export function convictionReadiness(count: number, needed: number = CONVICTION_NEEDED): ConvictionReadiness {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const shown = Math.min(n, needed);
  return {
    shown,
    needed,
    count: n,
    label: `${shown} / ${needed} READY`,
    pct: Math.round((shown / needed) * 100),
    complete: n >= needed,
  };
}

/** "825 of 898 screened symbols observed" — only from the snapshot's own counts. */
export function coverageLine(observed: number | null | undefined, screened: number): string | null {
  if (observed === null || observed === undefined || !Number.isFinite(observed)) return null;
  const o = Math.max(0, Math.floor(observed));
  if (screened > 0) return `${o.toLocaleString("en-IN")} of ${screened.toLocaleString("en-IN")} screened symbols observed in this snapshot.`;
  return `${o.toLocaleString("en-IN")} symbols observed in this snapshot.`;
}

/** A round double-digit move may be an exchange price band, not a traded price. */
export const PRICE_BAND_PCT = 9.9;

export function priceBandRows(rows: ReadonlyArray<{ symbol: string; changePct: number | null }>): string[] {
  return rows.filter((r) => r.changePct !== null && Math.abs(r.changePct) >= PRICE_BAND_PCT).map((r) => r.symbol);
}


/** A move at or beyond the band threshold, flagged as "may be a price band". */
export function priceBandNote(symbols: ReadonlyArray<string>): string | null {
  if (symbols.length === 0) return null;
  return `${symbols.join(", ")} moved ${symbols.length === 1 ? "its round double-digit amount" : "round double-digit amounts"} — that may be an exchange price band rather than a traded level; check the exchange.`;
}

/** Digital assets trade round the clock; the day change is shown only when the
 *  provider supplied a finite value (null is "change unavailable", never 0). */
export interface DigitalAssetRow {
  symbol: string;
  name: string;
  href: string;
  level: string | null;
  move: string | null;
  at: string | null;
  observed: boolean;
}

/**
 * Storage fallbacks for the v8 key contract. The decision journal's
 * canonical key is `rishi_today_v6_decision_views`; an entry written
 * under the interim `rishi_today_decision_views` key is adopted once
 * when the canonical key holds nothing.
 */
export function viewsRawWithFallback(canonicalRaw: string | null, fallbackRaw: string | null): string | null {
  const canonical = canonicalRaw === null ? "" : canonicalRaw.trim();
  // an empty array under the canonical key counts as empty (nothing to keep)
  if (canonical !== "" && canonical !== "[]") return canonicalRaw;
  const fallback = fallbackRaw === null ? "" : fallbackRaw.trim();
  return fallback !== "" && fallback !== "[]" ? fallbackRaw : null;
}
