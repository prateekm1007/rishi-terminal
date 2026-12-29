/**
 * P3-BARS-REPLAY — the replay reducer, the ZERO-HINDSIGHT derived values and
 * the verbatim ask-context hand-off.
 *
 * The non-negotiable: everything the panel computes (VWAP, S/R, volume
 * ratio, Delta Card, ask context) is derived from bars[0..replayIdx] BEFORE
 * any formula runs. The derived primitives take the SLICED array only;
 * `deriveAt` is the one sanctioned entry point that slices first.
 */
import { describe, it, expect } from "vitest";
import { initialReplayState, replayReducer, visibleWindow, type ReplayState } from "@/lib/replay/reducer";
import { vwap, vwapSeries, supportResistance, volumeRatio, deltaCard, deriveAt, sliceUpTo } from "@/lib/replay/derived";
import { buildAskContext } from "@/lib/replay/askContext";
import type { Bar } from "@/lib/bars/types";

// ── reducer ──────────────────────────────────────────────────────────────
describe("P3 — replay reducer transitions", () => {
  const r = (s: ReplayState, ...actions: Parameters<typeof replayReducer>[1][]) => actions.reduce(replayReducer, s);

  it("initial state is live (last bar), not playing, 1×, 18-bar window", () => {
    expect(initialReplayState(37)).toEqual({ replayOn: false, replayIdx: 36, playing: false, playSpeed: 1, winSize: 18, panOffset: 0, count: 37 });
    expect(initialReplayState(0).replayIdx).toBe(-1);
  });

  it("entering replay, stepping back one bar, jumping back one hour (6 × 10m bars)", () => {
    const s = r(initialReplayState(37), { type: "TOGGLE_REPLAY" });
    expect(s).toMatchObject({ replayOn: true, replayIdx: 36, playing: false });
    const back = r(s, { type: "STEP_BACK" }, { type: "STEP_BACK" });
    expect(back.replayIdx).toBe(34);
    expect(back.replayOn).toBe(true);
    expect(r(back, { type: "BACK_HOUR", barsInHour: 6 }).replayIdx).toBe(28);
    expect(r(back, { type: "BACK_HOUR", barsInHour: 1 }).replayIdx).toBe(33);
    expect(r(initialReplayState(3), { type: "TOGGLE_REPLAY" }, { type: "STEP_BACK" }, { type: "STEP_BACK" }, { type: "STEP_BACK" }).replayIdx).toBe(0);
  });

  it("GO TO clamps to the series and the last bar means live", () => {
    const s = r(initialReplayState(37), { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 3 });
    expect(s).toMatchObject({ replayOn: true, replayIdx: 3, playing: false });
    expect(r(s, { type: "JUMP", index: 999 }).replayIdx).toBe(36);
    expect(r(s, { type: "JUMP", index: 999 }).replayOn).toBe(false);
    expect(r(s, { type: "JUMP", index: -4 }).replayIdx).toBe(0);
  });

  it("playing walks forward at the speed setting and RESETS at the end of the series", () => {
    const s = r(initialReplayState(5), { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 0 }, { type: "PLAY" }, { type: "SET_SPEED", speed: 4 });
    expect(s).toMatchObject({ replayOn: true, playing: true, playSpeed: 4, replayIdx: 0 });
    const walked = r(s, { type: "STEP_FWD" }, { type: "STEP_FWD" });
    expect(walked).toMatchObject({ replayIdx: 2, playing: true });
    const ended = r(walked, { type: "STEP_FWD" }, { type: "STEP_FWD" });
    expect(ended).toEqual({ ...initialReplayState(5), playSpeed: 4 });
  });

  it("PAUSE stops; manual step-back pauses; speed is one of 1|2|4", () => {
    const playing = r(initialReplayState(10), { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 2 }, { type: "PLAY" });
    expect(r(playing, { type: "PAUSE" }).playing).toBe(false);
    expect(r(playing, { type: "STEP_BACK" }).playing).toBe(false);
    expect(r(playing, { type: "SET_SPEED", speed: 2 }).playSpeed).toBe(2);
  });

  it("Live ⏭ and a second toggle leave replay with the timer off and the pan reset", () => {
    const s = r(initialReplayState(37), { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 4 }, { type: "PLAY" }, { type: "PAN", delta: 3 });
    expect(r(s, { type: "GO_LIVE" })).toEqual(initialReplayState(37));
    expect(r(s, { type: "TOGGLE_REPLAY" })).toEqual(initialReplayState(37));
  });

  it("VIEW zoom resets the pan; pan is clamped to the series (12/18) and inert on All", () => {
    const s = r(initialReplayState(37), { type: "TOGGLE_REPLAY" }, { type: "SET_WIN", winSize: 12 }, { type: "PAN", delta: 1 });
    expect(s).toMatchObject({ winSize: 12, panOffset: 1 });
    expect(r(s, { type: "PAN", delta: 100 }).panOffset).toBe(25);
    expect(r(s, { type: "PAN", delta: -100 }).panOffset).toBe(0);
    const all = r(s, { type: "SET_WIN", winSize: "all" });
    expect(all.panOffset).toBe(0);
    expect(r(all, { type: "PAN", delta: 5 }).panOffset).toBe(0);
    expect(r(all, { type: "SET_WIN", winSize: 18 })).toMatchObject({ winSize: 18, panOffset: 0 });
  });

  it("a new series (tab / timeframe switch) resets replay, the timer and the pan, keeping the speed", () => {
    const s = r(initialReplayState(37), { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 3 }, { type: "PLAY" }, { type: "SET_SPEED", speed: 2 }, { type: "PAN", delta: 4 });
    expect(r(s, { type: "SERIES_LOADED", count: 10 })).toEqual({ ...initialReplayState(10), playSpeed: 2 });
    expect(r(s, { type: "SERIES_LOADED", count: 0 })).toEqual({ ...initialReplayState(0), playSpeed: 2 });
  });

  it("replay needs at least two bars; actions on an empty series are inert", () => {
    const empty = initialReplayState(0);
    expect(r(empty, { type: "TOGGLE_REPLAY" })).toBe(empty);
    expect(r(empty, { type: "STEP_FWD" })).toBe(empty);
    const one = initialReplayState(1);
    expect(r(one, { type: "TOGGLE_REPLAY" }).replayOn).toBe(false);
  });

  it("a live-view refresh (SERIES_REFRESHED) joins the newest bar and keeps the zoom; a series under replay is untouched", () => {
    const zoomed = r(initialReplayState(37), { type: "SET_WIN", winSize: 12 }, { type: "SET_SPEED", speed: 2 });
    const grown = r(zoomed, { type: "SERIES_REFRESHED", count: 38 });
    expect(grown).toEqual({ ...zoomed, count: 38, replayIdx: 37 });
    expect(r(zoomed, { type: "SERIES_REFRESHED", count: 37 })).toBe(zoomed);
    const replaying = r(zoomed, { type: "TOGGLE_REPLAY" }, { type: "JUMP", index: 4 });
    expect(r(replaying, { type: "SERIES_REFRESHED", count: 38 })).toBe(replaying);
    const panned = r(zoomed, { type: "PAN", delta: 20 });
    expect(r(panned, { type: "SERIES_REFRESHED", count: 38 }).panOffset).toBe(20);
    const all = r(zoomed, { type: "SET_WIN", winSize: "all" });
    expect(r(all, { type: "SERIES_REFRESHED", count: 38 })).toEqual({ ...all, count: 38, replayIdx: 37, panOffset: 0 });
  });

  it("the visible window is anchored on the active bar and pans backwards", () => {
    const live = initialReplayState(37);
    expect(visibleWindow(live)).toEqual({ start: 19, end: 37 });
    expect(visibleWindow({ ...live, panOffset: 10 })).toEqual({ start: 9, end: 27 });
    expect(visibleWindow({ ...live, replayIdx: 5 })).toEqual({ start: 0, end: 18 });
    expect(visibleWindow({ ...live, winSize: 12 })).toEqual({ start: 25, end: 37 });
    expect(visibleWindow({ ...live, winSize: "all" })).toEqual({ start: 0, end: 37 });
    expect(visibleWindow(initialReplayState(0))).toEqual({ start: 0, end: 0 });
  });
});

