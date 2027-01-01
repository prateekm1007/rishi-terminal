/**
 * PULSE V7 OVERVIEW EDITORIAL (token: pulse-v7-overview-editorial): the v7
 * editorial layer of the Overview tab — the principle line, the three-question
 * curiosity rail, the four-node causal story chain, the Smart Brevity list and
 * its one-liner, the marginalia toggle, the two separate-scale sentiment boxes,
 * the sector spotlight pills and the morning calibration card.
 *
 * Live-data rule (C1/C35/C36): every question, beat, node value, explanation
 * and option list is COMPUTED by lib/pulse/overviewEditorial.ts from the SAME
 * observed snapshot the tab already renders. The mockup's figures are an
 * exemplar and never enter the source; an unobserved input withholds its
 * clause (never 0, never a guess).
 *
 * The builders are imported DYNAMICALLY so the RED run on the un-fixed tree
 * shows missing seams as failed assertions, not a collection error.
 *
 * Fail-first: on the pre-fix tree every builder case and every component pin
 * fails (the module and the v7 markup do not exist); the positive controls on
 * the existing tab pass.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewTab } from "@/components/pulse/OverviewTab";
import { OverviewSectorChart } from "@/components/pulse/OverviewSectorChart";
import type { StoryQuote } from "@/lib/pulse/overviewStory";
import type { LensContext } from "@/lib/pulse/lens";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const EDITORIAL_LIB = "lib/pulse/overviewEditorial.ts";
const EDITORIAL_CSS = "app/pulse/pulse-v7-overview.css";
const OVERVIEW = "components/pulse/OverviewTab.tsx";
const CHART = "components/pulse/OverviewSectorChart.tsx";

const mod = async () => {
  const m = await import("@/lib/pulse/overviewEditorial").catch(() => null);
  expect(m, `${EDITORIAL_LIB} is missing`).toBeTruthy();
  return m!;
};

// ── a non-exemplar observed snapshot (every value differs from the mockup's) ──

const IST_OPEN = "2027-01-12T10:12:00.000Z";
const US_PRINT = "2027-01-12T03:59:00.000Z";

function q(price: number, pct: number | null, observedAt = IST_OPEN): StoryQuote {
  return { price, changePercent24h: pct, observedAt, lastUpdated: observedAt };
}

const PRICES: Record<string, StoryQuote> = {
  NIFTY50: q(24810.4, 0.61),
  SENSEX: q(81234.1, 0.48),
  SPX: q(5712.3, -0.37, US_PRINT),
  IXIC: q(20233.75, -0.52, US_PRINT),
  DJI: q(42110.55, -0.21, US_PRINT),
  "USD/INR": q(86.412, 0.08),
  GOLD: q(2765.4, 0.93),
  WTI: q(72.18, 2.74),
  SILVER: q(31.06, 1.87),
  BTC: q(96870.25, -1.12),
};

interface Row {
  sector: string;
  changePct?: number | null;
  last?: number;
  open?: number;
  high?: number;
  low?: number;
}

/** Ten NSE sector rows + the NIFTY 50 benchmark row, in the breadth wire's shape. */
const SECTORS: Row[] = [
  { sector: "NIFTY 50", changePct: 0.61, last: 24810.4, open: 24690.1, high: 24825.0, low: 24622.3 },
  { sector: "Metal", changePct: 1.62, last: 11042.6, open: 10880.2, high: 11050.0, low: 10861.4 }, // range 96.1%
  { sector: "Realty", changePct: 1.51, last: 912.35, open: 904.1, high: 912.9, low: 899.1 }, // range 95.7%
  { sector: "Auto", changePct: 1.39, last: 27640.2, open: 27500.5, high: 27655.4, low: 27401.0 }, // 94.0% — below the 95% bar
  { sector: "Energy", changePct: 0.84 }, // no open/high/low — cannot match "closed near high"
  { sector: "FMCG", changePct: 0.52, last: 47120.0, open: 46900.0, high: 47120.0, low: 47120.0 }, // high = low — no range
  { sector: "IT", changePct: 0.31, last: 32010.0, open: 31750.0, high: 32011.0, low: 31702.0 }, // 99.7%
  { sector: "Midcap", changePct: 0.27, last: 60100.0, open: 59900.0, high: 60320.0, low: 59800.0 },
  { sector: "Infra", changePct: null, last: 9164.65, open: 9100.0, high: 9200.0, low: 9080.0 }, // unobserved change
  { sector: "Banking", changePct: -0.44, last: 62459.55, open: 62700.0, high: 62800.0, low: 62300.0 },
  { sector: "Pharma", changePct: -0.73, last: 31290.4, open: 31500.0, high: 31560.0, low: 31200.0 },
];

