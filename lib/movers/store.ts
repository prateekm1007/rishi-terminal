// lib/movers/store.ts — LIVE-TODAY (founder order, 2026-10-13): the
// market_movers persistence (migration 033) — the warmer WRITES the last
// computed snapshot, the homepage's ISR regeneration READS it (one cheap
// query, the same class as initialPriceSnapshot — never a vendor fetch
// in the render path, the Y1 contract).
//
// Write semantics: full replace (the table is ≤ 2×limit rows). A stale
// list must never linger beside a fresh one — replace-both-kinds or
// leave the previous snapshot whole. Idempotent by design: a retried
// warmer tick writes the same snapshot again.
//
// Read semantics: null when no meta row exists (the honest "not
// generated yet" state — the panel renders its empty copy, never a
// fabricated list).

import 'server-only';

import { z } from "zod";

import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import { filterQuarantinedRows, isQuarantinedMover } from "./quarantine";
import type { LivePick, MoversDerivation, MoversSnapshot, MoverRow } from "./types";

const META_ID = 1;

/**
 * Issue #687 (auditor P1): the ONE movers snapshot finalization filter at the
 * persistence boundary. The quarantine is applied to all three ranked lists
 * and to the Stock-of-the-Day pick. List order and each surviving row's
 * producer-assigned `rank` are preserved — a removed row leaves its rank slot
 * absent rather than silently re-ranking the producer's ordering (the
 * quarantine is an exclusion, not a new computation). Universe/coverage
 * counts are deliberately NOT decremented: the symbols were genuinely
 * observed this session; one is merely held back from serving.
 *
 * Pure and total so the write path (before persist) and the read path (on
 * every served snapshot, cleaning rows written by older ticks) share the
 * exact same rule.
 */
export function sanitizeMoversSnapshot(snap: MoversSnapshot): MoversSnapshot {
  const gainers = filterQuarantinedRows(snap.gainers).kept;
  const losers = filterQuarantinedRows(snap.losers).kept;
  const movers = filterQuarantinedRows(snap.movers).kept;
  const pick = snap.pick && isQuarantinedMover(snap.pick.symbol) ? null : snap.pick;
  return { ...snap, gainers, losers, movers, pick };
}

interface MetaRow {
  derivation: MoversDerivation;
  universe_observed: number | null;
  movers_derivation: string | null;
  movers_universe_observed: number | null;
  nse_universe: string | null;
  pick: unknown;
  written_at: string;
}

/** TODAY-FULL: the pick column is jsonb — validated on read (a
 * malformed cell is the honest null, never a partial pick). changeAbs
 * is optional so a pre-044 pick cell still parses. */
const livePickSchema = z.object({
  symbol: z.string().min(1).max(24),
  name: z.string().nullable(),
  price: z.number().positive(),
  changePct: z.number().nullable(),
  changeAbs: z.number().nullable().optional(),
  volume: z.number().nullable(),
  turnover: z.number().positive(),
  source: z.string().nullable(),
  observedAt: z.string().nullable(),
  universeObserved: z.number().int().nonnegative(),
});

function pickFromCell(cell: unknown): LivePick | null {
  const parsed = livePickSchema.safeParse(cell);
  return parsed.success ? parsed.data : null;
}

interface MoverDbRow {
  kind: "gainer" | "loser" | "mover";
  rank: number;
  symbol: string;
  name: string | null;
  price: number;
  change_pct: number | null;
  change_abs?: number | null;
  volume: number | null;
  source: string | null;
  observed_at: string | null;
}

function toDbRow(r: MoverRow): MoverDbRow {
  return {
    kind: r.kind,
    rank: r.rank,
    symbol: r.symbol,
    name: r.name,
    price: r.price,
    change_pct: r.changePct,
    // P0 (live audit 2026-12-28): the row's NATIVE absolute move rides
    // beside the percent. Without it the panel back-calculated Δ₹ from
    // the rounded percent — implying impossible non-tick previous
    // closes. Dropped (with a graceful retry) when migration 044 has
    // not landed yet.
    change_abs: r.changeAbs ?? null,
    volume: r.volume,
    source: r.source,
    observed_at: r.observedAt,
  };
}

/** Migration 044 guard: the same graceful pattern quoteCache uses for
 *  quote_cache.change_abs (043). One process-cached probe — a deploy
 *  that lands before the migration never fails the warmer, and once
 *  the column exists the native Δ₹ flows through. */
let changeAbsColumnPromise: Promise<boolean> | null = null;
async function marketMoversHasChangeAbs(): Promise<boolean> {
  if (!changeAbsColumnPromise) {
    changeAbsColumnPromise = (async () => {
      try {
        const db = getAdminSupabase();
        const { error } = await db
          .from("market_movers")
          .select("change_abs")
          .limit(1);
        if (!error) return true;
        return !/change_abs/i.test(String(error.message ?? ""));
      } catch {
        return false;
      }
    })();
  }
  return changeAbsColumnPromise;
}

/** Full-replace write of one snapshot (rows + meta). Throws on failure —
 * the warmer catches and discloses; a failed write leaves the previous
 * snapshot whole. */
