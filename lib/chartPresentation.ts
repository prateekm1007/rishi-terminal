// lib/chartPresentation.ts
// F001 (audit 2026-12, P0-1): provenance badge for the client-side
// series charts (ShareholdingChart, QuarterlyChart). The old badges
// collapsed every non-error state into a green "LIVE" — including the
// empty series the route used to fill with fabricated rows, and the
// explicit UNAVAILABLE state it serves now. A badge may claim LIVE only
// when the server actually delivered rows AND disclosed their source.
//
// This mirrors lib/pricePresentation.ts (Phase 5.1): presentation state
// is DERIVED from the server's disclosed provenance, never from mere
// fetch success. Rule 3/C1: empty or unavailable is a different state
// from live, and each renders with its own honest label.

export interface SeriesProvenance {
  /** The server's explicit status field ("UNAVAILABLE" on the empty
   *  F001 responses; absent on live screener payloads). */
  status?: string | null;
  /** The server-disclosed source of the rows ("screener" on live
   *  payloads; absent/UNAVAILABLE-carried on empty ones). */
  source?: string | null;
  /** Number of rows the server actually delivered. */
  rowCount: number;
}

export interface SeriesBadge {
  label: string;
  tone: "loading" | "error" | "unavailable" | "live";
}

/** The badge a series chart renders. Fail-closed, same shape as
 *  presentationState(): anything unknown or empty is UNAVAILABLE, never
 *  "live" by default. */
export function seriesBadge(
  prov: SeriesProvenance,
  loading: boolean,
  error: string | null,
): SeriesBadge {
  if (loading) return { label: "LOADING…", tone: "loading" };
  if (error) return { label: "OFFLINE", tone: "error" };
  if (prov.status === "UNAVAILABLE" || prov.rowCount === 0 || !prov.source) {
    return { label: "UNAVAILABLE", tone: "unavailable" };
  }
  // Rows AND a disclosed source — the LIVE claim names the source, the
  // same convention as statusLabel() ("LIVE · SCREENER").
  return { label: `LIVE · ${prov.source.toUpperCase()}`, tone: "live" };
}

/** Tone → badge colours (shared by both charts so the two cards cannot
 *  drift apart visually). */
export const SERIES_BADGE_STYLES: Record<SeriesBadge["tone"], { background: string; color: string; border: string }> = {
  loading: { background: "rgba(245,158,11,0.15)", color: "#F59E0B", border: "rgba(245,158,11,0.3)" },
  error: { background: "rgba(239,68,68,0.15)", color: "#EF4444", border: "rgba(239,68,68,0.3)" },
  unavailable: { background: "rgba(100,116,139,0.15)", color: "#94A3B8", border: "rgba(100,116,139,0.3)" },
  live: { background: "rgba(34,197,94,0.12)", color: "#22C55E", border: "rgba(34,197,94,0.25)" },
};
