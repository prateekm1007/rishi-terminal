import 'server-only';

/**
 * lib/markets/indexStripWarm — the index strip's scheduled refresh, carried
 * by the warm loop (issue #619, parallel-lane finding 2026-12-29: the strip
 * lost its scheduled driver when the GitHub cron was retired — the
 * EventBridge warm task ran quote slices only, and the strip filled just as
 * a side effect of manual runs).
 *
 * Same pattern as lib/screener/liveOverlay: a coalesced fire-and-forget
 * refresh the quotes-warm route kicks on slice 0 of each tick. The strip
 * itself is TWO rows (NIFTY from NSE allIndices, SENSEX from BSE's
 * realtime endpoint — the licensed sources, not the Yahoo tile), a partial
 * snapshot is real state, and a dead leg stays the honest absent row
 * (the route's own contract).
 */

import {
  deriveIndexStripSnapshot,
  fetchNiftyFromNse,
  fetchSensexFromBse,
} from '@/lib/markets/indexStrip';
import { writeIndexStripSnapshot } from '@/lib/markets/indexStripStore';
import { logIngestion } from '@/lib/services/ingestion';

let inFlight: Promise<number> | null = null;

/** One coalesced strip refresh; resolves to the row count written
 *  (0, 1 or 2 — a partial snapshot is honest state, never an error). */
export function refreshIndexStrip(): Promise<number> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const startedAt = new Date().toISOString();
    const [nifty, sensex] = await Promise.all([fetchNiftyFromNse(), fetchSensexFromBse()]);
    const snap = deriveIndexStripSnapshot(nifty, sensex, new Date().toISOString());
    await writeIndexStripSnapshot(snap);
    await logIngestion({
      job_name: 'index_strip',
      status: snap.rows.length === 2 ? 'success' : 'partial',
      records_out: snap.rows.length,
      source: 'NSE+NSEPERM/BSE',
      started_at: startedAt,
    });
    return snap.rows.length;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
