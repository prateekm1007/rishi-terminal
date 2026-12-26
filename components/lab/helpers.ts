import { xirr } from '@/lib/portfolio/xirr';

export interface HistoryPoint {
  date: string;   // YYYY-MM-DD
  close: number;
}

export const clamp = (v: number, lo: number = 0, hi: number = 100): number =>
  Math.max(lo, Math.min(hi, v));

export const toISODateOnly = (d: Date): string => {
  const t = d?.getTime?.();
  if (!Number.isFinite(t)) return new Date().toISOString().slice(0, 10);
  return new Date(t).toISOString().slice(0, 10);
};

export const parseDateSafe = (s: string): Date => {
  const d = new Date(String(s ?? ''));
  return Number.isFinite(d.getTime()) ? d : new Date();
};

export const daysBetween = (a: Date, b: Date): number => {
  const ta = a?.getTime?.() ?? NaN;
  const tb = b?.getTime?.() ?? NaN;
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 0;
  const diff = Math.abs(tb - ta);
  return diff / (1000 * 60 * 60 * 24);
};

// PR-O (consultant 2026-12-26): a missing value is not zero. These used to
// coerce to 0, so an absent observation rendered as a confident `0` / `+0.00%`.
// PR-W3 (external consultant, 2026-12-26): a verdict-less row (seed / missing
// observation) carries `tension: null`. The compare table rendered
// `e.tension.split(' ')[0]`, which threw "Cannot read properties of null
// (reading 'split')" the moment the tab loaded on TCS. A missing tension is
// "—": never a throw, never a fabricated label.
export const tensionLead = (tension: string | null | undefined): string => {
  if (typeof tension !== 'string') return '—';
  const head = tension.trim().split(/\s+/)[0];
  return head ? head : '—';
};

// A missing spread is "—", never a fabricated 0 (0 is a real observation:
// unanimous council).
export const tensionSpreadText = (spread: number | null | undefined): string =>
  typeof spread === 'number' && Number.isFinite(spread) ? String(spread) : '—';

export const formatCurrency = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const v = n;
  return '' + Math.round(v).toLocaleString('en-IN');
};

export const fmtPct = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const v = n;
  return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
};

export const plColor = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n)
    ? '#94A3B8'
    : n > 0 ? '#22C55E' : n < 0 ? '#EF4444' : '#94A3B8';

export const scoreColor = (s: number): string =>
  s >= 75 ? '#22C55E' : s >= 55 ? '#D4AF37' : '#EF4444';

export const scoreLabel = (s: number): string =>
  s >= 75 ? 'High Conviction' : s >= 55 ? 'Balanced' : s >= 35 ? 'Conflict' : 'Low Conviction';

// W3.4a (master brief PR-W3): macro-regime fit buckets. IT was filed
// under DEFENSIVE, so a pure-TCS book read "100% Defensive (Growth
// slowdown hedge)" — IT services are export-led GROWTH exposure, not
// staples. Three honest buckets; unpriced positions (value null) carry
// no weight anywhere (PR-O semantics), and sectors in no bucket are
// simply unclassified shares of a priced total that still sums to 100.
export interface RegimePosition {
  sector: string | null | undefined;
  /** Current market value, or null when unpriced. */
  value: number | null;
}

export interface MacroRegimeFit {
  cyclical: number;
  defensive: number;
  growth: number;
  label: string;
  color: string;
}

const CYCLICAL_SECTORS = new Set(['Energy', 'Infra', 'Metals', 'Auto', 'Realty', 'Banking', 'Capital Goods', 'Industrials']);
const DEFENSIVE_SECTORS = new Set(['Pharma', 'FMCG', 'Utilities', 'Healthcare', 'Staples']);
const GROWTH_SECTORS = new Set(['IT']);

