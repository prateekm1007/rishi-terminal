/**
 * today-v7-unified-intelligence — the computed edition (hero + opening spread).
 *
 * The Rishi Today v7 prototype ships a FROZEN exemplar (a fixed snapshot of
 * 1 January 2027). The live page must never type those figures into source:
 * every sentence is COMPUTED from what the page's existing data sources
 * observed, and a missing input drops its clause — never a guess (C1/C36).
 *
 * Fail-first at origin/main 4fa4bc54: lib/today/edition.ts does not exist.
 */
import { describe, expect, it } from "vitest";
import { buildEdition, buildOpeningSpread, type ObservedMove } from "@/lib/today/edition";

const move = (pct: number | null, at: string | null): ObservedMove => ({ pct, at });
const NIFTY = move(-0.42, "Tue 13 Oct, 15:15 IST");
const LEADER = { symbol: "RELIANCE", move: move(3.25, "Tue 13 Oct, 15:45 IST") };
const LAGGARD = { symbol: "HDFCBANK", move: move(-1.1, "Tue 13 Oct, 15:45 IST") };
const WTI = { label: "WTI Crude", move: move(4.02, "Tue 13 Oct, 09:29 IST") };

describe("buildEdition — the hero is computed from the observed snapshot", () => {
  it("headline + deck quote the benchmark move, the selected spread and the largest cross-asset move", () => {
    const e = buildEdition({ benchmark: NIFTY, benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI });
    expect(e.generic).toBe(false);
    expect(e.headline).toContain("RELIANCE");
    expect(e.headline).toContain("HDFCBANK");
    expect(e.deck).toContain("NIFTY 50");
    expect(e.deck).toContain("0.42");
    expect(e.deck).toContain("3.25");
    expect(e.deck).toContain("1.10");
    expect(e.deck).toContain("WTI Crude");
    expect(e.deck).toContain("4.02");
    // every clause keeps its own clock
    expect(e.deck).toContain("15:15 IST");
    expect(e.deck).toContain("15:45 IST");
    expect(e.deck).toContain("09:29 IST");
    expect(e.deck).toContain("Each figure keeps its own timestamp.");
  });

  it("the four 'tape at a glance' figures each carry their own observation time — the index shows no LEVEL (one NIFTY 50 level per page)", () => {
    const e = buildEdition({ benchmark: NIFTY, benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI });
    expect(e.stats.map((s) => s.label)).toEqual(["NIFTY 50", "RELIANCE", "HDFCBANK", "WTI Crude"]);
    expect(e.stats[0]!.small).toContain("15:15 IST");
    expect(e.stats[1]!.small).toContain("15:45 IST");
    expect(e.stats[3]!.small).toContain("09:29 IST");
    expect(e.stats[0]!.big).toContain("0.42");
    expect(e.stats[0]!.level).toBeNull();
  });

  it("a missing input drops its clause — never a zero, never a plausible number", () => {
    const e = buildEdition({ benchmark: NIFTY, benchmarkLabel: "NIFTY 50", leader: null, laggard: LAGGARD, crossAsset: null });
    expect(e.headline).not.toContain("RELIANCE");
    expect(e.deck).not.toContain("WTI");
    expect(e.deck).not.toContain("0.00");
    expect(e.stats[1]!.observed).toBe(false);
    expect(e.stats[1]!.big).toBe("—");
    expect(e.stats[1]!.small).toContain("not observed");
    expect(e.stats[3]!.observed).toBe(false);
  });

  it("a percent change with NO observation time keeps the move but says the clock is not observed", () => {
    const e = buildEdition({ benchmark: move(0.3, null), benchmarkLabel: "NIFTY 50", leader: null, laggard: null, crossAsset: null });
    expect(e.stats[0]!.observed).toBe(true);
    expect(e.stats[0]!.small).toContain("observation time not disclosed");
  });

  it("no benchmark at all → the honest generic headline, flagged generic, and no number anywhere", () => {
    const e = buildEdition({ benchmark: null, benchmarkLabel: "NIFTY 50", leader: null, laggard: null, crossAsset: null });
    expect(e.generic).toBe(true);
    expect(e.headline).not.toMatch(/\d/);
    expect(e.deck).not.toMatch(/\d\.\d/);
    expect(e.stats.every((s) => s.observed === false && s.big === "—")).toBe(true);
    for (const s of e.stats) expect(s.small).toContain("not observed");
  });

  it("a sourceless benchmark is NOT an observation (the FD-15 gate propagates into the hero)", () => {
    const e = buildEdition({ benchmark: move(null, "Tue 13 Oct, 15:15 IST"), benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI });
    expect(e.stats[0]!.observed).toBe(false);
    expect(e.stats[0]!.big).toBe("—");
    expect(e.headline).not.toContain("NIFTY");
  });

  it("the exemplar's headline is never a literal — two different snapshots give two different headlines", () => {
    const a = buildEdition({ benchmark: move(-0.1, null), benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI });
    const b = buildEdition({ benchmark: move(1.4, null), benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI });
    expect(a.headline).not.toBe(b.headline);
    expect(a.deck).not.toBe(b.deck);
  });
});

