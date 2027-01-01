import { describe, expect, it } from "vitest";
import { EMPTY_LENS_CONTEXT, curveSlopePct, lensReads, lensTakeaway, type LensContext } from "../lib/pulse/lens";
import { LENS_ORDER, isLensKey, parseLensKey } from "../lib/economistLens";
import { buildRrgBoard, rrgProxyPoint, rrgQuadrantLabel, RRG_LIMITATION } from "../lib/pulse/rrg";
import { buildYieldCurve, yieldPoint, YIELD_FRESHNESS_MS } from "../lib/pulse/yieldCurve";
import { fxShock, fxSectorImpact, clampShock, FX_SHOCK_RANGE } from "../lib/pulse/fxShock";
import { pulseRegistryEntries, weakestState, PULSE_METRIC_VERSION } from "../lib/pulse/registry";
import { METRIC_REGISTRY_FIELDS } from "../lib/lab/metricRegistry";
import { computePulseMood } from "../lib/pulse/mood";

const NOW = Date.parse("2026-12-30T04:00:00Z");

const ctx: LensContext = {
  us10yPct: 5.04,
  us2yPct: 4.85,
  usdinr: 93.567,
  usdinrChangePct: 0.093,
  moodScore: 28,
  topSector: { name: "Pharma", changePct: 0.54 },
  worstSector: { name: "Realty", changePct: -0.86 },
};

describe("v8.1 Economist Lens (lib/pulse/lens.ts)", () => {
  it("exposes exactly none / all / hayek / friedman / keynes — the shared vocabulary", () => {
    expect([...LENS_ORDER]).toEqual(["none", "all", "hayek", "friedman", "keynes"]);
    expect(isLensKey("hayek")).toBe(true);
    expect(isLensKey("Hayek")).toBe(false);
    expect(isLensKey("marx")).toBe(false);
  });

  it("normalises a persisted value: the pre-unification capitalised labels are accepted, anything else is none", () => {
    expect(parseLensKey("Hayek")).toBe("hayek");
    expect(parseLensKey("none")).toBe("none");
    expect(parseLensKey("Marx")).toBe("none");
    expect(parseLensKey(null)).toBe("none");
  });

  it("none yields no read; all yields all three; a named lens yields only itself", () => {
    expect(lensTakeaway("none", ctx)).toEqual([]);
    expect(lensTakeaway("all", ctx).map((r) => r.lens)).toEqual(["hayek", "friedman", "keynes"]);
    expect(lensTakeaway("keynes", ctx).map((r) => r.lens)).toEqual(["keynes"]);
  });

  it("anchors every read to the observed values", () => {
    const [hayek, friedman, keynes] = lensReads(ctx);
    expect(hayek.text).toContain("5.04%");
    expect(hayek.text).toContain("+0.19 pts");
    expect(hayek.text).toContain("93.5670");
    expect(friedman.text).toContain("above 5%");
    expect(keynes.text).toContain("28/100");
    expect(keynes.text).toContain("Pharma (+0.54%)");
    expect(keynes.text).toContain("Realty (−0.86%)");
    for (const r of lensReads(ctx)) expect(r.simulated).toBe(true);
  });

  it("never invents a number when an input was not observed", () => {
    const reads = lensReads(EMPTY_LENS_CONTEXT);
    for (const r of reads) {
      expect(r.text).toContain("not observed right now");
      expect(r.text).not.toMatch(/\d\.\d/);
    }
    expect(curveSlopePct(EMPTY_LENS_CONTEXT)).toBeNull();
    expect(curveSlopePct({ ...ctx, us2yPct: null })).toBeNull();
  });

  it("is deterministic for the same inputs", () => {
    expect(JSON.stringify(lensReads(ctx))).toBe(JSON.stringify(lensReads(ctx)));
  });
});

