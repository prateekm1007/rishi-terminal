import { NextResponse } from 'next/server';
import { fetchLivePrice } from '@/lib/livePrice';
import { absChangeFromPercent } from '@/lib/pricePresentation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PAIRS = [
  { pair: 'USD/INR' },
  { pair: 'EUR/INR' },
  { pair: 'GBP/INR' },
  { pair: 'JPY/INR' },
];

/**
 * Audit C2 (2026-12-25) — ONE FX source per symbol across pulse/forex/API.
 *
 * This route previously ran a private Yahoo-chart fetcher computing its
 * % from the chart window's previous close, while /forex read the canonical
 * /api/prices/batch → lib/livePrice.fetchLivePrice. Two previous-close
 * bases produced two different change %s for the same pair on the same
 * day (USD/INR, EUR/INR, GBP/INR all disagreed). The route now rides
 * fetchLivePrice itself — the exact fetcher the batch route serves
 * /forex from — so rate, percent, status, source and observation time
 * are the same observation on every surface.
 *
 * Row semantics (C36 discipline): `changePct` is the observation's own
 * changePercent24h; the absolute `change` is the sanctioned
 * absChangeFromPercent derivation from that same (price, pct) pair —
 * never the percent aliased, never a second previous-close computation.
 * A price-only observation (percent undisclosed) serves its rate with
 * change/changePct null. No usable price → the row is omitted (the
 * page's unavailable state covers it), never a zero-filled fake.
 */
export async function GET() {
  try {
    const results = await Promise.allSettled(
      PAIRS.map((p) => fetchLivePrice(p.pair)),
    );

    const currencies = PAIRS.map((p, i) => {
      const r = results[i];
      if (r.status === 'rejected' || r.value === null) return null;
      const obs = r.value;
      if (typeof obs.price !== 'number' || !Number.isFinite(obs.price) || obs.price <= 0) return null;

      const pct =
        typeof obs.changePercent24h === 'number' && Number.isFinite(obs.changePercent24h)
          ? obs.changePercent24h
          : null;
      const abs = pct === null ? null : absChangeFromPercent(obs.price, pct);

      const trend =
        pct === null || pct === undefined
          ? null
          : pct > 0.15
            ? 'weakening'
            : pct < -0.15
              ? 'strengthening'
              : 'stable';

      const volatility =
        pct === null || pct === undefined
          ? null
          : Math.abs(pct) > 0.5
            ? 'high'
            : Math.abs(pct) > 0.2
              ? 'medium'
              : 'low';

      const signal =
        pct === null || pct === undefined
          ? null
          : p.pair === 'USD/INR'
            ? pct > 0.3
              ? 'INR under pressure — dollar strength. Watch RBI intervention at key levels.'
              : pct < -0.3
                ? 'INR strengthening — positive for importers and rate-sensitive sectors.'
                : 'USD/INR range-bound. RBI managing volatility within comfort zone.'
            : p.pair === 'EUR/INR'
              ? 'EUR/INR move driven by ECB policy and global risk appetite.'
              : p.pair === 'GBP/INR'
                ? 'GBP/INR influenced by UK macro data and BoE stance.'
                : 'JPY/INR — watch yen carry trade unwind risk impacting EM flows.';

      return {
        pair: p.pair,
        rate: obs.price,
        change: abs === null ? null : parseFloat(abs.toFixed(4)),
        changePct: pct === null ? null : parseFloat(pct.toFixed(3)),
        trend,
        volatility,
        signal,
        // Provenance rides along verbatim (additive): the same fields
        // /api/prices/batch serves /forex with.
        status: obs.status ?? null,
        source: obs.source ?? null,
        observedAt: obs.observedAt ?? null,
      };
    }).filter((row): row is NonNullable<typeof row> => row !== null);

    return NextResponse.json(
      { currencies, generatedAt: new Date().toISOString() },
      // No CDN caching: fetchLivePrice already coalesces + reuses
      // observations in-process, identically for every surface. A shared
      // s-maxage cache would re-open a divergence window vs /forex.
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    // Rule 10: generic outward, detail server-side only.
    console.error('[pulse/currency] fetch failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Currency rates unavailable' },
      { status: 503 },
    );
  }
}
