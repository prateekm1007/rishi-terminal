/**
 * lib/ingest/licenceSafeSources — keyless-first fetchers for the
 * licence-safe lane (c3aa9bc6). Every fetcher:
 *   - preserves the UPSTREAM observation time (C35) and never substitutes
 *     fetch time for it;
 *   - fails closed to UNAVAILABLE / NOT_CONFIGURED with zero rows on
 *     HTTP errors, schema drift, or a missing key (C2/C18);
 *   - never invents bid/ask/spread or any field the payload did not carry;
 *   - takes attribution from lib/licensing.ts FEED_LICENCE_REGISTER.
 * The network is injectable (`fetchImpl`) so the contract is testable
 * with zero live calls. Live shapes were probed 2026-12-25 (Frankfurter,
 * FRED fredgraph.csv, World Bank v2, GLEIF v1); CMC follows its
 * documented v2 quotes shape and is only ever called with a founder key.
 */

import { feedLicenceRow } from "@/lib/licensing";
import { CRYPTO_SYMBOLS } from "@/lib/registry/cryptoSymbols"; // PR-1 single served-set source

export interface LicenceSafeObservation {
  feedId: string;
  symbol: string;
  period: string;
  /** null only for identity rows (GLEIF) — never coerced to 0 (C4). */
  value: number | null;
  unit: string;
  currency: string | null;
  /** Upstream observation instant (date-normalised where upstream is date-only). */
  observedAt: string | null;
  source: string;
  attribution: string;
  attributes: Record<string, unknown>;
}

export interface EcbReconciliation {
  verdict: "MATCH" | "DIVERGENT" | "UNAVAILABLE";
  compared: string[];
  maxDivergencePct: number | null;
  reason?: string;
}

export type SourceResult =
  | {
      status: "LIVE";
      feedId: string;
      fetchedAt: string;
      rows: LicenceSafeObservation[];
      warnings: string[];
      reconciliation?: EcbReconciliation;
    }
  | { status: "UNAVAILABLE"; feedId: string; fetchedAt: string; reason: string; rows: [] }
  | { status: "NOT_CONFIGURED"; feedId: string; fetchedAt: string; reason: string; rows: [] };

export type EcbDirectResult =
  | { status: "LIVE"; date: string; ratesPerEur: Record<string, number>; fetchedAt: string }
  | { status: "UNAVAILABLE"; date: null; ratesPerEur: Record<string, never>; fetchedAt: string; reason: string };

const DEFAULT_TIMEOUT_MS = 10_000;

function attributionFor(feedId: string): string {
  return feedLicenceRow(feedId)?.attribution ?? feedId;
}

function stamp(now?: Date): string {
  return (now ?? new Date()).toISOString();
}

async function fetchText(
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

function errReason(e: unknown): string {
  return e instanceof Error ? e.message : "fetch failed";
}

/** Defensive: a provider error string must never carry our key back out. */
function redact(text: string, secret?: string): string {
  return secret ? text.split(secret).join("[redacted]") : text;
}

// ── Frankfurter / ECB reference FX ────────────────────────────────────

export interface FrankfurterOptions {
  symbols?: string[];
  timeoutMs?: number;
  now?: Date;
}

async function fetchFrankfurter(
  fetchImpl: typeof fetch,
  opts: FrankfurterOptions,
): Promise<SourceResult> {
  const feedId = "frankfurter-ecb-fx";
  const fetchedAt = stamp(opts.now);
  const symbols = opts.symbols ?? ["INR", "EUR", "GBP", "JPY"];
  const url = `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${symbols.join(",")}`;
  try {
    const res = await fetchText(fetchImpl, url, { cache: "no-store" }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: `provider HTTP ${res.status}`, rows: [] };
    const body = (await res.json()) as { base?: unknown; date?: unknown; rates?: unknown };
    if (!body || typeof body !== "object" || typeof body.date !== "string" || !body.rates || typeof body.rates !== "object") {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: "provider schema unexpected", rows: [] };
    }
    const rows: LicenceSafeObservation[] = [];
    for (const [ccy, raw] of Object.entries(body.rates as Record<string, unknown>)) {
      const value = typeof raw === "number" ? raw : NaN;
      if (!Number.isFinite(value) || value <= 0) continue; // a non-positive FX rate is drift, not data
      rows.push({
        feedId,
        symbol: `USD${ccy}`,
        period: body.date,
        value,
        unit: `${ccy}_per_USD`,
        currency: ccy,
        observedAt: `${body.date}T00:00:00.000Z`,
        source: "frankfurter",
        attribution: attributionFor(feedId),
        attributes: { base: typeof body.base === "string" ? body.base : "USD", kind: "reference-daily" },
      });
    }
    if (rows.length === 0) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: "no valid rates in payload", rows: [] };
    return { status: "LIVE", feedId, fetchedAt, rows, warnings: [] };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: errReason(e), rows: [] };
  }
}