describe("v8.1 four-quadrant rotation board (lib/pulse/rrg.ts)", () => {
  const bench = { last: 25363.35, open: 25322.3, changePct: 0.35 };
  const sectors = [
    { sector: "IT", last: 32101.55, open: 31853.75, changePct: 1.1 },
    { sector: "Pharma", last: 31516.1, open: 31692.45, changePct: -0.58 },
    { sector: "Realty", last: 921.3, open: 916.9, changePct: 0.57 },
    { sector: "Banking", last: 63110.65, open: 63037.95, changePct: 0.42 },
  ];

  it("computes the proxy axes from observed values only", () => {
    const p = rrgProxyPoint(sectors[0], bench);
    expect(p).not.toBeNull();
    expect(p!.rs).toBeCloseTo(1.1 - 0.35, 10);
    // intraday: sector (32101.55-31853.75)/31853.75 vs bench (25363.35-25322.3)/25322.3
    expect(p!.momentum).toBeCloseTo(((32101.55 - 31853.75) / 31853.75 - (25363.35 - 25322.3) / 25322.3) * 100, 10);
  });

  it("places each sector in a quadrant by the sign of its two axes", () => {
    const board = buildRrgBoard({ sectors, benchmark: bench });
    expect(board).not.toBeNull();
    expect(board!.mode).toBe("SIMULATED");
    const by = Object.fromEntries(board!.points.map((p) => [p.sector, p.quadrant]));
    expect(by.IT).toBe("leading"); // rs>0, momentum>0
    expect(by.Pharma).toBe("lagging"); // rs<0, momentum<0
    expect(by.Realty).toBe("leading"); // rs>0 (0.22), momentum>0
    expect(by.Banking).toBe("weakening"); // rs>0 (0.07), intraday lags the index
    expect(rrgQuadrantLabel("improving")).toBe("Improving");
    expect(RRG_LIMITATION).toContain("SIMULATED");
    expect(RRG_LIMITATION).toContain("Not a true RRG");
  });

  it("is honest when observations are missing (null, never 0)", () => {
    expect(buildRrgBoard({ sectors: [], benchmark: bench })).toBeNull();
    expect(buildRrgBoard({ sectors, benchmark: null })).toBeNull();
    expect(rrgProxyPoint({ sector: "X", last: null, open: 1, changePct: 1 }, bench)).toBeNull();
    expect(rrgProxyPoint({ sector: "X", last: 1, open: 0, changePct: 1 }, bench)).toBeNull();
    const board = buildRrgBoard({
      sectors: [{ sector: "X", last: 1, open: 1, changePct: null }],
      benchmark: bench,
    });
    expect(board).toBeNull();
  });

  it("keeps every point inside the frame extent", () => {
    const board = buildRrgBoard({ sectors, benchmark: bench })!;
    for (const p of board.points) {
      expect(Math.abs(p.rs)).toBeLessThanOrEqual(board.extent.x);
      expect(Math.abs(p.momentum)).toBeLessThanOrEqual(board.extent.y);
    }
  });
});

