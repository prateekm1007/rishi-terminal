// app/api/v1/stocks/screener/export.csv/route.ts — stocks-unified-v9 §3.4/§6:
// the screener's CSV export.
//
//   GET /api/v1/stocks/screener/export.csv?<the page's own params>
//
//   - accepts exactly the params /stocks reads (q, sector, preset, sort, dir,
//     maxPe, minRoe) and runs the page's own query pipeline over the FULL
//     universe, so the file is precisely the filtered, sorted table
//   - RFC-4180 with a UTF-8 BOM (the spec's requirement so Excel opens ₹ and
//     diacritics); the BOM is in the download body only, never in a repo file
//   - invalid params → 400 before any work; per-IP rate limit (fails open)
//   - prices come from the shared quote cache + NSE session only (C18): a row
//     with no observation exports an empty price cell, never a guessed one
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { parseStocksParams } from "@/lib/screener/query";
import { buildScreenerExportCsv } from "@/lib/stocksUnified/server";
import { queryObject, refuseWhenRateLimited, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 30;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-export:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const { query } = parseStocksParams(queryObject(req.url));
    const csv = await buildScreenerExportCsv(query);
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="rishi-stocks-screener.csv"',
        "cache-control": SU_NO_STORE,
      },
    });
  } catch (error) {
    console.error("[/api/v1/stocks/screener/export.csv] failed:", error);
    return new Response("Export unavailable", { status: 503, headers: { "content-type": "text/plain", "cache-control": SU_NO_STORE } });
  }
}