/** Pure: ECB eurofxref-daily.xml — per-EUR rates + the Cube publication date. */
export function parseEcbEurofxrefXml(xml: string): { date: string | null; ratesPerEur: Record<string, number> } {
  const time = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml);
  const rates: Record<string, number> = {};
  const re1 = /currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9]+(?:\.[0-9]+)?)['"]/g;
  const re2 = /rate=['"]([0-9]+(?:\.[0-9]+)?)['"]\s+currency=['"]([A-Z]{3})['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re1.exec(xml)) !== null) rates[m[1]] = Number(m[2]);
  while ((m = re2.exec(xml)) !== null) rates[m[2]] = Number(m[1]);
  for (const k of Object.keys(rates)) if (!Number.isFinite(rates[k]) || rates[k] <= 0) delete rates[k];
  return { date: time ? time[1] : null, ratesPerEur: rates };
}

export async function fetchEcbDirectReference(
  fetchImpl: typeof fetch = fetch,
  opts: { timeoutMs?: number; now?: Date } = {},
): Promise<EcbDirectResult> {
  const fetchedAt = stamp(opts.now);
  try {
    const res = await fetchText(fetchImpl, "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", { cache: "no-store" }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    if (!res.ok) return { status: "UNAVAILABLE", date: null, ratesPerEur: {}, fetchedAt, reason: `provider HTTP ${res.status}` };
    const { date, ratesPerEur } = parseEcbEurofxrefXml(await res.text());
    if (!date || Object.keys(ratesPerEur).length === 0) {
      return { status: "UNAVAILABLE", date: null, ratesPerEur: {}, fetchedAt, reason: "provider schema unexpected" };
    }
    return { status: "LIVE", date, ratesPerEur, fetchedAt };
  } catch (e) {
    return { status: "UNAVAILABLE", date: null, ratesPerEur: {}, fetchedAt, reason: errReason(e) };
  }
}

/**
 * Independent reconciliation (PRR-2.5): Frankfurter's USD-based rates are
 * converted to per-EUR crosses and compared with the ECB's own direct
 * XML. Same publisher, two independent transports — a transport/mirror
 * drift surfaces as DIVERGENT instead of silently serving wrong rates.
 */
export function reconcileEcbRates(
  frankfurterRows: readonly LicenceSafeObservation[],
  direct: EcbDirectResult,
): EcbReconciliation {
  const unavailable = (reason: string): EcbReconciliation => ({ verdict: "UNAVAILABLE", compared: [], maxDivergencePct: null, reason });
  if (direct.status !== "LIVE") return unavailable(`direct ECB unavailable: ${direct.reason}`);
  const bySymbol = new Map(frankfurterRows.map((r) => [r.symbol, r.value]));
  const usdEur = bySymbol.get("USDEUR");
  if (usdEur == null || usdEur <= 0) return unavailable("Frankfurter payload lacks USDEUR cross");
  const frankDate = frankfurterRows[0]?.period;
  if (frankDate !== direct.date) return unavailable(`date mismatch: frankfurter ${frankDate ?? "none"} vs direct ${direct.date}`);
  const compared: string[] = [];
  let maxDivergencePct = 0;
  for (const ccy of ["INR", "GBP", "JPY"]) {
    const perUsd = bySymbol.get(`USD${ccy}`);
    const perEurDirect = direct.ratesPerEur[ccy];
    if (perUsd == null || perEurDirect == null) continue;
    const impliedPerEur = perUsd / usdEur;
    const divergence = (Math.abs(impliedPerEur - perEurDirect) / perEurDirect) * 100;
    compared.push(ccy);
    if (divergence > maxDivergencePct) maxDivergencePct = divergence;
  }
  if (compared.length === 0) return unavailable("no overlapping currency pairs");
  return {
    verdict: maxDivergencePct <= 0.5 ? "MATCH" : "DIVERGENT",
    compared,
    maxDivergencePct,
  };
}

export async function fetchFrankfurterWithReconciliation(
  fetchImpl: typeof fetch = fetch,
  opts: FrankfurterOptions = {},
): Promise<SourceResult> {
  const base = await fetchFrankfurter(fetchImpl, opts);
  if (base.status !== "LIVE") return base;
  const direct = await fetchEcbDirectReference(fetchImpl, { timeoutMs: opts.timeoutMs, now: opts.now });
  const reconciliation = reconcileEcbRates(base.rows, direct);
  const warnings = [...base.warnings];
  if (reconciliation.verdict === "DIVERGENT") {
    warnings.push(`ECB reconciliation DIVERGENT (max ${reconciliation.maxDivergencePct?.toFixed(3)}%) — rows still stored with this warning attached`);
  }
  return { ...base, reconciliation, warnings };
}

// ── FRED yields (keyless fredgraph.csv) ───────────────────────────────

/** Pure: fredgraph CSV text -> valid (date, value) points. "."/empty = missing.
 *  The header must name the requested series — a series swap is drift, not data. */
export function parseFredCsv(text: string, seriesId: string): { date: string; value: number }[] {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  if (!header.includes(seriesId)) return [];
  const out: { date: string; value: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d{4}-\d{2}-\d{2}),([^,]*)$/.exec(line.trim());
    if (!m) continue;
    const raw = m[2].trim();
    if (raw === "" || raw === ".") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) out.push({ date: m[1], value });
  }
  return out;
}

