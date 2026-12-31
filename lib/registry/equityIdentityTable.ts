// lib/registry/equityIdentityTable.ts — server-only access to the generated
// canonical identity table and the production canonical registry.
//
// The JSON is generated, never hand-edited (scripts/generateEquityIdentity.ts;
// drift gate in test/v88EquityIdentity.test.ts). Client components must not
// import this module: the stock-detail bundle carries the resolved identity
// fields to the client.

import "server-only";
import tableRaw from "./equityIdentity.generated.json";
import {
  buildCanonicalRegistry,
  buildInstrumentId,
  type CanonicalRegistry,
  type IdentityStatus,
  type EquityIdentityInput,
} from "./equityIdentity";
import type { IdentityTableFile, IdentityTableRecord } from "./equityIdentityBuild";

const table = tableRaw as unknown as IdentityTableFile;

export const IDENTITY_TABLE_SOURCE = table.source;

/** The raw generated record for one app symbol (null when absent). */
export function getIdentityRecord(symbol: string): IdentityTableRecord | null {
  if (!symbol) return null;
  return table.records[symbol.toUpperCase()] ?? null;
}

export interface IdentityFields {
  /** `EXCHANGE:OFFICIAL_SYMBOL:ISIN` — venue and symbol are the identity table's (the official exchange symbol, not
   *  the app route key: TATAMOTORS → `NSE:TMPV:INE155A01022`). An unresolved identity gets no venue (`UNKNOWN:APP`). */
  instrumentId: string;
  isin: string | null;
  status: IdentityStatus;
  source: string;
  listedOn: string | null;
  exchange: string | null;
  /** The official/exchange symbol the identity bound (differs from the app symbol for NAME/ALIAS rows). */
  exchangeSymbol: string | null;
}

/** The canonical identity fields for one app symbol, or null when the symbol is not in the generated table.
 *  ONE owner (rule 14): the stock page's server identity prop and the stock-detail bundle both read it, so a symbol can never carry two different ids. */
export function identityFieldsFor(symbol: string): IdentityFields | null {
  const r = getIdentityRecord(symbol);
  if (!r) return null;
  // An UNRESOLVED row still carries the seed registry's venue for the resolver,
  // but it is not a verified listing: it claims no venue in the id or to clients.
  const resolved = r.status !== "UNRESOLVED";
  const exchange = resolved ? r.exchange : null;
  const app = symbol.toUpperCase();
  return {
    instrumentId: buildInstrumentId(exchange ?? "", (resolved ? r.exchangeSymbol : null) ?? app, r.isin),
    isin: r.isin,
    status: r.status,
    source: r.source,
    listedOn: r.listedOn,
    exchange,
    exchangeSymbol: resolved ? r.exchangeSymbol : null,
  };
}

/** The symbol a data PROVIDER is asked for. A resolved identity names the official exchange symbol
 *  (TATAMOTORS → TMPV, ABCL → ABCAPITAL, NAMINDIA → NAM-INDIA); an UNRESOLVED identity has no verified
 *  official symbol, so the app symbol is used exactly as before the identity slice — the bundle labels
 *  that identity UNRESOLVED and never borrows an ISIN. */
export function providerSymbolFor(symbol: string): string {
  return identityFieldsFor(symbol)?.exchangeSymbol ?? symbol.toUpperCase();
}

/** Every generated record (whole-universe invariants; server-only). */
export function allIdentityRecords(): Readonly<Record<string, IdentityTableRecord>> {
  return table.records;
}

let cachedRegistry: CanonicalRegistry | null = null;

/** The production canonical registry (one built instance per server process). */
export function productionIdentityRegistry(): CanonicalRegistry {
  if (cachedRegistry) return cachedRegistry;
  const inputs: EquityIdentityInput[] = Object.entries(table.records).map(([symbol, r]) => ({
    symbol,
    exchange: r.exchange,
    exchangeSymbol: r.exchangeSymbol,
    isin: r.isin,
    companyName: r.companyName,
    status: r.status,
    source: r.source,
    listedOn: r.listedOn,
    limitations: r.limitations,
  }));
  cachedRegistry = buildCanonicalRegistry(inputs);
  return cachedRegistry;
}
