// lib/commodityDetail/workspaceStore.ts — the commodity workspace's ONE
// client state machine (v8.8.4), as a pure reducer so every transition is
// unit-testable in node (test/v88CommodityWorkspace.test.ts).
//
// Isolation (C34) is structural here, not a convention: the store is keyed
// by the requested symbol and interval, and
//   - a `load` for a new (symbol, timeframe) CLEARS the previous bundle
//     before the request fires — no frame ever shows A's numbers under B;
//   - a `ready`/`failed` answer whose symbol (or interval) is not the
//     current one is IGNORED (a late or forged response can never land);
//   - a `reset` empties everything (used on symbol remount).
//
// The response's nested identities are checked separately by
// bundleMatchesSymbol (./clientBundle) before `ready` is ever dispatched.

import type { CommodityDetailBundle } from "./types";
import type { CommodityTimeframe } from "./constants";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import { bundleAnswersTimeframe, bundleMatchesSymbol } from "./clientBundle";

export type WorkspacePhase = "loading" | "ready" | "unavailable";

export interface WorkspaceState {
  symbol: string | null;
  timeframe: CommodityTimeframe;
  phase: WorkspacePhase;
  bundle: CommodityDetailBundle | null;
  reason: string | null;
}

export type WorkspaceAction =
  | { type: "load"; symbol: string; timeframe: CommodityTimeframe }
  | { type: "ready"; symbol: string; timeframe: CommodityTimeframe; bundle: CommodityDetailBundle }
  /** `bundle` is the 503 reason carrier (every value null) when one arrived. */
  | { type: "failed"; symbol: string; timeframe: CommodityTimeframe; reason: string; bundle?: CommodityDetailBundle | null }
  | { type: "reset" };

export const initialWorkspaceState: WorkspaceState = {
  symbol: null, timeframe: "1M", phase: "loading", bundle: null, reason: null,
};

const loading = (symbol: string, timeframe: CommodityTimeframe): WorkspaceState => ({
  symbol, timeframe, phase: "loading", bundle: null, reason: null,
});

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "reset":
      return initialWorkspaceState;
    case "load":
      // Same symbol AND interval with a READY bundle: keep what is on screen (a re-render).
      if (state.symbol === action.symbol && state.timeframe === action.timeframe && state.phase === "ready") return state;
      return loading(action.symbol, action.timeframe);
    case "ready": {
      if (state.symbol !== action.symbol || state.timeframe !== action.timeframe) return state; // a late answer: not the current request
      // isolation backstop: the same whole-bundle guard the fetch boundary applies
      if (!bundleMatchesSymbol(action.bundle, action.symbol) || !bundleAnswersTimeframe(action.bundle, action.timeframe)) return state;
      return { symbol: action.symbol, timeframe: action.timeframe, phase: "ready", bundle: action.bundle, reason: null };
    }
    case "failed": {
      if (state.symbol !== action.symbol || state.timeframe !== action.timeframe) return state;
      // The reason carrier is carried only when it is bound to the same symbol; its values are all null.
      const carrier = action.bundle && bundleMatchesSymbol(action.bundle, action.symbol) ? action.bundle : null;
      return { symbol: action.symbol, timeframe: action.timeframe, phase: "unavailable", bundle: carrier, reason: action.reason };
    }
    default:
      return state;
  }
}

/** The evidence records a `[data-evidence]` key names: `commodities:GOLD:quote`
 *  → the "quote." group. Unknown keys answer an empty list (never another group). */
const EVIDENCE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  quote: ["quote."],
  price_series: ["price_series."],
  technicals: ["technicals."],
  range_52w: ["range."],
  volume: ["volume."],
  contract_label: ["contract.label"],
  "curve.spot": ["curve.spot"],
  "curve.futures_curve": ["curve.futures_curve"],
  "curve.expiry": ["curve.expiry"],
  "curve.roll": ["curve.roll"],
  "curve.inventory": ["curve.inventory"],
};

export function recordsForEvidenceKey(
  bundle: CommodityDetailBundle | null,
  symbol: string,
  key: string | undefined,
): { group: string | null; records: StockEvidenceRecord[] } {
  if (!key) return { group: null, records: [] };
  const [type, keySymbol, metric] = key.split(":");
  // Only THIS instrument's keys are ever read — another symbol's key can never open its records.
  if (type !== "commodities" || keySymbol !== symbol) return { group: null, records: [] };
  const group = metric && Object.prototype.hasOwnProperty.call(EVIDENCE_GROUPS, metric) ? metric : null;
  if (!group) return { group: null, records: [] };
  const prefixes = EVIDENCE_GROUPS[group]!;
  const records = (bundle?.evidence ?? []).filter((e) => prefixes.some((p) => e.metric_id.startsWith(p)));
  return { group, records };
}
