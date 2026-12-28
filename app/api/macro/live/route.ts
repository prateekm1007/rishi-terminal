// GET /api/macro/live — PR-2 live Economy Plus / Pulse macro overlay.
//
// Reads the licence-safe STORED observations (World Bank + FRED lanes,
// Actions → Supabase) for the series the static editorial cards used
// to hardcode stale values for: India FX reserves, current account,
// 10Y G-Sec (FRED monthly), fed funds, US CPI, US Treasury yields.
// Fail-closed: any DB failure answers available:false with every
// value null — the client renders "—", never the stale static number
// and never a fabricated 0.
import { NextResponse } from "next/server";
import { EMPTY_LIVE_MACRO, mergeWorldBankFallback, type LiveMacroRow } from "@/lib/macro/liveMacro";
import { fetchLiveMacro } from "@/lib/macro/liveMacroServer";
import { fetchFredYields, fetchWorldBankMacro } from "@/lib/ingest/licenceSafeSources";
import { fredPolicyFromRows, mergeFredPolicyFallback, type FredPolicyRates } from "@/lib/macro/fredPolicy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live-read fallback memo: one World Bank read per WINDOW_MS, shared across
 * requests. The lane is keyless and licensed (attribution "World Bank"), but
 * it is still an upstream call — a page load must not become a fetch storm.
 */
const FALLBACK_WINDOW_MS = 10 * 60_000;
let fallbackMemo: { at: number; rows: Array<{ symbol: string; period: string; value: number | string | null }> } | null = null;

async function liveWorldBankRows(): Promise<Array<{ symbol: string; period: string; value: number | string | null }>> {
  if (fallbackMemo && Date.now() - fallbackMemo.at < FALLBACK_WINDOW_MS) return fallbackMemo.rows;
  try {
    const result = await fetchWorldBankMacro(fetch, { country: "IN" });
    const rows = result.status === "LIVE" ? result.rows : [];
    fallbackMemo = { at: Date.now(), rows };
    return rows;
  } catch {
    // Failure is not memoised: the next request may retry, and the cards stay
    // "—" until a licensed source can answer.
    return [];
  }
}

/**
 * cbef6a61 (live audit 2026-12-28): the SAME bounded-read pattern for the two
 * FRED policy series (FEDFUNDS + INDIRLTLT01STM — keyless fredgraph.csv, the
 * exact lane the Actions store runs, attribution "FRED, Federal Reserve Bank
 * of St. Louis"). One read per 10-minute window, shared across requests;
 * failure is not memoised; a stored observation always wins over the
 * fallback (mergeFredPolicyFallback). This is the input /forex/USDINR tab 2
 * derives its labelled CIP forwards from.
 */
let fredPolicyMemo: { at: number; rates: FredPolicyRates } | null = null;

async function liveFredPolicyRates(): Promise<FredPolicyRates> {
  if (fredPolicyMemo && Date.now() - fredPolicyMemo.at < FALLBACK_WINDOW_MS) return fredPolicyMemo.rates;
  try {
    const result = await fetchFredYields(fetch, { series: ["FEDFUNDS", "INDIRLTLT01STM"] });
    const rows: LiveMacroRow[] =
      result.status === "LIVE"
        ? result.rows.map((r) => ({
            feed_id: r.feedId,
            symbol: r.symbol,
            period: r.period,
            value: r.value,
            unit: r.unit,
            observed_at: r.observedAt,
            fetched_at: result.fetchedAt,
          }))
        : [];
    const rates = fredPolicyFromRows(rows);
    fredPolicyMemo = { at: Date.now(), rates };
    return rates;
  } catch {
    // Failure is not memoised; the fields stay "—" until the lane answers.
    return { fedFundsPct: null, india10yPct: null };
  }
}

export async function GET() {
  const fetchedAt = new Date().toISOString();
  try {
    let live = await fetchLiveMacro();
    // Store miss on the World Bank series → ask the licensed lane directly
    // instead of rendering "—" for data the feed can supply today.
    if (live.reservesUsdBn === null || live.currentAccountPctGdp === null) {
      live = mergeWorldBankFallback(live, await liveWorldBankRows());
    }
    // Store miss on the policy-rate pair (the monthly FRED series the 11-day
    // lane window used to miss) → one bounded keyless FRED read. Stored
    // observations always win; only nulls are filled.
    if (live.fedFundsPct === null || live.india10yPct === null) {
      live = mergeFredPolicyFallback(live, await liveFredPolicyRates());
    }
    const anyValue =
      live.reservesUsdBn !== null ||
      live.currentAccountPctGdp !== null ||
      live.india10yPct !== null ||
      live.fedFundsPct !== null ||
      live.usCpiIndex !== null ||
      Object.values(live.usYields).some((v) => v !== null);
    return NextResponse.json(
      { available: anyValue, fetchedAt, ...live },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } },
    );
  } catch {
    return NextResponse.json(
      { available: false, fetchedAt, ...EMPTY_LIVE_MACRO },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