// ── derived values: hand-computed references ────────────────────────────
const b = (label: string, o: number, h: number, l: number, c: number, v: number, ts: number): Bar => ({ label, o, h, l, c, v, ts });
const B0 = b("09:15", 10, 11, 9, 10, 1, 0);
const B1 = b("09:25", 10, 13, 10, 12, 2, 1);
const B2 = b("09:35", 12, 12, 9, 11, 3, 2);
const B3 = b("09:45", 11, 14, 10, 13, 4, 3);
/** typed by hand, one prefix per length — independent of Array.slice */
const PREFIX: Bar[][] = [[B0], [B0, B1], [B0, B1, B2], [B0, B1, B2, B3]];

describe("P3 — derived values: named formulas vs hand-computed references (C19)", () => {
  it("VWAP = Σ(c·v)/Σv over the sliced bars; null when no volume", () => {
    expect(vwap([B0])).toBe(10);
    expect(vwap([B0, B1])!).toBeCloseTo(34 / 3, 12);
    expect(vwap([B0, B1, B2])!).toBeCloseTo(67 / 6, 12);
    expect(vwap(PREFIX[3])!).toBeCloseTo(11.9, 12);
    expect(vwap([])).toBeNull();
    expect(vwap([{ ...B0, v: 0 }])).toBeNull();
    // the causal series: one prefix VWAP per bar
    expect(vwapSeries(PREFIX[3]).map((x) => x === null ? null : Number(x.toFixed(4)))).toEqual([10, 11.3333, 11.1667, 11.9]);
  });

  it("support = lowest low, resistance = highest high of the sliced bars; null when empty", () => {
    expect(supportResistance(PREFIX[2])).toEqual({ support: 9, resistance: 13 });
    expect(supportResistance(PREFIX[1])).toEqual({ support: 9, resistance: 13 }); // [B0, B1] — B1's high is 13
    expect(supportResistance(PREFIX[3])).toEqual({ support: 9, resistance: 14 });
    expect(supportResistance([])).toEqual({ support: null, resistance: null });
  });

  it("volume ratio = v[i]/v[i-1]; null at the first bar or when the previous volume is 0", () => {
    expect(volumeRatio(PREFIX[3], 2)).toBe(1.5);
    expect(volumeRatio(PREFIX[3], 3)).toBeCloseTo(4 / 3, 12);
    expect(volumeRatio(PREFIX[1], 0)).toBeNull();
    expect(volumeRatio([{ ...B0, v: 0 }, B1], 1)).toBeNull();
  });

  it("Delta Card: Δ price, Δ %, volume ratio and VWAP % from the sliced bars only", () => {
    expect(deltaCard(PREFIX[3], 2)).toEqual({
      prevTs: 1, prevLabel: "09:25", prevClose: 12, selectedTs: 2, selectedLabel: "09:35", selectedClose: 11,
      dPrice: -1, dPct: expect.closeTo(-100 / 12, 12), volumeRatio: 1.5, vwap: expect.closeTo(67 / 6, 12), vwapPct: expect.closeTo(-100 / 67, 12),
    });
    expect(deltaCard(PREFIX[3], 3)!.dPrice).toBe(2);
    expect(deltaCard(PREFIX[3], 3)!.dPct!).toBeCloseTo(200 / 11, 12);
    expect(deltaCard(PREFIX[3], 3)!.vwapPct!).toBeCloseTo((13 - 11.9) / 11.9 * 100, 12);
    expect(deltaCard([B0], 0)).toBeNull();
    expect(deltaCard([], -1)).toBeNull();
  });

  it("Δ% is relative to the previous close and Δ price is an absolute — they never alias", () => {
    const d = deltaCard([B0, { ...B1, c: 100 }], 1)!;
    expect(d.dPrice).toBe(90);
    expect(d.dPct).toBe(900);
  });
});

