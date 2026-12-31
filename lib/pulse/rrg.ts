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

// ─── Chart geometry & label layout (token: pulse-overview-changes) ──────────

/** The board's SVG viewBox — the one geometry the renderer and the label
 * layout share. */
export const RRG_VIEWBOX = { w: 360, h: 210 } as const;

interface RrgBox { x0: number; y0: number; x1: number; y1: number }

/** A quadrant annotation the chart draws, and where. */
export interface RrgAnnotation {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "end";
}

/** The four quadrant annotations (the renderer draws exactly these and
 * the label layout keeps labels off them). */
export const RRG_ANNOTATIONS: readonly RrgAnnotation[] = [
  { text: "IMPROVING", x: 34, y: 28, anchor: "start" },
  { text: "LEADING", x: 326, y: 28, anchor: "end" },
  { text: "LAGGING", x: 34, y: 182, anchor: "start" },
  { text: "WEAKENING", x: 326, y: 182, anchor: "end" },
];

export interface RrgPointLayout {
  sector: string;
  quadrant: RrgQuadrant;
  rs: number;
  momentum: number;
  /** The dot's projected centre, in viewBox units. */
  px: number;
  py: number;
  /** The label's anchor point and text-anchor, or null when no candidate
   * clears the annotations, the dots and the labels already placed — the
   * renderer then lists the sector in the legend fallback. */
  label: { x: number; y: number; anchor: "start" | "end" } | null;
}

/** Estimated ink box of a bold sans text run. The per-character rate is
 * deliberately conservative (0.75em, wider than typical bold-sans ink)
 * so a placement that clears these boxes also clears the rendered text. */
function textInkBox(x: number, y: number, text: string, anchor: "start" | "end", fontSize: number): RrgBox {
  const w = Math.max(text.length * fontSize * 0.75, 14);
  const x0 = anchor === "start" ? x : x - w;
  return { x0, y0: y - fontSize, x1: x0 + w, y1: y + fontSize * 0.35 };
}

function boxesIntersect(a: RrgBox, b: RrgBox): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** Candidate label offsets from the dot, tried in this fixed order
 * (deterministic — C18, no randomness in render paths). */
const LABEL_CANDIDATES: ReadonlyArray<{ dx: number; dy: number; anchor: "start" | "end" }> = [
  { dx: 10, dy: 4, anchor: "start" },
  { dx: -10, dy: 4, anchor: "end" },
  { dx: 10, dy: 16, anchor: "start" },
  { dx: -10, dy: 16, anchor: "end" },
  { dx: 10, dy: -12, anchor: "start" },
  { dx: -10, dy: -12, anchor: "end" },
  { dx: 10, dy: -24, anchor: "start" },
  { dx: -10, dy: -24, anchor: "end" },
  { dx: 22, dy: 4, anchor: "start" },
  { dx: -22, dy: 4, anchor: "end" },
];

/** A dot's reserved box: r=6 circle + 2px rim stroke, plus air. */
const DOT_RESERVE = 9;

/**
 * Deterministic, collision-aware label placement for the rotation board
 * (token: pulse-overview-changes). Live defect (2027-01-01): the Pharma
 * label rendered on the LAGGING annotation, and near-origin labels
 * (IT/FMCG) overlapped, because the old renderer alternated one fixed
 * offset by index. Each point now takes the first candidate slot that
 * clears the quadrant annotations, every dot, every label already placed
 * and the viewBox bounds. A point with no clear candidate keeps its dot
 * and answers label: null — the renderer lists it in the legend fallback,
 * and the readings stay on the dot's title. No data change: the scores
 * and dot positions are exactly buildRrgBoard's (extent is always ≥ 0.25
 * there, so the projection below never divides by zero).
 */
export function rrgLabelLayout(board: RrgBoard): RrgPointLayout[] {
  const annotationBoxes = RRG_ANNOTATIONS.map((a) => {
    const ink = textInkBox(a.x, a.y, a.text, a.anchor, 10);
    // reserved air around the annotation as well
    return { x0: ink.x0 - 4, y0: ink.y0 - 4, x1: ink.x1 + 4, y1: ink.y1 + 4 };
  });
  const dots = board.points.map((p) => ({
    px: 180 + (p.rs / board.extent.x) * 156,
    py: 107 - (p.momentum / board.extent.y) * 95,
  }));
  const dotBoxes = dots.map((d) => ({ x0: d.px - DOT_RESERVE, y0: d.py - DOT_RESERVE, x1: d.px + DOT_RESERVE, y1: d.py + DOT_RESERVE }));
  const placedBoxes: RrgBox[] = [];
  return board.points.map((p, i) => {
    const { px, py } = dots[i];
    let label: RrgPointLayout["label"] = null;
    for (const c of LABEL_CANDIDATES) {
      const lx = px + c.dx;
      const ly = py + c.dy;
      const ink = textInkBox(lx, ly, p.sector, c.anchor, 9.5);
      if (ink.x0 < 2 || ink.x1 > RRG_VIEWBOX.w - 2 || ink.y0 < 2 || ink.y1 > RRG_VIEWBOX.h - 2) continue;
      if (annotationBoxes.some((a) => boxesIntersect(ink, a))) continue;
      if (dotBoxes.some((d) => boxesIntersect(ink, d))) continue;
      if (placedBoxes.some((b) => boxesIntersect(ink, b))) continue;
      placedBoxes.push(ink);
      label = { x: lx, y: ly, anchor: c.anchor };
      break;
    }
    return { sector: p.sector, quadrant: p.quadrant, rs: p.rs, momentum: p.momentum, px, py, label };
  });
}
