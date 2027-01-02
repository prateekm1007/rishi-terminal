import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLOBAL_INDEXES, INDIAN_INDEXES, formatIndexValue } from "@/data/indexes";
import { COMMODITIES, FOREIGN_INDEXES, getMarketSummary } from "@/data/markets";
import { CRYPTO_ASSETS, CRYPTO_ONCHAIN, MARKET_DOMINANCE, assetDominance, getCryptoMetrics } from "@/data/crypto";
import { scoreGoldRishi } from "@/lib/scoring/scorers/commodity/gold";
import { scoreCrudeRishi } from "@/lib/scoring/scorers/commodity/crude";
import { scoreSilverRishi } from "@/lib/scoring/scorers/commodity/silver";
import { scoreJimRogers } from "@/lib/scoring/scorers/commodity/jimrogers";
import { scoreDanielYergin } from "@/lib/scoring/scorers/commodity/danielyergin";
import { scoreRickRule } from "@/lib/scoring/scorers/commodity/rickrule";
import { scoreRayDalio } from "@/lib/scoring/scorers/forex/dalio";
import { scoreDruckenmiller } from "@/lib/scoring/scorers/forex/druckenmiller";
import { scoreGeorgeSoros } from "@/lib/scoring/scorers/forex/soros";
import { scorePaulTudorJones } from "@/lib/scoring/scorers/forex/paultudjones";
import { BONDS } from "@/data/bonds";
import { FOREX_PAIRS, type ForexPair } from "@/data/forex";
import type { CommodityData } from "@/data/markets";
import { scoreBuffettBond } from "@/lib/scoring/scorers/bond/buffett";
import { scoreDalioBond } from "@/lib/scoring/scorers/bond/dalio";
import { scoreGrahamBond } from "@/lib/scoring/scorers/bond/graham";
import { scoreLynchBond } from "@/lib/scoring/scorers/bond/lynch";
import { scoreMarksBond } from "@/lib/scoring/scorers/bond/marks";
import { scoreBitcoinMaximalist } from "@/lib/scoring/scorers/crypto/bitcoin";
import { scoreEthereumProtocol } from "@/lib/scoring/scorers/crypto/ethereum";
import { scoreDeFiYieldFarmer } from "@/lib/scoring/scorers/crypto/defi";
import { scoreMichaelSaylor } from "@/lib/scoring/scorers/crypto/michaelsaylor";
import { scoreSatoshiBodhi } from "@/lib/scoring/scorers/crypto/satoshibodhi";
import { scoreVitalikVeda } from "@/lib/scoring/scorers/crypto/vitalikVeda";
import type { RishiScore } from "@/lib/types";

/**
 * C37 whole-universe loop: every record x every scorer returns null —
 * a silent catch to [] would otherwise hide a record that computed.
 */
function expectAllNull<K extends string>(
  records: unknown[],
  scorers: Record<K, (r: never) => RishiScore>,
) {
  const failing: string[] = [];
  for (const rec of records) {
    for (const [name, fn] of Object.entries(scorers) as Array<[K, (r: never) => RishiScore]>) {
      try {
        const r = fn(rec as never);
        // T11 eligibility: no numeric score, and no verdict-category
        // string. `category` is not on the RishiScore type — the
        // scorers' insufficient-data shape omits it (undefined; the
        // /api/gurus gate serves category: null); a string here would
        // be a verdict category.
        const category = (r as { category?: unknown }).category;
        if (r.score !== null || (category !== null && category !== undefined)) {
          failing.push(`${(rec as { symbol?: string }).symbol ?? "?"}:${name}`);
        }
      } catch (e) {
        failing.push(`${(rec as { symbol?: string }).symbol ?? "?"}:${name} threw ${(e as Error).message}`);
      }
    }
  }
  expect(failing).toEqual([]);
}

/**
 * adaptForex carries the ForexPair on metadata — the FX scorers consume
 * CommodityData, so the whole-universe sweep feeds them the pair viewed
 * as CommodityData (the adaptation boundary, not a reimplementation).
 */
