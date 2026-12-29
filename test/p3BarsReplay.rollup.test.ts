/**
 * P3-BARS-REPLAY — the real multi-TF rollup (lib/bars/rollup.ts).
 *
 * C19: every reference value below is hand-computed from the fixture
 * formula, never produced by the code under test.
 * Fixture bar k (1-based, 5m apart from 09:15 IST on Tue 2026-12-29, a
 * trading day): o=99+k h=101+k l=98+k c=100+k v=10k.
 * Buckets (j = bucket number from the 09:15 session anchor):
 *   10m  (2 bars)   o=98+2j  h=101+2j  l=97+2j  c=100+2j  v=40j-10
 *   15m  (3 bars)   o=97+3j  h=101+3j  l=96+3j  c=100+3j  v=90j-30
 *   30m  (6 bars)   o=94+6j  h=101+6j  l=93+6j  c=100+6j  v=360j-150
 *   1H   (12 bars)  o=88+12j h=101+12j l=87+12j c=100+12j v=1440j-660
 *   4H   (48 bars, partial here)  o=100 h=125 l=99 c=124 v=3000
 */
import { describe, it, expect } from "vitest";
import { rollup, barLabel, type RollupContext } from "@/lib/bars/rollup";
import { TF_MINUTES, type Bar, type BarsTimeframe } from "@/lib/bars/types";
import { marketState, istParts, holidaysForYear } from "@/lib/marketHours";

const MIN = 60_000;
/** 2026-12-29 (Tuesday) 09:15 IST = 03:45Z. */
const T0 = Date.UTC(2026, 11, 29, 3, 45);
const bar = (k: number, extra: Partial<Bar> = {}): Bar => ({
  ts: T0 + (k - 1) * 5 * MIN, label: `k${k}`, o: 99 + k, h: 101 + k, l: 98 + k, c: 100 + k, v: 10 * k, ...extra,
});
const base = (n: number) => Array.from({ length: n }, (_, i) => bar(i + 1));
/** ms at `minutes` after 09:15 IST that day. */
const at = (minutes: number) => T0 + minutes * MIN;
/** 15:40 IST — after the close: every bucket is closed. */
const closed: RollupContext = { asset: "stocks", nowMs: at(385), fromMs: T0, toMs: at(385) };
/** positive control: the fixture day is a trading day mid-session */
const midday = Date.UTC(2026, 11, 29, 5, 30);
if (marketState(midday).open !== true) throw new Error("fixture day must be an open NSE session");

type Row = [string, number, number, number, number, number];
const EXPECT: Record<BarsTimeframe, Row[]> = {
  "10m": [
    ["09:15", 100, 103, 99, 102, 30], ["09:25", 102, 105, 101, 104, 70], ["09:35", 104, 107, 103, 106, 110],
    ["09:45", 106, 109, 105, 108, 150], ["09:55", 108, 111, 107, 110, 190], ["10:05", 110, 113, 109, 112, 230],
    ["10:15", 112, 115, 111, 114, 270], ["10:25", 114, 117, 113, 116, 310], ["10:35", 116, 119, 115, 118, 350],
    ["10:45", 118, 121, 117, 120, 390], ["10:55", 120, 123, 119, 122, 430], ["11:05", 122, 125, 121, 124, 470],
  ],
  "15m": [
    ["09:15", 100, 104, 99, 103, 60], ["09:30", 103, 107, 102, 106, 150], ["09:45", 106, 110, 105, 109, 240],
    ["10:00", 109, 113, 108, 112, 330], ["10:15", 112, 116, 111, 115, 420], ["10:30", 115, 119, 114, 118, 510],
    ["10:45", 118, 122, 117, 121, 600], ["11:00", 121, 125, 120, 124, 690],
  ],
  "30m": [
    ["09:15", 100, 107, 99, 106, 210], ["09:45", 106, 113, 105, 112, 570],
    ["10:15", 112, 119, 111, 118, 930], ["10:45", 118, 125, 117, 124, 1290],
  ],
  "1H": [["09:15", 100, 113, 99, 112, 780], ["10:15", 112, 125, 111, 124, 2220]],
  "4H": [["09:15", 100, 125, 99, 124, 3000]],
};