describe("P3 — ZERO HINDSIGHT: future bars cannot move a derived value", () => {
  it("deriveAt on the full series equals deriveAt on each hand-typed prefix, at every index", () => {
    const full = PREFIX[3];
    for (let i = 0; i < full.length; i += 1) {
      expect(deriveAt(full, i), `idx ${i}`).toEqual(deriveAt(PREFIX[i]!, i));
    }
  });

  it("appending, removing or MUTATING future bars leaves the past unchanged (property)", () => {
    const past = PREFIX[2]!;
    const reference = deriveAt(past, 2);
    const poisoned = [...past, { ...B3, o: 9999, h: 12345, l: 0.01, c: 7777, v: 1e9, label: "TOMORROW" }];
    expect(deriveAt(poisoned, 2)).toEqual(reference);
    expect(deriveAt([...poisoned, { ...B3, c: 1 }], 2)).toEqual(reference);
    expect(deriveAt(past, 1)).toEqual(deriveAt(PREFIX[3]!, 1));
    expect(deriveAt(PREFIX[1]!, 0)).toEqual(deriveAt(PREFIX[3]!, 0));
  });

  it("sliceUpTo is the only slicing path: it returns a prefix (a new array), never the future", () => {
    const cut = sliceUpTo(PREFIX[3]!, 1);
    expect(cut).toEqual(PREFIX[1]);
    expect(cut).not.toBe(PREFIX[3]);
    expect(cut.length).toBe(2);
    expect(sliceUpTo(PREFIX[3]!, 99)).toHaveLength(4);
    expect(sliceUpTo(PREFIX[3]!, -1)).toEqual([]);
  });

  it("vwapSeries is causal: point k depends only on bars 0..k", () => {
    const full = vwapSeries(PREFIX[3]!);
    const cut = vwapSeries([...PREFIX[2]!, { ...B3, c: 5000, v: 4000 }] as Bar[]);
    expect(cut.slice(0, 3)).toEqual(full.slice(0, 3));
    expect(cut[3]).not.toBe(full[3]);
  });
});

