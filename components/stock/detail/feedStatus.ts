/**
 * Evidence honesty: ONE owner of "what did the fundamentals feed answer" for the
 * page-level evidence surfaces (the Evidence & Filings index rows and the
 * Research Evidence drawer). The status comes from the shared liveness
 * classifier applied to the feed's actual payload — never from the older
 * source-is-not-static rule, which read a placeholder envelope as live.
 */
import { fundamentalsLiveness, type FundamentalsProvenance } from "@/lib/fundamentalsLiveness";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import type { EvidenceFace } from "./evidenceState";


/** What the page knows about a fundamentals feed at a given moment. */
const face = (state: ProvenanceState, valueType: "observed" | "unavailable", provenance: string, limitations = ""): EvidenceFace => ({ state, valueType, provenance, limitations });

export type FeedStatus = "live" | "unavailable" | "unknown";

export function feedEvidence(status: FeedStatus, reason?: string | null): EvidenceFace {
  if (status === "live") return face("DELAYED", "observed", "Screener.in (live feed)", "Periodic company filings as served by the live feed; delayed by publication.");
  if (status === "unavailable") return face("UNAVAILABLE", "unavailable", "—", `Feed unavailable: ${reason ?? "live source unreachable"}. Nothing is shown in its place.`);
  return face("UNAVAILABLE", "unavailable", "—", "Feed status not yet reported — nothing is claimed before the feed answers.");
}

export type FeedKind = "quarterly" | "shareholding";

export interface FeedAnswer {
  status: FeedStatus;
  reason: string | null;
}

const reasonOf = (json: unknown): string | null =>
  json && typeof json === "object" && typeof (json as { reason?: unknown }).reason === "string"
    ? (json as { reason: string }).reason
    : null;

/** GET the feed for one symbol and classify the answer. A non-2xx answer carries
 *  the API's reason; a 2xx answer is live only when the classifier says so. */
export async function fetchFeedStatus(symbol: string, type: FeedKind, signal?: AbortSignal): Promise<FeedAnswer> {
  try {
    const res = await fetch(`/api/fundamentals?type=${type}&symbol=${encodeURIComponent(symbol)}`, { signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) return { status: "unavailable", reason: reasonOf(json) ?? `HTTP ${res.status}` };
    return fundamentalsLiveness(json as FundamentalsProvenance | null) === "live"
      ? { status: "live", reason: null }
      : { status: "unavailable", reason: "the feed answered without live data" };
  } catch (err) {
    if ((err as Error | null)?.name === "AbortError") throw err;
    return { status: "unavailable", reason: "the feed request failed" };
  }
}
