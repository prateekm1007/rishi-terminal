// Presentation adapter for the public ECB daily reference FX surface.
// #527's licenceSafeSources module owns both upstream fetches and the
// independent Frankfurter/ECB reconciliation; this module does no I/O itself.
import {
  fetchFrankfurterWithReconciliation,
  type LicenceSafeObservation,
} from "@/lib/ingest/licenceSafeSources";
import { feedPublicEligible } from "@/lib/licensing";

export const ECB_REFERENCE_SOURCE =
  "ECB euro foreign exchange reference rates via Frankfurter (frankfurter.dev)";

const FEED_ID = "frankfurter-ecb-fx";
const DEFAULT_SYMBOLS = ["INR", "EUR", "GBP", "JPY"];
const UNAVAILABLE_REASON = "ECB reference rates unavailable";

export interface EcbReferenceRates {
  status: "LIVE" | "UNAVAILABLE";
  kind: "reference-daily";
  source: string;
  base: string;
  date: string | null;
  rates: Record<string, number>;
  fetchedAt: string;
  reason?: string;
}

export function unavailableEcbReference(
  fetchedAt = new Date().toISOString(),
): EcbReferenceRates {
  return {
    status: "UNAVAILABLE",
    kind: "reference-daily",
    source: ECB_REFERENCE_SOURCE,
    base: "USD",
    date: null,
    rates: {},
    fetchedAt,
    reason: UNAVAILABLE_REASON,
  };
}

function isObservationDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Map only coherent USD-based rows from one reconciled publication snapshot. */
function mapCanonicalRows(
  rows: readonly LicenceSafeObservation[],
  requestedSymbols: readonly string[],
): { date: string; rates: Record<string, number> } | null {
  const rates: Record<string, number> = {};
  const requested = new Set(requestedSymbols);
  let date: string | null = null;

  for (const row of rows) {
    const match = /^USD([A-Z]{3})$/.exec(row.symbol);
    if (!match || row.feedId !== FEED_ID || row.currency !== match[1]) return null;
    const currency = match[1];
    if (
      row.unit !== `${currency}_per_USD` ||
      row.attributes?.base !== "USD" ||
      row.attributes?.kind !== "reference-daily" ||
      typeof row.value !== "number" ||
      !Number.isFinite(row.value) ||
      row.value <= 0 ||
      !isObservationDate(row.period) ||
      row.observedAt !== `${row.period}T00:00:00.000Z` ||
      (date !== null && date !== row.period) ||
      Object.prototype.hasOwnProperty.call(rates, currency)
    ) {
      return null;
    }
    date = row.period;
    rates[currency] = row.value;
  }

  // A requested currency missing from the payload is partial coverage, not a
  // complete response. Extra valid rows are retained as supplied by the feed.
  if (date === null || [...requested].some((currency) => rates[currency] === undefined)) {
    return null;
  }
  return { date, rates };
}

/**
 * Preserve #526's public response shape while delegating all acquisition and
 * reconciliation to #527. Only a MATCH can be published; divergent, missing,
 * malformed, mixed-date, or partial data fails closed with no rates.
 */
export async function fetchEcbReference(
  symbols: string[] = DEFAULT_SYMBOLS,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<EcbReferenceRates> {
  // This feed is keyless, so an empty environment is sufficient. If the
  // register later adds a required key, the route fails closed rather than
  // silently bypassing that licence/availability gate.
  if (!feedPublicEligible(FEED_ID, new Set<string>())) {
    return unavailableEcbReference();
  }

  try {
    const result = await fetchFrankfurterWithReconciliation(fetchImpl, { symbols, timeoutMs });
    if (
      result.status !== "LIVE" ||
      result.feedId !== FEED_ID ||
      result.reconciliation?.verdict !== "MATCH"
    ) {
      return unavailableEcbReference(result.fetchedAt);
    }

    const mapped = mapCanonicalRows(result.rows, symbols);
    if (!mapped) return unavailableEcbReference(result.fetchedAt);

    return {
      status: "LIVE",
      kind: "reference-daily",
      source: ECB_REFERENCE_SOURCE,
      base: "USD",
      date: mapped.date,
      rates: mapped.rates,
      fetchedAt: result.fetchedAt,
    };
  } catch {
    // Rule 10: upstream error text stays inside the canonical boundary.
    return unavailableEcbReference();
  }
}