export async function writeMoversSnapshot(snap: MoversSnapshot): Promise<void> {
  const db = getAdminSupabase();
  // #687: never persist a quarantined mover row or pick. The read path also
  // filters, so a snapshot written by an older tick is cleaned on serve.
  const safe = sanitizeMoversSnapshot(snap);
  // P0 (2026-12-28): include change_abs only when the column exists —
  // a pre-migration deploy writes the legacy shape instead of failing.
  const withChangeAbs = await marketMoversHasChangeAbs();
  const rows = [...safe.gainers, ...safe.losers, ...safe.movers].map((r) => {
    const row = toDbRow(r);
    if (!withChangeAbs) delete row.change_abs;
    return { ...row, written_at: safe.writtenAt };
  });
  // Full replace, rows first then meta: a reader that sees new meta
  // always finds the matching rows already in place.
  const del = await db.from("market_movers").delete().neq("kind", ""); // all rows
  if (del.error) throw new Error(del.error.message);
  if (rows.length > 0) {
    const ins = await db.from("market_movers").insert(rows);
    if (ins.error) throw new Error(ins.error.message);
  }
  const metaUpsert = await db
    .from("market_movers_meta")
    .upsert({
      id: META_ID,
      derivation: safe.derivation,
      universe_observed: safe.universeObserved,
      movers_derivation: safe.moversDerivation,
      movers_universe_observed: safe.moversUniverseObserved,
      nse_universe: safe.nseUniverse,
      pick: safe.pick,
      written_at: safe.writtenAt,
    });
  if (metaUpsert.error) throw new Error(metaUpsert.error.message);
}

/**
 * The last written snapshot, or null when none exists / the read fails
 * (both are the honest "not generated yet" state for the panel — an
 * infrastructure failure must never block the homepage render).
 */
const MOVER_COLUMNS = "kind, rank, symbol, name, price, change_pct, change_abs, volume, source, observed_at";
const MOVER_COLUMNS_LEGACY = "kind, rank, symbol, name, price, change_pct, volume, source, observed_at";

/** The read path's graceful 044 guard: the same retry pattern the
 *  quoteCache read uses for its own change_abs column. */
function missingChangeAbsColumn(message: unknown): boolean {
  return typeof message === "string" && /change_abs/i.test(message);
}

export async function readMoversSnapshot(): Promise<MoversSnapshot | null> {
  try {
    const db = getAdminSupabase();
    const metaRes = await db
      .from("market_movers_meta")
      .select("derivation, universe_observed, movers_derivation, movers_universe_observed, nse_universe, pick, written_at")
      .eq("id", META_ID)
      .maybeSingle();
    if (metaRes.error) throw new Error(metaRes.error.message);
    const meta = metaRes.data as MetaRow | null;
    if (!meta) return null;

    const rowsRes = await db
      .from("market_movers")
      .select(MOVER_COLUMNS)
      .order("kind", { ascending: true })
      .order("rank", { ascending: true });
    const rowsResult = rowsRes.error && missingChangeAbsColumn(rowsRes.error.message)
      ? await db
          .from("market_movers")
          .select(MOVER_COLUMNS_LEGACY)
          .order("kind", { ascending: true })
          .order("rank", { ascending: true })
      : rowsRes;
    if (rowsResult.error) throw new Error(rowsResult.error.message);

    const toRow = (r: Record<string, unknown>): MoverRow => ({
      kind: r.kind === "loser" ? "loser" : r.kind === "mover" ? "mover" : "gainer",
      rank: Number(r.rank),
      symbol: String(r.symbol),
      name: r.name == null ? null : String(r.name),
      price: Number(r.price),
      changePct: r.change_pct == null ? null : Number(r.change_pct),
      changeAbs: r.change_abs == null ? null : Number(r.change_abs),
      volume: r.volume == null ? null : Number(r.volume),
      source: r.source == null ? null : String(r.source),
      observedAt: r.observed_at == null ? null : String(r.observed_at),
    });

    const all = (rowsResult.data ?? []).map(toRow);
    // #687: filter on READ too — this cleans quarantined rows/picks that an
    // older warmer tick already persisted before the write-side guard shipped.
    const snapshot: MoversSnapshot = {
      gainers: all.filter((r) => r.kind === "gainer"),
      losers: all.filter((r) => r.kind === "loser"),
      movers: all.filter((r) => r.kind === "mover"),
      moversDerivation: meta.movers_derivation === "computed" ? "computed" : null,
      moversUniverseObserved: meta.movers_universe_observed,
      derivation: meta.derivation === "nse" ? "nse" : "computed",
      nseUniverse: meta.nse_universe == null ? null : String(meta.nse_universe),
      pick: pickFromCell(meta.pick),
      universeObserved: meta.universe_observed,
      writtenAt: String(meta.written_at),
    };
    return sanitizeMoversSnapshot(snapshot);
  } catch (e) {
    console.error("[movers/store] read failed:", e instanceof Error ? e.message : e);
    return null;
  }
}
