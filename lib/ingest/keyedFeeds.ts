/**
 * lib/ingest/keyedFeeds — the founder-keyed provider lane (2026-12-27).
 *
 * WHY THIS EXISTS
 * The licence-safe lane (lib/ingest/licenceSafeSources.ts) is keyless-first:
 * Frankfurter/ECB, FRED CSV, World Bank, GLEIF. Everything that needs a
 * commercial key was refused mechanically — which is correct, but it left the
 * product with ONE live quote transport (NSE) plus one unofficial one (Yahoo)
 * for equities, and no redundancy at all when either leg breaks. The 2026-12-27
 * audit found the consequence in production: the quote warmer's workflow did
 * not parse (docs/OPS_QUOTES_WARM_REPAIR.md), so for days every price on `/`
 * was whatever the cache last held.
 *
 * The founder supplied commercial keys for Twelve Data, Finnhub, Alpha Vantage,
 * Financial Modeling Prep, CoinMarketCap and CoinGecko Demo on 2026-12-27 and
 * confirmed the product is permitted to use them. This module turns each key
 * into a REAL candidate quote/news source, under the same contract as the
 * keyless lane:
 *
 *   1. NO KEY → `NOT_CONFIGURED` with the env var named. Never a keyless
 *      scrape, never a silent empty list.
 *   2. The upstream OBSERVATION time is preserved verbatim (C35). A payload
 *      that carries no timestamp yields `observedAt: null` and a warning —
 *      fetch time is NEVER substituted for an observation time.
 *   3. A non-positive / non-finite price is drift, not data: the row is
 *      dropped with a warning (C4 — a missing price is not 0).
 *   4. Provider error envelopes (Alpha Vantage `Error Message`/`Note`,
 *      Twelve Data `status: "error"`, Finnhub `error`, FMP message strings)
 *      are `UNAVAILABLE`, not empty "LIVE" results.
 *   5. The key is redacted from every reason string, and no key is ever put in
 *      a URL where a provider supports a header (CoinGecko Demo, CMC).
 *   6. `fetchImpl` is injectable, so every branch below is tested with recorded
 *      payloads and ZERO network calls.
 *
 * WHAT THIS MODULE DOES NOT DO
 * It does not change which source a surface renders. Ranking candidates by
 * observation time is lib/quoteResolution.ts's job (newest wins, NSE wins
 * ties, otherwise `unavailable`); wiring a provider into that ranking is a
 * separate, gated change, because an adapter that has never been exercised
 * against the live API must not be able to outrank the licensed transport.
 */

import { feedLicenceRow } from "@/lib/licensing";
import { configuredEnvNames } from "@/lib/ingest/configuredEnv";
import type { LicenceSafeObservation, SourceResult } from "@/lib/ingest/licenceSafeSources";

const DEFAULT_TIMEOUT_MS = 10_000;

function attributionFor(feedId: string): string {
  return feedLicenceRow(feedId)?.attribution ?? feedId;
}

function errReason(e: unknown): string {
  return e instanceof Error ? e.message : "fetch failed";
}

/** Defensive: a provider error string must never carry our key back out. */
function redact(text: string, secret?: string | null): string {
  const s = (secret ?? "").trim();
  return s ? text.split(s).join("[redacted]") : text;
}

async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Epoch seconds → ISO, or null.
 *
 * Twelve Data, Finnhub and FMP all stamp observations in epoch seconds. The
 * conversion is deliberately strict: a string that is not a finite positive
 * number is NOT a timestamp, and returning the fetch time instead would turn
 * "I do not know when this was observed" into a claim that it is fresh.
 */
