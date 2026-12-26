import { NextResponse } from "next/server";
import {
  fetchEcbReference,
  unavailableEcbReference,
} from "@/lib/fx/ecbReference";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/fx/reference — daily ECB reference rates, never tradable quotes.
// The adapter delegates acquisition and independent reconciliation to #527.
export async function GET() {
  try {
    const result = await fetchEcbReference();
    return NextResponse.json(result, {
      status: result.status === "LIVE" ? 200 : 503,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch {
    // Keep an unexpected adapter failure fail-closed and outward-generic.
    return NextResponse.json(unavailableEcbReference(), {
      status: 503,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }
}
