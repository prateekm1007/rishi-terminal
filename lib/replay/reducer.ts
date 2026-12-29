// lib/replay/reducer.ts — P3-BARS-REPLAY: the replay state machine. PURE.
//
//   { replayOn, replayIdx, playing, playSpeed: 1|2|4, winSize: 12|18|"all", panOffset }
//
// `replayIdx` is the active bar — the LAST index the viewer may see.
// Everything the panel derives is computed from bars[0..replayIdx] BEFORE
// any formula runs (lib/replay/derived.ts deriveAt). Leaving replay
// (Live ⏭, a second toggle, reaching the end) parks the index on the
// last bar, stops the timer and resets the pan.
import { barsInHour, type BarsTimeframe } from "@/lib/bars/types";

export type PlaySpeed = 1 | 2 | 4;
export type WinSize = 12 | 18 | "all";

export interface ReplayState {
  replayOn: boolean;
  replayIdx: number;
  playing: boolean;
  playSpeed: PlaySpeed;
  winSize: WinSize;
  panOffset: number;
  /** The series length the index is bounded by. */
  count: number;
}

export type ReplayAction =
  | { type: "SERIES_LOADED"; count: number }
  | { type: "SERIES_REFRESHED"; count: number }
  | { type: "TOGGLE_REPLAY" }
  | { type: "STEP_BACK" }
  | { type: "STEP_FWD" }
  | { type: "BACK_HOUR"; barsInHour: number }
  | { type: "JUMP"; index: number }
  | { type: "PLAY" }
  | { type: "PAUSE" }
  | { type: "SET_SPEED"; speed: PlaySpeed }
  | { type: "SET_WIN"; winSize: WinSize }
  | { type: "PAN"; delta: number }
  | { type: "GO_LIVE" };

export function initialReplayState(count: number): ReplayState {
  return { replayOn: false, replayIdx: count - 1, playing: false, playSpeed: 1, winSize: 18, panOffset: 0, count };
}

/** The live view of the same series: last bar, timer off, pan reset — speed and zoom kept. */
function liveView(s: ReplayState): ReplayState {
  return { ...initialReplayState(s.count), playSpeed: s.playSpeed, winSize: s.winSize };
}

function maxPan(s: ReplayState): number {
  return s.winSize === "all" ? 0 : Math.max(0, s.count - s.winSize);
}

/** Bars to step for the "−1H" control at a timeframe (at least one bar). */
export function backHourBars(tf: BarsTimeframe): number {
  return barsInHour(tf);
}

export function replayReducer(s: ReplayState, action: ReplayAction): ReplayState {
  const last = s.count - 1;
  switch (action.type) {
    case "SERIES_LOADED":
      // tab / timeframe switch: fresh series — reset replay, the timer and the pan
      return { ...initialReplayState(action.count), playSpeed: s.playSpeed };
    case "SERIES_REFRESHED":
      // a live-view poll landed: the newest bar joins, the zoom is kept; a
      // series under replay is never disturbed (polling is paused there)
      if (s.replayOn || s.count === action.count) return s;
      return { ...s, count: action.count, replayIdx: action.count - 1, panOffset: Math.min(s.panOffset, s.winSize === "all" ? 0 : Math.max(0, action.count - s.winSize)) };
    case "GO_LIVE":
      return s.replayOn || s.playing || s.panOffset !== 0 || s.replayIdx !== last ? liveView(s) : s;
    case "TOGGLE_REPLAY":
      if (s.count < 2) return s;
      return s.replayOn ? liveView(s) : { ...s, replayOn: true, playing: false, panOffset: 0 };
    case "STEP_BACK":
      if (s.count === 0) return s;
      return { ...s, replayOn: true, playing: false, panOffset: 0, replayIdx: Math.max(0, s.replayIdx - 1) };
    case "BACK_HOUR": {
      if (s.count === 0) return s;
      const step = Math.max(1, Math.floor(action.barsInHour));
      return { ...s, replayOn: true, playing: false, panOffset: 0, replayIdx: Math.max(0, s.replayIdx - step) };
    }
    case "STEP_FWD":
      if (s.count === 0) return s;
      // the end of the session series: reset to the live view
      return s.replayIdx + 1 >= last ? liveView(s) : { ...s, replayOn: true, replayIdx: s.replayIdx + 1 };
    case "JUMP": {
      if (s.count === 0) return s;
      const i = Math.min(Math.max(0, action.index), last);
      return i === last ? liveView(s) : { ...s, replayOn: true, playing: false, panOffset: 0, replayIdx: i };
    }
    case "PLAY":
      if (s.count < 2) return s;
      // playing from the live end replays the session from its first bar
      if (!s.replayOn || s.replayIdx >= last) return { ...s, replayOn: true, playing: true, panOffset: 0, replayIdx: 0 };
      return { ...s, playing: true };
    case "PAUSE":
      return s.playing ? { ...s, playing: false } : s;
    case "SET_SPEED":
      return s.playSpeed === action.speed ? s : { ...s, playSpeed: action.speed };
    case "SET_WIN":
      return { ...s, winSize: action.winSize, panOffset: 0 };
    case "PAN": {
      const next = Math.min(Math.max(s.panOffset + action.delta, 0), maxPan(s));
      return next === s.panOffset ? s : { ...s, panOffset: next };
    }
    default:
      return s;
  }
}

/** The slice of the series the chart draws: the `winSize` bars ending at the
 *  active bar, panned backwards by `panOffset`; the whole series on "all". */
export function visibleWindow(state: ReplayState): { start: number; end: number } {
  const n = state.count;
  if (n === 0) return { start: 0, end: 0 };
  if (state.winSize === "all") return { start: 0, end: n };
  const w = Math.min(state.winSize, n);
  const end = Math.min(Math.max(state.replayIdx + 1 - state.panOffset, w), n);
  return { start: end - w, end };
}