const BLOCKS = {
  deals: [
    { symbol: "ACMELAB", side: "DISTRIBUTION", value: 41.2, changePct: -2.1 },
    { symbol: "ZENPHARMA", side: "DISTRIBUTION", value: 57.35, changePct: -1.25 },
    { symbol: "NORTHFOOD", side: "ACCUMULATION", value: 12.85, changePct: 0.64 },
  ],
  count: 3,
  timestamp: "12-Jan-2027 14:05:00 IST",
};

const INPUT = {
  prices: PRICES,
  sectors: SECTORS,
  blocks: BLOCKS,
  breadth: { equityBreadth: { advances: 31, declines: 18, unchanged: 1 } },
  moodScore: 63,
  us10yPct: 4.42,
  us2yPct: 4.18,
  cryptoFearGreed: null,
};

const NOTHING = {
  prices: null,
  sectors: null,
  blocks: null,
  breadth: null,
  moodScore: null,
  us10yPct: null,
  us2yPct: null,
  cryptoFearGreed: null,
};

const LENS_CONTEXT: LensContext = {
  us10yPct: null, us2yPct: null, usdinr: null, usdinrChangePct: null, moodScore: null, topSector: null, worstSector: null,
};

const flat = (segments: ReadonlyArray<{ text: string }>) => segments.map((s) => s.text).join("");

// ── curiosity rail ──────────────────────────────────────────────────────────

describe("curiosity rail — exactly three questions computed from the snapshot", () => {
  it("the divergence question names the widest India-vs-US spread and jumps with the hand-off param", async () => {
    const { curiosityQuestions } = await mod();
    const qs = curiosityQuestions(INPUT);
    expect(qs).toHaveLength(3);
    expect(qs.map((x) => x.id)).toEqual(["q_div", "q_range", "q_deals"]);
    const div = qs[0];
    expect(div.observed).toBe(true);
    // Nifty +0.61 vs Nasdaq −0.52 is the widest pair (1.13 pp), not S&P 500 (0.98 pp)
    expect(div.title).toBe("Why did Nifty 50 move +0.61% while Nasdaq moved −0.52%?");
    expect(div.teaser).toContain("1.13 pp");
    expect(div.href).toBe("/pulse?tab=global&ca=india_us");
    expect(div.kicker).toBeTruthy();
  });

  it("the sector-conviction question counts the close-in-range roster honestly", async () => {
    const { curiosityQuestions } = await mod();
    const range = curiosityQuestions(INPUT)[1];
    expect(range.observed).toBe(true);
    expect(range.href).toBe("/pulse?tab=sectors&sort=rangePos");
    // 8 of 10 rows carry a usable day range (Energy has none, FMCG has high = low)
    expect(range.teaser).toContain("8 of 10");
    // Metal, Realty, Auto, IT closed at ≥ 85% of the range
    expect(range.teaser).toContain("4 closed");
  });

  it("the block-deal question carries the observed count and value", async () => {
    const { curiosityQuestions } = await mod();
    const deals = curiosityQuestions(INPUT)[2];
    expect(deals.observed).toBe(true);
    expect(deals.title).toBe("What actually printed inside ₹111.40 Cr of block deals?");
    expect(deals.teaser).toContain("3 execution prints");
    expect(deals.teaser).toContain("ACMELAB");
    expect(deals.href).toBe("/pulse?tab=deals");
  });

  it("unobserved inputs withhold the question with an honest line — never a figure", async () => {
    const { curiosityQuestions } = await mod();
    const qs = curiosityQuestions(NOTHING);
    expect(qs).toHaveLength(3);
    for (const item of qs) {
      expect(item.observed).toBe(false);
      expect(item.title).toMatch(/not observed|not landed|No .* observation|No sector row/i);
      expect(`${item.title} ${item.teaser}`).not.toMatch(/₹|\d\.\d{2}%|\d pp/);
      expect(item.href).toMatch(/^\/pulse\?tab=(global|sectors|deals)$/);
    }
    // a real empty observation is observed (0 deals), not withheld
    const empty = curiosityQuestions({ ...INPUT, blocks: { deals: [], count: 0 } })[2];
    expect(empty.observed).toBe(true);
    expect(empty.title).toMatch(/^No NSE block deal printed/);
  });

  it("one side of the gap missing withholds only the divergence question", async () => {
    const { curiosityQuestions } = await mod();
    const noUs = curiosityQuestions({ ...INPUT, prices: { ...PRICES, SPX: q(5712.3, null), IXIC: q(20233.75, null), DJI: q(42110.55, null) } });
    expect(noUs[0].observed).toBe(false);
    expect(noUs[1].observed).toBe(true);
    expect(noUs[2].observed).toBe(true);
  });
});

