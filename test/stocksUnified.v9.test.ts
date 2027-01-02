// stocks-unified-v9 — the pure contract layer behind the 900-stock screener,
// the 9-tab dossier modules and the Rishi Wisdom Council (founder order
// 2027-01-02, "Stocks 900-Stock Production Implementation Spec"). Every
// helper here is pure: no I/O, no clock, no server-only import.
import { describe, expect, it } from "vitest";
import {
  median,
  filteredMedians,
  buildXray,
  thermo,
  signalGauge,
  peerQuadrant,
  csvCell,
  toCsv,
  CSV_BOM,
  parseSavedScreens,
  serializeSavedScreens,
  SAVED_SCREENS_KEY,
  personaGroup,
  buildWisdomAnswer,
  WISDOM_LIMITATIONS,
  promoterQoq,
  formatBps,
  peakTrough,
  type SuPersonaRow,
} from "@/lib/stocksUnified/v9";
import { CANONICAL_PERSONAS } from "@/lib/chat/registry";
import { WisdomAnswerSchema } from "@/lib/stocksUnified/wisdomSchema";
import type { SuDossierBundle } from "@/lib/stocksUnified/types";

// ---------------------------------------------------------------------------
// filtered median (spec §3.4 footer)
// ---------------------------------------------------------------------------

describe("v9 · filtered median", () => {
  it("median: odd, even, nulls ignored, empty → null", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([null, undefined, Number.NaN, 5])).toBe(5);
    expect(median([])).toBeNull();
  });

  it("discloses how many rows each median actually covers (C36: no silent subset)", () => {
    const m = filteredMedians([
      { price: 100, pe: 10, roe: 20, pos52: null },
      { price: null, pe: 30, roe: null, pos52: 40 },
      { price: 300, pe: null, roe: 10, pos52: 60 },
    ]);
    expect(m.rows).toBe(3);
    expect(m.price).toBe(200);
    expect(m.pe).toBe(20);
    expect(m.roe).toBe(15);
    expect(m.pos52).toBe(50);
    expect(m.observed).toEqual({ price: 2, pe: 2, roe: 2, pos52: 2 });
  });

  it("a column nobody observed is null — never 0", () => {
    const m = filteredMedians([{ price: null, pe: null, roe: null, pos52: null }]);
    expect(m).toMatchObject({ price: null, pe: null, roe: null, pos52: null, observed: { price: 0, pe: 0, roe: 0, pos52: 0 } });
  });
});

// ---------------------------------------------------------------------------
// rule-based X-ray (spec §4 tab 2)
// ---------------------------------------------------------------------------

