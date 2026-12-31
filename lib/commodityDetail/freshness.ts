// lib/commodityDetail/freshness.ts — v8.8.4 Commodity workspace.
//
// PURE. The honest badge for a Yahoo-transported COMMODITY observation
// (C35): the shared stock-detail resolver (lib/stockDetail/evidence.ts)
// ages an observation against the NSE session calendar, which is the wrong
// calendar for a CME/ICE contract — a future's last print from the previous
// US session would read STALE for ten hours every Indian trading day. This
// module ages a commodity observation against the futures exchange's own
// schedule instead and hands the result to the registry's ONE resolver
// (lib/lab/metricRegistry.resolveProvenanceState — the same cached-past-
// expiry → STALE rule the shared resolver applies).
//
//   - Yahoo is a DELAYED transport: an observation is DELAYED or STALE,
//     never LIVE.
//   - CME Globex sessions (the metals, energy and grain complexes Yahoo
//     serves as *=F) open 18:00 America/New_York Sunday–Thursday and close
//     17:00 the next day. An observation stays DELAYED (the latest the
//     delayed transport has) until the NEXT session has opened — including
//     weekends and the 17:00–18:00 break, which age nothing — then STALE.
//   - No observation time → UNAVAILABLE, no expiry bound (C35: a missing
//     source timestamp is never replaced by the current time).
//
// Disclosed limits (served in the bundle's limitations, never hidden):
// exchange holidays are not modelled, so an observation may read STALE on
// a holiday; the 18:00/17:00 session shape is the Globex convention, an
// approximation for contracts with shorter day sessions.
//
// Arithmetic only — no locale, no Intl (deterministic; Constitution rule 18).

import {
  resolveProvenanceState,
  type MetricDimensions,
  type ProvenanceState,
} from "@/lib/lab/metricRegistry";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** America/New_York standard / daylight offsets (the exchanges' timezone). */
const EST_OFFSET_MS = -5 * HOUR_MS;
const EDT_OFFSET_MS = -4 * HOUR_MS;
/** Globex: sessions open 18:00 and close 17:00 next day, Sunday–Thursday. */
const SESSION_OPEN_HOUR_MS = 18 * HOUR_MS;
const isOpeningDay = (dow: number): boolean => dow === 0 || (dow >= 1 && dow <= 4);

/** UTC instant of the nth Sunday of a month at 02:00 New York wall time. */
function nthSundayUtcMs(year: number, month: number, n: number, offsetMs: number): number {
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const dayOffset = ((7 - firstDow) % 7) + (n - 1) * 7;
  return Date.UTC(year, month, 1 + dayOffset, 2) - offsetMs;
}

/** The New York UTC offset at an instant (US DST: second Sunday of March
 *  02:00 → first Sunday of November 02:00). */
export function newYorkOffsetMs(ms: number): number {
  const y = new Date(ms).getUTCFullYear();
  const start = nthSundayUtcMs(y, 2, 2, EST_OFFSET_MS);
  const end = nthSundayUtcMs(y, 10, 1, EDT_OFFSET_MS);
  return ms >= start && ms < end ? EDT_OFFSET_MS : EST_OFFSET_MS;
}

/** New York wall-clock parts of an instant: the calendar date, its weekday
 *  (0 = Sunday) and the wall-clock day start as a pseudo-UTC instant. */
export function newYorkParts(ms: number): { dayStartUtcMs: number; dow: number; hourMs: number } {
  const wall = ms - newYorkOffsetMs(ms);
  const dayStartUtcMs = Math.floor(wall / DAY_MS) * DAY_MS;
  return { dayStartUtcMs, dow: new Date(dayStartUtcMs).getUTCDay(), hourMs: wall - dayStartUtcMs };
}

/** The instant a Globex session next OPENS at or after `ms` (two-pass offset
 *  conversion: the offset at 18:00 that day never straddles the 02:00 DST
 *  switch, so the second pass is exact). */
export function nextGlobexOpenMs(ms: number): number {
  const p = newYorkParts(ms);
  let day = p.dayStartUtcMs;
  for (let guard = 0; guard < 9; guard += 1, day += DAY_MS) {
    const sameDay = day === p.dayStartUtcMs;
    if (!isOpeningDay(new Date(day).getUTCDay()) || (sameDay && p.hourMs >= SESSION_OPEN_HOUR_MS)) continue;
    const local = day + SESSION_OPEN_HOUR_MS;
    return local - newYorkOffsetMs(local - newYorkOffsetMs(local));
  }
  return ms + DAY_MS; // unreachable: a Sunday always lies within 7 days
}

export interface CommodityFreshness {
  status: ProvenanceState;
  /** Max permitted age in ms from the observation (the registry's expiry). */
  expiryMs: number | null;
  /** The instant the observation goes stale (the next session open). */
  expiresAtMs: number | null;
}

/** DELAYED inside the observation's own session, STALE once a newer session
 *  has opened without it, UNAVAILABLE without an observation time. */
export function commodityObservationFreshness(
  observedAtMs: number | null,
  nowMs: number,
  valueType: MetricDimensions["valueType"] = "observed",
): CommodityFreshness {
  if (observedAtMs === null || !Number.isFinite(observedAtMs)) {
    return { status: "UNAVAILABLE", expiryMs: null, expiresAtMs: null };
  }
  const expiresAtMs = nextGlobexOpenMs(observedAtMs);
  const expiryMs = Math.max(0, expiresAtMs - observedAtMs);
  const aged = resolveProvenanceState({
    dims: {
      provenance: "yahoo",
      freshness: "cached",
      valueType,
      cadence: "ok",
      derivation: { kind: "DIRECT", lineage: null },
      observationAge: new Date(observedAtMs).toISOString(),
      expiry: expiryMs,
    },
    nowMs,
  });
  if (aged === "STALE") return { status: "STALE", expiryMs, expiresAtMs };
  if (aged !== "CACHED") return { status: aged, expiryMs, expiresAtMs }; // unavailable / simulated dims keep the registry's own verdict
  return { status: "DELAYED", expiryMs, expiresAtMs };
}

/**
 * Re-badge an evidence record built by the shared builder for the commodity
 * calendar: the seven dimensions are the builder's; only `expiry` and the
 * badge are recomputed here, through the same registry resolver.
 */
export function commodityEvidence(
  record: StockEvidenceRecord,
  observedAtMs: number | null,
  nowMs: number,
): StockEvidenceRecord {
  const fresh = commodityObservationFreshness(observedAtMs, nowMs, record.valueType);
  return { ...record, expiry: fresh.expiryMs, status: fresh.status };
}