describe("v8.1 yield curve (lib/pulse/yieldCurve.ts)", () => {
  const quotes = {
    US3MTB: { price: 4.21, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    US2Y: { price: 4.85, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    US5Y: { price: 4.87, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    US10Y: { price: 5.04, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    US30Y: { price: 5.44, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    IN10YS: { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00+00:00" },
  };

  it("orders the US tenors and computes 2s10s and the India–US spread", () => {
    const c = buildYieldCurve(quotes, NOW);
    expect(c.us.map((p) => p.tenor)).toEqual(["3M", "2Y", "5Y", "10Y", "30Y"]);
    expect(c.slope2s10s).toBe(0.19);
    expect(c.indiaUsSpread).toBe(1.8);
  });

  it("badges a stale observation (IN 10Y proxy observed months ago) and marks the proxy DERIVED", () => {
    const c = buildYieldCurve(quotes, NOW);
    expect(c.in10y?.state).toBe("STALE");
    expect(c.in10y?.stale).toBe(true);
    expect(c.in10y?.derivation).toBe("DERIVED");
    expect(c.us.every((p) => p.state === "CACHED" && p.stale === false && p.derivation === "DIRECT")).toBe(true);
  });

  it("rejects values that are not yields and missing quotes", () => {
    expect(yieldPoint("10Y", "US10Y", { price: 2461 }, NOW)).toBeNull();
    expect(yieldPoint("10Y", "US10Y", { price: 0 }, NOW)).toBeNull();
    expect(yieldPoint("10Y", "US10Y", { price: -1 }, NOW)).toBeNull();
    expect(yieldPoint("10Y", "US10Y", null, NOW)).toBeNull();
    expect(yieldPoint("10Y", "US10Y", { price: "5.04" }, NOW)?.yieldPct).toBe(5.04);
  });

  it("resolves the badge through the registry: an unstamped cached observation is UNAVAILABLE and is not plotted", () => {
    expect(yieldPoint("10Y", "US10Y", { price: 5.04, status: "CACHED" }, NOW)?.state).toBe("UNAVAILABLE");
    expect(yieldPoint("10Y", "US10Y", { price: 5.04, status: "LIVE" }, NOW)?.state).toBe("LIVE");
    expect(yieldPoint("10Y", "US10Y", { price: 5.04, status: "DELAYED", observedAt: new Date(NOW).toISOString() }, NOW)?.state).toBe("DELAYED");
    expect(yieldPoint("10Y", "US10Y", { price: 5.04, status: "CACHED", observedAt: "garbage" }, NOW)?.state).toBe("UNAVAILABLE");
    expect(buildYieldCurve({ US10Y: { price: 5.04, status: "CACHED" } }, NOW).us).toHaveLength(0);
    // a LIVE claim past the budget still downgrades to STALE (registry rule 1)
    expect(yieldPoint("10Y", "US10Y", { price: 5.04, status: "LIVE", observedAt: "2026-08-01" }, NOW)?.state).toBe("STALE");
  });

  it("respects the freshness budget at the boundary", () => {
    const at = new Date(NOW - YIELD_FRESHNESS_MS).toISOString();
    expect(yieldPoint("10Y", "US10Y", { price: 5, status: "CACHED", observedAt: at }, NOW)?.state).toBe("CACHED");
    const past = new Date(NOW - YIELD_FRESHNESS_MS - 1000).toISOString();
    expect(yieldPoint("10Y", "US10Y", { price: 5, status: "CACHED", observedAt: past }, NOW)?.state).toBe("STALE");
  });

  it("returns null spreads when a tenor is missing", () => {
    const c = buildYieldCurve({ US10Y: quotes.US10Y }, NOW);
    expect(c.slope2s10s).toBeNull();
    expect(c.indiaUsSpread).toBeNull();
    expect(c.us).toHaveLength(1);
    const empty = buildYieldCurve(null, NOW);
    expect(empty.us).toEqual([]);
    expect(empty.in10y).toBeNull();
  });
});

describe("v8.1 USD/INR shock slider (lib/pulse/fxShock.ts)", () => {
  const matrix = [
    { sector: "IT", inrDepreciation1pct: 1.8, inrAppreciation1pct: -1.8, netBias: "Benefits from Weak INR" },
    { sector: "Banking", inrDepreciation1pct: 0, inrAppreciation1pct: 0, netBias: "Neutral" },
    { sector: "Auto", inrDepreciation1pct: -0.8, inrAppreciation1pct: 0.8, netBias: "Benefits from Strong INR" },
  ];

  it("scales the published per-1% sensitivities linearly and shifts the FX level", () => {
    const r = fxShock(matrix, 5, 93.567);
    expect(r.shockPct).toBe(5);
    expect(r.shockedUsdInr).toBe(98.2454);
    expect(r.impacts.find((i) => i.sector === "IT")).toMatchObject({ impactPct: 9, direction: "tailwind" });
    expect(r.impacts.find((i) => i.sector === "Auto")).toMatchObject({ impactPct: -4, direction: "headwind" });
    expect(r.impacts.find((i) => i.sector === "Banking")).toMatchObject({ impactPct: 0, direction: "neutral" });
    expect(r.basis).toBe("heuristic");
  });

  it("uses the appreciation column when the rupee strengthens", () => {
    const r = fxShock(matrix, -3, 93.567);
    expect(r.impacts.find((i) => i.sector === "IT")?.impactPct).toBe(-5.4);
    expect(r.impacts.find((i) => i.sector === "Auto")?.impactPct).toBe(2.4);
    expect(r.shockedUsdInr).toBe(90.76);
  });

  it("clamps the slider to its published range and never fabricates an FX level", () => {
    expect(clampShock(99)).toBe(FX_SHOCK_RANGE.max);
    expect(clampShock(-99)).toBe(FX_SHOCK_RANGE.min);
    // owner directive 2027-01-01: half-percent steps — 2.6 snaps to the grid (2.5)
    expect(clampShock(2.6)).toBe(2.5);
    expect(clampShock(NaN)).toBe(0);
    const r = fxShock(matrix, 5, null);
    expect(r.shockedUsdInr).toBeNull();
    expect(r.baseUsdInr).toBeNull();
    expect(r.impacts).toHaveLength(3);
    expect(fxSectorImpact(matrix[0], 0).direction).toBe("neutral");
  });
});

describe("v8.1 nine-field registry entries for Economy Plus (lib/pulse/registry.ts)", () => {
  const quotes = {
    US2Y: { price: 4.85, status: "CACHED", source: "fred-csv", observedAt: "2026-12-29" },
    US10Y: { price: 5.04, status: "CACHED", source: "fred-csv", observedAt: "2026-12-28" },
    IN10YS: { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00+00:00" },
  };
  const base = { rotation: { placed: 4, benchmark: "NIFTY 50", observedAt: "2026-12-30T03:59:00Z" }, lensStamps: ["2026-12-28", "2026-12-30T03:59:00Z"] } as const;

  it("publishes the five derived metrics, each with all nine fields", () => {
    const entries = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), ...base });
    expect(entries.map((e) => e.metric_id)).toEqual(["pulse.yield.2s10s", "pulse.yield.inUs10y", "pulse.rotation.board", "pulse.lens.reads", "pulse.fx.sensitivity"]);
    for (const e of entries) {
      for (const f of METRIC_REGISTRY_FIELDS) expect(e, `${e.metric_id} missing ${f}`).toHaveProperty(f);
      expect(e.version).toBe(PULSE_METRIC_VERSION);
      expect(e.limitations.length).toBeGreaterThan(10);
    }
  });

  it("a spread is only as current as its oldest input: the weakest input state governs", () => {
    const entries = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), ...base });
    const twoS = entries[0];
    expect(twoS.status).toEqual({ state: "CACHED", derived: true });
    expect(twoS.as_of).toBe("2026-12-28"); // the older of 12-28 and 12-29 governs
    expect(twoS.confidence).toEqual({ inputs_observed_pct: 100 });
    // IN 10Y was observed in August → STALE, and the spread inherits it
    expect(entries[1].status.state).toBe("STALE");
    expect(entries[1].as_of).toBe("2026-08-01T00:00:00+00:00");
    expect(entries[1].source).toBe("yahoo-etf-proxy / fred-csv");
  });

  it("a metric whose input was not observed is published as UNAVAILABLE, never dropped or zero-filled", () => {
    const entries = pulseRegistryEntries({ curve: buildYieldCurve({ US10Y: quotes.US10Y }, NOW), ...base });
    expect(entries[0].status).toEqual({ state: "UNAVAILABLE", derived: true });
    expect(entries[0].confidence).toEqual({ inputs_observed_pct: 50 });
    expect(entries[1].status.state).toBe("UNAVAILABLE");
    const none = pulseRegistryEntries({ curve: buildYieldCurve(null, NOW), ...base });
    expect(none[0].as_of).toBe("not observed");
    expect(none[0].source).toBe("quote surface /api/prices");
  });

  it("the rotation board is SIMULATED when sectors are placed and UNAVAILABLE when none are", () => {
    const placed = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), ...base })[2];
    expect(placed.status).toEqual({ state: "SIMULATED", derived: true });
    expect(placed.limitations).toContain("Not a true RRG");
    expect(placed.confidence).toEqual({ sectors_placed: 4 });
    expect(placed.as_of).toBe("2026-12-30T03:59:00Z");
  });

  // The rotation summary the page hands the registry, derived ONLY from a
  // built board — never hand-shaped — so an empty payload cannot be
  // mis-typed into a placed board.
  const OBSERVED_AT = "2026-12-30T03:59:00Z";
  const bench = { last: 25363.35, open: 25322.3, changePct: 0.35 };
  const sectors = [
    { sector: "IT", last: 32101.55, open: 31853.75, changePct: 1.1 },
    { sector: "Pharma", last: 31516.1, open: 31692.45, changePct: -0.58 },
    { sector: "Realty", last: 921.3, open: 916.9, changePct: 0.57 },
    { sector: "Banking", last: 63110.65, open: 63037.95, changePct: 0.42 },
  ];
  function rotationFrom(payload: Parameters<typeof buildRrgBoard>[0]) {
    const board = buildRrgBoard(payload);
    return {
      board,
      rotation: { placed: board?.points.length ?? 0, benchmark: board ? "NIFTY 50" : null, observedAt: board ? OBSERVED_AT : null },
    };
  }

  it("DETERMINISTIC: an explicit empty payload yields no board and an UNAVAILABLE registry entry — never a placed one", () => {
    const empties: Array<Parameters<typeof buildRrgBoard>[0]> = [
      { sectors: [], benchmark: null },                     // nothing observed at all
      { sectors: [], benchmark: bench },                    // benchmark observed, zero sectors
      { sectors: [{ sector: "X", last: null, open: null, changePct: null }], benchmark: bench }, // a row with no observations
      { sectors: Array.from({ length: 11 }, (_, i) => ({ sector: `S${i}`, last: null, open: null, changePct: null })), benchmark: bench }, // 11 unobserved rows
    ];
    for (const payload of empties) {
      const { board, rotation } = rotationFrom(payload);
      expect(board).toBeNull();
      expect(rotation).toEqual({ placed: 0, benchmark: null, observedAt: null });
      const entry = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), rotation, lensStamps: [] })[2];
      expect(entry.status).toEqual({ state: "UNAVAILABLE", derived: true });
      expect(entry.confidence).toEqual({ sectors_placed: 0 });
      expect(entry.as_of).toBe("not observed");
    }
  });

  it("POSITIVE CONTROL: 11 observed sector rows produce an 11-point board that is honestly labelled SIMULATED", () => {
    const observed = ["Pharma", "Auto", "Midcap", "FMCG", "IT", "Energy", "Infra", "Metal", "Banking", "Realty", "Oil & Gas"].map((sector, i) => ({
      sector,
      last: 1000 + i * 10,
      open: 1000 + i * 10 - (i % 3 === 0 ? 2 : -1.5),
      changePct: i % 2 === 0 ? 0.4 + i * 0.01 : -(0.2 + i * 0.01),
    }));
    const { board, rotation } = rotationFrom({ sectors: observed, benchmark: bench });
    expect(board).not.toBeNull();
    expect(board!.points).toHaveLength(11);
    expect(board!.mode).toBe("SIMULATED");
    for (const pt of board!.points) {
      expect(Number.isFinite(pt.rs)).toBe(true);
      expect(Number.isFinite(pt.momentum)).toBe(true);
      expect(["leading", "improving", "weakening", "lagging"]).toContain(pt.quadrant);
    }
    const entry = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), rotation, lensStamps: [] })[2];
    expect(entry.status).toEqual({ state: "SIMULATED", derived: true });
    expect(entry.confidence).toEqual({ sectors_placed: 11 });
    expect(entry.as_of).toBe(OBSERVED_AT);
    expect(entry.limitations).toBe(RRG_LIMITATION);
  });

  it("SIMULATED ≠ HISTORICAL: the proxy board never presents itself as a true relative-strength-momentum RRG", () => {
    const { board } = rotationFrom({ sectors, benchmark: bench });
    expect(board!.mode).toBe("SIMULATED");
    expect(Object.keys(board!)).not.toContain("rsMomentum");
    expect(RRG_LIMITATION).toContain("Not a true RRG");
    expect(RRG_LIMITATION).toContain("no historical relative-strength series");
    expect(RRG_LIMITATION).toContain("RS-Momentum over a trailing window is unavailable");
  });

  it("the lens reads are always SIMULATED and the editorial FX matrix is REFERENCE with an unsourced stamp", () => {
    const [, , , lens, fx] = pulseRegistryEntries({ curve: buildYieldCurve(quotes, NOW), ...base });
    expect(lens.status).toEqual({ state: "SIMULATED", derived: true });
    expect(lens.limitations).toContain("not a real person's view");
    expect(lens.as_of).toBe("2026-12-28");
    expect(fx.status).toEqual({ state: "REFERENCE", derived: false });
    expect(fx.as_of).toBe("not sourced");
    expect(fx.limitations).toContain("not a measured elasticity");
  });

  it("orders the seven states from freshest to weakest", () => {
    expect(weakestState(["LIVE", "CACHED", "DELAYED"])).toBe("CACHED");
    expect(weakestState(["CACHED", "STALE"])).toBe("STALE");
    expect(weakestState(["STALE", "UNAVAILABLE"])).toBe("UNAVAILABLE");
    expect(weakestState([])).toBe("LIVE");
  });
});

describe("v8.1 market mood readout colours are theme tokens (WCAG AA on the light surface)", () => {
  const bands = ["Bullish", "Cautiously Bullish", "Neutral", "Cautiously Bearish", "Bearish"] as const;

  it("every band, and the unavailable state, draws its colour from a theme token — never a raw hex", () => {
    // fail-first: "Cautiously Bullish" (#34D399) and "Cautiously Bearish" (#FB923C) were raw hex;
    // the latter measured 2.26:1 on white under axe on CI
    for (const band of bands) {
      const m = computePulseMood({ score: 50, label: band } as never);
      expect(m.color, `${band} colour`).toMatch(/^var\(--[a-z-]+\)$/);
    }
    expect(computePulseMood(null).color).toMatch(/^var\(--[a-z-]+\)$/);
  });

  it("a breadth payload in the cautious-bearish band reads CAUTIOUSLY BEARISH", () => {
    const m = computePulseMood({ score: 43.75, label: "Cautiously Bearish" } as never);
    expect(m.label).toBe("CAUTIOUSLY BEARISH");
    expect(m.available).toBe(true);
  });
});
