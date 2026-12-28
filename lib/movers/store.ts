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
import type { LivePick, MoversDerivation, MoversSnapshot, MoverRow } from "./types";

const META_ID = 1;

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

/** The percent-duplicate signature (see the read-path note below): a
 *  persisted absolute that equals the percent is a `net_price`-shaped
 *  percent, not a rupee move. Shared by the row mapper and the pick.
 *  Exported (pure) so the read-path guard is directly unit-pinned. */
export function percentDuplicateAbs(abs: number | null | undefined, pct: number | null): boolean {
  return (
    abs != null &&
    pct != null &&
    Number.isFinite(abs) &&
    Number.isFinite(pct) &&
    Math.abs(Math.abs(abs) - Math.abs(pct)) < 0.005
  );
}

function pickFromCell(cell: unknown): LivePick | null {
  const parsed = livePickSchema.safeParse(cell);
  if (!parsed.success) return null;
  const pick = parsed.data;
  if (percentDuplicateAbs(pick.changeAbs ?? null, pick.changePct)) {
    return { ...pick, changeAbs: null };
  }
  return pick;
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
  // P0 (2026-12-28): include change_abs only when the column exists —
  // a pre-migration deploy writes the legacy shape instead of failing.
  const withChangeAbs = await marketMoversHasChangeAbs();
  const rows = [...snap.gainers, ...snap.losers, ...snap.movers].map((r) => {
    const row = toDbRow(r);
    if (!withChangeAbs) delete row.change_abs;
    return { ...row, written_at: snap.writtenAt };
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
      derivation: snap.derivation,
      universe_observed: snap.universeObserved,
      movers_derivation: snap.moversDerivation,
      movers_universe_observed: snap.moversUniverseObserved,
      nse_universe: snap.nseUniverse,
      pick: snap.pick,
      written_at: snap.writtenAt,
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

    const toRow = (r: Record<string, unknown>): MoverRow => {
      const changePct = r.change_pct == null ? null : Number(r.change_pct);
      const changeAbsRaw = r.change_abs == null ? null : Number(r.change_abs);
      // P0 (live audit 2026-12-28, follow-up): snapshots written by the
      // pre-#596 warmer persisted `net_price`-shaped values in change_abs —
      // on the live-analysis-variations endpoint family that field
      // DUPLICATES THE PERCENT (nsetools' own sample: net_price 3.93 =
      // perChange 3.93), so those stored rows render "+2.02% (+2.02)".
      // A stored NSE row whose persisted absolute equals its percent (to
      // the persisted 2dp) carries the percent-duplicate signature, not a
      // rupee move: the absolute is nulled and the panel renders the
      // percent alone (#592's C36 rule). The #596 warmer derives Δ₹ from
      // the endpoint's REAL previous close (ltp − prev_price) and cannot
      // produce this collision except for prices ≈ ₹100, where
      // percent-only is the honest fallback until the next write.
      const duplicateSignature = percentDuplicateAbs(changeAbsRaw, changePct);
      return {
        kind: r.kind === "loser" ? "loser" : r.kind === "mover" ? "mover" : "gainer",
        rank: Number(r.rank),
        symbol: String(r.symbol),
        name: r.name == null ? null : String(r.name),
        price: Number(r.price),
        changePct,
        changeAbs: duplicateSignature ? null : changeAbsRaw,
        volume: r.volume == null ? null : Number(r.volume),
        source: r.source == null ? null : String(r.source),
        observedAt: r.observed_at == null ? null : String(r.observed_at),
      };
    };

    const all = (rowsResult.data ?? []).map(toRow);
    return {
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
  } catch (e) {
    console.error("[movers/store] read failed:", e instanceof Error ? e.message : e);
    return null;
  }
}
