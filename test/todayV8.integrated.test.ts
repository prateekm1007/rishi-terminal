/**
 * today-v8-integrated-today — the v8 edition's contract (founder directive
 * 2027-01-01): the command bar (canonical instrument search + shortcuts),
 * the explicit session state, the standing Ask prompts, the directive §3.F
 * rail order with the conviction gate / wider market / digital assets, and
 * the §5 storage contract (v6 journal key, the retired daily note, the
 * one-time legacy-note migration).
 *
 * RED at the v7 tree (lib/today/v8.ts and the v8 rail cards do not exist);
 * GREEN after.
 */
import { readFileSync } from "node:fs";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/language", async () => {
  const { readFileSync: rf } = await import("node:fs");
  const en = JSON.parse(rf("messages/en.json", "utf8"));
  const lookup = (src: unknown, key: string): string | null => {
    let v: unknown = src;
    for (const p of key.split(".")) {
      if (v && typeof v === "object" && p in (v as Record<string, unknown>)) v = (v as Record<string, unknown>)[p];
      else return null;
    }
    return typeof v === "string" ? v : null;
  };
  return {
    useLanguage: () => ({ locale: "en", isLoading: false, setLocale: () => {}, messages: en, en, t: (key: string) => lookup(en, key) ?? key }),
  };
});

import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import type { MoversSnapshot } from "@/lib/movers/types";
import type { VerdictsTodayFace } from "@/lib/verdicts/types";
import type { PriceData } from "@/hooks/useLivePrices";
import { convictionReadiness, coverageLine, priceBandNote, priceBandRows, viewsRawWithFallback } from "@/lib/today/v8";
import { mergedNoteRaw, readNote } from "@/lib/today/briefStore";
import { FOLLOW_STORAGE_NAME, LEGACY_NOTE_STORAGE_NAME, LEGACY_VIEWS_STORAGE_NAME, VIEWS_STORAGE_NAME, readViews } from "@/lib/today/localStore";

const read = (rel: string) => readFileSync(rel, "utf8");

const WITH_SOURCE = (price: number, pct: number, iso = "2026-12-30T09:45:00.000Z"): PriceData =>
  ({ price, changePercent24h: pct, source: "yahoo-bulk", lastUpdated: iso }) as PriceData;

const PRICES: Record<string, PriceData> = {
  NIFTY50: WITH_SOURCE(25280.4, -0.5),
  SENSEX: WITH_SOURCE(82918.6, -0.65),
  BANK_NIFTY: WITH_SOURCE(58012.1, -0.21),
  WTI: WITH_SOURCE(71.2, 3.1),
  GOLD: WITH_SOURCE(3400, 1.2),
  SILVER: WITH_SOURCE(40, 2.4),
  SPX: WITH_SOURCE(7400.5, -0.9),
  BTC: WITH_SOURCE(60000, -1.5),
  ETH: WITH_SOURCE(3000, -2.5),
  // SOL deliberately absent: the honest "not observed" cell.
};

const SNAP: MoversSnapshot = {
  gainers: [
    { kind: "gainer", rank: 1, symbol: "EICHERMOT", name: "Eicher Motors", price: 8797, changePct: 3.67, volume: null, source: "nse", observedAt: "2026-12-30T10:00:00.000Z" },
    { kind: "gainer", rank: 2, symbol: "MARUTI", name: "Maruti Suzuki", price: 13105, changePct: 1.76, volume: null, source: "nse", observedAt: "2026-12-30T10:00:00.000Z" },
  ],
  losers: [
    { kind: "loser", rank: 1, symbol: "SBILIFE", name: "SBI Life", price: 1679.9, changePct: -2.61, volume: null, source: "nse", observedAt: "2026-12-30T10:00:00.000Z" },
  ],
  movers: [
    { kind: "mover", rank: 1, symbol: "TFCILTD", name: null, price: 89.91, changePct: -10, volume: null, source: "nse", observedAt: "2026-12-30T10:00:00.000Z" },
    { kind: "mover", rank: 2, symbol: "STARCEMENT", name: null, price: 165.2, changePct: 12.72, volume: null, source: "nse", observedAt: "2026-12-30T10:00:00.000Z" },
  ],
  moversDerivation: "nse",
  moversUniverseObserved: 825,
  derivation: "nse",
  nseUniverse: null,
  pick: null,
  universeObserved: 825,
  writtenAt: "2026-12-30T10:05:00.000Z",
} as unknown as MoversSnapshot;