// ── causal story chain ──────────────────────────────────────────────────────

describe("causal story chain — four nodes, every value from the snapshot", () => {
  it("the four nodes in order, each carrying its observed value and a templated explanation", async () => {
    const { causalChain } = await mod();
    const nodes = causalChain(INPUT);
    expect(nodes.map((n) => n.label)).toEqual(["US 10Y Yield", "US Equities", "Oil / Gold", "Nifty 50"]);
    expect(nodes.map((n) => n.step)).toEqual([1, 2, 3, 4]);
    expect(nodes[0].value).toBe("4.42%");
    expect(nodes[0].explanation).toContain("4.42%");
    expect(nodes[0].explanation).toContain("24 bps");
    expect(nodes[1].value).toBe("−0.37%");
    expect(nodes[1].toneCls).toBe("pb-down");
    expect(nodes[1].explanation).toContain("−0.37%");
    expect(nodes[2].value).toBe("+2.74% / +0.93%");
    expect(nodes[2].toneCls).toBe("pb-up");
    expect(nodes[3].value).toBe("+0.61%");
    // the India node reads the sector and constituent breadth the tab renders
    expect(nodes[3].explanation).toContain("7 of 10 NSE sector indices advancing");
    expect(nodes[3].explanation).toContain("31 of 50 constituents advancing");
    for (const n of nodes) expect(n.withheld).toBe(false);
    // the CTA of every node jumps to its desk through the existing URL mechanism
    expect(nodes.map((n) => n.cta.href)).toEqual([
      "/pulse?tab=macro",
      "/pulse?tab=global&sub=world",
      "/pulse?tab=global&ca=Commodity",
      "/pulse?tab=sectors&sort=rangePos",
    ]);
  });

  it("a null input renders — and a withheld note, never a narrative", async () => {
    const { causalChain } = await mod();
    for (const n of causalChain(NOTHING)) {
      expect(n.value).toBe("—");
      expect(n.withheld).toBe(true);
      expect(n.explanation).toMatch(/not observed/);
      expect(n.explanation).toMatch(/withheld/);
      expect(n.explanation).not.toMatch(/moves|sits at|reads /);
    }
  });

  it("a half-observed oil/gold node prints — for the missing leg and narrates only the observed one", async () => {
    const { causalChain } = await mod();
    const [oil] = causalChain({ ...INPUT, prices: { ...PRICES, WTI: q(72.18, null) } }).slice(2);
    expect(oil.value).toBe("— / +0.93%");
    expect(oil.explanation).toContain("WTI day change is not observed");
    expect(oil.explanation).toContain("gold +0.93%");
    expect(oil.explanation).not.toMatch(/WTI crude moves/);
  });
});

// ── Smart Brevity list + one-liner ──────────────────────────────────────────

describe("Smart Brevity list — three beats computed here, honest withholding", () => {
  it("what happened / why it matters / what stays withheld, from observed values", async () => {
    const { brevityBeats } = await mod();
    const beats = brevityBeats(INPUT);
    expect(beats.map((b) => b.label)).toEqual(["What happened", "Why it matters", "What stays withheld"]);
    const happened = flat(beats[0].segments);
    expect(happened).toContain("Metal (+1.62%)");
    expect(happened).toContain("Realty (+1.51%)");
    expect(happened).toContain("7 of 10 NSE sector indices");
    expect(happened).toContain("Pharma (−0.73%)");
    expect(happened).toContain("Nifty 50 moves +0.61%");
    expect(beats[0].withheld).toBe(false);
    const why = flat(beats[1].segments);
    expect(why).toContain("1.13 pp");
    expect(why).toContain("not simultaneous");
    expect(beats[1].withheld).toBe(false);
    expect(beats[2].withheld).toBe(true);
    const withheld = flat(beats[2].segments);
    expect(withheld).toContain("forward-return win rate");
    expect(withheld).toContain("Crypto Fear & Greed");
    expect(withheld).not.toMatch(/₹/);
  });

  it("the withheld beat lists exactly the inputs this snapshot is missing", async () => {
    const { brevityBeats } = await mod();
    const beats = brevityBeats({ ...INPUT, prices: { ...PRICES, WTI: q(72.18, null), SPX: q(5712.3, null) } });
    const w = flat(beats[2].segments);
    expect(w).toContain("WTI day change");
    expect(w).toContain("S&P 500 day change");
    expect(w).not.toContain("US 10Y yield");
    // the two observed beats drop their missing clauses rather than guessing
    expect(flat(beats[1].segments)).toContain("Nifty 50 moved +0.61%");
    expect(flat(beats[1].segments)).not.toMatch(/S&P 500/);
  });

  it("no observation at all — every beat withholds", async () => {
    const { brevityBeats } = await mod();
    const beats = brevityBeats(NOTHING);
    expect(beats).toHaveLength(3);
    expect(beats[0].withheld).toBe(true);
    expect(beats[1].withheld).toBe(true);
    for (const b of beats) expect(flat(b.segments)).toMatch(/not observed|no .* observation|withheld|until/i);
  });
});