const rows = (bars: Bar[]) => bars.map((b) => [b.label, b.o, b.h, b.l, b.c, b.v] as Row);

describe("P3 — rollup: hand-computed OHLCV per timeframe (C19)", () => {
  it("24 base bars from 09:15 IST roll to the typed references", () => {
    const input = base(24);
    for (const tf of Object.keys(EXPECT) as BarsTimeframe[]) {
      expect(rows(rollup(input, tf, closed)), tf).toEqual(EXPECT[tf]);
    }
  });

  it("o=first.o h=max l=min c=last.c v=sum — the 09:55 10m bucket (bars 9,10) member by member", () => {
    const [b] = rollup(base(24), "10m", closed).filter((x) => x.label === "09:55");
    expect(b).toMatchObject({ o: 108, h: 111, l: 107, c: 110, v: 190 });
    expect(b.ts).toBe(at(40));
  });

  it("bar timestamps sit on the session clock (09:15 anchor), spaced by the tf", () => {
    for (const tf of Object.keys(EXPECT) as BarsTimeframe[]) {
      const out = rollup(base(24), tf, closed);
      out.forEach((b, i) => expect(b.ts, `${tf}#${i}`).toBe(T0 + i * TF_MINUTES[tf] * MIN));
    }
  });
});

describe("P3 — rollup: each tf is COMPUTED, never aliased", () => {
  it("distinct tfs have distinct bar counts and bodies on the same fixture", () => {
    const out = { "10m": rollup(base(24), "10m", closed), "15m": rollup(base(24), "15m", closed), "30m": rollup(base(24), "30m", closed), "1H": rollup(base(24), "1H", closed), "4H": rollup(base(24), "4H", closed) };
    expect(new Set(Object.values(out).map((b) => b.length))).toEqual(new Set([12, 8, 4, 2, 1]));
    expect(out["10m"][0]).not.toBe(out["15m"][0]);
    expect(out["10m"][0]!.h).toBe(103);
    expect(out["15m"][0]!.h).toBe(104);
    expect(out["4H"][0]!.h).toBe(125);
    // the 4H partial bucket spans the whole fixture; the 1H buckets do not
    expect(out["4H"][0]!.v).toBe(out["1H"][0]!.v + out["1H"][1]!.v);
  });

  it("labels are IST clock strings, with the IST date when a series spans days", () => {
    expect(barLabel(T0, false)).toBe("09:15");
    expect(barLabel(Date.UTC(2026, 11, 28, 22, 30), false)).toBe("04:00");
    expect(barLabel(Date.UTC(2026, 11, 28, 22, 30), true)).toBe("29 Dec 04:00");
  });
});

describe("P3 — strictly closed: the in-progress bar is never served", () => {
  /** 09:57 IST: the 09:55 base bar is in progress; every bucket ending after now is dropped. */
  const now = at(42);
  const ctx: RollupContext = { asset: "stocks", nowMs: now, fromMs: T0, toMs: now };

  it("10m at 09:57 → four closed buckets (09:15 … 09:45); the 09:55 bucket is in progress and dropped", () => {
    const out = rollup(base(24), "10m", ctx);
    expect(out.map((b) => b.label)).toEqual(["09:15", "09:25", "09:35", "09:45"]);
    expect(out[3]).toMatchObject({ o: 106, h: 109, l: 105, c: 108, v: 150 });
  });

  it("30m at 09:57 → one closed bucket; 1H and 4H → none (nothing has elapsed)", () => {
    expect(rollup(base(24), "30m", ctx).map((b) => b.label)).toEqual(["09:15"]);
    expect(rollup(base(24), "1H", ctx)).toEqual([]);
    expect(rollup(base(24), "4H", ctx)).toEqual([]);
  });

  it("exactly at a bucket boundary (09:25:00) the bucket is closed — one minute earlier it is not", () => {
    const edge: RollupContext = { asset: "stocks", nowMs: at(10), fromMs: T0, toMs: at(10) };
    expect(rollup(base(24), "10m", edge).length).toBe(1);
    expect(rollup(base(24), "10m", { ...edge, nowMs: at(10) - 1, toMs: at(10) - 1 })).toEqual([]);
  });
});

