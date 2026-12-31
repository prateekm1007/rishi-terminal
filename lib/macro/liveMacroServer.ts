/**
 * PR-2 (server) — stored-observation fetchers for the live macro overlay.
 * Split from lib/macro/liveMacro.ts: that module is imported by the client
 * /pulse page, and supabaseAdmin's `server-only` guard must never enter the
 * client graph (it broke the Docker/CI production build). Import this file
 * ONLY from route handlers and other server modules.
 */
import "server-only";
import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import {
  EMPTY_LIVE_MACRO,
  finiteValue,
  liveMacroFromRows,
  type LiveMacro,
  type LiveMacroDb,
} from "./liveMacro";

const ROW_COLS = "feed_id,symbol,period,value,unit,observed_at,fetched_at";
const MACRO_SYMBOLS = [
  "IN.FI.RES.TOTL.CD",
  "IN.BN.CAB.XOKA.GD.ZS",
  "INDIRLTLT01STM",
  "FEDFUNDS",
  "CPIAUCSL",
  "DGS2",
  "DGS5",
  "DGS10",
  "DGS30",
];

/** Latest stored FRED observation for one series — the US-yield fallback. */
export async function fetchStoredFredYield(
  seriesId: string,
  db?: LiveMacroDb,
): Promise<{ value: number; observedAt: string | null } | null> {
  try {
    const client = (db ?? (getAdminSupabase() as unknown as LiveMacroDb));
    const { data, error } = await client
      .from("licence_safe_observations")
      .select(ROW_COLS)
      .eq("feed_id", "fred-csv-yields")
      .eq("symbol", seriesId)
      // C36 (bond-in10ys-stale-and-fields): order by the OBSERVATION period,
      // not fetched_at. One ingest run writes every kept point of a series
      // with the same fetched_at, so a fetched_at sort breaks its ties
      // arbitrarily and the bond tile served the 2026-08-01 row while the
      // macro card (liveMacroFromRows → latestFor, max period) read the
      // 2026-11-01 row — two snapshots of one field on one page. The latest
      // PERIOD is the one canonical observation; the macro path already
      // picks exactly that.
      .order("period", { ascending: false })
      .limit(1);
    if (error || !data || data.length === 0) return null;
    const v = finiteValue(data[0].value);
    if (v === null) return null;
    return { value: v, observedAt: data[0].observed_at ?? data[0].period ?? null };
  } catch {
    return null;
  }
}

/** All PR-2 series from stored observations; DB failure → all null. */
export async function fetchLiveMacro(db?: LiveMacroDb): Promise<LiveMacro> {
  try {
    const client = (db ?? (getAdminSupabase() as unknown as LiveMacroDb));
    const { data, error } = await client
      .from("licence_safe_observations")
      .select(ROW_COLS)
      .in("symbol", MACRO_SYMBOLS)
      .order("fetched_at", { ascending: false })
      .limit(500);
    if (error || !data) return EMPTY_LIVE_MACRO;
    return liveMacroFromRows(data);
  } catch {
    return EMPTY_LIVE_MACRO;
  }
}
