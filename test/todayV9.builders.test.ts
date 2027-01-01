/**
 * Today v9 builders (token: today-v9-delta) — pure-lock tests.
 * Synthetic round inputs only; no exemplar figures from any mockup.
 */
import { describe, expect, it } from "vitest";

import {
  EDITION_LABEL,
  EXPECTATION_HEADER,
  buildYouCallItCards,
  continuityLine,
  PROTOTYPE_TAGLINE,
  dualPrintHeading,
  filingCheckpoint,
  goldSilverRatio,
  newsFilterView,
  yciCard,
  yciScore,
  type YciSeed,
  buildExpectations,
  finishCheckpoints,
  microBarWidthPct,
  microSpread,
  microZero,
  morningBriefLines,
} from "../lib/today/v9";
import type { Story } from "../lib/today/story";

const seed = (over: Partial<YciSeed> = {}): YciSeed => ({
  id: "gap",
  eyebrow: "01 · EXPECTATIONS GAP",
  question: "Headline down, tape up. Where was the stock at the second print?",
  options: [
    { id: "wrong1", label: "Down sharply (−3% or worse)" },
    { id: "wrong2", label: "Flat (±0.2%)" },
    { id: "correct", label: "Higher (+2.50%)" },
  ],
  prints: [
    { pct: 2.5, istLabel: "13:10 IST" },
    { pct: 1.25, istLabel: "11:52 IST" },
  ],
  revealNote: "Two separate intraday prints — both higher despite the headline.",
  ...over,
});

describe("v9 — locked edition strings", () => {
  it("footer and hedged expectation header read verbatim", () => {
    expect(EDITION_LABEL).toBe("Rishi Today v9");
    expect(PROTOTYPE_TAGLINE).toBe("Editorial intelligence & You-Call-It prototype");
    expect(EXPECTATION_HEADER).toBe("One plausible expectation (illustrative)");
  });
});

describe("v9 — dual-print reconciliation", () => {
  it("names every print at its own clock and de-duplicates repeats", () => {
    expect(dualPrintHeading(seed().prints)).toBe("OBSERVED: +2.50% AT 13:10 IST (+1.25% AT 11:52 IST)");
    expect(dualPrintHeading([{ pct: 2.5, istLabel: "13:10 IST" }, { pct: 2.5, istLabel: "13:10 IST" }])).toBe("OBSERVED: +2.50% AT 13:10 IST");
  });

  it("an unobserved print set yields no heading (never a fabricated reveal)", () => {
    expect(dualPrintHeading([{ pct: null, istLabel: "13:10 IST" }])).toBeNull();
    expect(dualPrintHeading([])).toBeNull();
  });
});

describe("v9 — You Call It cards", () => {
  it("builds a card with exactly one correct option", () => {
    const card = yciCard(seed());
    expect(card?.revealHeading).toContain("13:10 IST");
    expect(card?.options.filter((o) => o.id === "correct")).toHaveLength(1);
  });

  it("drops cards with zero/two correct options or no observed print", () => {
    expect(yciCard(seed({ options: seed().options.map((o) => ({ ...o, id: "wrong1" as const })) }))).toBeNull();
    expect(yciCard(seed({ prints: [{ pct: null, istLabel: "13:10 IST" }] }))).toBeNull();
    expect(buildYouCallItCards([seed(), seed({ id: "bad", prints: [] })]).map((c) => c.id)).toEqual(["gap"]);
  });

  it("the score is a plain count — no streak wording anywhere", () => {
    expect(yciScore([true, false, true])).toBe("2 / 3 checked");
    expect(yciScore([])).toBe("0 / 0 checked");
  });
});

describe("v9 — derived cross-asset ratio", () => {
  it("derives oz-per-oz from observed legs and reads direction vs previous", () => {
    expect(goldSilverRatio(3400, 40, 90)).toEqual({ ratio: 85, direction: "silver-outran" });
    expect(goldSilverRatio(3600, 40, 85)).toEqual({ ratio: 90, direction: "gold-outran" });
    expect(goldSilverRatio(3400, 40)).toEqual({ ratio: 85, direction: null });
  });

  it("missing legs derive nothing", () => {
    expect(goldSilverRatio(null, 40)).toBeNull();
    expect(goldSilverRatio(3400, 0)).toBeNull();
  });
});

describe("v9 — conditional filing checkpoint", () => {
  it("stays conditional until a filing is observed", () => {
    expect(filingCheckpoint({ subject: "the rival", filed: false, filedLine: "", watchLine: "unit economics disclosure." })).toBe("If/when the rival files: unit economics disclosure.");
    expect(filingCheckpoint({ subject: "the rival", filed: true, filedLine: "DRHP filed: unit economics inside.", watchLine: "unit economics disclosure." })).toBe("DRHP filed: unit economics inside.");
  });
});

describe("v9 — news filter empty-state guard (every desk incl. digital assets)", () => {
  it("zero items render the honest empty message on any filter", () => {
    expect(newsFilterView("crypto", 0)).toEqual({ empty: true, message: "No items in this filter on this snapshot — nothing is estimated." });
    expect(newsFilterView("market", 3)).toEqual({ empty: false, message: null });
  });
});

