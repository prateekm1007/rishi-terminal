// GET /api/ingest/licence-safe/status — the per-feed status chip source
// for the licence-safe lane (c3aa9bc6). Read-only and public: it serves
// verdicts + latest values ONLY for feeds the register marks
// public-eligible (lib/licensing.ts); unlicensed/keyless feeds report
// their gate state with no values. DB failure → 503 UNAVAILABLE with the
// same verdict shape (fail closed, no fabricated freshness — C18).
import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import { buildFreshnessReport } from "@/lib/ingest/freshness";
import { configuredEnvNames } from "@/lib/ingest/configuredEnv";
import { feedPublicEligible, feedResearchServeEligible, researchFeedGateEnabled } from "@/lib/licensing";
import { KEYED_PROVIDERS } from "@/lib/ingest/keyedFeeds";
import { probeResearchStatusLatest } from "@/lib/ingest/researchStatusProbe";
import { STOCKS } from "@/data/stocks";
import { getFundamentalsOverlay } from "@/lib/screener/liveOverlay";
import { overlayVerdict } from "@/lib/screener/overlayVerdict";
import { summarizeOverlayCoverage } from "@/lib/screener/overlayCoverage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * #688 runtime fundamentals-overlay coverage gauge. `symbols` is the raw
 * live Map size; the remaining fields are the pure coverage summary over
 * STOCKS scored through the real overlayVerdict. The overlay is independent
 * of the licence-safe DB path, so the gauge is read once up front and added
 * to BOTH response branches; a gauge failure degrades to zeros and can never
 * change this route's auth, status code or existing fields.
 */
interface FundamentalsOverlayGauge {
  symbols: number;
  total: number;
  overlayKeys: number;
  byDataQuality: Record<string, number>;
  seedOnly: number;
}

const EMPTY_OVERLAY_GAUGE: FundamentalsOverlayGauge = {
  symbols: 0,
  total: 0,
  overlayKeys: 0,
  byDataQuality: {},
  seedOnly: 0,
};

async function readFundamentalsOverlayGauge(): Promise<FundamentalsOverlayGauge> {
  try {
    const overlay = await getFundamentalsOverlay();
    const summary = summarizeOverlayCoverage(STOCKS, overlay, overlayVerdict);
    return { symbols: overlay.size, ...summary };
  } catch {
    return { ...EMPTY_OVERLAY_GAUGE, byDataQuality: {} };
  }
}

interface ObservationRow {
  feed_id: string;
  symbol: string;
  period: string;
  value: number | string | null;
  unit: string;
  currency: string | null;
  observed_at: string | null;
  fetched_at: string;
}

export async function GET() {
  const asOf = new Date().toISOString();
  // #688: live fundamentals-overlay coverage (read before the DB try so the
  // same gauge rides the 503 branch — the overlay does not depend on the DB).
  const fundamentalsOverlay = await readFundamentalsOverlayGauge();
  // Every keyed provider the code knows about, present-or-absent. The values
  // are never read out — only the presence of a non-empty env var (the gate
  // `buildFreshnessReport` uses). KEYED_PROVIDERS is the single census, so a
  // key wired into a fetcher but missing here cannot quietly stay invisible.
  // Names-only provider-key presence for operator verification (no values).
  // Two views of the same fact, from ONE rule (lib/ingest/configuredEnv):
  // `configuredEnv` is the flat name list, `providers` says what each key buys.
  const configuredEnv = configuredEnvNames(process.env);
  const presentEnv = new Set<string>(configuredEnv);
  const researchGate = researchFeedGateEnabled(
    process.env.DATA_MODE,
    process.env.ALLOW_RESEARCH_ONLY_FEEDS,
  );
  const providers = KEYED_PROVIDERS.map((p) => ({
    envVar: p.envVar,
    feedId: p.feedId,
    configured: presentEnv.has(p.envVar),
    headerAuth: p.headerAuth,
    enables: p.enables,
    docsUrl: p.docsUrl,
  }));
  try {
    const db = getAdminSupabase();
    const { data, error } = await db
      .from("licence_safe_observations")
      .select("feed_id,symbol,period,value,unit,currency,observed_at,fetched_at")
      .order("fetched_at", { ascending: false })
      .limit(1000);
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as ObservationRow[];
    const inputs = new Map<string, { feedId: string; lastFetchedAt: string; lastObservedAt: string | null }>();
    const latestByFeed = new Map<string, ObservationRow[]>();
    for (const r of rows) {
      const cur = inputs.get(r.feed_id);
      const lastFetchedAt = !cur || r.fetched_at > cur.lastFetchedAt ? r.fetched_at : cur.lastFetchedAt;
      const lastObservedAt =
        r.observed_at !== null && (cur?.lastObservedAt == null || r.observed_at > cur.lastObservedAt)
          ? r.observed_at
          : (cur?.lastObservedAt ?? r.observed_at);
      inputs.set(r.feed_id, { feedId: r.feed_id, lastFetchedAt, lastObservedAt });
      const list = latestByFeed.get(r.feed_id) ?? [];
      if (list.length < 8) list.push(r);
      latestByFeed.set(r.feed_id, list);
    }

    const researchLatest = await probeResearchStatusLatest(process.env);
    for (const [feedId, rows] of researchLatest) {
      if (rows.length === 0) continue;
      const last = rows[0];
      inputs.set(feedId, {
        feedId,
        lastFetchedAt: last.fetchedAt,
        lastObservedAt: last.observedAt,
      });
    }

    const report = buildFreshnessReport([...inputs.values()], new Date(), presentEnv, researchGate);
    const feeds = report.map((v) => ({
      ...v,
      latest: feedPublicEligible(v.feedId, presentEnv)
        ? (latestByFeed.get(v.feedId) ?? []).map((r) => ({
            symbol: r.symbol,
            period: r.period,
            value: typeof r.value === "string" ? Number(r.value) : r.value,
            unit: r.unit,
            currency: r.currency,
            observedAt: r.observed_at,
            fetchedAt: r.fetched_at,
          }))
        : feedResearchServeEligible(v.feedId, presentEnv, researchGate)
          ? (researchLatest.get(v.feedId) ?? [])
          : [],
    }));

    return NextResponse.json(
      { status: "OK", db: true, asOf, configuredEnv, feeds, providers, fundamentalsOverlay },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (e) {
    console.error("[licence-safe/status] failed:", e instanceof Error ? e.message : e);
    const report = buildFreshnessReport([], new Date(), presentEnv, researchGate);
    return NextResponse.json(
      { status: "UNAVAILABLE", db: false, asOf, configuredEnv, feeds: report.map((v) => ({ ...v, latest: [] })), providers, fundamentalsOverlay },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