const VERDICTS: VerdictsTodayFace = {
  count: 3,
  today: [
    { symbol: "INFY", name: "Infosys", consensus: 63, category: "balanced", dataQuality: "delayed", fundamentalsSource: null, producedAt: "2026-12-30T06:00:00.000Z", baseline: null },
  ],
  candidates: ["RELIANCE", "TCS", "INFY", "ITC", "HDFCBANK"],
  lastRunAt: "2026-12-30T06:00:00.000Z",
  lastRunSummary: null,
  candidateSource: "founder-five",
} as unknown as VerdictsTodayFace;

type PanelProps = React.ComponentProps<typeof TodayPanel>;

function render(overrides: Partial<PanelProps> = {}): string {
  const movers = gateSnapshotToSession(SNAP, Date.parse("2026-12-30T10:06:00.000Z"));
  const props: PanelProps = {
    movers,
    verdicts: VERDICTS,
    tracking: null,
    indices: null,
    initialPrices: PRICES,
    universeCount: 898,
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(TodayPanel, props));
}

describe("today-v8 — the pure v8 helpers", () => {
  it("the conviction gate shows readiness and never claims completeness before five", () => {
    expect(convictionReadiness(3)).toMatchObject({ shown: 3, needed: 5, label: "3 / 5 READY", pct: 60, complete: false });
    expect(convictionReadiness(0)).toMatchObject({ shown: 0, label: "0 / 5 READY", pct: 0, complete: false });
    expect(convictionReadiness(7)).toMatchObject({ shown: 5, label: "5 / 5 READY", pct: 100, complete: true });
    expect(convictionReadiness(-2).shown).toBe(0);
  });

  it("coverage, price-band cautions and the key fallbacks derive only from their inputs", () => {
    expect(coverageLine(825, 898)).toBe("825 of 898 screened symbols observed in this snapshot.");
    expect(coverageLine(null, 898)).toBeNull();
    expect(priceBandRows(SNAP.movers)).toEqual(["TFCILTD", "STARCEMENT"]);
    expect(priceBandNote(["TFCILTD"])).toMatch(/price band/);
    expect(priceBandNote([])).toBeNull();
    expect(viewsRawWithFallback(null, '[{"thesis":"a","probability":50}]')).toBe('[{"thesis":"a","probability":50}]');
    expect(viewsRawWithFallback("[]", '[{"thesis":"a","probability":50}]')).toBe('[{"thesis":"a","probability":50}]');
    expect(viewsRawWithFallback('[{"thesis":"b","probability":60}]', "[1]")).toBe('[{"thesis":"b","probability":60}]');
    expect(viewsRawWithFallback(null, null)).toBeNull();
  });

  it("the storage contract: v6 journal key, legacy keys read-only, the shared desk note wins", () => {
    expect(VIEWS_STORAGE_NAME).toBe("rishi_today_v6_decision_views");
    expect(LEGACY_VIEWS_STORAGE_NAME).toBe("rishi_today_decision_views");
    expect(LEGACY_NOTE_STORAGE_NAME).toBe("rishi_today_note");
    expect(FOLLOW_STORAGE_NAME).toBe("rishi_follow");
    expect(readViews(viewsRawWithFallback(null, '[{"thesis":"legacy","probability":40}]'))).toEqual([
      { thesis: "legacy", falsifier: "", probability: 40, review: "", saved: "" },
    ]);
    // a legacy note is adopted only into an EMPTY shared note
    expect(readNote(mergedNoteRaw(null, "what matters today"))).toBe("what matters today");
    expect(readNote(mergedNoteRaw('""', "what matters today"))).toBe("what matters today");
    expect(mergedNoteRaw(JSON.stringify("newer shared note"), "legacy text")).toBeNull();
    expect(mergedNoteRaw(null, "   ")).toBeNull();
    expect(mergedNoteRaw(null, null)).toBeNull();
  });
});

