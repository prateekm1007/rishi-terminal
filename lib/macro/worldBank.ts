/**
 * World Bank Indicators API — licence-safe annual macro reference
 * (sourcing audit 2026-12-25, direction 2).
 *
 * Free, no API key, open data (api.worldbank.org v2). Values are ANNUAL
 * observations with their statistical year attached — they are never
 * presented as current-quarter prints. Every indicator carries its
 * year; an indicator with no non-null observation in the fetched
 * window is omitted by the fetcher (never zero-filled).
 *
 * Response shape (v2, format=json):
 *   [ { page, pages, per_page, total, sourceid, lastupdated },
 *     [ { indicator:{id,value}, country:{id,value}, countryiso3code,
 *         date:"2025", value:7.818…, unit:"", … }, … ] ]
 * Rows arrive newest-first; `value` is null for unobserved years.
 */

export interface WorldBankIndicatorDef {
  code: string;
  label: string;
  unit: string;
  /** Presentation scale applied to the raw API value (reserves: USD → USD Bn). */
  scale: number;
}

export const WORLD_BANK_INDICATORS: WorldBankIndicatorDef[] = [
  { code: "NY.GDP.MKTP.KD.ZG", label: "GDP Growth", unit: "% YoY", scale: 1 },
  { code: "FP.CPI.TOTL.ZG", label: "Inflation (CPI)", unit: "% YoY", scale: 1 },
  { code: "SL.UEM.TOTL.ZS", label: "Unemployment", unit: "%", scale: 1 },
  { code: "BN.CAB.XOKA.GD.ZS", label: "Current Account", unit: "% of GDP", scale: 1 },
  { code: "GC.DOD.TOTL.GD.ZS", label: "Central Govt Debt", unit: "% of GDP", scale: 1 },
  { code: "FI.RES.TOTL.CD", label: "Forex Reserves", unit: "USD Bn", scale: 1e-9 },
];

export interface WorldBankObservation {
  code: string;
  label: string;
  unit: string;
  /** Presentation-scaled value (reserves already in USD Bn). */
  value: number;
  /** Statistical year of the observation ("2025" → 2025). */
  year: number;
}

export interface WorldBankMacro {
  country: string;
  source: "World Bank";
  /** The API's own `lastupdated` stamp for the response set, when disclosed. */
  sourceUpdatedAt: string | null;
  indicators: WorldBankObservation[];
}

interface WbRow {
  date?: unknown;
  value?: unknown;
}
interface WbMeta {
  lastupdated?: unknown;
}

/**
 * Pure parser: latest non-null observation for one indicator from a v2
 * response body. Returns null on any malformed shape (fail-closed:
 * a shape we cannot read is an unavailable indicator, never a guess).
 */
export function latestWorldBankObservation(
  body: unknown,
  def: WorldBankIndicatorDef,
): WorldBankObservation | null {
  if (!Array.isArray(body) || body.length < 2 || !Array.isArray(body[1])) return null;
  const rows = body[1] as WbRow[];
  let best: WorldBankObservation | null = null;
  for (const row of rows) {
    const value = row?.value;
    const year = Number(row?.date);
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (!Number.isFinite(year) || !Number.isInteger(year)) continue;
    if (best === null || year > best.year) {
      best = { code: def.code, label: def.label, unit: def.unit, value: value * def.scale, year };
    }
  }
  return best;
}

export function worldBankSourceUpdatedAt(body: unknown): string | null {
  if (!Array.isArray(body) || body.length < 1) return null;
  const meta = body[0] as WbMeta | null;
  return typeof meta?.lastupdated === "string" && meta.lastupdated ? meta.lastupdated : null;
}

const WB_BASE = "https://api.worldbank.org/v2/country";

/**
 * Fetch the latest observation per configured indicator for a country.
 * Indicators are fetched in parallel; a rejected/empty/malformed fetch
 * omits ONLY that indicator. Throws only when every indicator failed
 * (the route maps that to its honest 503).
 */
export async function fetchWorldBankMacro(
  country = "IND",
  fetchFn: typeof fetch = fetch,
  perPage = 5,
): Promise<WorldBankMacro> {
  const settled = await Promise.allSettled(
    WORLD_BANK_INDICATORS.map(async (def) => {
      const url = `${WB_BASE}/${encodeURIComponent(country)}/indicator/${def.code}?format=json&per_page=${perPage}`;
      const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`World Bank HTTP ${res.status}`);
      const body: unknown = await res.json();
      return { def, body };
    }),
  );

  const indicators: WorldBankObservation[] = [];
  let sourceUpdatedAt: string | null = null;
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    if (sourceUpdatedAt === null) sourceUpdatedAt = worldBankSourceUpdatedAt(r.value.body);
    const obs = latestWorldBankObservation(r.value.body, r.value.def);
    if (obs !== null) indicators.push(obs);
  }
  if (indicators.length === 0) {
    throw new Error("World Bank: no indicator observations available");
  }
  indicators.sort((a, b) => a.code.localeCompare(b.code));
  return { country, source: "World Bank", sourceUpdatedAt, indicators };
}