describe("v9 — edition continuity line", () => {
  it("summarises shared brief state; empty state starts empty", () => {
    expect(continuityLine({ pins: [], noteSaved: false, followed: 0 })).toBe("Nothing pinned or followed yet — your brief starts empty.");
    expect(continuityLine({ pins: ["NIFTY50", "BTC"], noteSaved: true, followed: 1 })).toBe("Since you're here: 2 pinned · 1 followed · desk note saved in this browser.");
    // v9 directive §5.C: the strip also counts saved theses (pluralised)
    expect(continuityLine({ pins: [], noteSaved: false, followed: 0, views: 1 })).toBe("Since you're here: 1 saved thesis.");
    expect(continuityLine({ pins: ["WTI"], noteSaved: false, followed: 1, views: 2 })).toBe("Since you're here: 1 pinned · 1 followed · 2 saved theses.");
  });
});

/* ── today-v9-editorial-intelligence (follow-up lane): the modules the
 * delta lane did not carry — micro-diagrams, expectations rows, the
 * 4-line brief and the finish-line checkpoints. Same pure-lock rules:
 * synthetic inputs only, no exemplar figures. */

const move = (pct: number | null, at: string | null = "11:52 IST") => ({ pct, at });

const story = (over: Partial<Story>): Story => ({
  key: "s-x",
  title: "A story",
  standfirst: "what happened",
  why: "why it matters",
  catch: "the catch",
  watch: "the next dated release",
  url: null,
  source: "Source",
  age: "10m ago",
  tape: null,
  ...over,
});

describe("v9 — hairline micro-diagrams", () => {
  it("bar width is |pct| × 8 capped at 49, never for unobserved or flat moves", () => {
    expect(microBarWidthPct(null)).toBeNull();
    expect(microBarWidthPct(0)).toBeNull();
    expect(microBarWidthPct(-0.08)).toBeCloseTo(0.64, 5);
    expect(microBarWidthPct(3.67)).toBeCloseTo(29.36, 5);
    expect(microBarWidthPct(10)).toBe(49); // 80, capped
  });

  it("zero-diagrams carry the sign; spread-diagrams carry both extremes", () => {
    expect(microZero(move(-2.61))).toEqual({ kind: "zero", widthPct: 20.88, up: false });
    expect(microZero(move(null))).toEqual({ kind: "zero", widthPct: null, up: false });
    expect(microSpread(move(3.67), move(-2.61))).toEqual({ kind: "spread", lowWidthPct: 20.88, highWidthPct: 29.36 });
    expect(microSpread(null, move(-2.61))).toEqual({ kind: "spread", lowWidthPct: 20.88, highWidthPct: null });
  });
});

describe("v9 — the expectations reframe", () => {
  const withTape = story({
    key: "s-a",
    title: "Verified story",
    tape: { instrument: "EICHERMOT", observed: true, value: "₹8,797", changeText: "+3.67%", at: "11:52 IST" },
  });

  it("rows exist only for stories whose tape the page observed", () => {
    const rows = buildExpectations([story({ key: "s-b" }), withTape, story({ key: "s-c", tape: { instrument: "X", observed: false, value: null, changeText: null, at: null } })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.instrument).toBe("EICHERMOT");
    expect(rows[0]!.tape).toBe("+3.67%");
    expect(rows[0]!.plausible).toContain("why it matters");
    expect(rows[0]!.plausible).toContain("the catch");
    expect(rows[0]!.nextTest).toBe("the next dated release");
  });

  it("caps at three rows and renders none for an empty input", () => {
    const many = [1, 2, 3, 4].map((i) => story({ key: `s-${i}`, tape: { instrument: `S${i}`, observed: true, value: "1", changeText: "+1%", at: null } }));
    expect(buildExpectations(many)).toHaveLength(3);
    expect(buildExpectations([])).toEqual([]);
  });
});

describe("v9 — the 4-line morning brief", () => {
  it("lists the observed, names the unobserved, and always closes with the disclaimer", () => {
    const lines = morningBriefLines([
      { label: "NIFTY 50", big: "−0.08%", level: "25,290.45", small: "11:52 IST", observed: true },
      { label: "WTI CRUDE", big: "+5.61%", level: "$80.64", small: "03:29 IST", observed: true },
      { label: "USD / INR", big: "—", level: null, small: "not observed", observed: false },
    ]);
    expect(lines[0]).toContain("NIFTY 50: 25,290.45 (−0.08%, 11:52 IST)");
    expect(lines.some((l) => l.startsWith("• Not observed: USD / INR"))).toBe(true);
    expect(lines[lines.length - 1]).toContain("not investment advice");
    expect(lines.some((l) => l.includes("25,290.45") && l.includes("USD / INR"))).toBe(false);
  });
});

describe("v9 — the finish line checkpoints", () => {
  it("dedupes and caps, then falls back to the transmission paths' next checks", () => {
    const stories = [story({ key: "a", watch: "The January registrations print" }), story({ key: "b", watch: "The January registrations print" }), story({ key: "c", watch: "The next oil close" })];
    expect(finishCheckpoints(stories, ["A dated USD/INR print"], 2)).toEqual(["The January registrations print", "The next oil close"]);
    expect(finishCheckpoints([], ["A dated USD/INR print", "A dated USD/INR print"])).toEqual(["A dated USD/INR print"]);
    expect(finishCheckpoints([], [])).toEqual([]);
  });
});
