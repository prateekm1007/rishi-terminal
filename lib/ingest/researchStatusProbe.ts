/**
 * Live status probe for prototype-gated research feeds.
 * Storage stays off (register rows remain unlicensed / storage: false).
 * When the gate is on and a key is present, this fetches one real
 * observation per feed so /api/ingest/licence-safe/status can report
 * RESEARCH with a non-empty latest list. Failures yield an empty list.
 */

import { researchFeedGateEnabled } from "@/lib/licensing";
import { fetchFinnhubNews } from "@/lib/ingest/keyedFeeds";
import { fetchResearchQuote, type ResearchEnv, type ResearchProviderId } from "@/lib/ingest/researchFeeds";

export interface ResearchStatusRow {
  symbol: string;
  period: string;
  value: number | null;
  unit: string;
  currency: string | null;
  observedAt: string | null;
  fetchedAt: string;
}

const QUOTE_PROBES: Array<{ feedId: string; provider: ResearchProviderId; symbol: string }> = [
  { feedId: "fmp-quotes", provider: "fmp", symbol: "AAPL" },
  { feedId: "finnhub-quotes", provider: "finnhub", symbol: "AAPL" },
  { feedId: "alphavantage-quotes", provider: "alphavantage", symbol: "AAPL" },
  { feedId: "twelvedata-quotes", provider: "twelvedata", symbol: "AAPL" },
  { feedId: "coingecko-demo-crypto", provider: "coingecko-demo", symbol: "BTC" },
];

export async function probeResearchStatusLatest(
  env: ResearchEnv | NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, ResearchStatusRow[]>> {
  const out = new Map<string, ResearchStatusRow[]>();
  if (!researchFeedGateEnabled(env.DATA_MODE, env.ALLOW_RESEARCH_ONLY_FEEDS)) {
    return out;
  }

  const fetchedAt = new Date().toISOString();
  await Promise.all(
    QUOTE_PROBES.map(async ({ feedId, provider, symbol }) => {
      try {
        const res = await fetchResearchQuote(provider, symbol, {
          env: env as ResearchEnv,
          fetchImpl,
          timeoutMs: 6000,
        });
        if (res.status === "ok" && res.data && res.observedAt) {
          out.set(feedId, [{
            symbol: res.data.symbol,
            period: res.observedAt,
            value: res.data.price,
            unit: res.data.currency ?? "quote",
            currency: res.data.currency ?? null,
            observedAt: res.observedAt,
            fetchedAt,
          }]);
        }
      } catch {
        /* empty latest — fail closed */
      }
    }),
  );

  const avKey = (env.ALPHA_VANTAGE_API_KEY ?? "").trim();
  if (avKey) {
    try {
      const { fetchAlphaVantageFxRate } = await import("@/lib/ingest/keyedFeeds");
      const fx = await fetchAlphaVantageFxRate(fetchImpl, {
        apiKey: avKey,
        from: "USD",
        to: "INR",
        timeoutMs: 6000,
      });
      if (fx.status === "LIVE" && fx.rows[0]?.observedAt && typeof fx.rows[0].value === "number") {
        const row = fx.rows[0];
        out.set("alphavantage-fx", [{
          symbol: row.symbol,
          period: row.period,
          value: row.value,
          unit: row.unit,
          currency: row.currency,
          observedAt: row.observedAt,
          fetchedAt,
        }]);
      }
    } catch {
      /* empty latest */
    }
  }

  const finnhubKey = (env.FINNHUB_API_KEY ?? "").trim();
  if (finnhubKey) {
    try {
      const news = await fetchFinnhubNews(fetchImpl, { apiKey: finnhubKey, timeoutMs: 6000 });
      if (news.status === "LIVE") {
        out.set(
          "finnhub-news",
          news.items.slice(0, 8).map((item) => ({
            symbol: item.headline.slice(0, 80),
            period: item.observedAt ?? fetchedAt,
            value: null,
            unit: "headline",
            currency: null,
            observedAt: item.observedAt,
            fetchedAt,
          })),
        );
      }
    } catch {
      /* empty latest */
    }
  }

  return out;
}