describe("today-v8 — the rendered edition", () => {
  const html = render();

  it("the command bar searches the canonical route and offers the four quick actions", () => {
    expect(html).toContain('data-today-command-bar');
    expect(html).toContain('aria-label="Search instruments on Today"');
    expect(html).toContain('role="combobox"');
    const bar = read("components/today/TodayCommandBar.tsx");
    expect(bar).toContain("/api/search?q=");
    expect(bar).not.toMatch(/instrumentRows|NIFTY50:|RELIANCE:/); // no Today-only index
    expect(html).toContain('href="/lab?tab=compare"');
    expect(html).toContain('href="/stocks"');
    expect(html).toContain('href="/alerts"');
    expect(html).toContain('href="/auth/signin"');
    expect(html).toContain("898 stocks");
  });

  it("the dateline carries an explicit session and data state", () => {
    expect(html).toMatch(/data-today-session-state="(open|closed)"/);
    expect(html).toMatch(/data-movers-stale="(true|false)"/);
    expect(html).toMatch(/NSE session (open|closed)/);
  });

  it("the standing prompts ride the Ask bar and replace the composer like a chip", () => {
    expect(html).toContain("data-today-ask-prompt=");
    expect(html).toContain("Explain the index divergence");
    // the stress-test chip already exists as a data chip, so the prompt row
    // does not repeat it (one chip, one question)
    expect((html.match(/data-today-ask-prompt=/g) ?? []).length).toBe(3);
    expect(html).not.toContain('data-today-ask-prompt="Stress-test my book"');
    expect((html.match(/data-today-ask-chip="Stress-test my book"/g) ?? []).length).toBe(1);
    const bar = read("components/dashboard/p1/TodayAskBar.tsx");
    expect((bar.match(/setQuestion\(prompt\.question\);/g) ?? []).length).toBe(1);
    // the data chip also replaces the composer before it hands the question on (main 381bbab8)
    expect(bar).not.toMatch(/onClick=\{\(\) => requestAsk\(chip\.question\)\}/);
  });

  it("the rail follows the directive §3.F order", () => {
    const at = (needle: string) => {
      const i = html.indexOf(needle);
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const rail = at('id="market-rail"');
    const order = [
      at('data-today-section="your-book"'),
      at('data-home-indices'),
      at('data-home-mood'),
      at('data-home-yield-curve'),
      at('data-today-leaders'),
      at('data-mover-map'),
      at('data-today-conviction'),
      at('data-today-wider-market'),
      at('data-today-section="important-moves"'),
      at('aria-label="World and real assets"'),
      at('data-today-digital-assets'),
      at('aria-label="Money prices"'),
    ];
    expect(order[0]).toBeGreaterThan(rail);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
    // every one of those is inside the rail
    expect(order[order.length - 1]).toBeLessThan(html.indexOf('id="scenario-lab"'));
  });

  it("the conviction card shows readiness and the latest eligible verdict — never a ranked list", () => {
    expect(html).toContain("3 / 5 READY");
    expect(html).toContain("No conviction ranking is shown until 5 eligible candidates exist");
    expect(html).toContain("INFY");
    expect(html).toContain("delayed live data");
    expect(html).toMatch(/algorithmic opinion/i);
    expect(html).not.toMatch(/\d+(\.\d+)?%\s+(hit|win) rate/i); // no fabricated calibration statistic
    const card = html.slice(html.indexOf("data-today-conviction"), html.indexOf("data-today-wider-market"));
    // the candidate set is disclosed as a SET (the existing candidate-set line), never ranked or scored
    expect(card).toContain("candidate set");
    expect(card).not.toMatch(/#\d|rank\s*\d|top\s*\d/i);
  });

  it("the wider market prints coverage and flags a round double-digit move as a possible band", () => {
    expect(html).toContain("825 of 898 screened symbols observed in this snapshot.");
    expect(html).toMatch(/TFCILTD, STARCEMENT moved round double-digit amounts[^.]*price band/);
    expect(html).toContain("15:30"); // the rows keep their own IST clock (10:00Z)
  });

  it("digital assets print a level only when observed and never a zero change", () => {
    expect(html).toContain('data-digital-asset="BTC"');
    expect(html).toContain("$60,000");
    const sol = html.slice(html.indexOf('data-digital-asset="SOL"'));
    expect(sol.slice(0, 400)).toContain("not observed");
    expect(sol.slice(0, 200)).not.toMatch(/%/); // no fabricated 0.00% change
  });

  it("the daily note is retired: the one desk note is the shared one", () => {
    expect(html).toContain("data-today-desk-note");
    expect(html).not.toContain('data-daily-save');
    expect(html).not.toContain('id="j"');
    const interactions = read("components/today/TodayInteractions.tsx");
    expect(interactions).toContain("mergedNoteRaw(");
    expect(interactions).toContain("viewsRawWithFallback(");
    expect(interactions).not.toMatch(/data-daily-save/);
  });

  it("no prototype exemplar leaks into the edition and no heading level is skipped", () => {
    expect(html).not.toMatch(/Royal Enfield|Eicher filing|Marketcalls|1,51,474|80\.64|84\.4/);
    expect(html).not.toMatch(/<h[4-6][\s>]/);
    expect(html).not.toMatch(/\bNaN\b|undefined|\[object Object\]/);
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
  });

  it("without a verdicts face the conviction card is honest, and without crypto quotes nothing prints", () => {
    const bare = render({ verdicts: null, initialPrices: { ...PRICES, BTC: null, ETH: null } as unknown as Record<string, PriceData> });
    expect(bare).toContain("0 / 5 READY");
    expect(bare).toContain("No eligible verdict has been produced today.");
    expect(bare).toContain("NOT OBSERVED");
    expect(bare).not.toContain("$60,000");
  });
});
