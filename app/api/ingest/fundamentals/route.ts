// INGEST_FUNDAMENTALS_V1 (audit 2026-12-27 C3)
import { NextRequest, NextResponse } from "next/server";
import { requireCronAuth } from "../../../../lib/auth/cron";
import {
  refreshFundamentalsOverlay,
  refreshSymbols,
  fundamentalsOverlayStats,
  REFRESH_BATCH_SIZE,
} from "../../../../lib/screener/liveOverlay";
import { MASTER_STOCK_LIST } from "../../../../data/stocks/master-list";
import { STOCKS } from "../../../../data/stocks";
import { normalizeSymbolInput } from "@/lib/registry/validateInput";

export const runtime = "nodejs";

/**
 * POST /api/ingest/fundamentals
 *
 * Advances the live-fundamentals overlay (lib/screener/liveOverlay) — the
 * ONE live fundamentals source every list surface resolves through, so the
 * screener table, stat pills, verdict gate and the stock detail page all
 * read the same numbers (the C3 contradiction's fix).
 *
 * Modes:
 *   - default (cursor batch): fetches the next REFRESH_BATCH_SIZE symbols
 *     in founder-priority order, one bounded politeness batch per call.
 *     Cron cadence fills the 944-symbol universe over successive runs.
 *   - { symbols: [...] }: refresh specific registry-known symbols.
 *
 * Storage policy: scraped fundamentals are NOT persistable
 * (lib/cache/storageRights) — the overlay lives in the serving process,
 * refreshed on schedule. Failures are honest misses (seed row stays,
 * verdicts stay suppressed by the data-quality gate).
 */
async function run(req: NextRequest) {
  const denied = requireCronAuth(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}) as { symbols?: unknown });
  const requested = Array.isArray((body as { symbols?: unknown }).symbols)
    ? ((body as { symbols: unknown[] }).symbols as unknown[])
    : null;

  if (requested) {
    const valid = requested
      .filter((s): s is string => typeof s === "string")
      .map((s) => normalizeSymbolInput(s)?.toUpperCase())
      .filter((s): s is string => !!s && !!STOCKS[s])
      .slice(0, 25);
    const fetched = await refreshSymbols(valid);
    return NextResponse.json({
      ok: true,
      mode: "symbols",
      requested: valid,
      fetched,
      stats: fundamentalsOverlayStats(),
    });
  }

  const refreshed = await refreshFundamentalsOverlay();
  return NextResponse.json({
    ok: true,
    mode: "cursor-batch",
    batchSize: REFRESH_BATCH_SIZE,
    refreshed,
    stats: fundamentalsOverlayStats(),
    // The priority order the cursor walks (large caps first) — diagnostics
    // for operators watching the overlay fill up.
    universeHead: MASTER_STOCK_LIST.slice(0, 12),
  });
}

export async function POST(req: NextRequest) { return run(req); }
export async function GET(req: NextRequest) { return run(req); }
