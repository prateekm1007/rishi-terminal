/**
 * V88 Phase 1 — canonical equity identity (C34/C37 + the v8.8.4 regression
 * list).
 *
 * Covers:
 *   1. ISIN check-digit validation.
 *   2. The pure canonical registry: NSE/BSE same-symbol are DISTINCT
 *      instruments, bare-symbol ambiguity fails closed, duplicate
 *      instrument identities are rejected.
 *   3. The GENERATED production table covers the whole 898-stock registry,
 *      every bound ISIN is valid, instrument ids and ISINs are unique,
 *      UNRESOLVED rows carry no borrowed identity, and the known rename /
 *      data-fix rows are pinned.
 *   4. Drift gate: the committed JSON is byte-for-byte the deterministic
 *      output of the generator logic over the authoritative CSV + STOCKS +
 *      aliases (a hand edit or stale table fails).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { STOCKS } from "@/data/stocks";
import aliasesRaw from "@/lib/registry/tickerAliases.json";
import tableRaw from "@/lib/registry/equityIdentity.generated.json";
import {
  buildCanonicalRegistry,
  buildInstrumentId,
  isinChecksumValid,
  resolveIdentity,
  type EquityIdentityInput,
} from "@/lib/registry/equityIdentity";
import { buildIdentityRecords, parseNseEquityCsv, type IdentityTableFile } from "@/lib/registry/equityIdentityBuild";
import { nameTokens } from "@/lib/db/nameAgreement";

const table = tableRaw as unknown as IdentityTableFile;
const aliases = Object.fromEntries(
  Object.entries(aliasesRaw as Record<string, unknown>).filter(
    ([k, v]) => !k.startsWith("$") && typeof v === "string",
  ) as [string, string][],
);

describe("canonical identity primitives", () => {
  it("validates ISIN check digits (real NSE ISINs pass; garbage fails)", () => {
    for (const isin of ["INE326A01037", "INE467B01029", "INE002A01018", "INE783X01023", "INE674K01013"]) {
      expect(isinChecksumValid(isin), isin).toBe(true);
    }
    for (const bad of ["INE326A01038", "INE000000000", "not-an-isin", "", null, undefined]) {
      expect(isinChecksumValid(bad), String(bad)).toBe(false);
    }
  });

  it("builds the v8.8.4 instrument id shape EXCHANGE:SYMBOL:ISIN", () => {
    expect(buildInstrumentId("NSE", "LUPIN", "INE326A01037")).toBe("NSE:LUPIN:INE326A01037");
    expect(buildInstrumentId("NSE", "X", null)).toBe("NSE:X");
  });
});

describe("NSE/BSE canonical resolution (v8.8.4 regression)", () => {
  const inputs: EquityIdentityInput[] = [
    { symbol: "TESTEQ", exchange: "NSE", isin: "INE000100001", companyName: "Test Equity NSE", status: "OFFICIAL", source: "test" },
    { symbol: "TESTEQ", exchange: "BSE", isin: "INE000200002", companyName: "Test Equity BSE", status: "OFFICIAL", source: "test" },
  ];
  const registry = buildCanonicalRegistry(inputs);

  it("keeps NSE and BSE listings as distinct instruments", () => {
    expect(registry.identities).toHaveLength(2);
    const nse = resolveIdentity(registry, { symbol: "TESTEQ", exchange: "NSE" });
    const bse = resolveIdentity(registry, { symbol: "TESTEQ", exchange: "BSE" });
    expect(nse.status).toBe("ok");
    expect(bse.status).toBe("ok");
    if (nse.status === "ok" && bse.status === "ok") {
      expect(nse.identity.instrumentId).toBe("NSE:TESTEQ:INE000100001");
      expect(bse.identity.instrumentId).toBe("BSE:TESTEQ:INE000200002");
      expect(nse.identity.instrumentId).not.toBe(bse.identity.instrumentId);
    }
  });

  it("bare same-symbol lookup is AMBIGUOUS and fails closed (no guessed venue)", () => {
    const bare = resolveIdentity(registry, { symbol: "TESTEQ" });
    expect(bare.status).toBe("ambiguous");
    if (bare.status === "ambiguous") expect(bare.candidates).toHaveLength(2);
  });

  it("an explicit exchange never falls through to another venue", () => {
    const r = resolveIdentity(registry, { symbol: "TESTEQ", exchange: "MCX" });
    expect(r.status).toBe("not_found");
  });

  it("rejects duplicate instrument_id rows with conflicting payloads", () => {
    const dup = buildCanonicalRegistry([
      { symbol: "DUPSEC", exchange: "NSE", isin: "INE-DUP", companyName: "Duplicate One", status: "OFFICIAL", source: "t" },
      { symbol: "DUPSEC", exchange: "NSE", isin: "INE-DUP", companyName: "Duplicate Two", status: "OFFICIAL", source: "t" },
    ]);
    expect(dup.rejected.some((r) => r.key === "NSE:DUPSEC:INE-DUP")).toBe(true);
    expect(dup.identities.find((i) => i.symbol === "DUPSEC")).toBeUndefined();
  });

  it("rejects same exchange:symbol bound to different ISINs", () => {
    const conflict = buildCanonicalRegistry([
      { symbol: "XSEC", exchange: "NSE", isin: "INE100000001", companyName: "One", status: "OFFICIAL", source: "t" },
      { symbol: "XSEC", exchange: "NSE", isin: "INE200000002", companyName: "Two", status: "OFFICIAL", source: "t" },
    ]);
    expect(conflict.rejected.some((r) => r.key === "symbol:NSE:XSEC")).toBe(true);
    expect(conflict.identities).toHaveLength(0);
  });

  it("unknown symbol resolves not_found", () => {
    expect(resolveIdentity(registry, { symbol: "NOPE" }).status).toBe("not_found");
  });

  it("collapses identical duplicate rows to one identity", () => {
    const dedup = buildCanonicalRegistry([
      { symbol: "DUP", exchange: "NSE", isin: "INE000000001", companyName: "Dup Co", status: "OFFICIAL", source: "t" },
      { symbol: "DUP", exchange: "NSE", isin: "INE000000001", companyName: "Dup Co", status: "OFFICIAL", source: "t" },
    ]);
    expect(dedup.identities.filter((i) => i.symbol === "DUP")).toHaveLength(1);
  });

  it("rejects the same exchangeSymbol bound to different ISINs", () => {
    const conflict = buildCanonicalRegistry([
      { symbol: "AAA", exchange: "NSE", exchangeSymbol: "SHARED", isin: "INE100000001", companyName: "A", status: "OFFICIAL", source: "t" },
      { symbol: "BBB", exchange: "NSE", exchangeSymbol: "SHARED", isin: "INE200000002", companyName: "B", status: "OFFICIAL", source: "t" },
    ]);
    expect(conflict.rejected.some((r) => r.key === "exsym:NSE:SHARED")).toBe(true);
    expect(conflict.identities).toHaveLength(0);
  });
});

describe("generated production identity table — whole 898 universe (C37)", () => {
  const stockSymbols = Object.keys(STOCKS);
  const records = table.records;
  const entries = Object.entries(records);

  it("has exactly one identity record per STOCKS symbol", () => {
    expect(stockSymbols).toHaveLength(898);
    expect(entries).toHaveLength(stockSymbols.length);
    for (const symbol of stockSymbols) expect(records[symbol], symbol).toBeTruthy();
  });

  it("every bound ISIN passes checksum and every instrument id is unique", () => {
    const ids = new Set<string>();
    const isins = new Map<string, string[]>();
    for (const [symbol, r] of entries) {
      if (r.isin) {
        expect(isinChecksumValid(r.isin), `${symbol} ${r.isin}`).toBe(true);
        const group = isins.get(r.isin) ?? [];
        group.push(symbol);
        isins.set(r.isin, group);
      }
      const id = buildInstrumentId(r.exchange, symbol, r.isin);
      expect(ids.has(id), `duplicate instrument id ${id}`).toBe(false);
      ids.add(id);
    }
    // NSE-only table: one ISIN must not be shared by two app symbols.
    const shared = [...isins.entries()].filter(([, syms]) => syms.length > 1);
    expect(shared, JSON.stringify(shared)).toEqual([]);
  });

  it("UNRESOLVED rows carry no borrowed ISIN/exchange symbol and explain why", () => {
    for (const [symbol, r] of entries) {
      if (r.status === "UNRESOLVED") {
        expect(r.isin, symbol).toBeNull();
        expect(r.exchangeSymbol, symbol).toBeNull();
        expect(r.limitations.length, symbol).toBeGreaterThan(0);
      }
    }
  });

  it("pins the LUPIN exemplar, the ABCL rename resolution and the CHEMFAB data fix", () => {
    expect(records.LUPIN).toMatchObject({ exchange: "NSE", isin: "INE326A01037", status: "OFFICIAL", exchangeSymbol: "LUPIN" });
    expect(records.ABCL).toMatchObject({ exchange: "NSE", isin: "INE674K01013", status: "ALIAS_RESOLVED", exchangeSymbol: "ABCAPITAL" });
    expect(records.CHEMFAB).toMatchObject({ exchange: "NSE", isin: "INE783X01023", status: "OFFICIAL", exchangeSymbol: "CHEMFAB" });
  });

  it("B1 regression: generic-token name false-friends stay UNRESOLVED (no borrowed ISIN)", () => {
    // Independent audit (PR #684, head e237c78) found RRVL bound to an
    // unrelated micro-cap (RETAIL / JHS Svendgaard Retail Ventures) under the
    // loose symmetric name rule. The strict SOURCES.md containment rule and
    // the collision pass must leave these unbound — matching populate.sql.
    for (const symbol of ["RRVL", "JSLHISAR", "MAHINDCIE", "LTIM", "KAPIL", "GSPL", "HEG"]) {
      expect(records[symbol], symbol).toMatchObject({ status: "UNRESOLVED", isin: null, exchangeSymbol: null });
    }
    // Reviewed, factually-correct improvements over the stale SQL snapshot:
    // punctuation-normalized NSE symbol and the current Tata Motors name.
    expect(records.NAMINDIA).toMatchObject({ status: "OFFICIAL", isin: "INE298J01013", exchangeSymbol: "NAM-INDIA" });
    expect(records.TATAMOTORS).toMatchObject({ status: "NAME_RESOLVED", exchangeSymbol: "TMPV", isin: "INE155A01022" });
  });

  it("every NAME_RESOLVED row satisfies strict full-token containment against its official CSV row", () => {
    const dir = join(process.cwd(), "data", "security-master");
    const csvName = readdirSync(dir).filter((f) => /^nse_equity_l_.*\.csv$/.test(f)).sort().at(-1)!;
    const rows = parseNseEquityCsv(readFileSync(join(dir, csvName), "utf8"));
    const bySymbol = new Map(rows.map((r) => [r.symbol, r]));
    const seedName = new Map(Object.values(STOCKS).map((s) => [s.symbol.toUpperCase(), s.name]));
    let checked = 0;
    for (const [symbol, record] of Object.entries(records)) {
      if (record.status !== "NAME_RESOLVED") continue;
      checked += 1;
      const official = bySymbol.get(record.exchangeSymbol ?? "");
      expect(official, `${symbol} official row`).toBeTruthy();
      const seedTokens = nameTokens(seedName.get(symbol) ?? "");
      // A single acronym token cannot name-bind identity (GSPL→GSPLTRANS case).
      expect(seedTokens.size, `${symbol} name has too few distinctive tokens`).toBeGreaterThanOrEqual(2);
      const officialTokens = nameTokens(official!.companyName);
      for (const token of seedTokens) {
        expect(officialTokens.has(token), `${symbol}: token "${token}" not in ${official!.companyName}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("identity status and ISIN are consistent: every bound row carries a valid checksum ISIN", () => {
    for (const [symbol, record] of Object.entries(records)) {
      if (record.status === "UNRESOLVED") {
        expect(record.isin, symbol).toBeNull();
      } else {
        expect(record.isin, symbol).not.toBeNull();
        expect(isinChecksumValid(record.isin), `${symbol} ${record.isin}`).toBe(true);
      }
    }
  });

  it("records the authoritative source snapshot", () => {
    expect(table.source.file).toMatch(/^nse_equity_l_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(table.source.dataRows).toBe(2593);
    expect(table.source.recordedSha256).toBe("95f0d731f5858f71e876c45377dcefa79bc7a8db1e8161d0c92320252af4aa8f");
  });
});

describe("identity table drift gate", () => {
  it("committed JSON equals the deterministic generator output over CSV + STOCKS + aliases", () => {
    const dir = join(process.cwd(), "data", "security-master");
    const csvName = readdirSync(dir)
      .filter((f) => /^nse_equity_l_.*\.csv$/.test(f))
      .sort()
      .at(-1)!;
    const csvText = readFileSync(join(dir, csvName), "utf8");
    const snapshotDate = /(\d{4}-\d{2}-\d{2})/.exec(csvName)?.[1] ?? "unknown";
    const seeds = Object.values(STOCKS).map((s) => ({ symbol: s.symbol, name: s.name, exchange: s.exchange }));
    const { records } = buildIdentityRecords(seeds, csvText, aliases, snapshotDate);
    expect(records).toEqual(table.records);
  });
});