describe("the one-line summary — built from observed values only", () => {
  it("carries the observed clauses and the snapshot's own date", async () => {
    const { oneLiner } = await mod();
    const line = oneLiner(INPUT);
    expect(line).toBe(
      "Rishi Market Pulse (12 Jan 2027): Nifty 50 +0.61% (7/10 sectors up, Metal +1.62%) vs S&P 500 −0.37% & US 10Y 4.42% | WTI +2.74% ($72.18) | Block deals 3 (₹111.40 Cr).",
    );
  });

  it("an unobserved input drops its clause; nothing observed prints the honest line", async () => {
    const { oneLiner } = await mod();
    const partial = oneLiner({ ...INPUT, blocks: null, prices: { ...PRICES, SPX: q(5712.3, null), WTI: q(72.18, null) } });
    expect(partial).not.toContain("Block deals");
    expect(partial).not.toContain("S&P 500");
    expect(partial).not.toContain("WTI");
    expect(partial).toContain("Nifty 50 +0.61%");
    expect(partial).toContain("US 10Y 4.42%");
    expect(oneLiner(NOTHING)).toMatch(/nothing is estimated/);
    expect(oneLiner(NOTHING)).not.toMatch(/\d\.\d{2}%|₹|\$\d/);
  });

  it("the date comes from the newest observation stamp, never the clock", async () => {
    const { oneLiner } = await mod();
    const unstamped = oneLiner({ ...INPUT, prices: Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [k, { ...v, observedAt: null, lastUpdated: null }])) });
    expect(unstamped).toMatch(/^Rishi Market Pulse \(undated snapshot\)/);
    expect(unstamped).not.toMatch(/2027/);
  });
});

// ── principle line + marginalia ─────────────────────────────────────────────

describe("the principle line is static editorial copy — its illustration is computed or withheld", () => {
  it("attributes the epigram and withholds the figure clause when crypto sentiment is not observed", async () => {
    const { principleLine } = await mod();
    const p = principleLine(INPUT);
    expect(p.kicker).toMatch(/Housel/);
    expect(p.text).toMatch(/every crowd watches a different clock/);
    expect(p.text).not.toMatch(/\d+\/100/);
  });

  it("both sentiment prints observed — the clause names them", async () => {
    const { principleLine } = await mod();
    const p = principleLine({ ...INPUT, cryptoFearGreed: 27 });
    expect(p.text).toContain("63/100");
    expect(p.text).toContain("27/100");
  });

  it("the breadth marginalia is templated from the observed A/D face", async () => {
    const { breadthMarginalia } = await mod();
    expect(breadthMarginalia(INPUT)).toContain("1.72");
    expect(breadthMarginalia(INPUT)).toContain("31 of 50");
    const none = breadthMarginalia(NOTHING);
    expect(none).not.toMatch(/\d\.\d{2}/);
    expect(none).toMatch(/renders when constituent counts land/);
  });
});

// ── sentiment boxes ─────────────────────────────────────────────────────────

describe("sentiment boxes — two separate 0–100 scales, never a shared one", () => {
  it("Nifty mood from the existing mood face; crypto withheld unless an observed value reaches the page", async () => {
    const { sentimentReadings } = await mod();
    const s = sentimentReadings(INPUT);
    expect(s.readings).toHaveLength(2);
    expect(s.readings[0]).toMatchObject({ key: "nifty-mood", score: 63, scale: "0–100" });
    expect(s.readings[1]).toMatchObject({ key: "crypto-fng", score: null, scale: "0–100" });
    expect(s.readings[1].note).toMatch(/not observed/i);
    expect(s.readings[0].basis).not.toBe(s.readings[1].basis);
    expect(s.footnote).toMatch(/separate scales/i);
  });

  it("an observed crypto value renders on its own scale; the mood withholds when breadth is missing", async () => {
    const { sentimentReadings } = await mod();
    const s = sentimentReadings({ ...INPUT, cryptoFearGreed: 27, moodScore: null });
    expect(s.readings[0].score).toBeNull();
    expect(s.readings[1].score).toBe(27);
    expect(s.readings[1].note).not.toMatch(/not observed/i);
  });
});

// ── sector spotlight ────────────────────────────────────────────────────────

