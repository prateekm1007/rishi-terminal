/**
 * Review follow-ups for #684 (owner order 2026-12-31: "After #684: answer each
 * of the six review findings with a fix or evidence. Make a null price change
 * neutral, and take the quote source label from the data."). Token `v88eqid2`.
 *
 * Fail-first (C5): written before the fixes. Each "before" state below was
 * observed on the #684 head `66e70277`:
 *   - a null absolute_change rendered in the "up" colour (`sdw-up`);
 *   - the quote basis line typed "Yahoo Finance chart API" into the component;
 *   - the bundle built the instrument id from the SEED exchange (`?? "NSE"`)
 *     while the page built it from the identity table's exchange, so one symbol
 *     could get two different ids and an UNRESOLVED identity asserted `NSE:`;
 *   - the official/exchange symbol of a NAME/ALIAS binding (TATAMOTORS → TMPV)
 *     never reached the client;
 *   - a tie in the ISIN-collision step kept an alphabetical "winner".
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { buildIdentityRecords } from "@/lib/registry/equityIdentityBuild";
import { identityFieldsFor } from "@/lib/registry/equityIdentityTable";
import { buildInstrumentId } from "@/lib/registry/equityIdentity";
import { isinChecksumValid } from "@/lib/registry/equityIdentity";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const view = read("components/stockDetail/StockDetailWorkspaceView.tsx");
const bundleSrc = read("lib/stockDetail/bundle.ts");
const page = read("app/stock/[symbol]/page.tsx");

describe("v88eqid2 — the header's price change and source label", () => {
  it("a null price change is neutral: no up/down colour class is applied", () => {
    expect(view).toMatch(/quote\.absolute_change === null \? "sdw-change sdw-flat"/);
    // the old expression mapped null to the up branch
    expect(view).not.toMatch(/quote\.absolute_change !== null && quote\.absolute_change < 0 \? "sdw-change sdw-down" : "sdw-change sdw-up"/);
    expect(read("app/globals.css")).toMatch(/\.sdw-flat\s*\{/);
  });

  it("the quote's source label comes from the bundle (quote.source), not from words typed in the component", () => {
    expect(view).toContain("{quote.source}");
    expect(view).not.toContain("Yahoo\n              Finance chart API");
    expect(view).not.toMatch(/delayed snapshot \(Yahoo/);
    // and the bundle carries the source on the quote block it builds
    expect(bundleSrc).toMatch(/source: "yahoo" \| null/);
  });
});

describe("v88eqid2 — one identity-field owner for the page and the bundle", () => {
  it("both the page and the bundle resolve identity through identityFieldsFor(symbol)", () => {
    expect(page).toContain("identityFieldsFor(key)");
    expect(bundleSrc).toContain("identityFieldsFor(symbol)");
    expect(bundleSrc).not.toMatch(/\?\? "NSE"/); // the seed-exchange default is gone
    expect(page).not.toContain("buildInstrumentId(identityRecord.exchange");
  });

  it("the instrument id uses the identity table's exchange — never a borrowed NSE for an unresolved identity", () => {
    const tcs = identityFieldsFor("TCS")!;
    expect(tcs!.instrumentId).toBe(buildInstrumentId("NSE", "TCS", tcs.isin));
    expect(tcs!.instrumentId).toMatch(/^NSE:TCS:INE/);
    const gspl = identityFieldsFor("GSPL"); // UNRESOLVED after the ≥2-token rule
    expect(gspl!.status).toBe("UNRESOLVED");
    expect(gspl!.isin).toBeNull();
    expect(gspl!.exchange).toBeNull();
    expect(gspl!.instrumentId.startsWith("NSE:")).toBe(false);
    expect(gspl!.instrumentId.startsWith("UNKNOWN:")).toBe(true);
    expect(identityFieldsFor("NOT-A-SYMBOL")).toBeNull();
  });

  it("a NAME binding carries its official exchange symbol to the client (TATAMOTORS → TMPV)", () => {
    const ttm = identityFieldsFor("TATAMOTORS");
    expect(ttm!.status).toBe("NAME_RESOLVED");
    expect(ttm!.exchangeSymbol).toBe("TMPV");
    expect(ttm!.isin).toBe("INE155A01022");
    // the bundle's instrument block carries it too
    expect(bundleSrc).toContain("exchange_symbol: string | null");
    expect(view).toContain("exchangeSymbol: string | null");
  });
});

describe("v88eqid2 — ISIN-collision downgrade with an equal-rank tie", () => {
  // a checksum-valid synthetic ISIN (the builder withholds any identity whose ISIN fails the check digit)
  const validIsin = (base: string): string => {
    for (let d = 0; d < 10; d += 1) if (isinChecksumValid(`${base}${d}`)) return `${base}${d}`;
    throw new Error(`no check digit for ${base}`);
  };
  const isin = validIsin("INE00A01010"); // 11 chars + the check digit the validator confirms
  const csv = `SYMBOL,NAME OF COMPANY,ISIN NUMBER,\nEXMP,Example Industries Limited,${isin},\n`;

  it("two seeds name-bound to the same official row at the same confidence BOTH become UNRESOLVED — no alphabetical winner keeps the ISIN", () => {
    const res = buildIdentityRecords(
      [
        { symbol: "AAA", name: "Example Industries Limited", exchange: "NSE" },
        { symbol: "BBB", name: "Example Industries Limited", exchange: "NSE" },
      ],
      csv,
      {},
      "2026-10-01",
    );
    // before the fix: AAA kept NAME_RESOLVED + the ISIN and BBB was downgraded by symbol order
    expect(res.records.AAA?.status).toBe("UNRESOLVED");
    expect(res.records.BBB?.status).toBe("UNRESOLVED");
    expect(res.records.AAA?.isin).toBeNull();
    expect(res.records.BBB?.isin).toBeNull();
    expect(res.stats.collisionDowngrades).toBe(2);
    expect(res.records.AAA?.limitations.join(" ")).toMatch(/equal confidence/);
  });

  it("an OFFICIAL binding still wins over a NAME binding to the same ISIN (confidence order is unchanged)", () => {
    const res = buildIdentityRecords(
      [
        { symbol: "EXMP", name: "Example Industries Limited", exchange: "NSE" },
        { symbol: "ZZZ", name: "Example Industries Limited", exchange: "NSE" },
      ],
      csv,
      {},
      "2026-10-01",
    );
    expect(res.records.EXMP?.status).toBe("OFFICIAL");
    expect(res.records.EXMP?.isin).toBe(isin);
    expect(res.records.ZZZ?.status).toBe("UNRESOLVED");
    expect(res.stats.collisionDowngrades).toBe(1);
  });
});
