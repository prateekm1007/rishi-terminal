/** Peer-table ratio provenance — split out of evidenceState so PeerComparison
 *  (first-load JS on /stock/[symbol]) does not pull the whole evidence vocabulary
 *  (bundle ratchet, 2026-12-31). One owner of the rule; evidenceState re-exports it. */
import { fundamentalsLiveness, type FundamentalsProvenance } from "@/lib/fundamentalsLiveness";

/** The part of a bulk-fundamentals entry the peer table needs (structural, so the
 *  API route's and the client hook's entry types both fit). */
export interface PeerBulk extends FundamentalsProvenance {
  pe?: number | null;
  roe?: number | null;
}

/** Where a peer-table ratio comes from: a live bulk value wins, otherwise the
 *  record's value is seed, otherwise there is nothing to show. */
export function peerRatioProvenance(bulk: PeerBulk | null | undefined, recordValue: unknown, key: "pe" | "roe" = "pe"): "live" | "seed" | "missing" {
  if (bulk && fundamentalsLiveness(bulk) === "live" && Number.isFinite(bulk[key])) return "live";
  return typeof recordValue === "number" && Number.isFinite(recordValue) ? "seed" : "missing";
}

