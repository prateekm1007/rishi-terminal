import { aggregateLiveNews, type LiveNewsItem } from "@/lib/news/server";

export interface HomeNewsHeadline {
  headline: string;
  source: string;
  minutesAgo: number;
  url: string;
}

export interface HomeNewsBentoData {
  market: HomeNewsHeadline[];
  finance: HomeNewsHeadline[];
  sports: HomeNewsHeadline[];
}

export const EMPTY_HOME_NEWS_BENTO: HomeNewsBentoData = {
  market: [],
  finance: [],
  sports: [],
};

function toHeadline(item: LiveNewsItem): HomeNewsHeadline | null {
  const headline = (item.headline ?? "").trim();
  if (!headline) return null;
  return {
    headline,
    source: (item.source ?? "").trim() || "—",
    minutesAgo: Number.isFinite(item.minutesAgo) ? item.minutesAgo : 0,
    url: typeof item.url === "string" ? item.url : "",
  };
}

function takeHeadlines(items: LiveNewsItem[], limit = 3): HomeNewsHeadline[] {
  const out: HomeNewsHeadline[] = [];
  for (const item of items) {
    const row = toHeadline(item);
    if (!row) continue;
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

/** Split live RSS rows into the homepage's three public columns. */
export function splitHomeNewsBento(
  india: LiveNewsItem[],
  global: LiveNewsItem[],
  crypto: LiveNewsItem[],
  sports: LiveNewsItem[],
): HomeNewsBentoData {
  const finance = [...global, ...crypto].sort((a, b) => a.minutesAgo - b.minutesAgo);
  return {
    market: takeHeadlines(india),
    finance: takeHeadlines(finance),
    sports: takeHeadlines(sports),
  };
}

export async function loadHomeNewsBento(): Promise<HomeNewsBentoData> {
  try {
    const [india, global, crypto, sports] = await Promise.all([
      aggregateLiveNews("INDIA"),
      aggregateLiveNews("GLOBAL"),
      aggregateLiveNews("CRYPTO"),
      aggregateLiveNews("SPORTS"),
    ]);
    return splitHomeNewsBento(india, global, crypto, sports);
  } catch {
    return EMPTY_HOME_NEWS_BENTO;
  }
}
