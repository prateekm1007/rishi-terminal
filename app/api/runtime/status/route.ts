import { NextResponse } from "next/server";
import { researchFeedGateEnabled } from "@/lib/licensing";
import { resolveAiProvider } from "@/lib/ai/router";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function present(name: string): boolean {
  return (process.env[name] ?? "").trim().length > 0;
}

/** Public runtime flags only — never key values. */
export async function GET() {
  const cg =
    present("COINGECKO_DEMO_API_KEY") || present("COINGECKO_API_KEY");
  // v8.8.4 (ask-rishi-contract): the env-sourced chat provider label. The
  // server is the authority for WHICH provider serves chat (C2) —
  // /api/chat stamps the per-reply provider on provenance.provider, and
  // this label answers "which provider will serve my request" BEFORE one
  // is sent, so the chat surfaces' open-time notice can render it verbatim
  // instead of hardcoding a provider client-side. An id label only, never
  // a key, a base URL or a model name.
  const chatProvider = resolveAiProvider();
  return NextResponse.json(
    {
      researchFeedsEnabled: researchFeedGateEnabled(
        process.env.DATA_MODE,
        process.env.ALLOW_RESEARCH_ONLY_FEEDS,
      ),
      chatConfigured: chatProvider !== null,
      chatProvider: chatProvider?.id ?? null,
      keys: {
        FMP_API_KEY: present("FMP_API_KEY"),
        FINNHUB_API_KEY: present("FINNHUB_API_KEY"),
        ALPHA_VANTAGE_API_KEY: present("ALPHA_VANTAGE_API_KEY"),
        TWELVE_DATA_API_KEY: present("TWELVE_DATA_API_KEY"),
        CMC_API_KEY: present("CMC_API_KEY"),
        COINGECKO_DEMO_API_KEY: cg,
        CHAT_API_KEY: present("CHAT_API_KEY"),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
