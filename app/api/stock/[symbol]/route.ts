import { NextRequest, NextResponse } from 'next/server';
import { STOCKS, SEED_STATUS, SEED_CAPTURED_AT } from '@/data/stocks';
import { normalizeSymbolInput } from '@/lib/registry/validateInput'; // R5: unified input gate
import { resolveStockMetrics } from '@/lib/scoring';

/**
 * N1 (round 3): single-symbol free display record.
 *
 * The seed dataset is server-only, so client surfaces that need ONE
 * stock's full display record (the chat fallback context) fetch it here
 * instead of importing STOCKS. This is the same data /stock/[symbol]
 * already embeds in its RSC props — free display fields, never the
 * per-Rishi verdicts (those stay behind the tier-gated
 * GET /api/rishis/[symbol]).
 *
 * R5: symbol validated through the registry gate (aliases resolved).
 */

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ symbol: string }> },
) {
  const { symbol } = await params;
  const key = normalizeSymbolInput(symbol);
  if (!key) {
    return NextResponse.json({ error: 'Unknown symbol' }, { status: 404 });
  }
  const stock = STOCKS[key];
  if (!stock) {
    return NextResponse.json({ error: 'Unknown symbol' }, { status: 404 });
  }

  // COHERENCE (auditor 2026-12-25, C36): the same seed-basis resolution
  // the stock page's resolver produces, carried additively so the page
  // and this API cannot present two different truths for the same
  // symbol. No quote operand is attested here, so P/B is on the declared
  // seed basis — a cached price of unknown freshness must never divide
  // into seed book value. The raw `stock` record stays for the chat
  // consumer.
  const resolved = resolveStockMetrics(key);
  const resolvedBlock = resolved
    ? {
        pbPriceBasis: resolved.pbPriceBasis,
        pe: resolved.sourced.pe,
        pb: resolved.sourced.pb,
        roe: resolved.sourced.roe,
        roce: resolved.sourced.roce,
        mktcap: resolved.sourced.mktcap,
        bvps: resolved.sourced.bvps,
      }
    : null;

  // PR-3: the seed record's `price` is a build-time placeholder (e.g.
  // RELIANCE 2500), never an observed current price. This cached
  // seed-basis route serves price: null — the real dated price is on
  // /api/prices and the stock page's quote path. seedStatus declares
  // the basis; nothing downstream dereferences stock.price (chat
  // renders pe/roe + prompt context only).
  const servedStock = { ...stock, price: null };
  return NextResponse.json(
    {
      stock: servedStock,
      seedStatus: SEED_STATUS,
      seedCapturedAt: SEED_CAPTURED_AT,
      resolved: resolvedBlock,
    },
    {
      headers: {
        // The record is a build-time constant per symbol: safe to cache
        // hard at the edge until the dataset itself changes.
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    },
  );
}
