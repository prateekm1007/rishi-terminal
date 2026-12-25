import { NextRequest, NextResponse } from "next/server";
import { fetchWorldBankMacro } from "@/lib/macro/worldBank";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/macro/worldbank?country=IND — World Bank annual macro
 * reference indicators (sourcing audit 2026-12-25, direction 2).
 *
 * Licence-safe: free, keyless, open data. Every value carries its
 * statistical year in the payload; annual data is cached at the edge
 * for an hour (the series move yearly, not intraday). Upstream
 * failures omit the affected indicator inside the fetcher; total
 * failure answers a generic 503 (Rule 10 — no upstream text outward).
 */
export async function GET(req: NextRequest) {
  const country = (req.nextUrl.searchParams.get("country") ?? "IND").toUpperCase();
  if (!/^[A-Z]{3}$/.test(country)) {
    return NextResponse.json({ error: "country must be a 3-letter ISO code" }, { status: 400 });
  }
  try {
    const macro = await fetchWorldBankMacro(country);
    return NextResponse.json(
      { ...macro, generatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    console.error("[macro/worldbank] fetch failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Macro reference unavailable" }, { status: 503 });
  }
}
