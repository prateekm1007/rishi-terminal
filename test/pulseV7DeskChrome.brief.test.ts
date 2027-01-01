/**
 * PULSE V7 DESK CHROME — the ONE brief builder (token: pulse-v7-desk-chrome).
 *
 * The 60-Sec Brief modal and the Copy Brief / Copy Markdown Memo actions
 * consume the same three beats (What happened · The biggest divergence ·
 * What's withheld & watch next), computed by lib/pulse/desk/brief.ts from
 * the observed snapshot. An unobserved input withholds its clause — it
 * never borrows a number.
 */
import { describe, expect, it } from "vitest";
import { buildBrief } from "@/lib/pulse/desk/brief";
import { buildBriefText, buildMarkdownMemo } from "@/lib/pulse/desk/memo";
import { buildSignalIndex } from "@/lib/pulse/desk/signalIndex";
import {
  EMPTY_SNAPSHOT,
  FIXTURE_BREADTH,
  FIXTURE_BLOCKS,
  FIXTURE_PRICES,
} from "./pulseV7DeskChrome.fixture";

const index = buildSignalIndex({
  prices: FIXTURE_PRICES,
  breadth: FIXTURE_BREADTH,
  breadthStatus: "CACHED",
  blocks: FIXTURE_BLOCKS,
});

const brief = buildBrief({
  index,
  blocks: FIXTURE_BLOCKS,
  breadthStatus: "CACHED",
  us10yPct: 4.1,
  withdrawnLabels: ["CPI", "WPI", ""],
  staleNote: "India 10Y G-Sec (6.10%, 1 Aug 2026)",
});

/** The v7 designer file's exemplar figures — must never surface in a computed beat. */
const EXEMPLARS = [
  "25,309.90", "+0.92", "7,265.61", "−0.90", "5.06%", "80.63", "5.59",
  "49,381.79", "93.5800", "133.75", "DIVISLAB", "11298.20", "19/100", "72/100",
];

describe("v7 desk chrome — the brief's three beats", () => {
  it("carries the three beats in reading order with their modal kickers", () => {
    expect(brief.beats.map((b) => b.label)).toEqual([
      "What happened",
      "The biggest divergence",
      "What's withheld & watch next",
    ]);
    expect(brief.beats.map((b) => b.kicker)).toEqual([
      "1 · The Big Move",
      "2 · The Biggest Divergence",
      "3 · What's Withheld & Watch Next",
    ]);
    expect(brief.beats.map((b) => b.withheld)).toEqual([false, false, true]);
  });

  it("beat 1 derives the leaders and the laggard from the sector rows the Overview counts", () => {
    const text = brief.beats[0].text;
    expect(text).toContain("NIFTY 50: 24,100.55 (+1.10%)");
    // the Overview's own sign rule: Metal, IT, Flat (0%) and NoRange advance; Pharma declines
    expect(text).toContain("4 of 5 NSE sectors advancing");
    expect(text).toContain("Metal +1.90%");
    expect(text).toContain("IT +0.80%");
    expect(text).toContain("Pharma −0.70%");
    // the render segments carry the same facts, with the leaders emphasised
    const strong = brief.beats[0].segments.filter((s) => s.strong).map((s) => s.text).join(" | ");
    expect(strong).toContain("Metal (+1.90%)");
    expect(strong).toContain("Pharma (−0.70%)");
  });

  it("beat 2 names the widest cross-asset spread in pp and the observed US 10Y", () => {
    const text = brief.beats[1].text;
    expect(text).toContain("WTI +3.30%");
    expect(text).toContain("Nasdaq −0.60%");
    expect(text).toContain("3.90 pp");
    expect(text).toContain("US 10Y 4.10%");
    // a null change never enters the divergence
    expect(text).not.toContain("Hang Seng");
  });

  it("beat 3 lists what is withheld — statistics, unavailable sources, the stale print and the deals read", () => {
    const text = brief.beats[2].text;
    expect(text).toContain("forward-return win rate");
    expect(text).toContain("average forward return");
    expect(text).toContain("verified instances");
    expect(text).toContain("CPI, WPI");
    expect(text).toContain("India 10Y G-Sec (6.10%, 1 Aug 2026)");
    expect(text).toContain("2 NSE block prints totaling ₹18.00 Cr");
    expect(text).toContain("1 of 2 skewed to distribution");
  });

  it("the snapshot line is the newest OBSERVATION stamp — never the wall clock", () => {
    expect(brief.stamp).toContain("30 December 2026 · 15:41 IST");
    expect(brief.snapshotLine).toBe(`Snapshot: ${brief.stamp} · breadth CACHED`);
  });

  it("no exemplar figure from the designer file reaches a computed beat", () => {
    const all = [...brief.beats.map((b) => b.text), brief.snapshotLine].join("\n");
    for (const ex of EXEMPLARS) {
      expect(all.includes(ex), `exemplar figure in brief output: ${ex}`).toBe(false);
    }
    // positive control (B-18): the scan's strings really are the mockup's
    expect(EXEMPLARS.length).toBe(14);
  });
});