describe("P3 — strictly closed: 09:15 / 15:30 IST session boundaries (lib/marketHours)", () => {
  /** the full NSE session: 75 five-minute bars 09:15 … 15:25 */
  const session = () => base(75);
  it("09:15 is the first bucket — a 09:10 pre-open bar is never rolled in", () => {
    const out = rollup([bar(0), ...session()], "10m", { asset: "stocks", nowMs: at(385), fromMs: T0, toMs: at(385) });
    expect(out[0]).toMatchObject({ ts: T0, label: "09:15", o: 100, h: 103, l: 99, c: 102, v: 30 });
    expect(out.length).toBe(38);
  });

  it("10m: at 15:25 there are 37 closed buckets; the final PARTIAL session bar (15:25–15:30) joins only after the close", () => {
    const before = rollup(session(), "10m", { asset: "stocks", nowMs: at(370), fromMs: T0, toMs: at(370) });
    expect(before.length).toBe(37);
    expect(before[36]).toMatchObject({ label: "15:15", c: 174, v: 1470 });
    const after = rollup([...session(), bar(75, { ts: at(375) })], "10m", { asset: "stocks", nowMs: at(390), fromMs: T0, toMs: at(390) });
    expect(after.length).toBe(38);
    expect(after[37]).toMatchObject({ label: "15:25", o: 174, h: 176, l: 173, c: 175, v: 750 });
  });

  it("15m divides the session exactly: 25 buckets after the close, 24 at 15:25", () => {
    expect(rollup(session(), "15m", { asset: "stocks", nowMs: at(390), fromMs: T0, toMs: at(390) })).toHaveLength(25);
    expect(rollup(session(), "15m", { asset: "stocks", nowMs: at(370), fromMs: T0, toMs: at(370) })).toHaveLength(24);
  });

  it("a 15:30 bar (outside the session) is dropped", () => {
    const out = rollup([...session(), bar(75, { ts: at(375) }), bar(76, { ts: at(380) })], "15m", { asset: "stocks", nowMs: at(400), fromMs: T0, toMs: at(400) });
    expect(out).toHaveLength(25);
    expect(out[24]!.label).toBe("15:15");
  });
});

describe("P3 — strictly closed: holidays and weekends (data/nse-holidays.json via lib/marketHours)", () => {
  /** 2026-12-25 (Friday) is an adopted NSE holiday; 2026-12-24 (Thursday) is a trading day; 26 Dec is a Saturday. */
  const day = (d: number) => Date.UTC(2026, 11, d, 3, 45);
  const holidayBase = (d: number) => Array.from({ length: 24 }, (_, i) => ({ ...bar(i + 1), ts: day(d) + i * 5 * MIN }));
  const afterClose = (d: number): RollupContext => ({ asset: "stocks", nowMs: day(d) + 385 * MIN, fromMs: day(d), toMs: day(d) + 385 * MIN });

  it("positive control: the holiday facts are the market-hours lib's", () => {
    expect(holidaysForYear(2026).has("2026-12-25")).toBe(true);
    expect(holidaysForYear(2026).has("2026-12-24")).toBe(false);
    expect(marketState(day(25) + 385 * MIN).open).toBe(false);
    expect(istParts(day(26)).weekday).toBe(6);
  });

  it("bars dated on a holiday or a weekend never roll into a series", () => {
    for (const d of [25, 26]) {
      for (const tf of Object.keys(EXPECT) as BarsTimeframe[]) {
        expect(rollup(holidayBase(d), tf, afterClose(d)), `${tf} ${d}`).toEqual([]);
      }
    }
  });

  it("the same fixture on the trading day before the holiday rolls normally (12 × 10m)", () => {
    expect(rollup(holidayBase(24), "10m", afterClose(24))).toHaveLength(12);
  });
});

