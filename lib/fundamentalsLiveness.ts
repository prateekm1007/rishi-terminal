// lib/fundamentalsLiveness.ts — the ONE owner of "is this fundamentals payload
// an observation?" Pure and dependency-free so CLIENT bundles can import it
// without dragging the Screener/Yahoo fetchers (lib/liveFundamentals re-exports
// it; the stock-page evidence surfaces import it directly — bundle ratchet,
// 2026-12-31).

// ── Fundamentals liveness (auditor 2026-12-25, deep production sweep) ──────
// The production sweep found `/stock/RELIANCE` showing a **"Key Metrics LIVE"**
// chip over a payload the stock API itself described as
// `seedStatus:"placeholder"`, with page P/E 20.2 against the API's 28. The
// chip's rule was `source !== "static"`, which answers "did this response come
// from the seed FILE?" — not "is this an observation?". A payload can be
// neither `static` nor an observation (a placeholder seed row served through a
// live-shaped envelope), and then the chip claimed LIVE over seed numbers.
//
// One pure function owns the question so the chip, the hook and the tests can
// never disagree (Rule 14). It fails closed: an unknown provenance is NOT live.
export type FundamentalsLiveness = "live" | "seed" | "placeholder" | "no-payload";

export interface FundamentalsProvenance {
  source?: string | null;
  /** Present on seed/placeholder envelopes (`"placeholder"` when the numbers
   *  are the typed seed rather than a capture). */
  seedStatus?: string | null;
  isSeed?: boolean | null;
}

export function fundamentalsLiveness(
  data: FundamentalsProvenance | null | undefined,
): FundamentalsLiveness {
  if (!data || typeof data.source !== "string" || !data.source) return "no-payload";
  if (data.isSeed === true || data.seedStatus === "placeholder") return "placeholder";
  if (data.source === "static") return "seed";
  return "live";
}
