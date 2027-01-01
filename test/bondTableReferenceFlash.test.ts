import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Task bond-table-reference-flash (founder directive 2026-12-31 22:40Z):
// the bonds table's first paint rendered "— REFERENCE" on every row —
// during the price store's initial load `prices` is empty, every row fell
// to the unobserved branch, and the static-state chip (label REFERENCE)
// printed a DATA-STATE CLAIM that was false at that moment (C35: the
// loading state must be distinct; never a stale/reference/unavailable
// claim before the fetch settles). The chip is now gated: while loading
// with no observation, only "—" renders — no chip — and the honest
// REFERENCE/CACHED/LIVE chip appears once the load settles.

const SRC = readFileSync(join(process.cwd(), "app/bonds/page.tsx"), "utf8");

describe("bonds table — no false REFERENCE claim during the initial load", () => {
  it("the provenance chip is gated behind the load settling (no chip while loading unobserved)", () => {
    expect(SRC).toMatch(/\{loading && !bond\.ytmIsLive && !bond\.ytmIsCached \? null :/);
  });

  it("the honest chip states survive for the settled render (positive control)", () => {
    expect(SRC).toContain("chipStateForPresentation(bond.ytmIsLive ? 'live' : bond.ytmIsCached ? 'cached' : 'static')");
    expect(SRC).toMatch(/Live yield unavailable — static reference yield withheld/);
  });

  it("the unobserved value stays the honest em dash, never 0", () => {
    expect(SRC).toMatch(/\(bond\.ytmIsLive \|\| bond\.ytmIsCached\) && bond\.ytm !== null \? `.*%.*` : '—'/);
  });
});
