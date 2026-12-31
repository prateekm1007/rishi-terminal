// Pure, dependency-free formatters for the Portfolio Lab Compare matrix.
//
// Extracted from CompareTab so the null-handling rules can be unit-tested
// without a React/DOM environment (vitest runs in `node`).
//
// THE BUG THIS GUARDS (audit 2026-12-27, Task 2): the tension cell used to
// call `e.tension.split(' ')[0]`. After the F007/D1 verdict gate suppresses
// every derived judgement on seed data, `tension` arrives as `null`, so
// `.split` threw `TypeError: Cannot read properties of null` — adding a
// single stock (e.g. TCS) to the arena crashed the Compare tab into its
// error boundary. The same applied to `topBull`/`topBear` once those were
// carried as `null` instead of the literal placeholder string.
//
// Rule (C1 / rule 16): an unobserved value renders "—", never 0 / null /
// NaN / a thrown exception. A suppressed verdict is "not observed", not
// "zero disagreement".

/** The tension words only ("Strong Consensus" -> "Strong"); null -> "—". */
export function tensionWord(tension: string | null | undefined): string {
  if (typeof tension !== 'string' || tension.trim() === '') return '—';
  return tension.split(' ')[0];
}

/** The Rishi surname only ("Warren Buffett" -> "Warren"); null -> "—". */
export function rishiShortName(name: string | null | undefined): string {
  if (typeof name !== 'string' || name.trim() === '') return '—';
  return name.split(' ')[0];
}

/** The spread cell text: an unobserved spread is "—", never 0/null/NaN. */
export function spreadLabel(spread: number | null | undefined): string {
  return typeof spread === 'number' && Number.isFinite(spread) ? String(spread) : '—';
}

/**
 * AUDIT 2026-12-27 (Compare): market cap is carried in CRORE end to end.
 * Screener reports Cr directly and the Yahoo path divides to Cr, so the live
 * value must NOT be divided again. The old code divided by 1e7 a second time,
 * so TCS (1,300,000 Cr) read ~0.13 Cr and FCF yield read 30,769,230.8%.
 * Returns crore; the seed baseline is also crore. Null when neither exists.
 */
export function compareMarketCapCr(
  liveMarketCapCr: number | null | undefined,
  seedMarketCapCr: number | null | undefined,
): number | null {
  if (typeof liveMarketCapCr === 'number' && Number.isFinite(liveMarketCapCr) && liveMarketCapCr > 0) {
    return liveMarketCapCr;
  }
  if (typeof seedMarketCapCr === 'number' && Number.isFinite(seedMarketCapCr) && seedMarketCapCr > 0) {
    return seedMarketCapCr;
  }
  return null;
}

/** FCF yield in percent, both inputs in crore. Null when not computable. */
export function compareFcfYieldPct(
  fcfCr: number | null | undefined,
  marketCapCr: number | null,
): number | null {
  if (marketCapCr === null || marketCapCr <= 0) return null;
  if (typeof fcfCr !== 'number' || !Number.isFinite(fcfCr)) return null;
  return (fcfCr / marketCapCr) * 100;
}

/**
 * A fundamentals ratio that was never observed stays null — never the
 * placeholder 0 the old Compare enrichment fabricated (`P/B 0.0`,
 * `ROCE 0.0` for TCS/360ONE, live audit 2026-12-28 P0-2). Live bulk
 * fundamentals win; the row's own field is the fallback; a placeholder
 * zero (or non-finite) is missing data, not a measurement. D/E is the
 * one ratio where an explicit 0 is a real value (zero-debt companies),
 * so callers pass it through {@link explicitOrNull} instead.
 */
export function positiveOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** An explicit value (including a real 0) passes; absent/non-finite -> null. */
export function explicitOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * The WINNER of one Compare philosophy row (founder fix queue 2026-12-31,
 * /lab audit P0): the symbol holding the highest OBSERVED score — or null
 * when no seat is observed. The pre-fix inline logic was
 * `row.find(r => r.score === maxScore)` with `maxScore = null` when every
 * score was suppressed (seed data), and `find` matched the FIRST null —
 * declaring the first arena symbol the winner of a contest nobody observed,
 * on every row including RISHI CONSENSUS. An unobserved contest has no
 * winner; the cell renders "—".
 */
export function winnerSymbol(
  row: ReadonlyArray<{ sym: string; score: number | null }>,
): string | null {
  let bestSym: string | null = null;
  let bestScore = -Infinity;
  for (const r of row) {
    if (typeof r.score === 'number' && Number.isFinite(r.score) && r.score > bestScore) {
      bestScore = r.score;
      bestSym = r.sym;
    }
  }
  return bestSym;
}

/**
 * Is one heatmap cell OBSERVED? (founder fix queue 2026-12-31, /lab audit
 * P0). The pre-fix test `c.val > 0` rendered a REAL 0.00 D/E as "—" while
 * the matrix view beside it showed 0.00 — this module's own rule says an
 * explicit 0 is a real value (zero-debt companies). Positive-only metrics
 * (P/E, P/B, ROE, …) keep the > 0 rule; `explicit: true` cells (D/E) accept
 * any finite value including 0.
 */
export function heatmapCellObserved(
  val: number | null | undefined,
  opts: { explicit?: boolean } = {},
): boolean {
  if (typeof val !== 'number' || !Number.isFinite(val)) return false;
  if (opts.explicit) return true;
  return val > 0;
}

export interface PeerCandidateRow {
  symbol: string;
  sector?: string | null;
  mktcap?: number | null;
}

/**
 * Compare "PEERS" suggestions (live audit 2026-12-28 P2-5): the old code
 * took the first five same-sector rows in registry order — alphabetical
 * by symbol (5PAISA, ABSLAMC, AFFLE… for a TCS/360ONE arena), unrelated
 * to size or relevance. Peers are now same-sector names ordered by
 * market cap descending (largest first, symbol as the tiebreak), taken
 * round-robin across the selected stocks' distinct sectors so a
 * multi-sector arena surfaces each sector's largest names — never a
 * selected symbol itself, never a duplicate.
 */
export function selectSectorPeers(
  rows: readonly PeerCandidateRow[],
  symbols: readonly string[],
  limit = 5,
): string[] {
  if (symbols.length === 0 || limit <= 0) return [];
  const selected = new Set(symbols);
  const sectorsInOrder: string[] = [];
  for (const sym of symbols) {
    const sector = rows.find((r) => r.symbol === sym)?.sector;
    if (sector && !sectorsInOrder.includes(sector)) sectorsInOrder.push(sector);
  }
  const bySector = new Map<string, PeerCandidateRow[]>();
  for (const sector of sectorsInOrder) {
    bySector.set(
      sector,
      rows
        .filter((r) => r.sector === sector && !selected.has(r.symbol))
        .sort((a, b) => {
          const ma = typeof a.mktcap === 'number' && a.mktcap > 0 ? a.mktcap : 0;
          const mb = typeof b.mktcap === 'number' && b.mktcap > 0 ? b.mktcap : 0;
          if (mb !== ma) return mb - ma;
          return a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0;
        }),
    );
  }
  const out: string[] = [];
  const seen = new Set<string>();
  let progressed = true;
  while (out.length < limit && progressed) {
    progressed = false;
    for (const sector of sectorsInOrder) {
      const list = bySector.get(sector) ?? [];
      const next = list.find((r) => !seen.has(r.symbol));
      if (next) {
        seen.add(next.symbol);
        out.push(next.symbol);
        progressed = true;
        if (out.length >= limit) break;
      }
    }
  }
  return out;
}
