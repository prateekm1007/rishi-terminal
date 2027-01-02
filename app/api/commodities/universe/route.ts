// app/api/commodities/universe/route.ts — Commodities unified v4.
//
//   GET /api/commodities/universe
//   → { generated_at, now_ms, rows: CommodityUniverseRow[23] }
//
// The ONE payload every Commodities surface reads (Screener, Ribbon, Snippet
// Drawer, Overview cards, Dossier hero), keyed by instrument_id. Built from
// the same quote function /api/prices/batch serves commodities through, so
// the values are identical to the price path by construction (C36: one
// snapshot per instrument). No input → nothing to validate; the response is
// public and cacheable for the quote cadence; a transport failure leaves
// nulls (UNAVAILABLE rows) — never a number. Logic lives in
// lib/commodities/universeServer (unit-tested); this file only responds.
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";
import { clientIp } from "@/lib/http/clientIp";
import { getCommodityUniverse } from "@/lib/commodities/universeServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_KEY = "commodities-universe:ip";
const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;

export async function GET(req: Request) {
  try {
    const rl = await checkRateLimit(`${RATE_KEY}:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Cache-Control": "no-store" } });
    }
    const payload = await getCommodityUniverse();
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    console.error("[/api/commodities/universe] failed:", error);
    return NextResponse.json({ error: "Commodity universe unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
