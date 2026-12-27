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
import { EMPTY_LIVE_MACRO } from "@/lib/macro/liveMacro";
import { fetchLiveMacro } from "@/lib/macro/liveMacroServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const fetchedAt = new Date().toISOString();
  try {
    const live = await fetchLiveMacro();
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