describe("v7 desk chrome — unobserved inputs withhold their clause", () => {
  const emptyIndex = buildSignalIndex(EMPTY_SNAPSHOT);
  const empty = buildBrief({
    index: emptyIndex,
    blocks: null,
    breadthStatus: null,
    us10yPct: null,
    withdrawnLabels: [],
    staleNote: null,
  });

  it("each beat states the withholding instead of a number", () => {
    expect(empty.beats[0].withheld).toBe(true);
    expect(empty.beats[0].text).toContain("not observed");
    expect(empty.beats[1].withheld).toBe(true);
    expect(empty.beats[1].text).toContain("withheld");
    expect(empty.beats[2].text).toContain("forward-return win rate");
    expect(empty.beats[2].text).not.toContain("Block");
    for (const beat of empty.beats) {
      expect(beat.text).not.toMatch(/\d\.\d\d%/);
    }
  });

  it("no observation stamp → the snapshot line withholds, never invents a date", () => {
    expect(empty.stamp).toBeNull();
    expect(empty.snapshotLine).toBe("Snapshot: — · breadth —");
  });

  it("optional clauses drop out one by one", () => {
    const noUs10y = buildBrief({
      index,
      blocks: FIXTURE_BLOCKS,
      breadthStatus: "CACHED",
      us10yPct: null,
      withdrawnLabels: ["CPI"],
      staleNote: null,
    });
    expect(noUs10y.beats[1].text).not.toContain("US 10Y");
    expect(noUs10y.beats[2].text).not.toContain("STALE");
    expect(noUs10y.beats[2].text).toContain("CPI");
    const noDeals = buildBrief({
      index,
      blocks: { count: 0, deals: [], timestamp: null },
      breadthStatus: "CACHED",
      us10yPct: 4.1,
      withdrawnLabels: [],
      staleNote: null,
    });
    expect(noDeals.beats[2].text).toContain("No block-deal observation");
  });
});

describe("v7 desk chrome — Copy Brief and the Markdown memo consume the same beats", () => {
  it("the brief text is the three beats plus the pins and the desk note", () => {
    const text = buildBriefText(brief, ["Metal", "ACME", "GHOST"], index, "Watch IT.");
    const lines = text.split("\n");
    expect(lines[0]).toContain("Rishi Market Pulse — ");
    expect(lines[0]).toContain("30 December 2026 · 15:41 IST");
    expect(lines.slice(1, 4)).toEqual([
      `• ${brief.beats[0].text}`,
      `• ${brief.beats[1].text}`,
      `• ${brief.beats[2].text}`,
    ]);
    expect(lines[4]).toBe("• Pinned: Metal, ACME, GHOST");
    expect(lines[5]).toBe("• Desk Note: Watch IT.");
    expect(lines).toHaveLength(6);
  });

  it("no pins and no note produce honest lines, not empty bullets", () => {
    const text = buildBriefText(brief, [], index, "   ");
    const lines = text.split("\n");
    expect(lines[lines.length - 1]).toBe("• Pinned: None");
    expect(text).not.toContain("Desk Note:");
  });

  it("the memo carries a heading, the key reads, pinned lines with [state], and the desk note", () => {
    const memo = buildMarkdownMemo(brief, ["Metal", "ACME", "GHOST"], index, "Watch IT.");
    expect(memo).toContain("### Rishi Market Pulse — Desk Memo");
    expect(memo).toContain("Snapshot: Wednesday, 30 December 2026 · 15:41 IST · breadth CACHED");
    expect(memo).toContain("**Key Reads**");
    expect(memo).toContain(`- **What happened:** ${brief.beats[0].text}`);
    expect(memo).toContain("- **The biggest divergence:** ");
    expect(memo).toContain("- **What's withheld & watch next:** ");
    expect(memo).toContain("**Pinned Signals**");
    expect(memo).toContain("  - Metal: 9,800.40 (+1.90%) [CACHED]");
    expect(memo).toContain("  - ACME: ₹1,500.25 (−1.20%) [—]");
    // a pin the snapshot no longer knows is listed by name, never dropped silently
    expect(memo).toContain("  - GHOST");
    expect(memo).toContain("**Desk Note:** Watch IT.");
  });

  it("an empty brief and no pins still render a complete memo", () => {
    const emptyIndex = buildSignalIndex(EMPTY_SNAPSHOT);
    const empty = buildBrief({
      index: emptyIndex,
      blocks: null,
      breadthStatus: null,
      us10yPct: null,
      withdrawnLabels: [],
      staleNote: null,
    });
    const memo = buildMarkdownMemo(empty, [], emptyIndex, "");
    expect(memo).toContain("  - None pinned yet");
    expect(memo).toContain("**Desk Note:** (none)");
    expect(memo.split("\n")[1]).toBe("Snapshot: — · breadth —");
  });
});