export async function fetchFredYields(
  fetchImpl: typeof fetch = fetch,
  opts: { series?: string[]; timeoutMs?: number; now?: Date; pointsPerSeries?: number } = {},
): Promise<SourceResult> {
  const feedId = "fred-csv-yields";
  const now = opts.now ?? new Date();
  const fetchedAt = now.toISOString();
  // PR-2: + FEDFUNDS / CPIAUCSL / India 10Y (monthly, FRED INDIRLTLT01STM).
  const seriesIds = opts.series ?? ["DGS1", "DGS2", "DGS5", "DGS10", "DGS30", "FEDFUNDS", "CPIAUCSL", "INDIRLTLT01STM"];
  const keep = opts.pointsPerSeries ?? 5;
  // cbef6a61 (live audit 2026-12-28): monthly series observe on the 1st, so
  // an 11-day window is EMPTY from the 12th of each month — the lane ran
  // green while serving zero policy-rate points (fedFundsPct/india10yPct
  // null on /api/macro/live). Monthly series now carry a 95-day window
  // (>= 3 observations); daily series keep the tight 11-day window.
  const MONTHLY_FRED_SERIES = new Set(["FEDFUNDS", "CPIAUCSL", "INDIRLTLT01STM"]);
  const cosdFor = (series: string) =>
    new Date(now.getTime() - (MONTHLY_FRED_SERIES.has(series) ? 95 : 11) * 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
  const rows: LicenceSafeObservation[] = [];
  const warnings: string[] = [];
  await Promise.all(
    seriesIds.map(async (series) => {
      try {
        const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${series}&cosd=${cosdFor(series)}`;
        const res = await fetchText(fetchImpl, url, { cache: "no-store" }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
        if (!res.ok) { warnings.push(`${series}: HTTP ${res.status}`); return; }
        const points = parseFredCsv(await res.text(), series).slice(-keep);
        if (points.length === 0) { warnings.push(`${series}: no valid points`); return; }
        for (const p of points) {
          rows.push({
            feedId,
            symbol: series,
            period: p.date,
            value: p.value,
            unit: "percent_per_annum",
            currency: "USD",
            observedAt: `${p.date}T00:00:00.000Z`,
            source: "fred-csv",
            attribution: attributionFor(feedId),
            attributes: { kind: "us-treasury-yield" },
          });
        }
      } catch (e) {
        warnings.push(`${series}: ${errReason(e)}`);
      }
    }),
  );
  rows.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.period.localeCompare(b.period));
  if (rows.length === 0) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: warnings[0] ?? "no FRED points", rows: [] };
  }
  return { status: "LIVE", feedId, fetchedAt, rows, warnings };
}

// ── World Bank macro (keyless) ────────────────────────────────────────

export async function fetchWorldBankMacro(
  fetchImpl: typeof fetch = fetch,
  opts: { country?: string; indicators?: string[]; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "world-bank-macro";
  const fetchedAt = stamp(opts.now);
  const country = opts.country ?? "IN";
  const indicators = opts.indicators ?? [
    "NY.GDP.MKTP.KD.ZG",
    "FP.CPI.TOTL.ZG",
    "SL.UEM.TOTL.ZG.NE",
    "FR.INR.RSIN",
    // PR-2: Economy Plus live cards (reserves USD, CAD % GDP).
    "FI.RES.TOTL.CD",
    "BN.CAB.XOKA.GD.ZS",
  ];
  const rows: LicenceSafeObservation[] = [];
  const warnings: string[] = [];
  for (const indicator of indicators) {
    try {
      const url = `https://api.worldbank.org/v2/country/${country}/indicator/${indicator}?format=json&per_page=3`;
      const res = await fetchText(fetchImpl, url, { cache: "no-store" }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      if (!res.ok) { warnings.push(`${indicator}: HTTP ${res.status}`); continue; }
      const body = (await res.json()) as unknown;
      const list = Array.isArray(body) ? body[1] : undefined;
      if (!Array.isArray(list)) { warnings.push(`${indicator}: error envelope or schema drift`); continue; }
      for (const entry of list as Record<string, unknown>[]) {
        const value = entry?.value;
        const date = entry?.date;
        if (typeof value !== "number" || !Number.isFinite(value) || typeof date !== "string") continue;
        const ind = (entry.indicator ?? {}) as Record<string, unknown>;
        rows.push({
          feedId,
          symbol: `${country}.${indicator}`,
          period: date,
          value,
          unit: "index",
          currency: null,
          // Annual period-end normalisation (documented): the API carries a year, not an instant.
          observedAt: /^\d{4}$/.test(date) ? `${date}-12-31T00:00:00.000Z` : `${date}T00:00:00.000Z`,
          source: "world-bank",
          attribution: attributionFor(feedId),
          attributes: {
            indicatorName: typeof ind.value === "string" ? ind.value : indicator,
            countryiso3code: typeof entry.countryiso3code === "string" ? entry.countryiso3code : country,
          },
        });
      }
    } catch (e) {
      warnings.push(`${indicator}: ${errReason(e)}`);
    }
  }
  if (rows.length === 0) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: warnings[0] ?? "no World Bank values", rows: [] };
  }
  return { status: "LIVE", feedId, fetchedAt, rows, warnings };
}

// ── CoinMarketCap crypto (key-gated) ──────────────────────────────────

export async function fetchCmcCryptoQuotes(
  fetchImpl: typeof fetch,
  opts: { apiKey?: string | null; symbols?: string[]; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "cmc-crypto";
  const fetchedAt = stamp(opts.now);
  const apiKey = opts.apiKey?.trim() ?? "";
  if (!apiKey) {
    return { status: "NOT_CONFIGURED", feedId, fetchedAt, reason: "CMC_API_KEY not configured (founder-issued free Basic key required)", rows: [] };
  }
  // PR-1: default = the full served crypto set (15 symbols — every
  // symbol /api/prices serves). Weekday schedule ≈ 330 credits/mo,
  // far inside CMC Basic (10,000/mo). No key → NOT_CONFIGURED above.
  const symbols = opts.symbols ?? [...CRYPTO_SYMBOLS];
  const url = `https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?symbol=${symbols.join(",")}&convert=USD`;
  try {
    const res = await fetchText(
      fetchImpl,
      url,
      { cache: "no-store", headers: { "X-CMC_PRO_API_KEY": apiKey, Accept: "application/json" } },
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    if (!res.ok) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(`provider HTTP ${res.status}`, apiKey), rows: [] };
    const body = (await res.json()) as { data?: Record<string, unknown> };
    const data = body?.data;
    if (!data || typeof data !== "object") {
      return { status: "UNAVAILABLE", feedId, fetchedAt, reason: "provider schema unexpected", rows: [] };
    }
    const rows: LicenceSafeObservation[] = [];
    const warnings: string[] = [];
    for (const symbol of symbols) {
      const list = data[symbol];
      const first = Array.isArray(list) ? (list[0] as Record<string, unknown> | undefined) : undefined;
      const quote = ((first?.quote as Record<string, unknown> | undefined)?.USD ?? {}) as Record<string, unknown>;
      const price = quote?.price;
      const updated = quote?.last_updated;
      if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || typeof updated !== "string") {
        warnings.push(`${symbol}: missing/invalid quote`);
        continue;
      }
      const pct = quote?.percent_change_24h;
      rows.push({
        feedId,
        symbol,
        period: updated,
        value: price,
        unit: "USD",
        currency: "USD",
        observedAt: updated,
        source: "coinmarketcap",
        attribution: attributionFor(feedId),
        attributes: {
          name: typeof first?.name === "string" ? first.name : symbol,
          ...(typeof pct === "number" && Number.isFinite(pct) ? { percentChange24h: pct } : {}),
        },
      });
    }
    if (rows.length === 0) return { status: "UNAVAILABLE", feedId, fetchedAt, reason: warnings[0] ?? "no valid CMC quotes", rows: [] };
    return { status: "LIVE", feedId, fetchedAt, rows, warnings };
  } catch (e) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: redact(errReason(e), apiKey), rows: [] };
  }
}

