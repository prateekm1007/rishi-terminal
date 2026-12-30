/**
 * lib/pulse/rrg.ts — four-quadrant sector rotation board (v8.1 §4.C).
 *
 * A true RRG plots each sector's relative-strength ratio against the
 * index (RS) on x and its rate of change (RS-Momentum) on y over a
 * trailing window. This repo holds NO historical relative-strength
 * series, so a true RRG cannot be computed and must not be invented.
 *
 * What CAN be computed from the live NSE sector-index payload
 * (/api/pulse/breadth — real observations) is a one-session proxy:
 *   x = sector day change − NIFTY 50 day change          (relative strength, observed)
 *   y = sector open→last move − NIFTY 50 open→last move  (intraday relative momentum, observed)
 * The board therefore renders REAL observations on both axes but is
 * labelled SIMULATED and states the proxy in its limitation line. When
 * a verified historical RS series is wired, `mode` flips to "RRG" and the
 * same quadrant component plots it.
 *
 * Pure and deterministic.
 */

export type RrgQuadrant = "leading" | "improving" | "weakening" | "lagging";

export interface RrgInput {
  sectors: ReadonlyArray<{
    sector: string;
    last?: number | null;
    open?: number | null;
    changePct?: number | null;
  }>;
  /** The benchmark index row from the same payload (NIFTY 50). */
  benchmark: { last?: number | null; open?: number | null; changePct?: number | null } | null;
}

export interface RrgPoint {
  sector: string;
  /** Relative day change in percentage points (observed). */
  rs: number;
  /** Intraday relative open→last move in percentage points (observed). */
  momentum: number;
  quadrant: RrgQuadrant;
}

export interface RrgBoard {
  mode: "SIMULATED";
  points: RrgPoint[];
  /** Quadrant bounds in percentage points, symmetric around 0. */
  extent: { x: number; y: number };
}

const QUADRANT_LABEL: Record<RrgQuadrant, string> = {
  improving: "Improving",
  leading: "Leading",
  lagging: "Lagging",
  weakening: "Weakening",
};

export function rrgQuadrantLabel(q: RrgQuadrant): string {
  return QUADRANT_LABEL[q];
}

function intradayPct(last: number, open: number): number | null {
  if (open === 0) return null;
  return ((last - open) / open) * 100;
}

/** Proxy x/y for one sector; null when any required observation is missing. */
export function rrgProxyPoint(
  s: RrgInput["sectors"][number],
  bench: NonNullable<RrgInput["benchmark"]>,
): Omit<RrgPoint, "quadrant"> | null {
  const vals = [s.changePct, bench.changePct, s.last, s.open, bench.last, bench.open];
  if (vals.some((v) => typeof v !== "number" || !Number.isFinite(v))) return null;
  const [sChg, bChg, sLast, sOpen, bLast, bOpen] = vals as number[];
  const benchIntraday = intradayPct(bLast, bOpen);
  const sectorIntraday = intradayPct(sLast, sOpen);
  if (benchIntraday === null || sectorIntraday === null) return null;
  const rs = sChg - bChg;
  const momentum = sectorIntraday - benchIntraday;
  return { sector: s.sector, rs, momentum };
}

/**
 * Build the board. Returns null (caller renders the honest unavailable
 * state) when no sector can be placed.
 */
export function buildRrgBoard(input: RrgInput): RrgBoard | null {
  if (!input.benchmark) return null;
  const placed: RrgPoint[] = [];
  for (const s of input.sectors) {
    const p = rrgProxyPoint(s, input.benchmark);
    if (!p) continue;
    placed.push({
      ...p,
      quadrant: p.rs >= 0 ? (p.momentum >= 0 ? "leading" : "weakening") : p.momentum >= 0 ? "improving" : "lagging",
    });
  }
  if (placed.length === 0) return null;
  const extent = (key: "rs" | "momentum") => {
    const max = Math.max(...placed.map((p) => Math.abs(p[key])), 0.25);
    // round up to a tidy bound so points never sit on the frame edge
    const step = max <= 1 ? 0.25 : max <= 2 ? 0.5 : 1;
    return Math.ceil((max * 1.15) / step) * step;
  };
  return { mode: "SIMULATED", points: placed, extent: { x: extent("rs"), y: extent("momentum") } };
}

export const RRG_LIMITATION =
  "SIMULATED board — both axes are today's observed NSE sector-index values (relative day change vs NIFTY 50; intraday open→last relative move). Not a true RRG: no historical relative-strength series exists, so RS-Momentum over a trailing window is unavailable.";
