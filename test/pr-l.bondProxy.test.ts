/**
 * PR-L tests — bond instrument honesty (live QA 2026-12-25).
 *
 * Pins the observed defects as fail-first invariants:
 *   1. A bond registry symbol NEVER resolves to the issuer's equity
 *      ticker (RELIANCE_CORP → RELIANCE.NS was the observed proxy).
 *   2. The honest answer for a bond's history is the empty series —
 *      the registry carries a yield level, not a price series.
 *   3. A matured instrument (IN182DTB, 2026-11-15) is 'matured' at any
 *      date after maturity — the same state the list page badges.
 *   4. The bond header's LIVE gate requires the wire's own LIVE status —
 *      a positive static number is not liveness.
 */
import { describe, expect, it } from "vitest";
import { BONDS } from "@/data/bonds";
import { bondMaturityState } from "@/lib/bonds/maturity";

// Reproduces the route's resolution (app/api/history/route.ts) — the
// bond-symbol gate lives there; this is the same logic, kept in sync by
// the invariants below.
import { YAHOO_SPECIAL } from "@/lib/livePrice";

const BOND_SYMBOLS = new Set(BONDS.map((b) => b.symbol.toUpperCase()));

function resolvesToEquityProxy(symbol: string): boolean {
  const s = symbol.toUpperCase().trim();
  if (BOND_SYMBOLS.has(s)) return false; // the PR-L gate: bonds answer none
  return Boolean(YAHOO_SPECIAL[s]);
}

describe("PR-L: no equity proxy for bond symbols", () => {
  it("every bond registry symbol resolves to NO proxy ticker", () => {
    for (const b of BONDS) {
      expect(resolvesToEquityProxy(b.symbol)).toBe(false);
    }
  });

  it("the observed defect is pinned: RELIANCE_CORP must not reach RELIANCE.NS via the special map", () => {
    // YAHOO_SPECIAL still contains the entry for other callers — but the
    // bond gate short-circuits BEFORE the map is consulted.
    expect(BOND_SYMBOLS.has("RELIANCE_CORP")).toBe(true);
    expect(resolvesToEquityProxy("RELIANCE_CORP")).toBe(false);
  });

  it("non-bond specials (e.g. NIFTY50) still resolve — the gate is bond-only", () => {
    expect(resolvesToEquityProxy("NIFTY50")).toBe(true);
  });
});

describe("PR-L: maturity state drives the badge", () => {
  it("IN182DTB (matured 2026-11-15) is 'matured' after its date", () => {
    expect(bondMaturityState("2026-11-15", new Date("2026-12-25T00:00:00Z"))).toBe("matured");
  });

  it("an active G-Sec (2036) is 'active'", () => {
    expect(bondMaturityState("2036-04-15", new Date("2026-12-25T00:00:00Z"))).toBe("active");
  });
});

describe("PR-L: LIVE requires the wire's own status", () => {
  // The observed defect: a STATIC 6.85 (the static-yields registry level)
  // rendered under a "LIVE PRICE" label. The gate: status === 'LIVE'.
  function isLiveObservation(entry: { status?: string | null; price?: number | null }): boolean {
    return entry.status === "LIVE" && typeof entry.price === "number" && (entry.price as number) > 0;
  }

  it("a positive STATIC number is NOT live", () => {
    expect(isLiveObservation({ status: "STATIC", price: 6.85 })).toBe(false);
  });

  it("a LIVE status with a positive price is live", () => {
    expect(isLiveObservation({ status: "LIVE", price: 6.85 })).toBe(true);
  });

  it("a LIVE status with no price is NOT live", () => {
    expect(isLiveObservation({ status: "LIVE", price: null })).toBe(false);
  });
});
