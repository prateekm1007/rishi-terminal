// lib/registry/equityIdentity.ts — canonical equity instrument identity
// (v8.8 Phase 1: full-universe equity implementation).
//
// The v8.8 Master Specification and the v8.8.4 Builder Handoff require the
// equity renderer to be keyed by a stable `instrument_id`, never by ticker
// alone. NSE and BSE listings of the SAME company are DISTINCT instruments
// (exchange-scoped): a bare symbol is ambiguous when more than one exchange
// lists it, and resolution must fail closed instead of guessing.
//
// This module is PURE and client-safe: it owns the identity vocabulary,
// ISIN validation, the canonical-registry builder and the resolver. The
// production identity TABLE is generated from the authoritative NSE
// EQUITY_L snapshot (scripts/generateEquityIdentity.ts) and loaded by
// equityIdentityTable.ts. Tests inject arbitrary registries — the same
// injection seam the v8.8.4 Playwright regression uses — to prove the
// NSE/BSE distinction and ambiguity handling.
//
// Constitution: C34 (dimensional/instrument identity), C1 (no fabricated
// identity), C2 (fail closed on ambiguous input).

export type ExchangeCode = "NSE" | "BSE";

/** How strongly an app symbol is bound to an authoritative exchange row. */
export type IdentityStatus =
  | "OFFICIAL" // exact or punctuation-normalized symbol match in the official listing
  | "ALIAS_RESOLVED" // matched through a reviewed rename/alias
  | "NAME_RESOLVED" // matched by the reviewed name-agreement rule
  | "UNRESOLVED"; // no authoritative row bound — ISIN/exchange identity unknown

/** One canonical equity instrument identity (input to the registry builder). */
export interface EquityIdentityInput {
  /** The product/app symbol (the STOCKS key and the URL segment). */
  symbol: string;
  /** The authoritative exchange trading symbol, when bound. */
  exchangeSymbol?: string | null;
  exchange: string;
  isin?: string | null;
  companyName?: string | null;
  status: IdentityStatus;
  /** Provenance token, e.g. `nse:equity_l:2026-10-01` or `seed:placeholder`. */
  source: string;
  listedOn?: string | null;
  limitations?: string[];
}

/** A built identity: the stable instrument id is always present. */
export interface EquityIdentity extends EquityIdentityInput {
  instrumentId: string;
  isin: string | null;
  exchangeSymbol: string | null;
  companyName: string | null;
  listedOn: string | null;
  limitations: string[];
}

export interface RejectedIdentity {
  /** The conflicting instrument id, or the exchange:symbol key. */
  key: string;
  reason: string;
  rows: number;
}

