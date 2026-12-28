/**
 * ONE quote-resolution rule for a symbol, used by every surface that shows a
 * price for that symbol.
 *
 * THE DEFECT THIS FILE FIXES (audit 2026-12-27, P0): production served two
 * different prices for the same stock on the same day. The homepage rendered
 * ADANIENT at ₹2,286.8 from the NSE movers snapshot (observed in the 24 Dec
 * session), while `/api/prices` — the wire the stock page, the ticker and the
 * client hook read — served ₹2,674.5 from a Yahoo observation dated 23 Nov,
 * i.e. a month older. GRASIM: ₹3,123.4 on the homepage vs ₹3,076.4 on the
 * stock page. Two stores, no precedence rule, so each surface picked the one
 * it happened to read first.
 *
 * THE RULE (explicit, and the only one):
 *   1. An observation with a parseable timestamp beats one without.
 *   2. Between two timestamped observations, the NEWER observation wins.
 *   3. On a tie, the higher-authority source wins: licensed NSE transports
 *      (letter NSE/MD/DATA/PERM/2026/0847) over unofficial ones.
 *   4. A candidate with no finite positive value is not a candidate.
 *   5. No candidates → `unavailable`. Never a zero, never a guess.
 *
 * The winner keeps its OWN source id and observation time — resolution picks
 * between claims, it never relabels one. Pure: no I/O, no clock.
 */

export type QuoteStatus = "fresh" | "delayed" | "unavailable";

/** One claim about a symbol's price, from one transport. */
export interface QuoteCandidate {
  /** The observed value, or null when the transport had none. */
  value: number | null;
  /** The upstream's own observation time (ISO), or null when undisclosed. */
  asOf: string | null;
  /** Transport id ("nse-movers", "yahoo-bulk", …), or null when undisclosed. */
  source: string | null;
  /** Native absolute move (NSE ₹ `change`) when the session row disclosed it. */
  changeAbs?: number | null;
  /** Native percent move when the session row disclosed it. */
  changePct?: number | null;
}

export interface ResolvedQuote {
  value: number | null;
  asOf: string | null;
  source: string | null;
  status: QuoteStatus;
  /** Which input won, for the label/footnote and for the PR evidence. */
  authority: "nse" | "unofficial" | "none";
  /** Plain-language reason the candidate won (rendered nowhere else). */
  rationale: string;
}

/** Licensed NSE transports: the letter covers these ids (NSEPERM). */
export function isNseTransport(source: string | null | undefined): boolean {
  if (typeof source !== "string") return false;
  const s = source.toLowerCase();
  return s === "nse" || s.startsWith("nse-") || s.startsWith("nse_");
}

function usable(c: QuoteCandidate | null | undefined): c is QuoteCandidate & { value: number } {
  return (
    !!c &&
    typeof c.value === "number" &&
    Number.isFinite(c.value) &&
    c.value > 0
  );
}

function timeOf(c: QuoteCandidate): number | null {
  if (typeof c.asOf !== "string" || !c.asOf) return null;
  const t = Date.parse(c.asOf);
  return Number.isFinite(t) ? t : null;
}

/**
 * Resolve one symbol's displayed quote from the candidates a render holds.
 * `freshWindowS` decides the `fresh` vs `delayed` label — the same window the
 * quote path uses (QUOTE_FRESH_WINDOW_S), passed in so this stays pure.
 */
export function resolveSymbolQuote(
  candidates: {
    /** The NSE session snapshot row (movers/pick), when the symbol is in it. */
    session?: QuoteCandidate | null;
    /** The shared quote-cache observation (Yahoo bulk / NSE quote endpoint). */
    cache?: QuoteCandidate | null;
  },
  opts: { nowMs: number; freshWindowS: number },
): ResolvedQuote {
  const entries: Array<{ id: "session" | "cache"; c: QuoteCandidate }> = [];
  if (usable(candidates.session)) entries.push({ id: "session", c: candidates.session });
  if (usable(candidates.cache)) entries.push({ id: "cache", c: candidates.cache });

  if (entries.length === 0) {
    return {
      value: null,
      asOf: null,
      source: null,
      status: "unavailable",
      authority: "none",
      rationale: "no candidate disclosed a finite positive value",
    };
  }

  const winner = entries.sort((a, b) => {
    const ta = timeOf(a.c);
    const tb = timeOf(b.c);
    // Rule 1: a timestamped observation beats an undated one.
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    // Rule 2: the newer observation wins.
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    // Rule 3: tie → licensed NSE over unofficial.
    const na = isNseTransport(a.c.source) ? 1 : 0;
    const nb = isNseTransport(b.c.source) ? 1 : 0;
    return nb - na;
  })[0];

  const t = timeOf(winner.c);
  const ageMs = t === null ? null : opts.nowMs - t;
  const status: QuoteStatus =
    ageMs === null || ageMs < 0 || ageMs > opts.freshWindowS * 1000 ? "delayed" : "fresh";

  return {
    value: winner.c.value,
    asOf: winner.c.asOf,
    source: winner.c.source,
    status,
    authority: isNseTransport(winner.c.source) ? "nse" : "unofficial",
    rationale:
      winner.id === "session"
        ? "newest observation (NSE session snapshot)"
        : "newest observation (shared quote cache)",
  };
}

/** The NSE session row for a symbol, from a movers snapshot's rows + pick. */
export function sessionCandidateFor(
  symbol: string,
  snapshot:
    | {
        gainers: Array<{ symbol: string; price: number; source: string | null; observedAt: string | null; changeAbs?: number | null; changePct?: number | null }>;
        losers: Array<{ symbol: string; price: number; source: string | null; observedAt: string | null; changeAbs?: number | null; changePct?: number | null }>;
        movers: Array<{ symbol: string; price: number; source: string | null; observedAt: string | null; changeAbs?: number | null; changePct?: number | null }>;
        pick: { symbol: string; price: number; source: string | null; observedAt: string | null; changeAbs?: number | null; changePct?: number | null } | null;
      }
    | null
    | undefined,
): QuoteCandidate | null {
  if (!snapshot) return null;
  const rows = [
    ...(snapshot.pick ? [snapshot.pick] : []),
    ...snapshot.gainers,
    ...snapshot.losers,
    ...snapshot.movers,
  ];
  const want = symbol.toUpperCase();
  const wantBare = want.replace(/-/g, "");
  const hit = rows.find((r) => {
    const got = r.symbol.toUpperCase();
    return got === want || got.replace(/-/g, "") === wantBare;
  });
  if (!hit) return null;
  return {
    value: hit.price,
    asOf: hit.observedAt,
    source: hit.source,
    changeAbs: typeof hit.changeAbs === "number" && Number.isFinite(hit.changeAbs) ? hit.changeAbs : null,
    changePct: typeof hit.changePct === "number" && Number.isFinite(hit.changePct) ? hit.changePct : null,
  };
}