function forexAsCommodity(p: ForexPair): CommodityData {
  return {
    symbol: p.symbol,
    name: p.name,
    emoji: "",
    category: "Forex/Macro",
    price: p.spotRate,
    unit: p.pair,
    change: p.change,
    changePct: p.changePct,
    high52w: p.high52w,
    low52w: p.low52w,
    seasonalityIndex: null,
    supercycleScore: null,
  } as CommodityData;
}

describe("S0G-1 — seed price fields are null (unavailable), never invented levels", () => {
  it("data/indexes rows carry null price-like fields", () => {
    for (const idx of [...INDIAN_INDEXES, ...GLOBAL_INDEXES]) {
      expect(idx.value).toBeNull();
      expect(idx.change).toBeNull();
      expect(idx.changePct).toBeNull();
      expect(idx.high52w).toBeNull();
      expect(idx.low52w).toBeNull();
    }
  });

  it("data/markets index rows carry null price-like fields (COMMODITIES nulled too: S0G-2)", () => {
    for (const idx of [...INDIAN_INDEXES, ...FOREIGN_INDEXES]) {
      expect(idx.value).toBeNull();
      expect(idx.changePct).toBeNull();
    }
    // S0G-2: commodity seed rows carry null numerics; no invented
    // prices. (FD-23 remains in effect — see FOUNDER DECISION NEEDED
    // in docs/FOUNDER_DECISIONS.md; no auditor supersession.)
    for (const c of COMMODITIES) {
      expect(c.price).toBeNull();
      expect(c.changePct).toBeNull();
      expect(c.high52w).toBeNull();
      expect(c.low52w).toBeNull();
    }
  });

  it("formatIndexValue renders Unavailable for null", () => {
    expect(formatIndexValue(null)).toBe("Unavailable");
    expect(formatIndexValue(24850)).toBe("24,850");
  });

  it("getMarketSummary reports UNAVAILABLE (null) up/down counts on null data — never a measured zero", () => {
    const summary = getMarketSummary();
    // S0G audit (C1): with no observations the counts are null
    // (unavailable) — 0 would be a fabricated "everything fell".
    expect(summary.indianUp).toBeNull();
    expect(summary.indianDown).toBeNull();
    expect(summary.foreignUp).toBeNull();
    expect(summary.foreignDown).toBeNull();
    // S0G-2: COMMODITIES are null too — unavailable, not zero.
    expect(summary.commUp).toBeNull();
    expect(summary.commDown).toBeNull();
  });

  it("CRYPTO_ONCHAIN carries no ungrounded numeric metrics (all null until a sourced feed lands)", () => {
    expect(Object.keys(CRYPTO_ONCHAIN).sort()).toEqual(CRYPTO_ASSETS.map((c) => c.symbol).sort());
    for (const [symbol, row] of Object.entries(CRYPTO_ONCHAIN)) {
      // Dominance derives from caps; with every cap unobserved it is
      // null too — never a fabricated 0.0%.
      expect(row.dominance, `${symbol} dominance`).toBeNull();
      for (const field of ["fundingRate", "openInterest", "exchangeNetflow", "mvrv", "tvl", "activeAddresses"] as const) {
        expect(row[field] ?? null, `${symbol}.${field}`).toBeNull();
      }
    }
  });

  it("getCryptoMetrics reports a fully unavailable whole response on unobserved data — never measured zeros", () => {
    const m = getCryptoMetrics();
    expect(m.totalMarketCap).toBeNull();
    expect(m.totalVolume).toBeNull();
    expect(m.avgChange24h).toBeNull();
    expect(m.avgRSI).toBeNull();
    expect(m.gainers).toBeNull();
    expect(m.losers).toBeNull();
    expect(m.sentiment).toBe("UNAVAILABLE");
  });

  it("S0G-2: commodity and forex scorers return score null on unobserved seed rows", () => {
    const gold = COMMODITIES.find((c) => c.symbol === "GOLD")!;
    expect(scoreGoldRishi(gold).score).toBeNull();
    expect(scoreCrudeRishi(gold).score).toBeNull();
    expect(scoreRayDalio(gold).score).toBeNull();
  });

  // C37 (2026-12-25): the whole-universe sweep — every record of every
  // affected asset class, every scorer in its family, cross-field
  // consistency of the null seed, and scorer eligibility. The auditor
  // found the GOLD-only spot checks insufficient: a wrong-fields sweep
  // once read "0 failures over 0 records" and counted nothing.
  it("C37: every bond record x every bond scorer returns null (15 records x 5 scorers)", () => {
    expect(BONDS.length).toBe(15);
    expectAllNull(BONDS, {
      buffett: scoreBuffettBond,
      dalio: scoreDalioBond,
      graham: scoreGrahamBond,
      lynch: scoreLynchBond,
      marks: scoreMarksBond,
    });
  });

  it("C37: every crypto record x every crypto scorer returns null (12 records x 6 scorers)", () => {
    expect(CRYPTO_ASSETS.length).toBe(12);
    expectAllNull(CRYPTO_ASSETS, {
      bitcoin: scoreBitcoinMaximalist,
      ethereum: scoreEthereumProtocol,
      defi: scoreDeFiYieldFarmer,
      saylor: scoreMichaelSaylor,
      satoshi: scoreSatoshiBodhi,
      vitalik: scoreVitalikVeda,
    });
  });

  it("C37: every commodity record x every commodity scorer returns null (23 records x 6 scorers)", () => {
    // Commodities unified v4 (2027-01-02): registry 17 → 23 (nine MCX rows).
    expect(COMMODITIES.length).toBe(23);
    expectAllNull(COMMODITIES, {
      gold: scoreGoldRishi,
      crude: scoreCrudeRishi,
      silver: scoreSilverRishi,
      jimrogers: scoreJimRogers,
      danielyergin: scoreDanielYergin,
      rickrule: scoreRickRule,
    });
  });

  it("C37: every forex pair x every forex scorer returns null via the CommodityData adaptation", () => {
    expect(FOREX_PAIRS.length).toBeGreaterThan(0);
    expectAllNull(FOREX_PAIRS.map(forexAsCommodity), {
      dalio: scoreRayDalio,
      druckenmiller: scoreDruckenmiller,
      soros: scoreGeorgeSoros,
      paultudjones: scorePaulTudorJones,
    });
  });

  it("C37: every bond/forex/commodity seed record is cross-field consistent (all market numerics null)", () => {
    const bondNumeric = ["coupon", "couponRate", "ytm", "price", "duration", "spread"] as const;
    for (const b of BONDS) {
      for (const f of bondNumeric) expect(b[f], `bond ${b.symbol}.${f}`).toBeNull();
      // Structural tenor stays a number (definitional from maturityDate).
      expect(typeof b.maturityYears).toBe("number");
    }
    const fxNumeric = [
      "rate", "spotRate", "bid", "ask", "spread", "change", "changePct",
      "change24h", "high52w", "low52w", "volatility", "volume24h",
      "forward1M", "forward3M", "forward6M", "forward1Y", "forward12M",
      "pppRate", "pppValue",
    ] as const;
    for (const p of FOREX_PAIRS) {
      for (const f of fxNumeric) expect(p[f], `fx ${p.symbol}.${f}`).toBeNull();
      expect(p.interestDiff.base).toBeNull();
      expect(p.interestDiff.quote).toBeNull();
      expect(p.interestDiff.diff).toBeNull();
    }
    const commNumeric = [
      "price", "change", "changePct", "high52w", "low52w", "contango",
      "supercycleScore", "inventoryDays", "inventoryVs5YAvg",
      "productionCost", "costMargin", "seasonalityIndex", "usdCorrelation",
    ] as const;
    for (const c of COMMODITIES) {
      for (const f of commNumeric) expect(c[f] ?? null, `commodity ${c.symbol}.${f}`).toBeNull();
    }
  });

  it("C37: no market-facing field of any affected seed record is a non-null number", () => {
    const universes: Array<[string, Record<string, unknown>[]]> = [
      ["bond", BONDS as unknown as Record<string, unknown>[]],
      ["forex", FOREX_PAIRS as unknown as Record<string, unknown>[]],
      ["commodity", COMMODITIES as unknown as Record<string, unknown>[]],
      ["crypto", CRYPTO_ASSETS as unknown as Record<string, unknown>[]],
      ["index", [...INDIAN_INDEXES, ...GLOBAL_INDEXES] as unknown as Record<string, unknown>[]],
    ];
    const numericKeys = [
      "price", "spotRate", "bid", "ask", "spread", "change", "changePct",
      "change24h", "high52w", "low52w", "volatility", "volume24h",
      "coupon", "couponRate", "ytm", "duration", "marketCap", "fdv",
      "circulatingSupply", "totalSupply", "maxSupply", "ath", "atl",
      "rsi", "pe", "pb", "dividend", "value",
    ];
    const offenders: string[] = [];
    for (const [label, rows] of universes) {
      for (const row of rows) {
        for (const k of numericKeys) {
          const v = row[k];
          if (typeof v === "number") offenders.push(`${label}:${String(row.symbol)}.${k}=${v}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("Auditor HOLD 2026-12-25 — percent/absolute separation (C1)", () => {
  // The wire normalizer (hooks/useLivePrices.normalizeBatchEntry) already
  // keeps `change` (absolute) and `changePercent24h` (percent) apart —
  // pinned behaviorally by test/livePrices.null.test.ts. The defect was
  // in the PAGE components, which re-aliased the absolute field into a
  // percent display. These source pins (repo precedent: the
  // crypto.dominance source scan) fail if any page reads the bare
  // absolute `change` again; bite controls prove the patterns detect
  // the pre-fix lines.
  const BARE_CHANGE = /\.change(?![A-Za-z0-9])/;
  const PRE_FIX_ALIAS_LINES = [
    "typeof liveData.change === 'number'",
    "typeof liveEntry?.change === 'number' ? liveEntry.change : null",
    "(typeof liveData.change === 'number' ? liveData.change : null)",
  ];

  it("bite control: the bare-change pattern detects every pre-fix alias line", () => {
    for (const line of PRE_FIX_ALIAS_LINES) {
      expect(BARE_CHANGE.test(line), `pattern must detect: ${line}`).toBe(true);
    }
    expect(BARE_CHANGE.test("liveData.changePercent24h")).toBe(false);
    expect(BARE_CHANGE.test("stat.data.change24h")).toBe(false);
  });

  it.each([
    "app/crypto/page.tsx",
    "app/commodities/page.tsx",
    "app/forex/page.tsx",
  ])("%s never reads the bare absolute `change` field", (file) => {
    const src = readFileSync(file, "utf8");
    const hits = src.split("\n").filter((l) => BARE_CHANGE.test(l));
    expect(hits, `${file} bare-change reads:\n${hits.join("\n")}`).toEqual([]);
  });

  it.each([
    "app/crypto/page.tsx",
    "app/commodities/page.tsx",
    "app/forex/page.tsx",
  ])("%s renders percent only from changePercent24h (positive control)", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).toContain("changePercent24h");
  });
});

describe("Auditor HOLD 2026-12-25 — FX bid/ask/spread are never fabricated (C36)", () => {
  const page = () => readFileSync("app/forex/page.tsx", "utf8");

  it("bite control: the fabrication patterns detect the pre-fix zero-spread fallback", () => {
    const preFix = "bid: liveSpot - spread / 2, ask: liveSpot + spread / 2";
    expect(/liveSpot\s*-\s*spread\s*\//.test(preFix)).toBe(true);
    const preFix2 = "const spread = pair.spread ?? (pair.ask !== null && pair.bid !== null ? pair.ask - pair.bid : 0);";
    expect(/:\s*0\s*\)\s*;/.test(preFix2)).toBe(true);
  });

  it("the forex page never derives bid/ask from the live spot", () => {
    const src = page();
    expect(/liveSpot\s*-\s*spread/.test(src)).toBe(false);
    expect(/liveSpot\s*\+\s*spread/.test(src)).toBe(false);
    expect(/spread\s*\/\s*2/.test(src)).toBe(false);
  });

  it("the forex page keeps the seed bid/ask/spread verbatim (null stays null)", () => {
    const src = page();
    expect(src).toContain("bid: pair.bid");
    expect(src).toContain("ask: pair.ask");
    expect(src).toContain("spread: pair.spread");
  });

  it("C36 cross-field: with every FX seed bid/ask/spread null, no pair can satisfy ask-bid=spread arithmetic on fabricated numbers", () => {
    for (const p of FOREX_PAIRS) {
      const arithmeticPossible = p.bid !== null && p.ask !== null && p.spread !== null;
      expect(arithmeticPossible, `${p.symbol} must not present a fabricated spread`).toBe(false);
      if (p.bid !== null && p.ask !== null) {
        expect(p.ask - p.bid).toBe(p.spread);
      }
    }
  });
});

describe("Auditor HOLD 2026-12-25 — partial-coverage aggregates (C1/C37)", () => {
  const mixedCrypto = CRYPTO_ASSETS.map((c, i) =>
    i === 0
      ? { ...c, marketCap: 1950, volume24h: 40, change24h: 2.5, rsi: 65 }
      : { ...c },
  );
  const completeCrypto = CRYPTO_ASSETS.map((c, i) => ({
    ...c,
    marketCap: 100 * (i + 1),
    volume24h: 10,
    change24h: i % 2 === 0 ? 2 : -1,
    rsi: 50,
  }));

  it("getCryptoMetrics: a 1-of-12 observed subset is NEVER summed/averaged as the whole universe", () => {
    const m = getCryptoMetrics(mixedCrypto);
    expect(m.totalMarketCap).toBeNull();
    expect(m.totalVolume).toBeNull();
    expect(m.avgChange24h).toBeNull();
    expect(m.avgRSI).toBeNull();
    expect(m.gainers).toBeNull();
    expect(m.losers).toBeNull();
    expect(m.sentiment).toBe("UNAVAILABLE");
    // Partial coverage is EXPOSED, never silent (numerator/denominator).
    expect(m.coverage.marketCaps).toEqual({ observed: 1, total: 12 });
    expect(m.coverage.changes).toEqual({ observed: 1, total: 12 });
  });

  it("getCryptoMetrics: complete coverage computes the exact whole-universe figures (positive control)", () => {
    const m = getCryptoMetrics(completeCrypto);
    expect(m.totalMarketCap).toBe(100 * (12 * 13) / 2); // 7800
    expect(m.totalVolume).toBe(120);
    expect(m.avgChange24h).toBe(0.5); // six +2, six -1
    expect(m.avgRSI).toBe(50);
    expect(m.gainers).toBe(6);
    expect(m.losers).toBe(6);
    expect(m.sentiment).toBe("NEUTRAL");
    expect(m.coverage.marketCaps).toEqual({ observed: 12, total: 12 });
  });

  it("assetDominance: a missing constituent cap is unavailable, never zero", () => {
    expect(assetDominance("BTC", mixedCrypto)).toBeNull();
    expect(assetDominance("SOL", mixedCrypto)).toBeNull();
    // Complete synthetic universe: exact 1-dp math (positive control).
    // caps are 100..1200, total 7800 → BTC 100/7800 = 1.3%.
    expect(assetDominance("BTC", completeCrypto)).toBe(1.3);
    expect(assetDominance("NOPE", completeCrypto)).toBeNull();
  });

  it("MARKET_DOMINANCE.others: null while any constituent cap is unobserved (seed state)", () => {
    expect(MARKET_DOMINANCE.others).toBeNull();
    expect(MARKET_DOMINANCE.btc).toBeNull();
    expect(MARKET_DOMINANCE.eth).toBeNull();
    expect(MARKET_DOMINANCE.bnb).toBeNull();
  });

  it("getMarketSummary: incomplete groups are null with exposed coverage; complete groups count exactly", () => {
    const mixedIndian = INDIAN_INDEXES.map((r, i) => (i === 0 ? { ...r, changePct: 1.5 } : { ...r }));
    const s = getMarketSummary(mixedIndian);
    expect(s.indianUp).toBeNull();
    expect(s.indianDown).toBeNull();
    expect(s.coverage.indian).toEqual({ observed: 1, total: INDIAN_INDEXES.length });

    const completeIndian = INDIAN_INDEXES.map((r, i) => ({ ...r, changePct: i % 2 === 0 ? 1 : -2 }));
    const s2 = getMarketSummary(completeIndian);
    const n = INDIAN_INDEXES.length;
    expect(s2.indianUp).toBe(Math.ceil(n / 2));
    expect(s2.indianDown).toBe(Math.floor(n / 2));
    expect(s2.coverage.indian).toEqual({ observed: n, total: n });
  });
});

describe("Auditor HOLD 2026-12-25 — CACHED is never labelled LIVE (C35 presentation)", () => {
  // #503 separated STATIC onto referencePrice, but CACHED replays remain
  // on the positive-price observation channel — so every `price > 0`
  // predicate that labels LIVE also lights up for a stale replay.
  // lib/pricePresentation.presentationState() already separates the
  // states; these pins require the three pages in this diff to USE it
  // (via the chip mapper) instead of positive-price predicates, and
  // require ProvenanceChip to carry a distinct CACHED state.
  it("bite control: the hardcoded-live pattern detects the pre-fix chip sites", () => {
    expect(/<ProvenanceChip state="live"/.test('<ProvenanceChip state="live" />')).toBe(true);
    expect(/state=\{statIsLive \? 'live' : 'reference'\}/.test("state={statIsLive ? 'live' : 'reference'}")).toBe(true);
  });

  it("ProvenanceChip carries a distinct CACHED state (not relabelled live/reference)", () => {
    const src = readFileSync("components/shared/ProvenanceChip.tsx", "utf8");
    expect(src).toContain("'cached'");
    expect(src).toContain("label: 'CACHED'");
  });

  it("the chip mapper never collapses cached/static into live", async () => {
    const { chipStateForPresentation } = await import("@/components/shared/ProvenanceChip");
    expect(chipStateForPresentation("live")).toBe("live");
    expect(chipStateForPresentation("cached")).toBe("cached");
    expect(chipStateForPresentation("derived")).toBe("derived");
    expect(chipStateForPresentation("static")).toBe("reference");
    expect(chipStateForPresentation("unavailable")).toBe("unavailable");
    expect(chipStateForPresentation("loading")).toBe("unavailable");
  });

  it.each([
    "app/crypto/page.tsx",
    "app/commodities/page.tsx",
    "app/forex/page.tsx",
  ])("%s labels prices via presentationState, not positive-price predicates (positive control)", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).toContain("presentationState(");
    expect(src).toContain("chipStateForPresentation(");
    // The pre-fix LIVE header counted price>0 entries as LIVE.
    expect(src).not.toContain("`LIVE ${observedCount}/");
  });

  it("no page in this diff hardcodes a LIVE chip on a price path", () => {
    for (const file of ["app/crypto/page.tsx", "app/commodities/page.tsx"]) {
      const src = readFileSync(file, "utf8");
      const hits = src.split("\n").filter((l) => /<ProvenanceChip state="live"/.test(l));
      expect(hits, `${file} hardcoded LIVE chips:\n${hits.join("\n")}`).toEqual([]);
    }
  });
});

describe("S0G-2 — no positive investment-advice claims in UI copy", () => {
  it("ChatClient no longer promises investment advice (factual wording)", () => {
    const src = readFileSync("components/chat/ChatClient.tsx", "utf8");
    expect(src).not.toMatch(/Get investment advice/i);
    expect(src).toMatch(/Factual market data and analysis/);
  });
});