// ── GLEIF LEI identity ────────────────────────────────────────────────

const LEI_RE = /^[A-Z0-9]{18}[0-9]{2}$/;

/** Pure: GLEIF lei-records payload -> identity rows (candidates as returned). */
export function parseGleifPayload(payload: unknown, query: string): LicenceSafeObservation[] {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const rows: LicenceSafeObservation[] = [];
  for (const rec of data as Record<string, unknown>[]) {
    const attrs = (rec?.attributes ?? {}) as Record<string, unknown>;
    const lei = typeof attrs.lei === "string" ? attrs.lei : "";
    if (!LEI_RE.test(lei)) continue;
    const entity = (attrs.entity ?? {}) as Record<string, unknown>;
    const legalRaw = entity.legalName;
    const legalName =
      typeof legalRaw === "string" ? legalRaw : typeof (legalRaw as Record<string, unknown> | undefined)?.name === "string" ? ((legalRaw as Record<string, unknown>).name as string) : lei;
    const registration = (attrs.registration ?? {}) as Record<string, unknown>;
    const lastUpdate = typeof registration.lastUpdateDate === "string" ? registration.lastUpdateDate : null;
    rows.push({
      feedId: "gleif-lei",
      symbol: lei,
      period: lastUpdate ? lastUpdate.slice(0, 10) : "unknown",
      value: null,
      unit: "lei",
      currency: null,
      observedAt: lastUpdate,
      source: "gleif",
      attribution: attributionFor("gleif-lei"),
      attributes: {
        legalName,
        query,
        entityStatus: typeof entity.status === "string" ? entity.status : null,
        registrationStatus: typeof registration.status === "string" ? registration.status : null,
      },
    });
  }
  return rows;
}

