/**
 * [pulse-overview-changes] — two live defects on /pulse, both reproduced
 * against the production wire on 2027-01-01 (IST evening; markets closed —
 * the honest state everywhere below is the cached session observation,
 * never zero).
 *
 * Defect 1 — Overview index tiles printed a fabricated "0.00%".
 *   Production wire (/api/prices, NIFTY50, observed 2026-12-31T10:11:14Z):
 *   { price: 25309.9, change: 0.922, changePercent24h: 0.922, changeAbs: 35.1 }.
 *   On this wire `change` IS the percent (lib/quotePath.ts: "Percent change
 *   when the source disclosed it"), but the page's local getPct treated it
 *   as an absolute move and computed (0.922 / 25309.9) * 100 = 0.0036% →
 *   "0.00%", while the shell ticker read changePercent24h and printed
 *   "▲ 0.92%". BTC (change: null, changePercent24h: 1.4386) printed "0.00%"
 *   too. B-41 class: absolute change and percentage change aliased (C36).
 *
 * Defect 2 — Sector Rotation board label collisions.
 *   The live breadth payload (generatedAt 2026-12-31T21:50:46.092Z) puts
 *   Pharma deep in the lagging quadrant, where its label landed on the
 *   LAGGING annotation (and near-origin labels IT/FMCG overlapped). The
 *   layout is now collision-aware (deterministic, C18) with an explicit
 *   legend fallback for labels that cannot be placed legibly. No data
 *   change: the scores and the dot positions are untouched.
 *
 * Fail-first note: the two new seams (lib/pulse/overviewChange.ts and
 * rrgLabelLayout/RRG_ANNOTATIONS) are imported DYNAMICALLY so the source
 * pins below still execute in the red phase — the red run shows both the
 * missing seams and the pin failures on the un-fixed sources.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import { buildRrgBoard } from "@/lib/pulse/rrg";
import { tickerRowFace } from "@/lib/markets/sourcedRow";

const pageSrc = () => readFileSync(path.join(process.cwd(), "app/pulse/page.tsx"), "utf8");
const chartSrc = () => readFileSync(path.join(process.cwd(), "components/pulse/RRGChart.tsx"), "utf8");

// ─── Fixtures: the production wire and breadth payloads, verbatim ──────────

/** /api/prices as observed 2027-01-01 (cached 2026-12-31 session). */
const WIRE_NIFTY50 = {
  status: "LIVE",
  price: 25309.9,
  change: 0.922,
  changePercent24h: 0.922,
  changeAbs: 35.10000000000218,
  observedAt: "2026-12-31T10:11:14.000Z",
  source: "yahoo",
  lastUpdated: "2026-12-31T10:11:14.000Z",
} as const;

const WIRE_BTC = {
  price: 49381.78940242755,
  change: null,
  changePercent24h: 1.438654765822,
  volume24h: null,
  source: "coinmarketcap",
  status: "CACHED",
  observedAt: "2026-12-31T21:29:02+00:00",
  lastUpdated: "2026-12-31T21:29:02+00:00",
} as const;

const WIRE_USDINR = {
  status: "CACHED",
  price: 93.58,
  change: -0.1014,
  changePercent24h: -0.1014,
  changeAbs: -0.09499999999999886,
  observedAt: "2026-12-31T15:15:32.000Z",
  source: "yahoo",
  lastUpdated: "2026-12-31T15:15:32.000Z",
} as const;

/** /api/pulse/breadth sectors as generated 2026-12-31T21:50:46.092Z. */
const LIVE_SECTORS = [
  { sector: "IT", last: 32097.05, open: 31839, changePct: 1.09 },
  { sector: "Pharma", last: 31290.4, open: 31514.15, changePct: -1.05 },
  { sector: "Banking", last: 62959.55, open: 62587.75, changePct: 0.49 },
  { sector: "Auto", last: 28129.65, open: 27751.2, changePct: 1.46 },
  { sector: "FMCG", last: 47206.85, open: 46849.35, changePct: 1.12 },
  { sector: "Metal", last: 11298.2, open: 11154.7, changePct: 2.15 },
  { sector: "Energy", last: 36065.6, open: 35597.25, changePct: 1.17 },
  { sector: "Infra", last: 9164.65, open: 9107.05, changePct: 0.57 },
  { sector: "Realty", last: 934.55, open: 918, changePct: 1.98 },
  { sector: "Midcap", last: 60870.75, open: 60423.8, changePct: 0.75 },
] as const;

const LIVE_BENCH = { sector: "NIFTY 50", last: 25309.9, open: 25113.45, changePct: 0.92 } as const;

// ─── Defect 1 — the overview tiles' observed change ─────────────────────────

