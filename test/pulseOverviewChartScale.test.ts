/**
 * Token: pulse-overview-chart-scale. The Overview sector chart stays inside its
 * plot on ANY shape of session, and the deck signs the S&P 500 correctly.
 *
 * Why: the chart's zero axis sat at x = 250 with 480 px to its right and 250 px
 * to its left while ONE scale was derived from the right half. On a session
 * whose largest move is negative (1 Jan 2027: Realty −0.90 % led the decliners,
 * nine of ten sectors down) the widest bar needed 480 px it did not have: it ran
 * off the left edge, painted over the sector names, and its value label was
 * clipped to nothing. The locked design's exemplar (biggest move +2.15 %) never
 * stressed the left half. The deck also printed "the S&P 500 eases +0.90 %" —
 * signedPct(Math.abs(v)) always emits a plus — beside a tape reading ▼ 0.90 %.
 *
 * Fail-first: on the pre-fix tree the down-session geometry case and the deck
 * sign case fail; the exemplar-day geometry case and the row-count positive
 * control pass.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewSectorChart } from "@/components/pulse/OverviewSectorChart";
import { overviewStory, type StorySector } from "@/lib/pulse/overviewStory";

/** The plot area the component declares: label column ends at x = 250; plot ends at x = 730. */
const PLOT_LEFT = 250;
const PLOT_RIGHT = 730;

const DOWN_SESSION: StorySector[] = [
  { sector: "NIFTY 50", changePct: -0.27 },
  { sector: "FMCG", changePct: 0.13 },
  { sector: "Auto", changePct: -0.19 },
  { sector: "IT", changePct: -0.21 },
  { sector: "Energy", changePct: -0.22 },
  { sector: "Banking", changePct: -0.23 },
  { sector: "Pharma", changePct: -0.32 },
  { sector: "Infra", changePct: -0.35 },
  { sector: "Metal", changePct: -0.61 },
  { sector: "Midcap", changePct: -0.74 },
  { sector: "Realty", changePct: -0.9 },
];

/** The locked design's exemplar day: biggest move positive, worst decliner half its size. */
const EXEMPLAR_SESSION: StorySector[] = [
  { sector: "NIFTY 50", changePct: 0.92 },
  { sector: "Metal", changePct: 2.15 },
  { sector: "Realty", changePct: 1.98 },
  { sector: "Auto", changePct: 1.46 },
  { sector: "Energy", changePct: 1.17 },
  { sector: "FMCG", changePct: 1.12 },
  { sector: "IT", changePct: 1.09 },
  { sector: "Midcap", changePct: 0.75 },
  { sector: "Infra", changePct: 0.57 },
  { sector: "Banking", changePct: 0.49 },
  { sector: "Pharma", changePct: -1.05 },
];

function render(sectors: StorySector[]): string {
  return renderToStaticMarkup(
    createElement(OverviewSectorChart, { sectors, title: "t", status: "LIVE", generatedAt: "2027-01-01T04:26:00Z" }),
  );
}

/** Every bar rectangle as { x, right } — the geometry a reader actually sees. */
function bars(html: string): Array<{ x: number; right: number }> {
  const out: Array<{ x: number; right: number }> = [];
  for (const m of html.matchAll(/<rect x="(-?[\d.]+)"[^>]*width="(-?[\d.]+)"/g)) {
    const x = Number(m[1]);
    out.push({ x, right: x + Number(m[2]) });
  }
  return out;
}

/** Every value label's x position (the mono <text> elements carrying a signed percent). */
function valueLabelXs(html: string): number[] {
  // value labels carry two decimals ("−0.90%"); the axis ticks carry one ("−1.0%") and are excluded
  return [...html.matchAll(/<text x="(-?[\d.]+)"[^>]*>([+−]\d+\.\d{2}%)<\/text>/g)].map((m) => Number(m[1]));
}

describe("Overview sector chart geometry (pulse-overview-chart-scale)", () => {
  it("positive control: renders one bar per sector row, benchmark excluded", () => {
    const html = render(DOWN_SESSION);
    expect(bars(html)).toHaveLength(10);
    expect((html.match(/<title>/g) ?? []).length).toBe(10);
    expect(html).not.toContain("<title>NIFTY 50:");
  });

  it("exemplar day: every bar lies inside the plot area", () => {
    for (const b of bars(render(EXEMPLAR_SESSION))) {
      expect(b.x).toBeGreaterThanOrEqual(PLOT_LEFT);
      expect(b.right).toBeLessThanOrEqual(PLOT_RIGHT);
    }
  });

  it("down session (largest move negative): every bar lies inside the plot area — none reaches the label column", () => {
    const html = render(DOWN_SESSION);
    const bs = bars(html);
    expect(bs.length).toBe(10);
    for (const b of bs) {
      expect(b.x, `bar from ${b.x} to ${b.right}`).toBeGreaterThanOrEqual(PLOT_LEFT);
      expect(b.right).toBeLessThanOrEqual(PLOT_RIGHT);
    }
    // the widest bar is a decliner and it uses the LEFT half up to the plot edge, not beyond
    const widest = bs.reduce((a, b) => (b.right - b.x > a.right - a.x ? b : a));
    expect(widest.right).toBeLessThanOrEqual(500);
    expect(widest.x).toBeGreaterThanOrEqual(PLOT_LEFT);
  });

  it("down session: every value label sits inside the plot area (never clipped to nothing)", () => {
    const xs = valueLabelXs(render(DOWN_SESSION));
    expect(xs.length).toBe(10);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(PLOT_LEFT);
      expect(x).toBeLessThanOrEqual(PLOT_RIGHT);
    }
  });
});

describe("Overview deck signs the S&P 500 clause (pulse-overview-chart-scale)", () => {
  it("positive control: the deck carries an S&P 500 clause with the direction verb", () => {
    const story = overviewStory({ sectors: EXEMPLAR_SESSION, niftyChangePct: 0.92, spxChangePct: -0.9 });
    expect(story.deck).toContain("the S&P 500 eases");
  });

  it("a falling S&P 500 eases by its magnitude — never 'eases +…'", () => {
    const down = overviewStory({ sectors: DOWN_SESSION, niftyChangePct: -0.27, spxChangePct: -0.9 }).deck;
    expect(down).toContain("the S&P 500 eases 0.90%");
    expect(down).not.toContain("eases +");
    const up = overviewStory({ sectors: DOWN_SESSION, niftyChangePct: -0.27, spxChangePct: 0.9 }).deck;
    expect(up).toContain("the S&P 500 gains +0.90%");
  });
});
