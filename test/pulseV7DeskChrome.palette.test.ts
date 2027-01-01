/**
 * PULSE V7 DESK CHROME — the command palette model (token:
 * pulse-v7-desk-chrome).
 *
 * Items: the six tabs, the three Global sub-views, the brief, the depth
 * toggle, every observable signal (opening the inspector) and the six
 * evidence state filters. The filter is a substring match over
 * label + kind + sub, capped at 18 results.
 */
import { describe, expect, it } from "vitest";
import {
  buildPaletteItems,
  evidenceStateSlug,
  filterPaletteItems,
  stepPaletteCursor,
  type PaletteItem,
} from "@/lib/pulse/desk/palette";
import { buildSignalIndex } from "@/lib/pulse/desk/signalIndex";
import { PULSE_TABS } from "@/lib/pulse/pulseTabs";
import { CRYPTO_ASSETS } from "@/data/crypto";
import { FOREX_PAIRS } from "@/data/forex";
import { WORLD_ROSTER } from "@/lib/pulse/globalView";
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
const items = buildPaletteItems(index);
const ofKind = (kind: string) => items.filter((i) => i.kind === kind);

describe("v7 desk chrome — palette items are computed, never typed", () => {
  it("the six tabs jump through the URL mechanism the strip already uses", () => {
    const tabs = ofKind("Tab");
    expect(tabs.map((t) => t.action)).toEqual(PULSE_TABS.map((tab) => ({ type: "tab", tab })));
    expect(tabs.map((t) => t.href)).toEqual(PULSE_TABS.map((tab) => `/pulse?tab=${tab}`));
    expect(tabs[3]).toMatchObject({ label: "Go to Macro & Brief", sub: "/pulse?tab=macro" });
  });

  it("the three Global sub-views carry roster-derived counts and the &sub= hand-off", () => {
    const subs = ofKind("Sub-view");
    expect(subs.map((s) => s.label)).toEqual([
      `World Markets (${WORLD_ROSTER.length} indices)`,
      `Crypto Desk (${CRYPTO_ASSETS.length} assets)`,
      `Forex Desk (${FOREX_PAIRS.length} pairs)`,
    ]);
    expect(subs.map((s) => s.href)).toEqual([
      "/pulse?tab=global&sub=world",
      "/pulse?tab=global&sub=crypto",
      "/pulse?tab=global&sub=forex",
    ]);
    expect(subs.every((s) => s.sub === "Global")).toBe(true);
  });

  it("the brief and the depth toggle are single items", () => {
    expect(ofKind("Brief")).toEqual([expect.objectContaining({ label: "60-Second Brief", action: { type: "brief" } })]);
    expect(ofKind("Mode")).toEqual([
      expect.objectContaining({ label: "Toggle Skim / Deep Reading Mode", sub: "Layout", action: { type: "depth" } }),
    ]);
  });

  it("every observable signal opens the inspector by its display key — and nothing unobservable is listed", () => {
    const signalItems = items.filter((i) => i.action.type === "inspect");
    const observable = index.signals.filter((s) => s.observable);
    expect(signalItems).toHaveLength(observable.length);
    expect(new Set(signalItems.map((i) => i.id)).size).toBe(signalItems.length);
    const metal = signalItems.find((i) => i.id === "Metal");
    expect(metal).toMatchObject({ label: "Metal — 9,800.40 (+1.90%)", kind: "Sector", action: { type: "inspect", key: "Metal" } });
    expect(signalItems.find((i) => i.id === "ACME")).toMatchObject({ kind: "Deal" });
    expect(signalItems.find((i) => i.id === "BTC")).toMatchObject({ kind: "Crypto" });
    expect(signalItems.find((i) => i.id === "USD/INR")).toMatchObject({ kind: "Forex" });
    expect(signalItems.find((i) => i.id === "S&P 500")).toMatchObject({ kind: "Ticker" });
    expect(signalItems.find((i) => i.id === "S&P 500")?.label).toContain("(−0.40%)");
    // a null change prints the em dash in the label, never a zero
    expect(signalItems.find((i) => i.id === "Hang Seng")?.label).toContain("(—)");
  });

  it("the six evidence state filters deep-link the Evidence tab", () => {
    const ev = ofKind("Evidence");
    expect(ev.map((e) => e.label)).toEqual([
      "Filter Evidence: LIVE",
      "Filter Evidence: CACHED",
      "Filter Evidence: ANNUAL OK",
      "Filter Evidence: STALE",
      "Filter Evidence: SIMULATED",
      "Filter Evidence: UNAVAILABLE",
    ]);
    expect(ev.every((e) => e.sub === "Policy")).toBe(true);
    expect(ev[2].href).toBe("/pulse?tab=evidence&ev=annual-ok");
    expect(ev[0].href).toBe("/pulse?tab=evidence&ev=live");
    expect(evidenceStateSlug("ANNUAL OK")).toBe("annual-ok");
    expect(evidenceStateSlug("UNAVAILABLE")).toBe("unavailable");
  });

  it("an unobserved snapshot still lists the structural items and no signal", () => {
    const emptyItems = buildPaletteItems(buildSignalIndex(EMPTY_SNAPSHOT));
    expect(emptyItems.filter((i) => i.action.type === "inspect")).toHaveLength(0);
    expect(emptyItems).toHaveLength(6 + 3 + 1 + 1 + 6);
    expect(items.length).toBeGreaterThan(emptyItems.length);
  });
});