export function isoFromEpochSeconds(raw: unknown): string | null {
  const n =
    typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  // Providers occasionally emit milliseconds; anything past year 2286 in
  // seconds is really milliseconds (the repo's own rows are never that old).
  const seconds = n > 10_000_000_000 ? Math.floor(n / 1000) : Math.floor(n);
  const d = new Date(seconds * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** A usable price: finite and strictly positive. Everything else is drift. */
function usablePrice(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function usablePct(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : null;
}

// ── Twelve Data — equities (NSE), forex and crypto in one call ─────────
//
// Shape (documented, `/quote`): a single object for one symbol, or an object
// keyed by symbol for several; each carries `symbol`, `name`, `exchange`,
// `currency`, `datetime` (date only), `timestamp` (epoch s), `close`,
// `previous_close`, `change`, `percent_change`; `is_market_open` when known.
// Errors: `{ code: 401|429, status: "error", message: "..." }`.

export interface KeyedSymbol {
  /** Provider symbol, e.g. `RELIANCE` (NSE) or `EUR/USD` or `BTC/USD`. */
  symbol: string;
  /** Twelve Data exchange code, e.g. `NSE`. */
  exchange?: string;
}

export function parseTwelveDataQuote(payload: unknown): {
  rows: LicenceSafeObservation[];
  warnings: string[];
} {
  const feedId = "twelvedata-quotes";
  const warnings: string[] = [];
  const rows: LicenceSafeObservation[] = [];

  const envelope = payload as { status?: unknown; message?: unknown; code?: unknown };
  if (envelope && typeof envelope === "object" && envelope.status === "error") {
    warnings.push(`provider error: ${typeof envelope.message === "string" ? envelope.message : `code ${String(envelope.code)}`}`);
    return { rows, warnings };
  }

  const entries: Array<[string, unknown]> = [];
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const s = (item as { symbol?: unknown })?.symbol;
      if (typeof s === "string") entries.push([s, item]);
    }
  } else if (payload && typeof payload === "object" && "symbol" in (payload as object)) {
    const s = (payload as { symbol?: unknown }).symbol;
    if (typeof s === "string") entries.push([s, payload]);
  } else if (payload && typeof payload === "object") {
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) entries.push([k, v]);
  }

  for (const [key, item] of entries) {
    const rec = (item ?? {}) as Record<string, unknown>;
    if (rec.status === "error") {
      warnings.push(`${key}: ${typeof rec.message === "string" ? rec.message : "provider error"}`);
      continue;
    }
    const price = usablePrice(rec.close);
    if (price === null) {
      warnings.push(`${key}: no usable close`);
      continue;
    }
    const observedAt = isoFromEpochSeconds(rec.timestamp);
    if (observedAt === null) warnings.push(`${key}: payload carries no observation timestamp (as-of undisclosed)`);
    const symbol = typeof rec.symbol === "string" ? rec.symbol : key;
    const exchange = typeof rec.exchange === "string" ? rec.exchange : null;
    const currency = typeof rec.currency === "string" ? rec.currency : null;
    const change = usablePct(rec.change);
    const pct = usablePct(rec.percent_change);
    rows.push({
      feedId,
      symbol: exchange ? `${symbol}:${exchange}` : symbol,
      period: typeof rec.datetime === "string" ? rec.datetime : (observedAt ?? "unknown"),
      value: price,
      unit: currency ?? "unit",
      currency,
      observedAt,
      source: "twelvedata",
      attribution: attributionFor(feedId),
      attributes: {
        providerSymbol: symbol,
        exchange,
        ...(change !== null ? { change } : {}),
        ...(pct !== null ? { percentChange24h: pct } : {}),
        ...(typeof rec.is_market_open === "boolean" ? { marketOpen: rec.is_market_open } : {}),
        ...(typeof rec.name === "string" ? { name: rec.name } : {}),
      },
    });
  }
  return { rows, warnings };
}

