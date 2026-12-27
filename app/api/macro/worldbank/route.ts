import { NextRequest, NextResponse } from "next/server";
import { fetchWorldBankMacro } from "@/lib/ingest/licenceSafeSources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/macro/worldbank?country=IN — World Bank annual macro
 * reference for the /pulse macro tab (sourcing audit 2026-12-25,
 * reconciled #528 onto #527 @ 6621d86).
 *
 * Dedup contract: the upstream fetch/parse lives ONLY in #527's
 * canonical fetcher (lib/ingest/licenceSafeSources.fetchWorldBankMacro
 * — the same lane the Actions→Supabase ingestion runs). This route is
 * the presentation delta: latest year per indicator, presentation
 * units/scale (reserves USD → USD Bn), register attribution verbatim.
 * No upstream URL or second parser exists in this file.
 *
 * Fail-closed: a non-LIVE fetcher result answers a generic 503
 * (Rule 10 — the fetcher's reason text never rides outward).
 */
const PRESENTATION: Record<string, { unit: string; scale: number }> = {
  "NY.GDP.MKTP.KD.ZG": { unit: "% YoY", scale: 1 },
  "FP.CPI.TOTL.ZG": { unit: "% YoY", scale: 1 },
  "SL.UEM.TOTL.ZG.NE": { unit: "%", scale: 1 },
  "FR.INR.RSIN": { unit: "USD Bn", scale: 1e-9 },
  // PR-2: Economy Plus live reserves / current-account cards.
  "FI.RES.TOTL.CD": { unit: "USD Bn", scale: 1e-9 },
  "BN.CAB.XOKA.GD.ZS": { unit: "% of GDP", scale: 1 },
};

export async function GET(req: NextRequest) {
  const country = (req.nextUrl.searchParams.get("country") ?? "IN").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    return NextResponse.json({ error: "country must be a 2-letter ISO code" }, { status: 400 });
  }

  const result = await fetchWorldBankMacro(fetch, { country });
  if (result.status !== "LIVE" || result.rows.length === 0) {
    console.error("[macro/worldbank] unavailable:", result.status);
    return NextResponse.json({ error: "Macro reference unavailable" }, { status: 503 });
  }

  // Latest period per indicator code (rows carry up to 3 years each;
  // null-valued years were skipped by the fetcher already).
  const latestByCode = new Map<string, (typeof result.rows)[number]>();
  for (const row of result.rows) {
    const code = row.symbol.startsWith(`${country}.`) ? row.symbol.slice(country.length + 1) : row.symbol;
    const prev = latestByCode.get(code);
    if (!prev || row.period > prev.period) latestByCode.set(code, row);
  }

  const indicators = [...latestByCode.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, row]) => {
      const pres = PRESENTATION[code] ?? { unit: "%", scale: 1 };
      const label = typeof row.attributes.indicatorName === "string" ? row.attributes.indicatorName : code;
      return {
        code,
        label,
        unit: pres.unit,
        value: row.value === null ? null : row.value * pres.scale,
        year: Number(row.period),
        observedAt: row.observedAt,
      };
    })
    .filter((ind) => ind.value !== null && Number.isFinite(ind.value) && Number.isInteger(ind.year));

  if (indicators.length === 0) {
    return NextResponse.json({ error: "Macro reference unavailable" }, { status: 503 });
  }

  return NextResponse.json(
    {
      country,
      source: "World Bank",
      feedId: result.feedId,
      attribution: result.rows[0].attribution,
      fetchedAt: result.fetchedAt,
      indicators,
      generatedAt: new Date().toISOString(),
    },
    // Annual series: an hour at the edge is far inside the register's
    // 45-day pipeline freshness budget; the fetcher itself is no-store.
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
