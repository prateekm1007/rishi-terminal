/**
 * Audit 2026-12-27, item 3 — the founder-keyed gap-fill, in ONE place.
 *
 * Why a module: the founder issued provider keys and asked for every price to
 * be as recent as the keys allow. Before this change the keyed adapters in
 * lib/ingest/researchFeeds.ts had no production caller at all, and the one
 * call that did exist (Twelve Data, inline in app/api/prices/route.ts) was
 * invisible to the batch route the UI actually polls — so the quote strip and
 * the screener could never show a keyed observation no matter how many keys
 * were configured. Two copy-pasted blocks would drift; one module cannot.
 *
 * The rules this module enforces, in order:
 * 1. REDUNDANCY, NEVER AUTHORITY. A symbol that already carries a finite
 *    positive price is never passed to a provider and never overwritten —
 *    applyKeyedGapFills refuses on its own, and the caller filters first so a
 *    provider is not even asked about a price we already have.
 * 2. NO KEY, NO CALL. An unconfigured key costs zero network calls and
 *    changes nothing about the response.
 * 3. SECOND LEG SEES THE LEFTOVERS. FMP is offered only what Twelve Data did
 *    not fill, so leg one's success cannot be masked by leg two's failure.
 * 4. FAILURE IS INVISIBLE AND HONEST. A throw, a non-LIVE status, or an empty
 *    row set leaves the symbol exactly as it was — UNAVAILABLE, no price, no
 *    observation time. Nothing is invented to fill a hole.
 * 5. PROVENANCE RIDES ALONG. Each filled row keeps the provider's own `source`
 *    id and observation instant; the route turns that into a labelled
 *    observation, never into a silent upgrade.
 *
 * Licence posture (lib/licensing.ts, rows `twelvedata-quotes` / `fmp-quotes`):
 * both are display-only, `derived: unlicensed`, `storage: false`,
 * `publicSurface: false`. Nothing here computes a score, verdict, ranking or
 * filter from a keyed quote, and nothing here persists one.
 */
import {
  applyKeyedGapFills,
  fetchFmpQuotes,
  fetchTwelveDataQuotes,
  keyedQuoteFills,
} from "@/lib/ingest/keyedFeeds";
import { isEquitySymbol } from "@/lib/quotePath";

export type KeyedLegOutcome = {
  leg: "twelvedata" | "fmp";
  /** false when the env var is absent — the leg never ran. */
  attempted: boolean;
  /** Upstream status, or "not-run" when no key, or "threw" on an exception. */
  status: string;
  asked: string[];
  filled: string[];
};

export type KeyedGapFillOutcome = {
  filled: string[];
  legs: KeyedLegOutcome[];
};

function usableEntry(entry: Record<string, unknown> | undefined): boolean {
  if (!entry) return false;
  const price = entry.price;
  return typeof price === "number" && Number.isFinite(price) && price > 0;
}

/**
 * Fill equity holes in `prices` from keyed providers, in place.
 * Mutates `prices` and also returns what happened, for the serve ledger.
 */
export async function applyKeyedQuoteGapFill(
  prices: Record<string, Record<string, unknown>>,
  requested: readonly string[],
  opts: {
    fetchImpl?: typeof fetch;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    now?: Date;
  } = {},
): Promise<KeyedGapFillOutcome> {
  const env = opts.env ?? process.env;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 6000;
  const now = opts.now;

  const missingNow = () =>
    requested.filter((s) => isEquitySymbol(s) && !usableEntry(prices[s]));

  const outcome: KeyedGapFillOutcome = { filled: [], legs: [] };
  const filledSet = new Set<string>();

  const runLeg = async (
    leg: KeyedLegOutcome["leg"],
    keyVar: string,
    ask: (symbols: string[]) => string[],
    call: (apiKey: string, symbols: string[]) => Promise<{ status: string; rows: readonly unknown[] }>,
  ) => {
    const apiKey = (env[keyVar] ?? "").trim();
    const targets = missingNow();
    const record: KeyedLegOutcome = {
      leg,
      attempted: false,
      status: "not-run",
      asked: [],
      filled: [],
    };
    outcome.legs.push(record);
    if (!apiKey || targets.length === 0) return;

    record.attempted = true;
    record.asked = ask(targets);
    try {
      const res = await call(apiKey, record.asked);
      record.status = res.status;
      if (res.status !== "LIVE") return;
      // Rows are LicenceSafeObservation[] from the adapters; keyedQuoteFills
      // is the one place that narrows them to a registry key + price + stamp.
      const fills = keyedQuoteFills(res.rows as Parameters<typeof keyedQuoteFills>[0], targets);
      const { prices: filledPrices, filled } = applyKeyedGapFills(prices, fills);
      for (const symbol of filled) {
        // status was UNAVAILABLE a moment ago and the fill helper only writes
        // price/source/stamps — leaving it UNAVAILABLE would publish a real
        // observation that the presentation layer then reports as "no data".
        // LIVE here means "an upstream observation, now", and the delayed-source
        // list (lib/pricePresentation) still downgrades the aggregate label
        // because neither keyed transport is a realtime tick.
        const entry = filledPrices[symbol];
        prices[symbol] = { ...entry, status: "LIVE" } as Record<string, unknown>;
        record.filled.push(symbol);
        filledSet.add(symbol);
      }
    } catch {
      record.status = "threw";
    }
  };

  await runLeg(
    "twelvedata",
    "TWELVE_DATA_API_KEY",
    (symbols) => symbols,
    (apiKey, symbols) =>
      fetchTwelveDataQuotes(fetchImpl, {
        apiKey,
        symbols: symbols.map((s) => ({ symbol: s, exchange: "NSE" })),
        timeoutMs,
        ...(now ? { now } : {}),
      }),
  );

  await runLeg(
    "fmp",
    "FMP_API_KEY",
    (symbols) => symbols.map((s) => `${s}.NS`),
    (apiKey, symbols) => fetchFmpQuotes(fetchImpl, { apiKey, symbols, timeoutMs, ...(now ? { now } : {}) }),
  );

  outcome.filled = [...filledSet];
  return outcome;
}