export interface CanonicalRegistry {
  identities: EquityIdentity[];
  byInstrumentId: Map<string, EquityIdentity>;
  /** `${exchange}:${symbol}` for both the app symbol and exchange symbol. */
  byExchangeSymbol: Map<string, EquityIdentity>;
  /** Every identity carrying a bare symbol (app or exchange symbol). */
  byBareSymbol: Map<string, EquityIdentity[]>;
  /** Rows refused from the selectable set because identity was ambiguous. */
  rejected: RejectedIdentity[];
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/**
 * Validate an ISIN's ISO 7812 check digit (the same scheme India uses:
 * country prefix `IN`, nine alphanumeric characters and one digit).
 * Pure; returns false for null/garbage instead of throwing.
 */
export function isinChecksumValid(isin: unknown): isin is string {
  if (typeof isin !== "string" || !ISIN_RE.test(isin)) return false;
  const expanded = isin
    .split("")
    .map((ch) => (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch))
    .join("");
  let sum = 0;
  let doubleDigit = false;
  for (let i = expanded.length - 1; i >= 0; i -= 1) {
    let d = Number(expanded[i]);
    if (!Number.isFinite(d)) return false;
    if (doubleDigit) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

/**
 * Stable primary key. When an ISIN is known the id is
 * `EXCHANGE:SYMBOL:ISIN` (the v8.8.4 contract shape, e.g.
 * `NSE:LUPIN:INE326A01037`); without one it stays exchange-scoped
 * (`EXCHANGE:SYMBOL`) and the record is labelled UNRESOLVED — the missing
 * ISIN is never invented.
 */
export function buildInstrumentId(exchange: string, symbol: string, isin: string | null | undefined): string {
  const ex = (exchange || "UNKNOWN").toUpperCase();
  return isin ? `${ex}:${symbol}:${isin}` : `${ex}:${symbol}`;
}

/** Symbol normalization shared with the ticker registry (punctuation/&). */
export function normalizeIdentitySymbol(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/&/g, "AND")
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Build the canonical registry.
 *
 * - Identical duplicate rows are de-duplicated.
 * - Two rows claiming the SAME instrument id with different payloads are
 *   rejected wholesale (the v8.8.4 duplicate-identity regression) and
 *   excluded from the selectable set.
 * - Two rows for the same `exchange:symbol` with different ISINs are an
 *   ambiguous symbol and are rejected.
 * - NSE and BSE rows for one company keep distinct instrument ids.
 */
export function buildCanonicalRegistry(inputs: readonly EquityIdentityInput[]): CanonicalRegistry {
  const rejected: RejectedIdentity[] = [];
  const byInstrumentId = new Map<string, EquityIdentity>();
  const idConflicts = new Map<string, EquityIdentityInput[]>();
  const symbolConflicts = new Map<string, EquityIdentityInput[]>();
  const exchangeSymbolConflicts = new Map<string, EquityIdentityInput[]>();

  const built: EquityIdentity[] = [];
  for (const input of inputs) {
    const instrumentId = buildInstrumentId(input.exchange, input.symbol, input.isin ?? null);
    const identity: EquityIdentity = {
      ...input,
      instrumentId,
      isin: input.isin ?? null,
      exchangeSymbol: input.exchangeSymbol ?? null,
      companyName: input.companyName ?? null,
      listedOn: input.listedOn ?? null,
      limitations: [...(input.limitations ?? [])],
    };
    built.push(identity);

    const idGroup = idConflicts.get(instrumentId) ?? [];
    idGroup.push(input);
    idConflicts.set(instrumentId, idGroup);

    const symbolKey = `${input.exchange.toUpperCase()}:${input.symbol.toUpperCase()}`;
    const symGroup = symbolConflicts.get(symbolKey) ?? [];
    symGroup.push(input);
    symbolConflicts.set(symbolKey, symGroup);

    if (input.exchangeSymbol) {
      const exSymKey = `${input.exchange.toUpperCase()}:${input.exchangeSymbol.toUpperCase()}`;
      const exGroup = exchangeSymbolConflicts.get(exSymKey) ?? [];
      exGroup.push(input);
      exchangeSymbolConflicts.set(exSymKey, exGroup);
    }
  }

  const rejectedIds = new Set<string>();
  for (const [id, group] of idConflicts) {
    const distinctPayloads = new Set(group.map((g) => `${g.isin ?? ""}|${g.companyName ?? ""}|${g.exchangeSymbol ?? ""}`));
    if (distinctPayloads.size > 1) {
      rejectedIds.add(id);
      rejected.push({ key: id, reason: "duplicate instrument_id with conflicting identity payloads", rows: group.length });
    }
  }
  for (const [symbolKey, group] of symbolConflicts) {
    const isins = new Set(group.map((g) => g.isin ?? ""));
    if (isins.size > 1) {
      const id = `symbol:${symbolKey}`;
      rejectedIds.add(id);
      rejected.push({ key: id, reason: "same exchange:symbol bound to different ISINs", rows: group.length });
    }
  }
  for (const [exSymKey, group] of exchangeSymbolConflicts) {
    const isins = new Set(group.map((g) => g.isin ?? ""));
    if (isins.size > 1) {
      const id = `exsym:${exSymKey}`;
      rejectedIds.add(id);
      rejected.push({ key: id, reason: "same exchange:exchangeSymbol bound to different ISINs", rows: group.length });
    }
  }

  const surviving = built.filter(
    (i) =>
      !rejectedIds.has(i.instrumentId) &&
      !rejectedIds.has(`symbol:${i.exchange.toUpperCase()}:${i.symbol.toUpperCase()}`) &&
      !rejectedIds.has(`exsym:${i.exchange.toUpperCase()}:${(i.exchangeSymbol ?? i.symbol).toUpperCase()}`),
  );
  // Identical duplicate rows collapse to one identity per instrument id.
  const identities = [...new Map(surviving.map((i) => [i.instrumentId, i])).values()];

  const byExchangeSymbol = new Map<string, EquityIdentity>();
  const byBareSymbol = new Map<string, EquityIdentity[]>();
  for (const identity of identities) {
    const keys = [identity.symbol, identity.exchangeSymbol].filter((k): k is string => !!k);
    for (const key of keys) {
      byExchangeSymbol.set(`${identity.exchange.toUpperCase()}:${key.toUpperCase()}`, identity);
      const bare = key.toUpperCase();
      const list = byBareSymbol.get(bare) ?? [];
      if (!list.some((x) => x.instrumentId === identity.instrumentId)) list.push(identity);
      byBareSymbol.set(bare, list);
      const norm = normalizeIdentitySymbol(key);
      if (norm !== bare) {
        const normList = byBareSymbol.get(norm) ?? [];
        if (!normList.some((x) => x.instrumentId === identity.instrumentId)) normList.push(identity);
        byBareSymbol.set(norm, normList);
      }
    }
    byInstrumentId.set(identity.instrumentId, identity);
  }

  return { identities, byInstrumentId, byExchangeSymbol, byBareSymbol, rejected };
}

export type ResolveIdentityResult =
  | { status: "ok"; identity: EquityIdentity }
  | { status: "ambiguous"; symbol: string; candidates: EquityIdentity[] }
  | { status: "not_found"; symbol: string };

/**
 * Resolve a symbol to exactly one instrument.
 *
 * - With an explicit exchange, resolution is exchange-scoped and never
 *   falls through to another exchange.
 * - Without an exchange, a bare symbol matching exactly one instrument
 *   resolves; matching two or more (e.g. the same ticker on NSE and BSE)
 *   returns `ambiguous` with the candidates — callers must ask for the
 *   exchange, never guess.
 */
export function resolveIdentity(
  registry: CanonicalRegistry,
  query: { symbol: string; exchange?: string | null },
): ResolveIdentityResult {
  const symbol = (query.symbol ?? "").trim().toUpperCase();
  if (!symbol) return { status: "not_found", symbol: query.symbol ?? "" };

  if (query.exchange) {
    const exchange = query.exchange.toUpperCase();
    const exact =
      registry.byExchangeSymbol.get(`${exchange}:${symbol}`) ??
      registry.byExchangeSymbol.get(`${exchange}:${normalizeIdentitySymbol(symbol)}`);
    if (exact) return { status: "ok", identity: exact };
    // Exchange was explicit: do not silently answer with another venue.
    return { status: "not_found", symbol };
  }

  const candidates =
    registry.byBareSymbol.get(symbol) ??
    registry.byBareSymbol.get(normalizeIdentitySymbol(symbol)) ??
    [];
  if (candidates.length === 1) return { status: "ok", identity: candidates[0]! };
  if (candidates.length > 1) return { status: "ambiguous", symbol, candidates };
  return { status: "not_found", symbol };
}