describe("v7 desk chrome — the palette filter", () => {
  it("matches a substring of label, kind or sub", () => {
    const byLabel = filterPaletteItems(items, "metal");
    expect(byLabel.map((i) => i.id)).toContain("Metal");
    expect(byLabel.map((i) => i.id)).not.toContain("S&P 500");
    // a query reaches all three columns: label ("Forex Desk"), kind ("Forex") and sub ("Forex · …")
    const byKind = filterPaletteItems(items, "forex");
    expect(byKind.length).toBeGreaterThan(0);
    expect(
      byKind.every((i) => `${i.label} ${i.kind} ${i.sub}`.toLowerCase().includes("forex")),
    ).toBe(true);
    expect(byKind.filter((i) => i.kind === "Forex").length).toBe(
      items.filter((i) => i.kind === "Forex").length,
    );
    expect(byKind.map((i) => i.kind)).toContain("Sub-view");
    const bySub = filterPaletteItems(items, "policy");
    expect(bySub).toHaveLength(6);
    expect(bySub.every((i) => i.kind === "Evidence")).toBe(true);
    // the kind column is part of the haystack: "tab" reaches the six tab items
    expect(filterPaletteItems(items, "go to").every((i) => i.kind === "Tab")).toBe(true);
  });

  it("an empty query shows the first 14 items; a filtered list is capped at 18", () => {
    expect(filterPaletteItems(items, "")).toHaveLength(14);
    expect(filterPaletteItems(items, "   ")).toHaveLength(14);
    const many: PaletteItem[] = Array.from({ length: 30 }, (_, i) => ({
      id: `zz-${i}`,
      label: `ZZ item ${i}`,
      kind: "Test",
      sub: "zz",
      href: "",
      action: { type: "brief" },
    }));
    expect(filterPaletteItems(many, "zz")).toHaveLength(18);
    expect(filterPaletteItems(many, "")).toHaveLength(14);
  });

  it("no match is an empty list (the caller renders the honest no-match line)", () => {
    expect(filterPaletteItems(items, "zzzz-no-such-thing")).toEqual([]);
  });
});

describe("v7 desk chrome — the palette cursor", () => {
  it("steps inside the list and clamps at both ends", () => {
    expect(stepPaletteCursor(0, 1, 5)).toBe(1);
    expect(stepPaletteCursor(4, 1, 5)).toBe(4);
    expect(stepPaletteCursor(0, -1, 5)).toBe(0);
    expect(stepPaletteCursor(3, -1, 5)).toBe(2);
    expect(stepPaletteCursor(0, 1, 0)).toBe(0);
  });
});