export function computeMacroRegimeFit(positions: readonly RegimePosition[]): MacroRegimeFit {
  let total = 0;
  let cyclical = 0;
  let defensive = 0;
  let growth = 0;
  for (const p of positions) {
    if (p.value === null || !Number.isFinite(p.value) || p.value <= 0) continue;
    total += p.value;
    const sector = (p.sector ?? '').trim();
    if (CYCLICAL_SECTORS.has(sector)) cyclical += p.value;
    else if (DEFENSIVE_SECTORS.has(sector)) defensive += p.value;
    else if (GROWTH_SECTORS.has(sector)) growth += p.value;
  }
  if (total <= 0) return { cyclical: 0, defensive: 0, growth: 0, label: 'Neutral', color: '#94A3B8' };
  const cyclicalPct = Math.round((cyclical / total) * 100);
  const defensivePct = Math.round((defensive / total) * 100);
  const growthPct = Math.round((growth / total) * 100);

  let label = 'Balanced';
  let color = '#D4AF37';
  if (cyclicalPct > 55) { label = 'Pro-Cyclical (Rising rates risk)'; color = '#F97316'; }
  else if (defensivePct > 55) { label = 'Defensive (Growth slowdown hedge)'; color = '#22C55E'; }
  else if (growthPct > 55) { label = 'Growth-led (export/tech exposure)'; color = '#38BDF8'; }
  else if (Math.abs(cyclicalPct - defensivePct) < 15) { label = 'Balanced Macro Exposure'; color = '#38BDF8'; }

  return { cyclical: cyclicalPct, defensive: defensivePct, growth: growthPct, label, color };
}

/** W3.4b: best/worst by return % — with fewer than two rankable rows a
 *  single holding is the best AND the worst; rendering both (▲ TCS /
 *  ▼ TCS) presented one position as two opposing facts. Worst is
 *  undefined unless at least two distinct rows are rankable. */
export function pickBestWorst<T extends { plPct: number | null }>(
  rows: readonly T[],
): { best: T | undefined; worst: T | undefined } {
  const rankable = rows.filter((r) => r.plPct !== null && Number.isFinite(r.plPct));
  if (rankable.length === 0) return { best: undefined, worst: undefined };
  const sorted = [...rankable].sort((a, b) => (b.plPct as number) - (a.plPct as number));
  return {
    best: sorted[0],
    worst: sorted.length > 1 ? sorted[sorted.length - 1] : undefined,
  };
}

function dateOnlyFromAny(x: any): string | null {
  if (typeof x === 'string') {
    // already YYYY-MM-DD
    if (x.length >= 10 && x[4] === '-' && x[7] === '-') return x.slice(0, 10);
    const ms = Date.parse(x);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
    return null;
  }
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) return null;
    return new Date(x).toISOString().slice(0, 10);
  }
  return null;
}