describe("buildOpeningSpread — the session in three observations", () => {
  const base = { benchmark: NIFTY, benchmarkLabel: "NIFTY 50", leader: LEADER, laggard: LAGGARD, crossAsset: WTI, otherCross: [{ label: "Silver", move: move(2.2, "Tue 13 Oct, 09:29 IST") }] };

  it("centre = the benchmark move at its own time; edges = the selected-stock spread in pp, labelled a selected-stock spread", () => {
    const o = buildOpeningSpread(base);
    expect(o.centre.big).toContain("0.42");
    expect(o.centre.title).toContain("15:15 IST");
    expect(o.edges.big).toBe("4.35 pp");
    expect(o.edges.body).toContain("selected-stock spread");
    // the spread is explicitly NOT breadth — the word may appear only inside the disclaimer
    expect(o.edges.body).toMatch(/not (a measure of )?full-market breadth/);
  });

  it("outside = the largest cross-asset move with the other prints' own clocks", () => {
    const o = buildOpeningSpread(base);
    expect(o.outside.big).toContain("4.02");
    expect(o.outside.title).toContain("WTI Crude");
    expect(o.outside.body).toContain("Silver");
    expect(o.outside.body).toContain("not simultaneous");
  });

  it("the spread needs BOTH extremes — one missing edge is 'not observed', never half a spread", () => {
    const o = buildOpeningSpread({ ...base, laggard: null });
    expect(o.edges.big).toBe("—");
    expect(o.edges.body).toContain("not observed");
    expect(o.canSay.some((s) => /spread|extremes/.test(s))).toBe(false);
    expect(o.cannotSay.some((s) => /spread|extremes/.test(s))).toBe(true);
  });

  it("the footer is computed from which inputs are present: breadth is never claimed", () => {
    const o = buildOpeningSpread(base);
    expect(o.canSay.length).toBeGreaterThanOrEqual(3);
    expect(o.cannotSay.join(" ")).toMatch(/whether most .* stocks (advanced|declined)/i);
    expect(o.cannotSay.join(" ")).toMatch(/breadth/i);
  });

  it("nothing observed → every cell says so and the footer still renders honest lines", () => {
    const o = buildOpeningSpread({ benchmark: null, benchmarkLabel: "NIFTY 50", leader: null, laggard: null, crossAsset: null, otherCross: [] });
    expect(o.centre.big).toBe("—");
    expect(o.edges.big).toBe("—");
    expect(o.outside.big).toBe("—");
    expect(o.canSay).toEqual([]);
    expect(o.cannotSay.length).toBeGreaterThan(0);
    expect(o.title).not.toMatch(/\d/);
  });

  it("no NaN / undefined ever reaches a sentence", () => {
    const o = buildOpeningSpread({ ...base, crossAsset: { label: "Gold", move: move(Number.NaN, null) } });
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") strings.push(v);
      else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
    };
    walk(o);
    expect(strings.length).toBeGreaterThan(10);
    for (const s of strings) expect(s).not.toMatch(/NaN|undefined/);
  });
});