export async function fetchGleifLeis(
  fetchImpl: typeof fetch = fetch,
  opts: { names?: string[]; timeoutMs?: number; now?: Date } = {},
): Promise<SourceResult> {
  const feedId = "gleif-lei";
  const fetchedAt = stamp(opts.now);
  const names = opts.names ?? [];
  if (names.length === 0) {
    return { status: "NOT_CONFIGURED", feedId, fetchedAt, reason: "no legal names supplied for GLEIF lookup", rows: [] };
  }
  const rows: LicenceSafeObservation[] = [];
  const warnings: string[] = [];
  for (const name of names) {
    try {
      const url = `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(name)}&page%5Bsize%5D=5`;
      const res = await fetchText(fetchImpl, url, { cache: "no-store" }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      if (!res.ok) { warnings.push(`${name}: HTTP ${res.status}`); continue; }
      const parsed = parseGleifPayload(await res.json(), name);
      if (parsed.length === 0) warnings.push(`${name}: no GLEIF match`);
      rows.push(...parsed);
    } catch (e) {
      warnings.push(`${name}: ${errReason(e)}`);
    }
  }
  if (rows.length === 0) {
    return { status: "UNAVAILABLE", feedId, fetchedAt, reason: warnings[0] ?? "no GLEIF matches", rows: [] };
  }
  return { status: "LIVE", feedId, fetchedAt, rows, warnings };
}