describe("P3 — events ride the latest member bar and are never invented", () => {
  const filing = { tag: "FILING", kind: "concall_transcript", story: "Q2 concall transcript published" };
  const dividend = { tag: "DIVIDEND", kind: "dividend", story: "Dividend ex-date" };

  it("the latest member bar's event wins over an earlier member's", () => {
    const out = rollup(base(24).map((b, i) => (i === 1 ? { ...b, event: filing } : i === 2 ? { ...b, event: dividend } : b)), "15m", closed);
    expect(out[0]!.event).toEqual(dividend);
    expect(out[1]).not.toHaveProperty("event");
  });

  it("an event on a non-latest member still survives the roll", () => {
    const out = rollup(base(24).map((b, i) => (i === 0 ? { ...b, event: filing } : b)), "10m", closed);
    expect(out[0]!.event).toEqual(filing);
    expect(out[1]).not.toHaveProperty("event");
  });

  it("bars without events never gain one", () => {
    expect(rollup(base(24), "1H", closed).every((b) => b.event === undefined)).toBe(true);
  });
});

describe("P3 — 24/7 classes: UTC-anchored buckets, window edge, in-progress bar", () => {
  /** crypto bars at 22:20Z, 22:30Z, 22:35Z, 22:40Z, 22:45Z, 05:20Z (next UTC day), 05:25Z — now = 05:30Z. */
  const z = (d: number, h: number, m: number) => Date.UTC(2026, 11, d, h, m);
  const raw: Array<[number, number, number, number, number, number]> = [
    [z(28, 22, 20), 88900, 88950, 88800, 88900, 99],
    [z(28, 22, 30), 89000, 89100, 88900, 89050, 7], [z(28, 22, 35), 89050, 89080, 88950, 89060, 9],
    [z(28, 22, 40), 89060, 89070, 88940, 89050, 5], [z(28, 22, 45), 89050, 89090, 89010, 89080, 15],
    [z(29, 5, 20), 90000, 90100, 89900, 90050, 11], [z(29, 5, 25), 90050, 90120, 90040, 90100, 13],
  ];
  const bars = raw.map(([ts, o, h, l, c, v]) => ({ ts, label: "", o, h, l, c, v }));
  const ctx: RollupContext = { asset: "crypto", nowMs: z(29, 5, 30), fromMs: z(28, 22, 30), toMs: z(29, 5, 30) };

  it("the partial window-edge bucket (22:20) is dropped; three 10m buckets remain", () => {
    expect(rows(rollup(bars, "10m", ctx))).toEqual([
      ["04:00", 89000, 89100, 88900, 89060, 16], ["04:10", 89060, 89090, 88940, 89080, 20], ["10:50", 90000, 90120, 89900, 90100, 24],
    ]);
  });

  it("a bucket whose interval has not elapsed at `now` is dropped for 24/7 classes too", () => {
    expect(rollup(bars, "10m", { ...ctx, nowMs: z(29, 5, 27), toMs: z(29, 5, 27) }).map((b) => b.label)).toEqual(["04:00", "04:10"]);
  });

  it("a gap in the base series does not shift the bucket grid (bucket by clock, not by count)", () => {
    const gappy = bars.filter((b) => b.ts !== z(28, 22, 35));
    expect(rollup(gappy, "10m", ctx)[0]).toMatchObject({ o: 89000, c: 89050, v: 7 });
  });
});
