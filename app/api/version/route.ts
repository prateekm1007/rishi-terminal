import { NextResponse } from "next/server";

import { resolveVersionInfo } from "@/lib/version/versionInfo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Audit 2026-12-27 (item 1): this endpoint is the identity a parity gate reads,
 * so it now says WHICH variable supplied the SHA and WHICH host it is running
 * on — two hosts agreed on nothing and no caller could tell why. The shape is
 * backward compatible: `sha` and `node` mean what they always meant, and a
 * deployment that cannot name its commit still returns the literal "unknown"
 * (the live smoke asserts a 40-hex sha, so that state stays red rather than
 * looking like an answer).
 */
export async function GET() {
  const info = resolveVersionInfo(process.env, process.version);

  return NextResponse.json(
    {
      sha: info.sha,
      shaSource: info.shaSource,
      host: info.host,
      now: new Date().toISOString(),
      node: info.node,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}
