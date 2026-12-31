/**
 * lab-compare-and-integrity — founder fix queue 2027-01-01 (session
 * e317df10). Six defects root-caused against production SHA 0f721724
 * (investigation: download/lab-compare-and-integrity-investigation.md).
 * Fail-first (C5): every helper and wiring pin below is missing or
 * contradicted on main eb4fec21, so this file REDs — the defects are named
 * by the missing exports and the mismatching strings — then the fixes
 * land and the file goes GREEN (raw output in
 * docs/evidence/round-lab-compare-and-integrity/{red,green}.txt).
 *
 *   1. Compare crowns/scores on seed data: CompareTab stores only
 *      data.verdicts from GET /api/rishis/[symbol] and ignores the
 *      response's dataQuality, so the overlay-aware upgrade and the
 *      seed-only slim row render as TWO verdict states on one surface
 *      (philosophy numbers/crowns beside a "No Verdict — Seed Data"
 *      matrix row). The upgrade's judgement fields now travel TOGETHER
 *      (C20) and the philosophy cells render the explicit suppressed
 *      state ("No verdict") when the dataQuality says seed/missing.
 *   2. Disagreement index contradiction: the panel's max−min spread read
 *      the UPGRADED scores while the average tension read the slim row's
 *      seed-null tensionSpread — "75 pts · 20 frameworks" printed beside
 *      "No observed verdict spread". Both figures now derive from the
 *      SAME per-symbol availability state (the upgrade's own
 *      tensionSpread — the API field that was never consumed).
 *   3. Historical 1Y unbounded fetch: the /lab historical view's fetch had
 *      no deadline, so a request that never settles left "Analyzing
 *      historical price series..." as the terminal state (#746's defect
 *      class). fetchHistoryPoints is now bounded by a 12 s deadline —
 *      above the route's own 9 s upstream timeout — aborting into the
 *      existing unavailable state.
 *   4. Top 5 Bulls/Bears: with every holding's verdict suppressed,
 *      philosophyRishis is [] and the Philosophy Alignment card rendered
 *      a header over an EMPTY GRID. It now renders the honest "No
 *      verdict" empty state.
 *   5. Indian grouping: formatINR/formatSignedINR emitted "₹25189.00" —
 *      the rupees part is now grouped en-IN ("₹25,189.00"). The v81 pins
 *      that encoded the ungrouped contract are updated in the same PR
 *      (a legitimate contract change, disclosed there).
 *   6. Holdings LTP: the LTP column read the movers-session live price
 *      while the /stock/[symbol] header reads the detail bundle's
 *      delayed daily close — two numbers, one concept, no disclosure.
 *      The LTP cell now reads lib/stockDetail/clientBundle (the same
 *      channel the /stock header uses), labelled per row; the remaining
 *      live-price basis of value/P&L is disclosed in the table footnote.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  PHILOSOPHY_NO_VERDICT_LABEL,
  disagreementFigures,
  isVerdictSuppressed,
  parseRishiUpgradeResponse,
  philosophyScoreCell,
} from "../components/lab/compareMatrixFormat";
import {
  HISTORY_LOAD_DEADLINE_MS,
  fetchHistoryPoints,
} from "../components/lab/helpers";
import { formatINR, formatSignedINR } from "../lib/lab/money";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
const COMPARE = "components/lab/CompareTab.tsx";
const INTEL = "components/lab/IntelligenceTab.tsx";
const HOLDINGS = "components/lab/HoldingsTab.tsx";

describe("defect 1 — philosophy scores render the explicit suppressed state on seed data", () => {
  it("a seed-suppressed cell renders 'No verdict', never a number (even if a score leaked through)", () => {
    expect(philosophyScoreCell(51, true)).toBe(PHILOSOPHY_NO_VERDICT_LABEL);
    expect(philosophyScoreCell(51, true)).toBe("No verdict");
    expect(philosophyScoreCell(null, true)).toBe("No verdict");
    expect(philosophyScoreCell(undefined, true)).toBe("No verdict");
  });

  it("an allowed (live/delayed) cell renders its observed score; an unobserved one renders —", () => {
    expect(philosophyScoreCell(51, false)).toBe("51");
    expect(philosophyScoreCell(0, false)).toBe("0");
    expect(philosophyScoreCell(null, false)).toBe("—");
    expect(philosophyScoreCell(Number.NaN, false)).toBe("—");
  });

  it("the gate derives from the UPGRADE's dataQuality first, the slim row's second, and fails closed on neither", () => {
    expect(isVerdictSuppressed("seed", "seed")).toBe(true);
    expect(isVerdictSuppressed("missing", "seed")).toBe(true);
    expect(isVerdictSuppressed("delayed", "seed")).toBe(false);
    expect(isVerdictSuppressed("live", "seed")).toBe(false);
    // no upgrade yet: the slim row (seed-only) decides
    expect(isVerdictSuppressed(undefined, "seed")).toBe(true);
    expect(isVerdictSuppressed(null, "delayed")).toBe(false);
    // no quality claim at all: suppressed, never a guessed verdict
    expect(isVerdictSuppressed(undefined, undefined)).toBe(true);
  });

  it("the upgrade response is parsed WHOLE — verdicts and their dataQuality/consensus/tension travel together (C20)", () => {
    const u = parseRishiUpgradeResponse({
      verdicts: [
        { name: "Buffett", full: "Warren Buffett", label: "Moat", score: 51 },
        { name: "Graham", full: "Benjamin Graham", label: "Valuation", score: null },
      ],
      dataQuality: "delayed",
      consensus: 70,
      category: "Strong Council",
      tension: "Moderate Disagreement",
      tensionSpread: 20,
      topBull: { name: "B", full: "Warren Buffett", label: "Moat", score: 51 },
      topBear: null,
    });
    expect(u).not.toBeNull();
    expect(u?.dataQuality).toBe("delayed");
    expect(u?.consensus).toBe(70);
    expect(u?.category).toBe("Strong Council");
    expect(u?.tension).toBe("Moderate Disagreement");
    expect(u?.tensionSpread).toBe(20);
    expect(u?.topBullFull).toBe("Warren Buffett");
    expect(u?.topBearFull).toBeNull();
    expect(u?.verdicts).toHaveLength(2);
  });

  it("bites: a malformed quality claim discards the upgrade WHOLE (fail closed — the surface keeps the seed row)", () => {
    expect(parseRishiUpgradeResponse({ verdicts: [], dataQuality: "garbage" })).toBeNull();
    expect(parseRishiUpgradeResponse({ verdicts: [] })).toBeNull(); // no dataQuality
    expect(parseRishiUpgradeResponse({ dataQuality: "seed" })).toBeNull(); // no verdicts
    expect(parseRishiUpgradeResponse(null)).toBeNull();
    expect(parseRishiUpgradeResponse("junk")).toBeNull();
  });

  it("wiring: the upgrade effect stores the parsed response; the philosophy cells render through the gate", () => {
    const src = read(COMPARE);
    expect(src).toContain("parseRishiUpgradeResponse");
    expect(src).toContain("isVerdictSuppressed");
    expect(src).toContain("philosophyScoreCell(");
    expect(src).toContain("verdictSuppressed");
  });

  it("wiring: #731's winnerSymbol behavior is kept (an unobserved contest has no winner)", () => {
    const src = read(COMPARE);
    expect(src).toContain("winnerSymbol(row)");
    expect(src).toContain("winnerSymbol(enriched.map");
  });
});

describe("defect 2 — both disagreement figures derive from ONE availability state", () => {
  it("an all-suppressed arena yields NO figures — the panel's both halves are unavailable together", () => {
    const rows = [
      { symbol: "5PAISA", scores: [{ score: null }, { score: null }], tensionSpread: null },
      { symbol: "ZOMATO", scores: [{ score: null }], tensionSpread: null },
    ];
    const { figures, avgTension } = disagreementFigures(rows);
    expect(avgTension).toBeNull();
    expect(figures.map((f) => f.spread)).toEqual([null, null]);
    expect(figures.map((f) => f.frameworks)).toEqual([0, 0]);
  });

  it("an observed arena yields BOTH the framework spread and the average tension (no '75 pts' beside 'not observed')", () => {
    const rows = [
      { symbol: "TCS", scores: [{ score: 70 }, { score: 55 }, { score: 61 }], tensionSpread: 42 },
      { symbol: "INFY", scores: [{ score: 80 }, { score: 60 }], tensionSpread: 20 },
    ];
    const { figures, avgTension } = disagreementFigures(rows);
    expect(avgTension).toBe(31);
    expect(figures[0]).toEqual({ symbol: "TCS", spread: 15, frameworks: 3 });
    expect(figures[1]).toEqual({ symbol: "INFY", spread: 20, frameworks: 2 });
  });

  it("a single observed score yields no spread (max − min needs two), and the tension still averages", () => {
    const rows = [{ symbol: "TCS", scores: [{ score: 70 }], tensionSpread: 42 }];
    const { figures, avgTension } = disagreementFigures(rows);
    expect(figures[0]?.spread).toBeNull();
    expect(figures[0]?.frameworks).toBe(1);
    expect(avgTension).toBe(42);
  });

  it("an empty arena has no figures at all (never a fabricated 0)", () => {
    const { figures, avgTension } = disagreementFigures([]);
    expect(figures).toEqual([]);
    expect(avgTension).toBeNull();
  });

  it("wiring: CompareTab renders the panel through disagreementFigures (one computation, both figures)", () => {
    const src = read(COMPARE);
    expect(src).toContain("disagreementFigures(");
    // the old split computation (spread from scores, avg from the slim row's
    // seed-null tensionSpread) is gone
    expect(src).not.toMatch(/observed\.reduce\(\(s: number, e: \{ tensionSpread: number \}\)/);
  });
});

describe("defect 3 — a stalled history request is never an eternal 'Analyzing historical price series...'", () => {
  it("fail-first: the history fetch is bounded by a 12 s deadline (above the route's 9 s upstream timeout)", () => {
    expect(HISTORY_LOAD_DEADLINE_MS).toBe(12_000);
  });

  it("a request that never settles resolves [] within the deadline — the view renders its existing unavailable state", async () => {
    // A stalled route: the fetch never answers on its own and only rejects
    // when aborted — exactly how a browser fetch behaves on a dead connection.
    const stalled = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")));
      });
    vi.stubGlobal("fetch", stalled);
    try {
      vi.useFakeTimers();
      const pending = fetchHistoryPoints("TCS", "1Y");
      await vi.advanceTimersByTimeAsync(HISTORY_LOAD_DEADLINE_MS);
      const points = await pending;
      expect(points).toEqual([]);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("a settled JSON answer still parses (positive control — the live behavior today)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({ points: [{ date: "2026-01-05", close: 100 }, { date: "2026-01-06", close: 110 }] }),
        }),
      ) as unknown as typeof fetch,
    );
    try {
      const points = await fetchHistoryPoints("TCS", "1Y");
      expect(points).toEqual([
        { date: "2026-01-05", close: 100 },
        { date: "2026-01-06", close: 110 },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("an outer abort (the caller's cleanup) settles [] without waiting for the deadline", async () => {
    const stalled = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")));
      });
    vi.stubGlobal("fetch", stalled);
    try {
      vi.useFakeTimers();
      const outer = new AbortController();
      const pending = fetchHistoryPoints("TCS", "1Y", outer.signal);
      outer.abort();
      expect(await pending).toEqual([]);
      vi.advanceTimersByTime(HISTORY_LOAD_DEADLINE_MS); // nothing hangs below
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("wiring: CompareTab's historical effect passes its cleanup controller into the bounded fetch", () => {
    const src = read(COMPARE);
    expect(src).toContain("fetchHistoryPoints(sym, histTF, outer.signal)");
    expect(src).toContain("outer.abort()");
  });
});

describe("defect 4 — the Philosophy Alignment card renders an honest empty state", () => {
  it("wiring: an empty philosophyRishis renders the explicit No-verdict state, not a bare empty grid", () => {
    const src = read(INTEL);
    expect(src).toContain("philosophyRishis.length === 0");
    expect(src).toContain("No verdict — no council scores observed for these holdings");
  });
});

describe("defect 5 — formatINR/formatSignedINR group rupees Indian-style (en-IN, 2-2-3)", () => {
  it("the observed live values group: 2518900 paise -> ₹25,189.00, −1309828 -> −₹13,098.28", () => {
    expect(formatINR(2518900)).toBe("₹25,189.00");
    expect(formatINR(1209072)).toBe("₹12,090.72");
    expect(formatSignedINR(-1309828)).toBe("−₹13,098.28");
    expect(formatSignedINR(2518900)).toBe("+₹25,189.00");
  });

  it("zero-digit and one-digit forms group the rupees part too", () => {
    expect(formatINR(4461000, 0)).toBe("₹44,610");
    expect(formatINR(1996800, 0)).toBe("₹19,968");
    expect(formatINR(24612345, 0)).toBe("₹2,46,123");
    expect(formatINR(12345670, 1)).toBe("₹1,23,456.7");
  });

  it("crore-scale amounts use the full 2-2-3 ladder: 12345678900 paise -> ₹12,34,56,789.00", () => {
    expect(formatINR(12345678900)).toBe("₹12,34,56,789.00");
    expect(formatINR(-12345678900, 0)).toBe("−₹12,34,56,789");
  });

  it("amounts below ₹1,000 and the exactness fixtures are unchanged", () => {
    expect(formatINR(3200)).toBe("₹32.00");
    expect(formatINR(98400, 0)).toBe("₹984");
    expect(formatSignedINR(-31400)).toBe("−₹314.00");
    expect(formatSignedINR(12050)).toBe("+₹120.50");
    expect(formatSignedINR(0)).toBe("₹0.00");
  });
});

describe("defect 6 — the Holdings LTP reads the /stock detail channel, disclosed", () => {
  it("wiring: the LTP cell renders the detail-bundle quote with its basis label", () => {
    const src = read(HOLDINGS);
    expect(src).toContain("fetchStockDetailBundle");
    expect(src).toContain("@/lib/stockDetail/clientBundle");
    expect(src).toContain(
      "detailQuote.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })",
    );
  });

  it("bites: the LTP cell no longer renders the movers-session live price as LTP", () => {
    const src = read(HOLDINGS);
    expect(src).not.toContain("h.livePrice.toLocaleString");
    expect(src).not.toMatch(/livePrice:\s*v\.currentPrice/);
  });

  it("C36 disclosure: the two bases in the table are named in a footnote", () => {
    const src = read(HOLDINGS);
    expect(src).toContain("last daily close");
    expect(src).toMatch(/live session price/i);
  });

  it("the old trailing-zero guard still bites on the new source (₹2,518.90, matching the Watchlist)", () => {
    const src = read(HOLDINGS);
    expect(src).toContain("toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })");
  });
});