describe("v9 · fundamental X-ray", () => {
  it("applies the published thresholds and quotes the value it judged", () => {
    const x = buildXray({ roe: 22.04, pe: 18.5, de: 0.3, pos52: 35 });
    expect(x?.pros).toEqual([
      "Strong ROE at 22.0% (≥ 20% threshold)",
      "Reasonable trailing P/E of 18.5x",
      "Low leverage (D/E 0.3x ≤ 0.5x)",
      "Trading in the lower 40% of the 52-week range (35.0%)",
    ]);
    expect(x?.cons).toEqual(["No automated threshold flag is triggered on this snapshot."]);
  });

  it("flags the watchouts and never mentions a metric it was not given", () => {
    const x = buildXray({ roe: 9, pe: 41.2, de: 1.4, pos52: 91 });
    expect(x?.pros).toEqual(["No strength clears its threshold on this snapshot."]);
    expect(x?.cons).toEqual([
      "Muted ROE at 9.0% (< 12%)",
      "Elevated valuation at 41.2x trailing P/E",
      "Higher debt load (D/E 1.4x)",
      "Near the 52-week high (91.0% of the range)",
    ]);
    const partial = buildXray({ roe: null, pe: null, de: 2, pos52: null });
    expect(partial?.cons.join(" ")).not.toMatch(/ROE|P\/E|52-week/);
  });

  it("is suppressed when the fundamentals are not observed (C29: no judgement from seed rows)", () => {
    expect(buildXray(null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 52-week drawdown / rebound thermometer + rule-based signal gauge (tab 1)
// ---------------------------------------------------------------------------

describe("v9 · thermometer and signal gauge", () => {
  it("thermo: arithmetic from the stock's own range, never a fixture", () => {
    const t = thermo(100, 150, 120, null);
    expect(t).toEqual({ low52: 100, high52: 150, positionPct: 40, fromLowPct: 20, fromHighPct: -20 });
  });

  it("thermo: a degenerate or missing range is unavailable, not NaN", () => {
    expect(thermo(100, 100, 120, null)).toBeNull();
    expect(thermo(null, 150, 120, 40)).toBeNull();
    expect(thermo(100, 150, Number.NaN, null)).toBeNull();
  });

  it("signal gauge counts what is computable and leaves the rest out", () => {
    const g = signalGauge({ rsi: 60, adx: 30, macd: 1.2, aboveVwap: true, price: 120, sma20: 110 });
    expect(g).not.toBeNull();
    // ADX carries no direction, so a strong trend counts neutral (not bullish).
    expect(g?.bull).toBe(4);
    expect(g?.neut).toBe(1);
    expect(g?.bear).toBe(0);
    expect(g?.verdict).toBe("Constructive");
    const cautious = signalGauge({ rsi: 40, adx: 10, macd: -0.5, aboveVwap: false, price: 90, sma20: 110 });
    expect(cautious?.bear).toBe(4);
    expect(cautious?.neut).toBe(1);
    expect(cautious?.verdict).toBe("Cautious");
    const partial = signalGauge({ rsi: null, adx: null, macd: null, aboveVwap: null, price: 120, sma20: 110 });
    expect(partial?.signals.map((s) => s.name)).toEqual(["vs SMA 20"]);
  });

  it("signal gauge with no computable signal is unavailable", () => {
    expect(signalGauge({ rsi: null, adx: null, macd: null, aboveVwap: null, price: null, sma20: null })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// peer quadrant (tab 5, P0 singleton gate)
// ---------------------------------------------------------------------------

describe("v9 · peer quadrant", () => {
  it("needs two distinct peers with both ratios", () => {
    expect(peerQuadrant([{ id: "NSE:A:X", symbol: "A", name: "A", price: 1, pe: 10, roe: 20 }])).toBeNull();
    expect(peerQuadrant([
      { id: "NSE:A:X", symbol: "A", name: "A", price: 1, pe: 10, roe: 20 },
      { id: "NSE:B:X", symbol: "B", name: "B", price: 1, pe: null, roe: 20 },
    ])).toBeNull();
  });

  it("plots only valid points and splits the map at the peer medians", () => {
    const q = peerQuadrant([
      { id: "NSE:A:X", symbol: "A", name: "A", price: 1, pe: 10, roe: 30 },
      { id: "NSE:B:X", symbol: "B", name: "B", price: 1, pe: 20, roe: 10 },
      { id: "NSE:C:X", symbol: "C", name: "C", price: 1, pe: 30, roe: 20 },
      { id: "NSE:D:X", symbol: "D", name: "D", price: 1, pe: null, roe: null },
    ]);
    expect(q?.points.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
    expect(q?.medianPe).toBe(20);
    expect(q?.medianRoe).toBe(20);
  });
});

// ---------------------------------------------------------------------------
// CSV export (RFC-4180) and saved screens (spec §3)
// ---------------------------------------------------------------------------

describe("v9 · CSV export", () => {
  it("quotes commas, quotes and line breaks; null is an empty cell", () => {
    expect(csvCell(" plain ")).toBe(" plain ");
    expect(csvCell('Say "hi", friend')).toBe('"Say ""hi"", friend"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12.5)).toBe("12.5");
  });

  it("serialises CRLF rows and carries the UTF-8 BOM the spec asks Excel for", () => {
    const csv = toCsv(["Symbol", "Name"], [["TCS", 'Tata "Consultancy" Services'], ["LUPIN", null]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('Symbol,Name\r\nTCS,"Tata ""Consultancy"" Services"\r\nLUPIN,\r\n');
  });
});

describe("v9 · saved screens", () => {
  it("round-trips the spec shape under the spec key", () => {
    const list = [{ name: "Quality", sector: "Pharma", search: "", maxPe: 25, minRoe: 15, max52: null, sortCol: "pe", sortDir: "asc" as const }];
    expect(parseSavedScreens(JSON.parse(serializeSavedScreens(list)))).toEqual(list);
    expect(SAVED_SCREENS_KEY).toBe("rishi_saved_screens_v1");
  });

  it("drops junk instead of throwing, caps the list and the name length", () => {
    const parsed = parseSavedScreens([
      { name: "ok", sector: "All", search: "", maxPe: 30, minRoe: null, max52: null, sortCol: "symbol", sortDir: "asc" },
      { name: "no-dir" },
      null,
      42,
      "x",
    ]);
    expect(parsed).toHaveLength(1);
    const many = Array.from({ length: 40 }, (_, i) => ({ name: `s${i}`, sector: "All", search: "", maxPe: null, minRoe: null, max52: null, sortCol: "symbol", sortDir: "asc" as const }));
    expect(parseSavedScreens(JSON.parse(serializeSavedScreens(many)))).toHaveLength(20);
    const long = parseSavedScreens([{ name: "x".repeat(80), sector: "All", search: "", maxPe: null, minRoe: null, max52: null, sortCol: "symbol", sortDir: "asc" }]);
    expect(long[0]?.name).toHaveLength(40);
  });

  it("never reads storage itself (the caller owns the sandbox-safe wrapper)", () => {
    expect(parseSavedScreens(undefined)).toEqual([]);
    expect(parseSavedScreens("{not json")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Rishi Wisdom Council — five-field contract and instrument isolation
// ---------------------------------------------------------------------------

const personaRows: SuPersonaRow[] = [
  { id: "jhunjhunwala", group: "India", name: "Rakesh Jhunjhunwala", initials: "RJ", title: "Conviction Multibagger", score: 78, methodology: "P/CF (25%) + …", lens: "Bold conviction." },
  { id: "buffett", group: "Global", name: "Warren Buffett", initials: "WB", title: "Quality Moat", score: 84, methodology: "Moat (30%) + …", lens: "Moat and margin of safety." },
];

function bundle(over: Partial<SuDossierBundle> = {}): SuDossierBundle {
  return {
    instrument: { instrument_id: "NSE:TCS:INE467B01029", symbol: "TCS", name: "Tata Consultancy Services", exchange: "NSE", isin: "INE467B01029", sector: "IT Services", identity_status: "RESOLVED", identity_source: "table" },
    deck: "",
    quote: { value: 3500, prevClose: 3400, chg: 100, chgPct: 2.94, low52: 3000, high52: 4000, pos52: 50, volume: null, provider: "nse", freshness: "DELAYED", value_type: "Observed", observed_at: "2027-01-02T10:15:00+05:30", age: null, expiry: null },
    sma20: null,
    chart: { status: "DELAYED", unavailable_reason: null, by_timeframe: {}, default_timeframe: null, anchoredBars: [], replayBars: null },
    fundamentals: { pe: 25, pb: 4, roe: 40, roce: 50, de: 0.1, opm: 24, fcfYield: 3, mktCapCr: 1_200_000, freshness: "DELAYED", value_type: "Observed" },
    financials: { note: "", quarters: [["Sep '26", 1000], ["Dec '26", 1100]], opmLatest: 24, qoqProfit: "+10.0%", status: "DELAYED" },
    shareholding: null,
    peers: [
      { id: "NSE:TCS:INE467B01029", symbol: "TCS", name: "Tata Consultancy Services", price: 3500, pe: 25, roe: 40 },
      { id: "NSE:INFY:INE009A01021", symbol: "INFY", name: "Infosys", price: 1500, pe: 20, roe: 30 },
      { id: "NSE:HCLTECH:INE860A01027", symbol: "HCLTECH", name: "HCL Technologies", price: 1600, pe: 22, roe: 22 },
    ],
    peers_comparable: true,
    rishi: { wisdom: { scores: [["Business Quality", 55]] }, persona_rows: personaRows, status: "REFERENCE", note: "" },
    evidence: [],
    capabilities: { timeframes: [], hasReplay: false, chatEnabled: false },
    generated_at: "",
    ...over,
  };
}

describe("v9 · Rishi Wisdom Council", () => {
  it("every canonical persona has an India/Global group from the registry (none silently dropped)", () => {
    for (const p of CANONICAL_PERSONAS) expect(personaGroup(p.id), p.id).toMatch(/^(India|Global)$/);
    expect(personaGroup("not-a-persona")).toBeNull();
  });

  it("single: five non-empty fields, the path's instrument, and UNAVAILABLE for a missing metric", () => {
    const b = bundle();
    b.quote.pos52 = null;
    const a = buildWisdomAnswer(b, { mode: "single", personaId: "buffett", group: "All", question: "How does ROE compare with peers?" });
    expect(a).not.toBeNull();
    expect(a?.mode).toBe("single");
    expect(a?.instrument_id).toBe("NSE:TCS:INE467B01029");
    expect(a?.framework).toBe("Warren Buffett · Quality Moat");
    expect(a?.methodology).toBe("Moat (30%) + …");
    expect(a?.inputs_used).toContain("P/E 25.0x");
    expect(a?.inputs_used).toContain("52W pos UNAVAILABLE");
    expect(a?.inputs_used).not.toMatch(/NaN|undefined|null/);
    expect(a?.evidence_cited).toContain("NSE:TCS:INE467B01029");
    expect(a?.evidence_cited).toContain("2027-01-02T10:15:00+05:30");
    expect(a?.clear_limitations).toBe(WISDOM_LIMITATIONS);
    expect(a?.council_cards).toBeNull();
    expect(a?.answer).toContain("Peer median");
  });

  it("council: one card per VISIBLE persona, disagreement kept side by side (never blended)", () => {
    const a = buildWisdomAnswer(bundle(), { mode: "council", personaId: null, group: "India", question: "" });
    expect(a?.council_cards?.map((c) => c.name)).toEqual(["Rakesh Jhunjhunwala"]);
    expect(a?.council_cards?.[0]?.score).toBe(78);
    const all = buildWisdomAnswer(bundle(), { mode: "council", personaId: null, group: "All", question: "" });
    expect(all?.council_cards).toHaveLength(2);
    expect(all?.answer).toContain("Warren Buffett");
    expect(all?.answer).toContain("Rakesh Jhunjhunwala");
  });

  it("P0-1 instrument isolation: no evaluated personas → no answer, under every filter", () => {
    const empty = bundle({ rishi: { wisdom: { scores: [] }, persona_rows: [], status: "UNAVAILABLE", note: "No verdict" } });
    for (const group of ["All", "India", "Global"] as const) {
      expect(buildWisdomAnswer(empty, { mode: "council", personaId: null, group, question: "anything" })).toBeNull();
    }
    // A filter that hides every evaluated persona is also unavailable — never a fall-through.
    expect(buildWisdomAnswer(bundle(), { mode: "council", personaId: null, group: "Global", question: "" })?.council_cards?.map((c) => c.name)).toEqual(["Warren Buffett"]);
    expect(buildWisdomAnswer(bundle({ rishi: { wisdom: { scores: [] }, persona_rows: personaRows.slice(0, 1), status: "REFERENCE", note: "" } }), { mode: "council", personaId: null, group: "Global", question: "" })).toBeNull();
  });

  it("an unknown persona id never answers as a different stalwart", () => {
    expect(buildWisdomAnswer(bundle(), { mode: "single", personaId: "graham", group: "All", question: "?" })).toBeNull();
  });

  it("a reply never names another instrument's symbol (no LUPIN leak)", () => {
    const a = buildWisdomAnswer(bundle(), { mode: "council", personaId: null, group: "All", question: "Is this better than LUPIN?" });
    const text = JSON.stringify(a);
    expect(text).not.toContain("LUPIN");
  });

  it("the wire schema accepts the builder's output and rejects a broken contract", () => {
    const a = buildWisdomAnswer(bundle(), { mode: "council", personaId: null, group: "All", question: "q" });
    expect(WisdomAnswerSchema.safeParse(a).success).toBe(true);
    const noLimit: Partial<typeof a> = { ...a };
    delete noLimit.clear_limitations;
    expect(WisdomAnswerSchema.safeParse(noLimit).success).toBe(false);
    expect(WisdomAnswerSchema.safeParse({ ...a, extra: 1 }).success).toBe(false);
    expect(WisdomAnswerSchema.safeParse({ ...a, council_cards: [{ name: "x" }] }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// shareholding · promoter bps QoQ (spec §3 — "promoter bps QoQ")
// ---------------------------------------------------------------------------

describe("v9 · promoter bps QoQ", () => {
  const row = (period: string, promoter: number | null | undefined) => ({ period, promoter });

  it("is the change between the two most recent REPORTED quarters, in basis points", () => {
    expect(promoterQoq([row("Mar 2025", 50.2), row("Jun 2025", 49.85)])).toEqual({ bps: -35, from: "Mar 2025", to: "Jun 2025" });
    expect(promoterQoq([row("Mar 2025", 49.85), row("Jun 2025", 50.2)])).toEqual({ bps: 35, from: "Mar 2025", to: "Jun 2025" });
    expect(promoterQoq([row("Mar 2025", 50.2), row("Jun 2025", 50.2)])).toEqual({ bps: 0, from: "Mar 2025", to: "Jun 2025" });
  });

  it("uses only the LAST two rows, however long the history", () => {
    const history = [row("Mar 2024", 60), row("Jun 2024", 55), row("Sep 2024", 52), row("Dec 2024", 50.2), row("Mar 2025", 50.2), row("Jun 2025", 49.85)];
    expect(promoterQoq(history)?.bps).toBe(-35);
  });

  it("is null — never 0 — when there is no observed pair (rule 16: a missing value is not 'unchanged')", () => {
    expect(promoterQoq([])).toBeNull();
    expect(promoterQoq([row("Jun 2025", 49.85)])).toBeNull();
    expect(promoterQoq([row("Mar 2025", null), row("Jun 2025", 49.85)])).toBeNull();
    expect(promoterQoq([row("Mar 2025", 50.2), row("Jun 2025", Number.NaN)])).toBeNull();
    expect(promoterQoq([row("Mar 2025", undefined), row("Jun 2025", 49.85)])).toBeNull();
  });

  it("rounds to the nearest whole basis point without inventing precision beyond a one-decimal percentage", () => {
    // 50.00 → 49.99 is exactly 1 bp; floating-point noise must not turn it into 0 or 2
    expect(promoterQoq([row("Mar 2025", 50.0), row("Jun 2025", 49.99)])?.bps).toBe(-1);
    expect(formatBps(35)).toBe("+35 bps");
    expect(formatBps(-35)).toBe("-35 bps");
    expect(formatBps(0)).toBe("0 bps");
  });
});

// ---------------------------------------------------------------------------
// financials · Peak/Trough highlights (spec §4, tab 3)
// ---------------------------------------------------------------------------

describe("v9 · financials peak/trough", () => {
  const q = (netProfit: number | null) => ({ netProfit });

  it("marks the quarters with the highest and the lowest REPORTED net profit", () => {
    expect(peakTrough([q(100), q(300), q(200), q(50)])).toEqual({ peaks: [1], troughs: [3] });
  });

  it("marks every quarter that shares an extreme — a tie is a tie", () => {
    expect(peakTrough([q(100), q(300), q(300), q(50), q(50)])).toEqual({ peaks: [1, 2], troughs: [3, 4] });
  });

  it("highlights nothing for a flat series, without observed values, or with nothing to compare", () => {
    expect(peakTrough([q(120), q(120), q(120)])).toBeNull();
    expect(peakTrough([q(null), q(Number.NaN)])).toBeNull();
    expect(peakTrough([])).toBeNull();
    expect(peakTrough([q(120)])).toBeNull(); // one value is both the peak and the trough
  });

  it("ignores unobserved rows when finding the extremes", () => {
    expect(peakTrough([q(null), q(5), q(null), q(9)])).toEqual({ peaks: [3], troughs: [1] });
  });
});
