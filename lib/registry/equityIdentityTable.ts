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
  type CanonicalRegistry,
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
