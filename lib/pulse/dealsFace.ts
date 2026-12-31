/**
 * lib/pulse/dealsFace.ts — the Block Deals tab's face (token:
 * pulse-macro-deals-evidence, 2027-01-01; locked mockup TAB 5).
 *
 * The Deals tab and the Overview's block-deals mention read the SAME
 * payload (the page's single `/api/pulse/blocks` fetch): totalDeals is
 * the payload's `count` — the exact number the Overview's mention
 * prints — so the two surfaces cannot disagree (one canonical
 * snapshot, never a second fetch).
 *
 * Honest-state discipline (C36): a deal without a computable value is
 * excluded from the total and disclosed via `valuedDeals` (a partial
 * total never poses as a complete one); an unresolved payload answers
 * null for every figure (null is a real value, never 0); an empty
 * observation is a real 0 with a null total ("no deal was valued", not
 * "₹0 Cr").
 *
 * Pure: no clock, no randomness, no locale-dependent formatting beyond
 * explicit en-IN digit grouping.
 */

/** One provider deal row (the shape /api/pulse/blocks serves). */
export interface DealRow {
  symbol: string;
  quantity: number | null;
  price: number | null;
  /** Deal value in ₹ Cr (quantity × price ÷ 1e7); null when not computable. */
  value: number | null;
  changePct: number | null;
  /** Derived flow direction from the provider's own day change; null when undisclosed. */
  side: string | null;
  series: string | null;
}

/** The structural slice of the blocks payload the face reads. */
export interface BlocksPayload {
  deals?: DealRow[] | null;
  count?: number | null;
  /** The provider's own as-of disclosure; null when it did not send one. */
  timestamp?: string | null;
}

export interface DealsFace {
  /** The payload's count — the same number the Overview's mention reads; null when unresolved. */
  totalDeals: number | null;
  /** How many deals carry a computable value (the total's true denominator). */
  valuedDeals: number;
  /** Sum of the valued deals in ₹ Cr; null when no deal was valued. */
  totalValueCr: number | null;
  /** Deals whose day change printed lower (the DISTRIBUTION side tag). */
  distributionCount: number;
  /** distributionCount ÷ deals, percent; null when there are no deals to divide. */
  distributionSharePct: number | null;
  /** The distinct series present (e.g. "BL"); null when none disclosed. */
  series: string | null;
  /** The provider's own as-of stamp, verbatim; null when not disclosed. */
  asOf: string | null;
}

function finite(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * The ONE summary over the canonical payload. `blocks === null` (the
 * fetch has not resolved) answers all-null figures; `{count: 0, deals:
 * []}` (a real empty observation) answers 0 with a null total.
 */
export function dealsFace(blocks: BlocksPayload | null | undefined): DealsFace {
  const deals = Array.isArray(blocks?.deals) ? blocks!.deals : null;
  // The Overview's mention reads `typeof blocks?.count === "number" ?
  // blocks.count : null` — the same extraction, so the surfaces match.
  const totalDeals =
    typeof blocks?.count === "number" ? blocks.count : deals !== null ? deals.length : null;
  const valued = (deals ?? []).filter((d) => finite(d.value) !== null);
  const totalValueCr =
    valued.length > 0
      ? Math.round(valued.reduce((sum, d) => sum + (finite(d.value) ?? 0), 0) * 100) / 100
      : null;
  const distributionCount = (deals ?? []).filter((d) => d.side === "DISTRIBUTION").length;
  const seriesSet = Array.from(
    new Set((deals ?? []).map((d) => (typeof d.series === "string" ? d.series.trim() : "")).filter(Boolean)),
  );
  return {
    totalDeals,
    valuedDeals: valued.length,
    totalValueCr,
    distributionCount,
    distributionSharePct:
      deals !== null && deals.length > 0 ? Math.round((distributionCount / deals.length) * 100) : null,
    series: seriesSet.length > 0 ? seriesSet.join(", ") : null,
    asOf: typeof blocks?.timestamp === "string" && blocks.timestamp ? blocks.timestamp : null,
  };
}

/** "₹133.75 Cr" — en-IN grouping, two decimals, never a bare number. */
export function formatCrore(v: number): string {
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr`;
}

export interface DealsStory {
  /** The tab's editorial headline — computed, never a hardcoded market claim. */
  headline: string;
  /** The deck under it: the parity claim the figures actually support. */
  deck: string;
}

/** The computed editorial for the deals tab. */
export function dealsStory(face: DealsFace): DealsStory {
  if (face.totalDeals === null) {
    return {
      headline: "Block-deal observation not resolved yet — figures render when the provider payload lands.",
      deck: "The Overview's block-deals mention and this table read the same single snapshot; nothing is fetched twice and nothing is estimated.",
    };
  }
  if (face.totalDeals === 0) {
    return {
      headline: "No block-deal observation in the latest provider payload — the table stays empty rather than padded with stale rows.",
      deck: "The Overview's block-deals mention reads the same empty snapshot (0 deals); no figure is shown rather than an estimated one.",
    };
  }
  const n = face.totalDeals;
  const print = n === 1 ? "institutional block print" : "institutional block prints";
  let valueClause = "";
  if (face.totalValueCr !== null) {
    valueClause = ` totaled ${formatCrore(face.totalValueCr)}`;
  }
  let flowClause = "";
  if (face.distributionCount === n && n > 0) {
    flowClause = ", all skewed to distribution";
  } else if (face.distributionCount > 0) {
    flowClause = `, ${face.distributionCount} of ${n} skewed to distribution`;
  } else if (n > 0) {
    flowClause = ", none tagged distribution";
  }
  const headline =
    `${n} ${print}${valueClause}${flowClause}.` +
    (face.totalValueCr === null ? " No deal carried a computable value — none is estimated." : "");
  const deck = `Matches the Overview's block-deals mention exactly (same single snapshot): ${n} deal${n === 1 ? "" : "s"}${
    face.totalValueCr !== null ? ` · ${formatCrore(face.totalValueCr)}` : ""
  }${face.asOf ? ` · as of ${face.asOf}` : " · no provider as-of disclosed"}.`;
  return { headline, deck };
}