describe("pulse-overview-changes — the tile change comes from the ONE wire channel", () => {
  it("reads the wire's percent channels: NIFTY 0.922%, never (0.922 / 25309.9) * 100", async () => {
    const { observedChangePct } = await import("@/lib/pulse/overviewChange");
    expect(observedChangePct(WIRE_NIFTY50)).toBeCloseTo(0.922, 10);
    // the arithmetic the old local getPct performed — the fabricated 0.00%
    expect((WIRE_NIFTY50.change / WIRE_NIFTY50.price) * 100).toBeLessThan(0.005);
  });

  it("reads changePercent24h when change is null (the BTC/CMC shape)", async () => {
    const { observedChangePct } = await import("@/lib/pulse/overviewChange");
    expect(observedChangePct(WIRE_BTC)).toBeCloseTo(1.438654765822, 10);
    expect(observedChangePct(WIRE_USDINR)).toBeCloseTo(-0.1014, 10);
  });

  it("agrees with the shell ticker on the same entry (one wire, one percent)", async () => {
    const { observedChangePct } = await import("@/lib/pulse/overviewChange");
    for (const entry of [WIRE_NIFTY50, WIRE_BTC, WIRE_USDINR]) {
      const pct = observedChangePct(entry);
      expect(pct).not.toBeNull();
      const ticker = tickerRowFace(
        { price: entry.price, changePercent24h: entry.changePercent24h, source: entry.source, lastUpdated: entry.lastUpdated },
        { usd: false },
      );
      expect(ticker.change).toContain(Math.abs(pct!).toFixed(2) + "%");
    }
    expect(tickerRowFace(
      { price: WIRE_NIFTY50.price, changePercent24h: WIRE_NIFTY50.changePercent24h, source: WIRE_NIFTY50.source, lastUpdated: WIRE_NIFTY50.lastUpdated },
      { usd: false },
    ).change).toBe("▲ 0.92%");
  });

  it("null is a real value: nothing disclosed is null, never 0; a genuine 0 stays 0", async () => {
    const { observedChangePct } = await import("@/lib/pulse/overviewChange");
    expect(observedChangePct(null)).toBeNull();
    expect(observedChangePct(undefined)).toBeNull();
    expect(observedChangePct({})).toBeNull();
    expect(observedChangePct({ price: 25309.9 })).toBeNull();
    // changeAbs is the absolute move — it is never aliased as a percent (B-41)
    expect(observedChangePct({ price: 100, changeAbs: 5 })).toBeNull();
    // a disclosed zero is a real observation
    expect(observedChangePct({ change: 0 })).toBe(0);
    expect(observedChangePct({ changePercent24h: 0, price: 100 })).toBe(0);
    // numeric strings parse (the page's safeNum coercion contract)
    expect(observedChangePct({ price: 100, changePercent24h: "0.922" })).toBeCloseTo(0.922, 10);
    expect(observedChangePct({ price: 100, changePercent24h: "" })).toBeNull();
    expect(observedChangePct({ price: 100, changePercent24h: "not-a-number" })).toBeNull();
  });

  it("the page uses the ONE extraction and no longer divides the percent by the price", () => {
    const src = pageSrc();
    expect(src).toContain("observedChangePct");
    // the aliasing line that printed real moves as 0.00% (B-41 class)
    expect(src).not.toContain("(x.change / x.price) * 100");
    expect(src).not.toMatch(/change\s*\/\s*x\.price\s*\*\s*100/);
  });
});

// ─── Defect 2 — the rotation board's label layout ──────────────────────────

interface Box { x0: number; y0: number; x1: number; y1: number }

interface PlacedLabel { sector: string; x: number; y: number; anchor: "start" | "end" }

/** The test's own, deliberately conservative ink estimate (wider than the
 * layout's reservation): if boxes are disjoint under this estimate the
 * rendered text is not overlapping either. */
function labelInkBox(l: PlacedLabel): Box {
  const fs = 9.5;
  const w = Math.max(l.sector.length * fs * 0.7, 14);
  return l.anchor === "start"
    ? { x0: l.x, y0: l.y - fs, x1: l.x + w, y1: l.y + fs * 0.3 }
    : { x0: l.x - w, y0: l.y - fs, x1: l.x, y1: l.y + fs * 0.3 };
}

function annotationInkBox(a: { text: string; x: number; y: number; anchor: "start" | "end" }): Box {
  const w = a.text.length * 10 * 0.75;
  return a.anchor === "start"
    ? { x0: a.x, y0: a.y - 10, x1: a.x + w, y1: a.y + 2.5 }
    : { x0: a.x - w, y0: a.y - 10, x1: a.x, y1: a.y + 2.5 };
}