export async function fetchTwelveDataQuotes(
  fetchImpl: typeof fetch,
  opts: {
    apiKey?: string | null;
    symbols?: KeyedSymbol[];
    timeoutMs?: number;
    now?: Date;
  } = {},
): Promise<SourceResult> {
  const feedId = "twelvedata-quotes";
  const fetchedAt = (opts.now ?? new Date()).toISOString();
  const apiKey = (opts.apiKey ?? "").trim();
  if (!apiKey) {
    return {
      status: "NOT_CONFIGURED",
      feedId,
      fetchedAt,
      reason: "TWELVE_DATA_API_KEY not configured — equities/forex/crypto redundancy unavailable",
      rows: [],
    };
  }
  const symbols = opts.symbols ?? [{ symbol: "RELIANCE", exchange: "NSE" }];
  // One request per exchange group: Twelve Data's `exchange` is per request.
  const groups = new Map<string, string[]>();
  for (const s of symbols) {
    const ex = s.exchange ?? "NSE";
    groups.set(ex, [...(groups.get(ex) ?? []), s.symbol]);
  }
  const rows: LicenceSafeObservation[] = [];
  const warnings: string[] = [];
  try {
    for (const [exchange, syms] of groups) {
      const url =
        `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(syms.join(","))}` +
        `&exchange=${encodeURIComponent(exchange)}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetchJson(fetchImpl, url, { cache: "no-store", headers: { Accept: "application/json" } }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      if (!res.ok) {
        warnings.push(`${exchange}: provider HTTP ${res.status}`);
        continue;
      }
      const body = (await res.json()) as unknown;
      const parsed = parseTwelveDataQuote(body);
      rows.push(...parsed.rows);
      warnings.push(...parsed.warnings.map((w) => `${exchange}: ${w}`));
    }
    if (rows.length === 0) {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(warnings[0] ?? "no valid quotes", apiKey), rows: [] };
    }
    return { status: "LIVE", feedId, fetchedAt, rows, warnings: warnings.map((w) => redact(w, apiKey)) };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), rows: [] };
  }
}

// ── Finnhub — market news (and the only news source with a real timestamp) ──
//
// Shape: `[{ category, datetime (epoch s), headline, id, image, related,
// source, summary, url }]`. Errors: `{ error: "..." }` with HTTP 401/429.

export interface KeyedNewsItem {
  id: string;
  headline: string;
  summary: string | null;
  source: string | null;
  url: string | null;
  category: string | null;
  observedAt: string | null;
  related: string[];
}

export function parseFinnhubNews(payload: unknown): { items: KeyedNewsItem[]; warnings: string[] } {
  const warnings: string[] = [];
  if (!Array.isArray(payload)) {
    const err = (payload as { error?: unknown })?.error;
    warnings.push(typeof err === "string" ? `provider error: ${err}` : "provider schema unexpected");
    return { items: [], warnings };
  }
  const items: KeyedNewsItem[] = [];
  for (const raw of payload) {
    const rec = (raw ?? {}) as Record<string, unknown>;
    const headline = typeof rec.headline === "string" ? rec.headline.trim() : "";
    if (!headline) {
      warnings.push("item without a headline dropped");
      continue;
    }
    const id = typeof rec.id === "number" ? String(rec.id) : typeof rec.id === "string" ? rec.id : null;
    const observedAt = isoFromEpochSeconds(rec.datetime);
    if (observedAt === null) warnings.push(`${headline.slice(0, 40)}: no publication time`);
    const related =
      typeof rec.related === "string" && rec.related.trim() !== ""
        ? rec.related.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
    items.push({
      id: id ?? `finnhub:${headline.slice(0, 60)}`,
      headline,
      summary: typeof rec.summary === "string" && rec.summary.trim() !== "" ? rec.summary.trim() : null,
      source: typeof rec.source === "string" ? rec.source : null,
      url: typeof rec.url === "string" ? rec.url : null,
      category: typeof rec.category === "string" ? rec.category : null,
      observedAt,
      related,
    });
  }
  return { items, warnings };
}

export type KeyedNewsResult =
  | { status: "LIVE"; feedId: string; fetchedAt: string; items: KeyedNewsItem[]; warnings: string[] }
  | { status: "UNAVAILABLE"; feedId: string; fetchedAt: string; reason: string; items: [] }
  | { status: "NOT_CONFIGURED"; feedId: string; fetchedAt: string; reason: string; items: [] };

export async function fetchFinnhubNews(
  fetchImpl: typeof fetch,
  opts: { apiKey?: string | null; category?: string; timeoutMs?: number; now?: Date } = {},
): Promise<KeyedNewsResult> {
  const feedId = "finnhub-news";
  const fetchedAt = (opts.now ?? new Date()).toISOString();
  const apiKey = (opts.apiKey ?? "").trim();
  if (!apiKey) {
    return { status: "NOT_CONFIGURED", feedId, fetchedAt, reason: "FINNHUB_API_KEY not configured — market news lane unavailable", items: [] };
  }
  const category = opts.category ?? "general";
  try {
    const url = `https://finnhub.io/api/v1/news?category=${encodeURIComponent(category)}`;
    const res = await fetchJson(
      fetchImpl,
      url,
      { cache: "no-store", headers: { "X-Finnhub-Token": apiKey, Accept: "application/json" } },
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: `provider HTTP ${res.status}`, items: [] };
    const parsed = parseFinnhubNews(await res.json());
    if (parsed.items.length === 0) {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(parsed.warnings[0] ?? "no headlines", apiKey), items: [] };
    }
    return { status: "LIVE", feedId, fetchedAt, items: parsed.items, warnings: parsed.warnings.map((w) => redact(w, apiKey)) };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), items: [] };
  }
}

// ── Alpha Vantage — FX / crypto realtime rate ──────────────────────────
//
// Shape: `{ "Realtime Currency Exchange Rate": { "1. From_Currency Code":
// "USD", "2. From_Currency Name", "3. To_Currency Code": "INR", …,
// "5. Exchange Rate": "83.10", "6. Last Refreshed": "2026-12-27 08:00:00",
// "7. Time Zone": "UTC" } }`.
// Errors arrive as `{ "Error Message": "…" }` or `{ Note: "…" }` (rate limit)
// with HTTP 200 — a 200 is NOT a success here.

export function parseAlphaVantageFxRate(payload: unknown): {
  rows: LicenceSafeObservation[];
  warnings: string[];
} {
  const feedId = "alphavantage-fx";
  const warnings: string[] = [];
  const rec = payload as Record<string, unknown> | null;
  const envelope = rec?.["Realtime Currency Exchange Rate"] as Record<string, unknown> | undefined;
  if (!envelope) {
    const msg = rec?.["Error Message"] ?? rec?.Note ?? rec?.Information;
    warnings.push(typeof msg === "string" ? `provider error: ${msg}` : "provider schema unexpected");
    return { rows: [], warnings };
  }
  const from = typeof envelope["1. From_Currency Code"] === "string" ? (envelope["1. From_Currency Code"] as string) : null;
  const to = typeof envelope["3. To_Currency Code"] === "string" ? (envelope["3. To_Currency Code"] as string) : null;
  const rate = usablePrice(envelope["5. Exchange Rate"]);
  if (!from || !to) {
    warnings.push("payload missing one side of the pair");
    return { rows: [], warnings };
  }
  if (rate === null) {
    warnings.push(`${from}${to}: no usable exchange rate`);
    return { rows: [], warnings };
  }
  // "2026-12-27 08:00:00" is UTC when the payload's time zone says UTC. When
  // the zone is missing, the observation is still dated — we keep the stamp
  // and record the unknown zone rather than guessing a timezone shift.
  const refreshed = typeof envelope["6. Last Refreshed"] === "string" ? (envelope["6. Last Refreshed"] as string) : null;
  const zone = typeof envelope["7. Time Zone"] === "string" ? (envelope["7. Time Zone"] as string) : null;
  const observedAt = refreshed && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(refreshed) && zone === "UTC"
    ? `${refreshed.replace(" ", "T")}.000Z`
    : null;
  if (observedAt === null) {
    warnings.push(`${from}${to}: observation time not convertible to an instant (zone ${zone ?? "unknown"})`);
  }
  return {
    rows: [
      {
        feedId,
        symbol: `${from}${to}`,
        period: observedAt ?? (refreshed ?? "unknown"),
        value: rate,
        unit: `${to}_per_${from}`,
        currency: to,
        observedAt,
        source: "alphavantage",
        attribution: attributionFor(feedId),
        attributes: { base: from, quote: to, kind: "realtime-rate", ...(zone ? { timeZone: zone } : {}) },
      },
    ],
    warnings,
  };
}

export async function fetchAlphaVantageFxRate(
  fetchImpl: typeof fetch,
  opts: { apiKey?: string | null; from?: string; to?: string; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "alphavantage-fx";
  const fetchedAt = (opts.now ?? new Date()).toISOString();
  const apiKey = (opts.apiKey ?? "").trim();
  if (!apiKey) {
    return { status: "NOT_CONFIGURED", feedId, fetchedAt, reason: "ALPHA_VANTAGE_API_KEY not configured — FX realtime lane unavailable", rows: [] };
  }
  const from = (opts.from ?? "USD").toUpperCase();
  const to = (opts.to ?? "INR").toUpperCase();
  try {
    const url =
      `https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE` +
      `&from_currency=${encodeURIComponent(from)}&to_currency=${encodeURIComponent(to)}` +
      `&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchJson(fetchImpl, url, { cache: "no-store", headers: { Accept: "application/json" } }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: `provider HTTP ${res.status}`, rows: [] };
    const parsed = parseAlphaVantageFxRate(await res.json());
    if (parsed.rows.length === 0) {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(parsed.warnings[0] ?? "no rate", apiKey), rows: [] };
    }
    return { status: "LIVE", feedId, fetchedAt, rows: parsed.rows, warnings: parsed.warnings.map((w) => redact(w, apiKey)) };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), rows: [] };
  }
}

// ── Financial Modeling Prep — NSE equity quotes (`.NS` suffix) ─────────
//
// Shape: `[{ symbol: "RELIANCE.NS", price, change, changesPercentage,
// timestamp (epoch s), exchange }]`; errors arrive as `{ "Error Message": … }`
// (HTTP 200) or a bare string message.

export function parseFmpQuotes(payload: unknown): { rows: LicenceSafeObservation[]; warnings: string[] } {
  const feedId = "fmp-quotes";
  const warnings: string[] = [];
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const rec = payload as Record<string, unknown>;
    const msg = rec["Error Message"] ?? rec.message ?? rec.error;
    warnings.push(typeof msg === "string" ? `provider error: ${msg}` : "provider schema unexpected");
    return { rows: [], warnings };
  }
  if (!Array.isArray(payload)) {
    warnings.push("provider schema unexpected");
    return { rows: [], warnings };
  }
  const rows: LicenceSafeObservation[] = [];
  for (const raw of payload) {
    const rec = (raw ?? {}) as Record<string, unknown>;
    const symbol = typeof rec.symbol === "string" ? rec.symbol : null;
    if (!symbol) {
      warnings.push("quote without a symbol dropped");
      continue;
    }
    const price = usablePrice(rec.price);
    if (price === null) {
      warnings.push(`${symbol}: no usable price`);
      continue;
    }
    const observedAt = isoFromEpochSeconds(rec.timestamp);
    if (observedAt === null) warnings.push(`${symbol}: no observation timestamp`);
    const pct = usablePct(rec.changesPercentage);
    rows.push({
      feedId,
      symbol,
      period: observedAt ?? "unknown",
      value: price,
      unit: "quote",
      currency: symbol.endsWith(".NS") ? "INR" : null,
      observedAt,
      source: "fmp",
      attribution: attributionFor(feedId),
      attributes: { ...(pct !== null ? { percentChange24h: pct } : {}) },
    });
  }
  return { rows, warnings };
}

export async function fetchFmpQuotes(
  fetchImpl: typeof fetch,
  opts: { apiKey?: string | null; symbols?: string[]; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "fmp-quotes";
  const fetchedAt = (opts.now ?? new Date()).toISOString();
  const apiKey = (opts.apiKey ?? "").trim();
  if (!apiKey) {
    return { status: "NOT_CONFIGURED", feedId, fetchedAt, reason: "FMP_API_KEY not configured — NSE equity quote redundancy unavailable", rows: [] };
  }
  const symbols = opts.symbols ?? ["RELIANCE.NS"];
  try {
    const url =
      `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(symbols.join(","))}` +
      `?apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchJson(fetchImpl, url, { cache: "no-store", headers: { Accept: "application/json" } }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: `provider HTTP ${res.status}`, rows: [] };
    const parsed = parseFmpQuotes(await res.json());
    if (parsed.rows.length === 0) {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(parsed.warnings[0] ?? "no quotes", apiKey), rows: [] };
    }
    return { status: "LIVE", feedId, fetchedAt, rows: parsed.rows, warnings: parsed.warnings.map((w) => redact(w, apiKey)) };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), rows: [] };
  }
}

// ── CoinGecko Demo (keyed) — crypto prices with a real last-updated stamp ──
//
// Shape: `{ bitcoin: { usd: 49538, usd_24h_change: 0.7, last_updated_at:
// 1798… } }`. The Demo key rides the `x-cg-demo-api-key` HEADER (never a URL
// parameter), so it cannot end up in a log line or a referrer.

export function parseCoingeckoSimplePrice(payload: unknown): {
  rows: LicenceSafeObservation[];
  warnings: string[];
} {
  const feedId = "coingecko-demo-crypto";
  const warnings: string[] = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const msg = (payload as { error?: unknown })?.error ?? (payload as { status?: { error_message?: unknown } })?.status?.error_message;
    warnings.push(typeof msg === "string" ? `provider error: ${msg}` : "provider schema unexpected");
    return { rows: [], warnings };
  }
  const rows: LicenceSafeObservation[] = [];
  for (const [id, raw] of Object.entries(payload as Record<string, unknown>)) {
    const rec = (raw ?? {}) as Record<string, unknown>;
    const price = usablePrice(rec.usd);
    if (price === null) {
      warnings.push(`${id}: no usable usd price`);
      continue;
    }
    const observedAt = isoFromEpochSeconds(rec.last_updated_at);
    if (observedAt === null) warnings.push(`${id}: no last_updated_at stamp`);
    const pct = usablePct(rec.usd_24h_change);
    rows.push({
      feedId,
      symbol: id.toUpperCase(),
      period: observedAt ?? "unknown",
      value: price,
      unit: "USD",
      currency: "USD",
      observedAt,
      source: "coingecko",
      attribution: attributionFor(feedId),
      attributes: { coingeckoId: id, ...(pct !== null ? { percentChange24h: pct } : {}) },
    });
  }
  return { rows, warnings };
}

export async function fetchCoingeckoSimplePrice(
  fetchImpl: typeof fetch,
  opts: { apiKey?: string | null; ids?: string[]; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "coingecko-demo-crypto";
  const fetchedAt = (opts.now ?? new Date()).toISOString();
  // The founder's Demo key may be stored under either name; both are in the
  // configuredEnv census, and an explicit argument always wins.
  const apiKey = (opts.apiKey ?? process.env.COINGECKO_API_KEY ?? process.env.COINGECKO_DEMO_API_KEY ?? "").trim();
  if (!apiKey) {
    return {
      status: "NOT_CONFIGURED",
      feedId,
      fetchedAt,
      reason: "COINGECKO_DEMO_API_KEY / COINGECKO_API_KEY not configured — keyed crypto lane unavailable",
      rows: [],
    };
  }
  const ids = opts.ids ?? ["bitcoin", "ethereum"];
  try {
    const url =
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(","))}` +
      `&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`;
    const res = await fetchJson(
      fetchImpl,
      url,
      { cache: "no-store", headers: { "x-cg-demo-api-key": apiKey, Accept: "application/json" } },
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: `provider HTTP ${res.status}`, rows: [] };
    const parsed = parseCoingeckoSimplePrice(await res.json());
    if (parsed.rows.length === 0) {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(parsed.warnings[0] ?? "no prices", apiKey), rows: [] };
    }
    return { status: "LIVE", feedId, fetchedAt, rows: parsed.rows, warnings: parsed.warnings.map((w) => redact(w, apiKey)) };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), rows: [] };
  }
}

// ── The key census ────────────────────────────────────────────────────
//
// ONE list of (env var → feed → what it makes possible). The status route
// reads it, the docs read it, and the tests pin it: a key that is documented
// but never read (or read but never documented) fails CI.

export interface KeyedProviderCensus {
  envVar: string;
  feedId: string;
  /** What the key makes possible, in the product's own words. */
  enables: string;
  /** True when the key rides a header instead of the query string. */
  headerAuth: boolean;
  docsUrl: string;
}

export const KEYED_PROVIDERS: readonly KeyedProviderCensus[] = [
  {
    envVar: "TWELVE_DATA_API_KEY",
    feedId: "twelvedata-quotes",
    enables: "NSE equity, FX and crypto quotes in one transport — the redundancy that keeps prices moving when the NSE/Yahoo legs fail",
    headerAuth: false,
    docsUrl: "https://twelvedata.com/docs",
  },
  {
    envVar: "FINNHUB_API_KEY",
    feedId: "finnhub-news",
    enables: "market news with a real publication timestamp (the Google RSS lane carries no machine-readable time)",
    headerAuth: true,
    docsUrl: "https://finnhub.io/docs/api",
  },
  {
    envVar: "ALPHA_VANTAGE_API_KEY",
    feedId: "alphavantage-fx",
    enables: "realtime FX pairs (USD/INR and friends) — the keyless ECB lane is a DAILY reference rate",
    headerAuth: false,
    docsUrl: "https://www.alphavantage.co/documentation/",
  },
  {
    envVar: "FMP_API_KEY",
    feedId: "fmp-quotes",
    enables: "NSE equity quotes via the .NS convention, plus the fundamentals route that replaces the unofficial Screener.in scrape (Lane C)",
    headerAuth: false,
    docsUrl: "https://site.financialmodelingprep.com/developer/docs",
  },
  {
    // The register's row names the Demo key; either env name is accepted by
    // the fetcher, but the census reports the one the register gates on.
    envVar: "COINGECKO_DEMO_API_KEY",
    feedId: "coingecko-demo-crypto",
    enables: "crypto prices with a real last_updated_at stamp on the Demo plan (attribution + rate limits)",
    headerAuth: true,
    docsUrl: "https://docs.coingecko.com/reference/authentication",
  },
  {
    envVar: "CMC_API_KEY",
    feedId: "cmc-crypto",
    enables: "CoinMarketCap crypto quotes under the Basic plan's commercial-use terms (already wired in the keyless-first lane)",
    headerAuth: true,
    docsUrl: "https://coinmarketcap.com/api/documentation/v1/",
  },
] as const;

/**
 * Which keys are present in the environment right now (names only).
 *
 * Presence is decided by lib/ingest/configuredEnv — ONE rule for the whole
 * app (non-empty AND not a template placeholder). Two independent notions of
 * "configured" is how a key ends up reported as present while the fetcher
 * refuses it.
 */
export function configuredKeyVars(env: Record<string, string | undefined> = process.env): string[] {
  const present = new Set(configuredEnvNames(env));
  return KEYED_PROVIDERS.map((p) => p.envVar).filter((k) => present.has(k));
}

// ── Gap filling: the ONLY way a keyed feed touches a rendered price ────
//
// A keyed provider never displaces an observation the product already has.
// It fills a HOLE: when a symbol has no usable price from the licensed
// transport or the shared cache, a keyed row may supply one, and the row's own
// source id and observation time travel with it. That is the difference
// between redundancy and a silent authority change, and it is enforced in
// code (see applyKeyedGapFills) rather than by convention.

/**
 * Map provider rows onto the registry symbols the caller asked for.
 *
 * Providers name the same instrument differently — Twelve Data returns
 * `RELIANCE:NSE`, FMP returns `RELIANCE.NS`, CoinGecko returns `bitcoin`.
 * All three collapse to the registry key (`RELIANCE`, `BTC`) here, and only
 * for symbols the caller actually asked for: an unrelated row cannot leak into
 * an answer.
 */
export function keyedQuoteFills(
  rows: readonly LicenceSafeObservation[],
  requested: readonly string[],
): Record<string, { value: number; asOf: string | null; source: string }> {
  const wanted = new Set(requested.map((s) => s.trim().toUpperCase()));
  const fills: Record<string, { value: number; asOf: string | null; source: string }> = {};
  // Newest first, so a later (older) row cannot overwrite a fresher fill.
  const ordered = [...rows].sort((a, b) => {
    const ta = a.observedAt === null ? -Infinity : Date.parse(a.observedAt);
    const tb = b.observedAt === null ? -Infinity : Date.parse(b.observedAt);
    return (Number.isFinite(tb) ? tb : -Infinity) - (Number.isFinite(ta) ? ta : -Infinity);
  });
  for (const row of ordered) {
    const key = registryKeyFromProviderSymbol(row.symbol);
    if (!key || !wanted.has(key)) continue;
    if (typeof row.value !== "number" || !Number.isFinite(row.value) || row.value <= 0) continue;
    if (fills[key]) continue; // newest-first: first wins
    fills[key] = { value: row.value, asOf: row.observedAt, source: row.source };
  }
  return fills;
}

/**
 * `RELIANCE:NSE` / `RELIANCE.NS` / `bitcoin` → registry key, or null.
 * Pure and conservative: it strips a known exchange suffix and upper-cases;
 * it never guesses a mapping between two different tickers.
 */
export function registryKeyFromProviderSymbol(symbol: string): string | null {
  const raw = symbol.trim();
  if (!raw) return null;
  const cut = raw.split(/[:.]/)[0]?.trim() ?? "";
  if (!cut) return null;
  return cut.toUpperCase();
}

/**
 * Apply gap fills to a price map WITHOUT ever overwriting an existing value.
 *
 * @param prices current map (mutated copy returned)
 * @param fills  output of keyedQuoteFills
 * @returns the new map and the symbols that were actually filled
 */
export function applyKeyedGapFills<T extends { price?: number | null }>(
  prices: Record<string, T>,
  fills: Record<string, { value: number; asOf: string | null; source: string }>,
): { prices: Record<string, T>; filled: string[] } {
  const next: Record<string, T> = { ...prices };
  const filled: string[] = [];
  for (const [symbol, fill] of Object.entries(fills)) {
    const current = next[symbol];
    const existing = current && typeof current.price === "number" && Number.isFinite(current.price) && current.price > 0;
    if (existing) continue; // redundancy never outranks what we already have
    next[symbol] = {
      ...(current ?? ({} as T)),
      price: fill.value,
      source: fill.source,
      observedAt: fill.asOf,
      lastUpdated: fill.asOf,
    } as T;
    filled.push(symbol);
  }
  return { prices: next, filled };
}
