import { NextResponse } from "next/server";
import { fetchEcbReference } from "@/lib/fx/ecbReference";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/fx/reference — honest daily ECB reference FX (not tradable quotes).
// 200 when LIVE, 503 when UNAVAILABLE (fail-closed, no fabricated rates).
export async function GET() {
  const r = await fetchEcbReference();
  return NextResponse.json(r, {
    status: r.status === "LIVE" ? 200 : 503,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