// ── ask-context: verbatim hand-off ──────────────────────────────────────
describe("P3 — ask-context hands off VERBATIM context", () => {
  it("the exact string for a stock pair (both timestamps, both closes with the unit, ratio, VWAP %, source)", () => {
    const text = buildAskContext({
      symbol: "RELIANCE", tf: "10m", kind: "inr-equity",
      prevLabel: "09:45", selectedLabel: "09:55", prevClose: 1187.7, selectedClose: 1190.1,
      dPrice: 2.4, dPct: 0.20207, volumeRatio: 1.35, vwap: 1188.67, vwapPct: 0.12031,
      unitText: "INR", sourceLabel: "Yahoo Finance · delayed · 5m bars rolled to 10m",
    });
    expect(text).toBe(
      "What changed for RELIANCE between 09:45 and 09:55 (10m bars)? " +
      "Close moved from ₹1,187.70 to ₹1,190.10 (+₹2.40, +0.20%). " +
      "Volume ratio vs the previous bar: ×1.35. " +
      "Price is +0.12% above the session VWAP so far (₹1,188.67). " +
      "Prices in INR. Source: Yahoo Finance · delayed · 5m bars rolled to 10m.",
    );
  });

  it("negative moves carry a minus; below-VWAP says below; the commodity unit travels verbatim", () => {
    expect(buildAskContext({
      symbol: "GOLD", tf: "1H", kind: "numeric", prevLabel: "04:00", selectedLabel: "05:00", prevClose: 2050.25, selectedClose: 2041,
      dPrice: -9.25, dPct: -0.45116, volumeRatio: 0.8, vwap: 2044.4, vwapPct: -0.16631,
      unitText: "$/oz", sourceLabel: "Yahoo Finance · delayed · 5m bars rolled to 1H",
    })).toBe(
      "What changed for GOLD between 04:00 and 05:00 (1H bars)? Close moved from 2,050.25 to 2,041.00 (-9.25, -0.45%). " +
      "Volume ratio vs the previous bar: ×0.80. Price is -0.17% below the session VWAP so far (2,044.40). " +
      "Prices in $/oz. Source: Yahoo Finance · delayed · 5m bars rolled to 1H.",
    );
  });

  it("an unchanged price carries no sign; missing volume ratio / VWAP are 'not observed', never 0 or ×", () => {
    expect(buildAskContext({
      symbol: "EUR/USD", tf: "15m", kind: "fx-rate", prevLabel: "10:15", selectedLabel: "10:30", prevClose: 1.1052, selectedClose: 1.1052,
      dPrice: 0, dPct: 0, volumeRatio: null, vwap: null, vwapPct: null,
      unitText: "USD per EUR", sourceLabel: "Yahoo Finance · delayed · 5m bars rolled to 15m",
    })).toBe(
      "What changed for EUR/USD between 10:15 and 10:30 (15m bars)? Close moved from 1.1052 to 1.1052 (0.0000, 0.00%). " +
      "Volume ratio vs the previous bar: not observed. Price position vs session VWAP: not observed. " +
      "Prices in USD per EUR. Source: Yahoo Finance · delayed · 5m bars rolled to 15m.",
    );
  });

  it("the first bar of a series (no previous close) hands off an honest 'not observed' state", () => {
    expect(buildAskContext({
      symbol: "BTC", tf: "4H", kind: "usd-crypto", prevLabel: "—", selectedLabel: "04:00", prevClose: null, selectedClose: 97000,
      dPrice: null, dPct: null, volumeRatio: null, vwap: 96500, vwapPct: 0.51813,
      unitText: "USD", sourceLabel: "Yahoo Finance · delayed · 5m bars rolled to 4H",
    })).toBe(
      "What changed for BTC between — and 04:00 (4H bars)? Close moved from — to $97,000.00 (—, —). " +
      "Volume ratio vs the previous bar: not observed. Price is +0.52% above the session VWAP so far ($96,500.00). " +
      "Prices in USD. Source: Yahoo Finance · delayed · 5m bars rolled to 4H.",
    );
  });
});
