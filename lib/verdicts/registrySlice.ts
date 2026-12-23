/**
 * lib/verdicts/registrySlice — D2B prep: deterministic registry slice.
 *
 * Selects the first `n` symbols from a registry by descending `mktcap`,
 * breaking ties by ascending symbol, skipping entries whose `mktcap`
 * is null, non-finite, or not positive. Pure and deterministic: the
 * same input always yields the same slice, in the same order.
 *
 * HONEST LABEL (C1): this is a slice of the static SEED registry
 * (`data/stocks`, `SEED_STATUS === 'placeholder'` — values are
 * unprovable placeholders with no capture date; seedMeta.ts). It is
 * NOT a market-cap ranking, NOT the official Nifty 50, and NOT
 * sourced data. Measured on the current registry: RELIANCE ranks 58th
 * and INFY 180th by this field, so adopting this slice as the verdict
 * candidate set would drop current candidates on placeholder numbers.
 *
 * NOT WIRED (C21): `VERDICT_CANDIDATES` in lib/verdicts/produce.ts
 * still holds the five founder-confirmed symbols. Wiring this slice
 * in requires (a) #467 merged (C22 field_values/engine_version
 * storage), and (b) a founder decision to adopt a seed-registry slice
 * despite the placeholder data, or sourced mktcap values. NSE Indices
 * consent for the Nifty 500 TRI is founder-confirmed (letter pending
 * archive, NSE_INDICES_PERMISSION); the slot still renders null / "—"
 * until a TRI data source is wired.
 */

export interface RegistryEntry {
  symbol: string;
  /** Seed `mktcap` in Cr, or null when unobserved. Never coerced to 0. */
  mktcap: number | null;
}

export function registrySlice(entries: readonly RegistryEntry[], n: number): string[] {
  if (!Number.isInteger(n) || n <= 0) return [];
  return entries
    .filter(
      (e) =>
        typeof e.symbol === "string" &&
        e.symbol.length > 0 &&
        typeof e.mktcap === "number" &&
        Number.isFinite(e.mktcap) &&
        e.mktcap > 0,
    )
    .sort((a, b) => b.mktcap! - a.mktcap! || a.symbol.localeCompare(b.symbol))
    .slice(0, n)
    .map((e) => e.symbol);
}
