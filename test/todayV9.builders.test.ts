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
  dualPrintHeading,
  filingCheckpoint,
  goldSilverRatio,
  newsFilterView,
  yciCard,
  yciScore,
  type YciSeed,
} from "../lib/today/v9";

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
  });
});
