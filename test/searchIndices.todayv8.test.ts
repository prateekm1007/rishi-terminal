/**
 * Today v8 directive §5 — instrument search must find the indices the
 * terminal itself displays (live Chromium audit defect A, 2027-01-01).
 *
 * On production the query "NIFTY" returned "No results found" while the
 * homepage rendered NIFTY 50 in the same viewport. Root cause: the search
 * universe in app/api/search/route.ts was derived from data/stocks plus
 * the crypto/commodity/forex/bond registries — data/indexes.ts sat outside
 * the CANDIDATES set and the Category type had no "index" member, so no
 * index was ever matchable.
 *
 * These tests fail on that implementation (RED) and pin the fix (GREEN):
 *   - index candidates derive from data/indexes.ts (Rule 14 — no second
 *     index list beside the canonical registries);
 *   - the alias tokens derive from lib/registry/validateInput's canonical
 *     INDEX_DISPLAY_ALIASES (the ONE alias registry — no new alias map);
 *   - an index result links to the Market Pulse desk that actually renders
 *     it (R11-06: never a /stock/ dead end — indices have no stock page);
 *   - stock/crypto/commodity/forex/bond search keeps working unchanged.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import { INDIAN_INDEXES, GLOBAL_INDEXES } from "@/data/indexes";
import { INDEX_DISPLAY_ALIASES } from "@/lib/registry/validateInput";

const req = (url: string) =>
  ({ url, headers: { get: () => null } }) as never;

type Hit = { symbol: string; name: string; category: string; url: string };

async function search(q: string): Promise<Hit[]> {
  const { GET } = await import("@/app/api/search/route");
  const res = await GET(req(`http://localhost:3000/api/search?q=${encodeURIComponent(q)}`));
  const body = await res.json();
  return body.results ?? [];
}

const indexUrl = (symbol: string) => `/index/${encodeURIComponent(symbol)}`;

describe("Today v8 §5 — the search service finds indices (audit defect A)", () => {
  it("the route derives index candidates from data/indexes.ts, not a second list", () => {
    const src = readFileSync(path.join(process.cwd(), "app/api/search/route.ts"), "utf8");
    expect(src).toContain("@/data/indexes");
    // No hand-listed index array may return (Rule 14).
    expect(src).not.toMatch(/const INDEXES\b/);
    expect(src).not.toMatch(/const INDEX_CANDIDATES\b/);
  });

  it("NIFTY returns NIFTY 50 first — the audit's failing query", async () => {
    const hits = await search("NIFTY");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]).toMatchObject({
      symbol: "NIFTY50",
      name: "Nifty 50",
      category: "index",
      url: indexUrl("NIFTY50"),
    });
  });

  it("SENSEX returns SENSEX exactly", async () => {
    const hits = await search("SENSEX");
    expect(hits[0]).toMatchObject({ symbol: "SENSEX", category: "index", url: indexUrl("SENSEX") });
  });

  it("every registry index is findable by its display symbol and links to its canonical detail page", async () => {
    for (const idx of [...INDIAN_INDEXES, ...GLOBAL_INDEXES]) {
      const hits = await search(idx.symbol);
      const hit = hits.find((h) => h.symbol === idx.symbol);
      expect(hit, `index ${idx.symbol} missing from search`).toBeDefined();
      expect(hit!.category).toBe("index");
      expect(hit!.url).toBe(indexUrl(idx.symbol));
    }
  });

  it("the wire aliases from the ONE canonical alias registry also match", async () => {
    // INDEX_DISPLAY_ALIASES maps display ids to the wire vocabulary the
    // price layer speaks (SP500→SPX, NASDAQ→IXIC, NIKKEI→N225,
    // NIFTYBANK→BANK_NIFTY). A user typing the wire symbol must find the
    // same instrument.
    const wireToDisplay = new Map(
      Object.entries(INDEX_DISPLAY_ALIASES).map(([display, wire]) => [wire, display]),
    );
    for (const [wire, display] of wireToDisplay) {
      const hits = await search(wire);
      expect(
        hits.some((h) => h.symbol === display && h.category === "index"),
        `wire alias ${wire} does not find index ${display}`,
      ).toBe(true);
    }
  });

  it("spacing variants match: BANKNIFTY and BANK NIFTY find Nifty Bank", async () => {
    for (const q of ["BANKNIFTY", "BANK NIFTY", "BANK_NIFTY"]) {
      const hits = await search(q);
      expect(
        hits.some((h) => h.symbol === "NIFTYBANK"),
        `query "${q}" does not find NIFTYBANK`,
      ).toBe(true);
    }
  });

  it("no index result ever links to a /stock/ dead end (R11-06)", async () => {
    for (const q of ["NIFTY", "SENSEX", "SPX", "NASDAQ", "DAX", "NIKKEI", "HSI"]) {
      const hits = await search(q);
      for (const h of hits.filter((x) => x.category === "index")) {
        expect(h.url.startsWith("/stock/"), `${h.symbol} linked to ${h.url}`).toBe(false);
      }
    }
  });

  it("stock, crypto and unknown-query behaviour is unchanged", async () => {
    // Regression guard: the equity path still works and the unlisted
    // exclusion still applies.
    const reliance = await search("RELIANCE");
    expect(reliance.some((h) => h.category === "stock" && h.url === "/stock/RELIANCE")).toBe(true);
    const rrvl = await search("RRVL");
    expect(rrvl.some((h) => h.url === "/stock/RRVL")).toBe(false);
    const btc = await search("BTC");
    expect(btc.some((h) => h.category === "crypto" && h.url === "/crypto/BTC")).toBe(true);
    const unknown = await search("ZZZZNOPE");
    expect(unknown).toEqual([]);
    const empty = await search("");
    expect(empty).toEqual([]);
  });
});