function dotInkBox(p: { px: number; py: number }): Box {
  return { x0: p.px - 8, y0: p.py - 8, x1: p.px + 8, y1: p.py + 8 };
}

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe("pulse-overview-changes — the rotation board places labels collision-aware", () => {
  it("on the live payload: no label touches an annotation, a dot or another label", async () => {
    const { rrgLabelLayout, RRG_ANNOTATIONS } = await import("@/lib/pulse/rrg");
    const board = buildRrgBoard({ sectors: LIVE_SECTORS, benchmark: LIVE_BENCH });
    expect(board).not.toBeNull();
    const layout = rrgLabelLayout(board!);

    // nothing vanishes: every sector appears exactly once
    expect(layout.map((l: { sector: string }) => l.sector).sort()).toEqual([...LIVE_SECTORS].map((s) => s.sector).sort());

    const placed = layout.filter((l: { label: unknown }) => l.label !== null);
    // a degenerate layout that drops every label is not a placement
    expect(placed.length).toBeGreaterThanOrEqual(5);

    for (const p of placed) {
      const ink = labelInkBox({ sector: p.sector, ...p.label! });
      // inside the board
      expect(ink.x0, `${p.sector} label left edge`).toBeGreaterThanOrEqual(2);
      expect(ink.x1, `${p.sector} label right edge`).toBeLessThanOrEqual(358);
      expect(ink.y0, `${p.sector} label top edge`).toBeGreaterThanOrEqual(2);
      expect(ink.y1, `${p.sector} label bottom edge`).toBeLessThanOrEqual(208);
      // clear of the quadrant annotations (the reported LAGGING collision)
      for (const a of RRG_ANNOTATIONS) {
        expect(intersects(ink, annotationInkBox(a)), `${p.sector} label vs ${a.text} annotation`).toBe(false);
      }
      // clear of every dot on the board
      for (const q of layout) {
        expect(intersects(ink, dotInkBox(q)), `${p.sector} label vs ${q.sector} dot`).toBe(false);
      }
    }
    // no two labels overlap (near-origin pairs like IT/FMCG)
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(intersects(labelInkBox({ sector: placed[i].sector, ...placed[i].label! }), labelInkBox({ sector: placed[j].sector, ...placed[j].label! })), `${placed[i].sector} vs ${placed[j].sector}`).toBe(false);
      }
    }
  });

  it("the reported case: Pharma sits in the lagging quadrant and never lands on LAGGING", async () => {
    const { rrgLabelLayout, RRG_ANNOTATIONS } = await import("@/lib/pulse/rrg");
    const board = buildRrgBoard({ sectors: LIVE_SECTORS, benchmark: LIVE_BENCH });
    const layout = rrgLabelLayout(board!);
    const pharma = layout.find((l: { sector: string }) => l.sector === "Pharma");
    expect(pharma).toBeDefined();
    expect(pharma!.quadrant).toBe("lagging");
    if (pharma!.label) {
      const lagging = RRG_ANNOTATIONS.find((a: { text: string }) => a.text === "LAGGING")!;
      expect(intersects(labelInkBox({ sector: pharma!.sector, ...pharma!.label }), annotationInkBox(lagging))).toBe(false);
    }
  });

  it("adversarial: a crowd on the annotation still resolves legibly", async () => {
    const { rrgLabelLayout, RRG_ANNOTATIONS } = await import("@/lib/pulse/rrg");
    // five synthetic sectors crowded deep in the lagging corner — every
    // candidate slot competes with the LAGGING annotation, the dots and
    // each other (synthetic names: no real index is implied)
    const crowd = [
      { sector: "Pharma", last: 31290.4, open: 31514.15, changePct: -1.05 },
      { sector: "Aaaa", last: 31290.4, open: 31514.1, changePct: -1.06 },
      { sector: "Bbbb", last: 31290.4, open: 31514.2, changePct: -1.04 },
      { sector: "Cccc", last: 31290.5, open: 31514.15, changePct: -1.05 },
      { sector: "Dddd", last: 31290.3, open: 31514.15, changePct: -1.05 },
    ];
    const board = buildRrgBoard({ sectors: crowd, benchmark: LIVE_BENCH });
    const layout = rrgLabelLayout(board!);
    expect(layout).toHaveLength(5);
    for (const p of layout.filter((l: { label: unknown }) => l.label !== null)) {
      for (const a of RRG_ANNOTATIONS) {
        expect(intersects(labelInkBox({ sector: p.sector, ...p.label! }), annotationInkBox(a)), `${p.sector} vs ${a.text}`).toBe(false);
      }
      for (const q of layout) {
        expect(intersects(labelInkBox({ sector: p.sector, ...p.label! }), dotInkBox(q)), `${p.sector} vs ${q.sector} dot`).toBe(false);
      }
    }
  });

  it("is deterministic (C18: no randomness in layout)", async () => {
    const { rrgLabelLayout } = await import("@/lib/pulse/rrg");
    const board = buildRrgBoard({ sectors: LIVE_SECTORS, benchmark: LIVE_BENCH });
    expect(rrgLabelLayout(board!)).toEqual(rrgLabelLayout(board!));
  });

  it("the chart renders the ONE layout and a legend fallback for unplaced labels", () => {
    const src = chartSrc();
    expect(src).toContain("rrgLabelLayout(");
    // the old alternating-offset hack that collided with the annotations
    expect(src).not.toContain("i % 2 === 0 ? 0 : 10");
    // the annotations come from the lib's one source
    expect(src).toContain("RRG_ANNOTATIONS");
    // labels that cannot be placed legibly fall to an explicit legend
    expect(src).toContain("data-rrg-legend");
    // every dot still renders from the layout
    expect(src).toMatch(/layout\.map\(/);
  });
});