describe("sector spotlight — the pills dim the existing chart honestly", () => {
  it("match counts equal the roster the filters define", async () => {
    const { sectorSpotlight, rangePosition } = await mod();
    expect(rangePosition(SECTORS[1])).toBeCloseTo(96.08, 1);
    expect(rangePosition(SECTORS[5])).toBeNull(); // high = low
    expect(rangePosition(SECTORS[4])).toBeNull(); // no OHLC
    const all = sectorSpotlight(SECTORS, "all");
    expect(all.total).toBe(10);
    expect(all.matchCount).toBe(10);
    expect(all.label).toBe("All (10)");
    const leaders = sectorSpotlight(SECTORS, "leaders");
    expect([...leaders.matches].sort()).toEqual(["Metal", "Realty"]); // Auto at +1.39% is below the bar
    expect(leaders.matchCount).toBe(2);
    const highs = sectorSpotlight(SECTORS, "highs");
    expect([...highs.matches].sort()).toEqual(["IT", "Metal", "Realty"]);
    expect(highs.matchCount).toBe(3);
    expect(highs.caption).toContain("3 of 10");
    expect(highs.caption).toContain("2 carry no usable day range");
    const laggard = sectorSpotlight(SECTORS, "laggard");
    expect([...laggard.matches].sort()).toEqual(["Banking", "Pharma"]);
  });

  it("the caption states the match count; the benchmark row is never in the roster", async () => {
    const { sectorSpotlight } = await mod();
    const spot = sectorSpotlight(SECTORS, "leaders");
    expect(spot.caption).toMatch(/^Highlighting 2 of 10 NSE sector indices matching "Leaders \(> \+1\.4%\)" \(other rows dimmed to 18% opacity\)\./);
    expect(spot.matches.has("NIFTY 50")).toBe(false);
    expect(sectorSpotlight([], "leaders").matchCount).toBe(0);
  });

  it("the chart keeps every row in the DOM, dims the non-matching ones, and makes rows inspectable", async () => {
    const html = renderToStaticMarkup(
      createElement(OverviewSectorChart, { sectors: SECTORS, title: "t", status: "LIVE", generatedAt: "2027-01-12T10:12:00Z", spotlight: "leaders" }),
    );
    const rows = html.match(/<g class="pb-sector-row[^"]*"/g) ?? [];
    expect(rows).toHaveLength(10);
    expect(html.match(/svg-dim/g) ?? []).toHaveLength(8);
    expect(html).toContain('data-inspect="Metal"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('role="button"');
    expect(html).toContain('aria-label="Inspect Metal sector"');
    expect((html.match(/<title>/g) ?? []).length).toBe(10);
    expect(html).toContain('id="overviewSectorCap"');
    expect(html).toContain("Highlighting 2 of 10");
    // the pills: four, aria-pressed, inside the figure header
    const pills = html.match(/<button[^>]*data-spot="[^"]+"[^>]*>/g) ?? [];
    expect(pills).toHaveLength(4);
    expect(html).toMatch(/data-spot="leaders"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/data-spot="highs"[^>]*aria-pressed="false"/);
    expect(html).toContain('id="sectorSpotPills"');
  });

  it("the all view dims nothing and the empty roster renders no pills", async () => {
    const all = renderToStaticMarkup(
      createElement(OverviewSectorChart, { sectors: SECTORS, title: "t", spotlight: "all" }),
    );
    expect(all).not.toContain("svg-dim");
    const empty = renderToStaticMarkup(createElement(OverviewSectorChart, { sectors: [], title: "t", spotlight: "leaders" }));
    expect(empty).not.toContain('id="sectorSpotPills"');
  });
});

// ── morning calibration ─────────────────────────────────────────────────────

describe("morning calibration — answers derived from the data", () => {
  it("three questions in the mockup's order, each with its derived answer and templated explanation", async () => {
    const { calibrationQuestions } = await mod();
    const qs = calibrationQuestions(INPUT);
    expect(qs.map((x) => x.id)).toEqual(["c_deals", "c_sec", "c_div"]);
    expect(qs.map((x) => x.number)).toEqual([1, 2, 3]);
    expect(qs[0].answerKey).toBe("distribution");
    expect(qs[0].prompt).toContain("₹111.40 Cr");
    expect(qs[0].explanation).toContain("2 of 3");
    expect(qs[0].cta.href).toBe("/pulse?tab=deals");
    expect(qs[1].answerKey).toBe("Metal");
    expect(qs[1].options.map((o) => o.label)).toEqual(["Auto", "Metal", "Realty"]); // alphabetical: the ranking never leaks through the order
    expect(qs[1].explanation).toContain("Metal (+1.62%)");
    expect(qs[1].explanation).toContain("Realty (+1.51%)");
    expect(qs[1].cta.href).toBe("/pulse?tab=sectors");
    expect(qs[2].answerKey).toBe("WTI");
    expect(qs[2].prompt).toContain("(S&P 500 −0.37%)");
    expect(qs[2].explanation).toContain("3.11 pp");
    expect(qs[2].cta.href).toBe("/pulse?tab=global&ca=Commodity");
  });

  it("ambiguous or missing inputs withhold the question; fewer than three render with the count", async () => {
    const { calibrationQuestions, calibrationScore } = await mod();
    // a tie at the top makes the leader ambiguous -> withheld
    const tied = calibrationQuestions({ ...INPUT, sectors: SECTORS.map((r) => (r.sector === "Realty" ? { ...r, changePct: 1.62 } : r)) });
    expect(tied.map((x) => x.id)).toEqual(["c_deals", "c_div"]);
    // no S&P 500 print -> no divergence question; no sided deals -> no flow question
    const thin = calibrationQuestions({
      ...INPUT,
      prices: { ...PRICES, SPX: q(5712.3, null) },
      blocks: { deals: [{ symbol: "ACMELAB", value: 41.2 }], count: 1 },
    });
    expect(thin.map((x) => x.id)).toEqual(["c_sec"]);
    expect(calibrationQuestions(NOTHING)).toEqual([]);
    const score = calibrationScore(tied, {});
    expect(score.total).toBe(2);
    expect(score.text).toBe("0 / 2 checked");
  });

  it("a stored answer counts only when it was given against the same derived answer", async () => {
    const { calibrationQuestions, calibrationVerdict, parseStoredCalibration, calibrationScore } = await mod();
    const [deals] = calibrationQuestions(INPUT);
    expect(calibrationVerdict(deals, parseStoredCalibration(JSON.stringify({ c_deals: { p: "distribution", a: "distribution" } })))).toBe("spot-on");
    expect(calibrationVerdict(deals, parseStoredCalibration(JSON.stringify({ c_deals: { p: "accumulation", a: "distribution" } })))).toBe("close");
    // stale: answered against yesterday's derived answer -> unanswered, never re-scored
    expect(calibrationVerdict(deals, parseStoredCalibration(JSON.stringify({ c_deals: { p: "distribution", a: "accumulation" } })))).toBeNull();
    // corrupt or foreign shapes fall back to empty
    expect(parseStoredCalibration("{not json")).toEqual({});
    expect(parseStoredCalibration(JSON.stringify({ c_deals: "distribution" }))).toEqual({});
    expect(parseStoredCalibration(JSON.stringify([1, 2]))).toEqual({});
    expect(parseStoredCalibration(null)).toEqual({});
    const qs = calibrationQuestions(INPUT);
    const stored = parseStoredCalibration(JSON.stringify({ c_deals: { p: "distribution", a: "distribution" }, c_sec: { p: "Realty", a: "Metal" } }));
    expect(calibrationScore(qs, stored)).toMatchObject({ total: 3, answered: 2, spotOn: 1, text: "1 / 2 spot on (2/3)" });
  });
});

// ── persisted keys + storage helpers ────────────────────────────────────────

describe("persisted state — the mockup's keys, read only in effects and handlers", () => {
  it("the keys mirror the mockup", async () => {
    const m = await mod();
    expect(m.EXPLORED_QUESTIONS_STORAGE).toBe("rishi_pulse_qs_v3");
    expect(m.CALIBRATION_STORAGE).toBe("rishi_pulse_cal_v4");
    expect(m.parseExploredQuestions(JSON.stringify(["q_div", "q_div", "bad", 3]))).toEqual(["q_div"]);
    expect(m.parseExploredQuestions("{oops")).toEqual([]);
    expect(m.parseExploredQuestions(null)).toEqual([]);
  });

  it("the source never reads a clock or storage during render", () => {
    const src = read(OVERVIEW);
    expect(src).not.toMatch(/Date\.now\(|new Date\(/);
    // every storage read/write sits inside an effect or a handler: the first
    // localStorage use follows the first useEffect, and none sits in JSX
    const firstEffect = src.indexOf("useEffect(");
    const firstStorage = src.indexOf("localStorage");
    expect(firstEffect).toBeGreaterThan(-1);
    expect(firstStorage).toBeGreaterThan(firstEffect);
    expect(src.match(/return \(\s*<section[\s\S]*localStorage/)).toBeNull();
  });
});

// ── the rendered Overview (SSR, deterministic) ──────────────────────────────

function renderOverview(input: typeof INPUT | typeof NOTHING, lens: Partial<LensContext> = {}) {
  return renderToStaticMarkup(
    createElement(OverviewTab, {
      prices: input.prices,
      breadth: input.breadth ? { ...input.breadth, sectors: input.sectors } : null,
      blocks: input.blocks,
      mood: { label: "Bullish", score: input.moodScore },
      breadthStatus: input.breadth ? "LIVE" : null,
      lensContext: { ...LENS_CONTEXT, ...lens },
    }),
  );
}

describe("the Overview tab carries the v7 editorial layer below the storyboard", () => {
  const html = renderOverview(INPUT, { us10yPct: 4.42, us2yPct: 4.18 });

  it("renders every v7 landmark in the mockup's order", () => {
    const order = [
      'class="storyboard-3"',
      "pb-principle-line",
      'id="curiosityGrid"',
      'id="causalNodes"',
      'id="causalExplain"',
      'id="copyOneLinerBtn"',
      'id="inlineBrevityList"',
      'class="pb-sentiment-box"',
      'id="sectorSpotPills"',
      'id="overviewSectorCap"',
      'id="pulseCheckBox"',
      "<details",
    ];
    let last = -1;
    for (const mark of order) {
      const i = html.indexOf(mark);
      expect(i, `${mark} missing or out of order`).toBeGreaterThan(last);
      last = i;
    }
    expect(html.match(/class="pb-curiosity-card"/g) ?? []).toHaveLength(3);
    expect(html.match(/class="pb-causal-node /g) ?? []).toHaveLength(4);
    expect(html.match(/class="pb-brevity-beat[ "]/g) ?? []).toHaveLength(3);
    expect(html.match(/class="pb-sent-row"/g) ?? []).toHaveLength(2);
    expect(html.match(/class="pb-cal-row"/g) ?? []).toHaveLength(3);
  });

  it("every rendered sentence is the computed one (never the mockup's exemplar)", () => {
    expect(html).toContain("Why did Nifty 50 move +0.61% while Nasdaq moved −0.52%?");
    expect(html).toContain("What actually printed inside ₹111.40 Cr of block deals?");
    expect(html).toContain("+2.74% / +0.93%");
    expect(html).toContain("Which NSE sector led the session outright?");
  });

  it("the copy button and the marginalia toggle carry their a11y contract", () => {
    const copyBtn = html.match(/<button[^>]*id="copyOneLinerBtn"[^>]*>/)?.[0];
    expect(copyBtn).toContain('type="button"');
    expect(html).toContain("Copy 1-line summary");
    expect(html).toMatch(/<button[^>]*class="pb-marg-toggle[^"]*"[^>]*aria-expanded="false"[^>]*aria-controls="marg-breadth"/);
    expect(html).toMatch(/<p[^>]*id="marg-breadth"[^>]*hidden/);
    expect(html).not.toMatch(/<button[^>]*aria-expanded="true"/);
    // the copy status line is a polite live region, empty until the user copies
    expect(html).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"[^>]*><\/p>/);
  });

  it("the sentiment boxes never share a scale and label the withheld crypto box in words", () => {
    const box = html.slice(html.indexOf('class="pb-sentiment-box"'), html.indexOf('class="pb-sentiment-box"') + 2200);
    expect(box).toContain("63 / 100");
    expect(box).toContain("— / 100");
    expect(box).toContain("not observed");
    expect(box).toContain("separate scales");
    expect(box.match(/role="img"/g) ?? []).toHaveLength(2);
  });

  it("the curiosity cards start unexplored, are links with the hand-off params, and the calibration card starts unanswered", () => {
    expect(html.match(/Explored ✓/g) ?? []).toHaveLength(0);
    expect(html).toContain('href="/pulse?tab=global&amp;ca=india_us"');
    expect(html).toContain('href="/pulse?tab=sectors&amp;sort=rangePos"');
    expect(html).toContain('href="/pulse?tab=deals"');
    expect(html).toContain("0 / 3 checked");
    expect(html).not.toContain("Spot on.");
    expect(html).not.toContain("Close.");
    // pressed toggles before any interaction: the All spotlight pill and the first causal node
    expect(html.match(/aria-pressed="true"/g) ?? []).toHaveLength(2);
  });

  it("tape items are inspectable and pinnable per the shared DOM contract", () => {
    expect(html.match(/data-inspect="(NIFTY 50|SENSEX|S&amp;P 500|USD\/INR|GOLD|BTC)"/g) ?? []).toHaveLength(6);
    expect(html).toContain('data-inspect="S&amp;P 500"');
    const pin = html.match(/<button[^>]*type="button"[^>]*class="pin-btn"[^>]*aria-label="Pin NIFTY 50 to My Brief"[^>]*data-pin="NIFTY 50"[^>]*>\+<\/button>/);
    expect(pin).not.toBeNull();
    expect(html.match(/class="pin-btn"/g) ?? []).toHaveLength(6);
    expect(html).toMatch(/<div class="pb-tape-item"[^>]*tabindex="0"[^>]*role="button"[^>]*aria-label="Inspect NIFTY 50/);
  });

  it("deep-only markers sit exactly where the mockup places them", () => {
    const src = read(OVERVIEW);
    for (const needle of ["pb-principle-line deep-only", "pb-causal-strip deep-only", "pb-cols-3 deep-only", "pb-pulse-check deep-only"]) {
      expect(src, needle).toContain(needle);
    }
    // the lenses drawer keeps its pinned class name, so its deep-only marker wraps it
    const wrap = src.lastIndexOf("<div className=\"deep-only\">");
    expect(wrap).toBeGreaterThan(-1);
    expect(src.indexOf("<details className=\"pb-lenses\"")).toBeGreaterThan(wrap);
    expect(src.indexOf("</details>")).toBeLessThan(src.indexOf("</div>", src.indexOf("</details>")));
    // the curiosity rail, the brevity list and the chart are NOT deep-only
    const rail = src.slice(src.indexOf("pb-curiosity-rail"), src.indexOf('id="curiosityGrid"'));
    expect(rail).not.toContain("deep-only");
  });

  it("nothing observed: every layer withholds in words and renders no figure", () => {
    const empty = renderOverview(NOTHING);
    expect(empty).toContain('id="curiosityGrid"');
    expect(empty).toContain('id="causalNodes"');
    expect(empty.match(/class="pb-causal-node /g) ?? []).toHaveLength(4);
    expect(empty).toContain("—");
    expect(empty).not.toContain("₹");
    expect(empty).not.toMatch(/\d\.\d{2}%/);
    expect(empty).not.toContain('id="pulseCheckBox"');
  });

  it("SSR is deterministic and needs no storage or clock", () => {
    expect(renderOverview(INPUT)).toBe(renderOverview(INPUT));
    expect(globalThis.localStorage).toBeUndefined();
  });

  it("the stylesheet exists, is scoped to the pulse root, and carries the v7 tokens", () => {
    expect(existsSync(path.join(process.cwd(), EDITORIAL_CSS)), EDITORIAL_CSS).toBe(true);
    const css = read(EDITORIAL_CSS);
    expect(css).toContain(".pulse-broadsheet");
    expect(css).toMatch(/--pb-paper-elev:\s*#FFFFFF/);
    expect(css).toMatch(/--pb-accent-ink:\s*#FFFFFF/);
    expect(css).toMatch(/--pb-paper-elev:\s*#161C19/);
    expect(css).toMatch(/--pb-accent-ink:\s*#111513/);
    expect(css).toMatch(/\.pb-sector-row\.svg-dim[^{]*\{\s*opacity:\s*0\.18\s*!important/);
    expect(css).toMatch(/min-height:\s*24px/);
    expect(read(OVERVIEW)).toContain('import "@/app/pulse/pulse-v7-overview.css"');
  });
});

// ── exemplar absence (the mockup's figures never enter the source) ──────────

describe("the mockup's exemplar figures never enter the v7 Overview source", () => {
  const EXEMPLARS = [
    "25,309.90", "+0.92", "−0.90", "-0.90", "5.06%", "80.63", "5.59", "49,381.79", "93.5800", "133.75",
    "DIVISLAB", "11298.20", "19/100", "72/100", "SHADOWFAX", "2.15", "1.98", "1.46", "4.70", "42.48",
    "Metal (+2.15%)", "36 advancing", "Two markets can price opposite emotions on the same morning —",
  ];
  // (this test file is not scanned: it necessarily carries the exemplar list itself)
  const FILES = [EDITORIAL_LIB, EDITORIAL_CSS, OVERVIEW, CHART, "test/smoke/pulseV7Overview.spec.ts"];

  it("zero exemplar hits across the new source and its tests", () => {
    for (const rel of FILES) {
      if (rel.endsWith(".spec.ts") && !existsSync(path.join(process.cwd(), rel))) continue;
      const src = read(rel);
      // positive control (B-18): the file exists and carries the new surface
      expect(src.length, `${rel} is empty`).toBeGreaterThan(200);
      for (const ex of EXEMPLARS) {
        expect(src, `${rel} carries the exemplar "${ex}"`).not.toContain(ex);
      }
    }
    expect(read(EDITORIAL_LIB)).toContain("export function curiosityQuestions");
    expect(read(OVERVIEW)).toContain("curiosityQuestions(");
  });

  it("positive control: the exemplar figures ARE the mockup's (so the scan could bite)", () => {
    const mockup = process.env.PULSE_V7_MOCKUP;
    if (!mockup || !existsSync(mockup)) return;
    const src = readFileSync(mockup, "utf8");
    for (const ex of ["25,309.90", "5.06%", "133.75", "DIVISLAB"]) expect(src).toContain(ex);
  });
});