function normalizeHistory(raw: any): HistoryPoint[] {
  const arr: any[] =
    Array.isArray(raw) ? raw
    : Array.isArray(raw?.points) ? raw.points
    : Array.isArray(raw?.data) ? raw.data
    : [];

  const out: HistoryPoint[] = [];
  for (const p of arr) {
    const date =
      dateOnlyFromAny(p?.date) ??
      dateOnlyFromAny(p?.t) ??
      dateOnlyFromAny(p?.time) ??
      null;

    const close =
      (typeof p?.close === 'number' ? p.close : null) ??
      (typeof p?.c === 'number' ? p.c : null) ??
      (typeof p?.adjClose === 'number' ? p.adjClose : null) ??
      (typeof p?.value === 'number' ? p.value : null) ??
      (typeof p?.price === 'number' ? p.price : null) ??
      // IMPORTANT: use v only as a last-resort fallback (v is often volume)
      (typeof p?.v === 'number' ? p.v : null) ??
      null;

    if (!date) continue;
    if (close == null || !Number.isFinite(close)) continue;
    out.push({ date, close });
  }

  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

export async function fetchHistoryPoints(symbol: string, tf: string): Promise<HistoryPoint[]> {
  try {
    const u = '/api/history?symbol=' + encodeURIComponent(symbol) + '&tf=' + encodeURIComponent(tf);
    const res = await fetch(u);
    if (!res.ok) return [];
    const raw = await res.json();
    return normalizeHistory(raw);
  } catch {
    return [];
  }
}

export function buildCloseMap(points: HistoryPoint[]): Record<string, number> {
  const map: Record<string, number> = {};
  if (!Array.isArray(points)) return map;
  for (const p of points) {
    if (!p || typeof p.date !== 'string') continue;
    if (!Number.isFinite(p.close)) continue;
    map[p.date] = p.close;
  }
  return map;
}

// Closest close on or before target date (falls back to nearest)
export function closestClose(points: HistoryPoint[] | undefined, targetDate: Date): number | null {
  if (!Array.isArray(points) || points.length === 0) return null;
  const tgt = toISODateOnly(targetDate);

  // on or before
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    if (p?.date && p.date <= tgt) return p.close;
  }

  // fallback nearest
  let best: HistoryPoint | null = null;
  let bestDiff = Infinity;
  const tgtMs = parseDateSafe(tgt).getTime();
  for (const p of points) {
    const ms = parseDateSafe(p.date).getTime();
    const d = Math.abs(ms - tgtMs);
    if (d < bestDiff) { bestDiff = d; best = p; }
  }
  return best ? best.close : null;
}

export function maxDrawdownPct(values: number[]): number {
  if (!Array.isArray(values) || values.length === 0) return 0;
  let peak = -Infinity;
  let mdd = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v > peak) peak = v;
    if (peak > 0) {
      const dd = (v - peak) / peak;
      if (dd < mdd) mdd = dd;
    }
  }
  return mdd * 100;
}

// Beta from LEVEL series (internally converts to returns)
export function computeBeta(portLevels: number[], benchLevels: number[]): number {
  const n = Math.min(portLevels?.length ?? 0, benchLevels?.length ?? 0);
  if (n < 3) return 1;

  const pr: number[] = [];
  const br: number[] = [];
  for (let i = 1; i < n; i++) {
    const p0 = portLevels[i - 1], p1 = portLevels[i];
    const b0 = benchLevels[i - 1], b1 = benchLevels[i];
    if (p0 > 0 && b0 > 0 && Number.isFinite(p1) && Number.isFinite(b1)) {
      pr.push((p1 / p0) - 1);
      br.push((b1 / b0) - 1);
    }
  }
  if (pr.length < 3) return 1;

  const mP = pr.reduce((a, x) => a + x, 0) / pr.length;
  const mB = br.reduce((a, x) => a + x, 0) / br.length;

  let cov = 0;
  let varB = 0;
  for (let i = 0; i < pr.length; i++) {
    cov += (pr[i] - mP) * (br[i] - mB);
    varB += (br[i] - mB) * (br[i] - mB);
  }
  return varB === 0 ? 1 : cov / varB;
}

// XIRR — DELEGATED to lib/portfolio/xirr.ts (X3-07, rule 14: one
// implementation). The import pipeline, the portfolio API and the lab
// all share that single solver. This wrapper preserves the lab's
// historical contract: Date-object flows in, PERCENT out. Behavioral
// change, deliberate and honest: flows with no root (e.g. all-same-sign)
// now return null instead of the old bisection's arbitrary midpoint.
export function calcXIRR(cashflows: { date: Date; amount: number }[]): number | null {
  if (!Array.isArray(cashflows) || cashflows.length < 2) return null;
  const flows = cashflows
    .filter(
      (cf) =>
        cf.date instanceof Date &&
        Number.isFinite(cf.date.getTime()) &&
        Number.isFinite(cf.amount),
    )
    .map((cf) => ({ amount: cf.amount, at: cf.date.getTime() }));
  const rate = xirr(flows);
  return rate === null ? null : rate * 100;
}
