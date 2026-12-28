import { NextResponse } from 'next/server';

import { aggregateLiveNews, liveNewsFeedCount, MAX_AGE_MINUTES, type LiveNewsItem } from '@/lib/news/server';
import { researchFeedGateEnabled } from '@/lib/licensing';
import { fetchFinnhubNews } from '@/lib/ingest/keyedFeeds';
import { classifyNewsCategory, isSeoSpamHeadline, minutesAgoFromPubDate, normalizeHeadlineKey } from '@/lib/news/classify';

export const runtime = 'nodejs';
export const revalidate = 120;

// TODAY-MOVERS (2026-10-13): the RSS aggregation moved to
// lib/news/server.ts (rule 14 — the Today panel's news row needs the SAME
// live feed state; a second hand-rolled aggregation would be the same
// logic maintained twice). The route keeps its concerns: the region param,
// the response shape, the cache headers, and the rule-10 generic error
// body (pinned by test/rule10ErrorHygiene.round9.test.ts).

async function mergeResearchNews(
  rss: LiveNewsItem[],
  region: string | null,
): Promise<LiveNewsItem[]> {
  if (region === 'INDIA' || region === 'CRYPTO' || region === 'SPORTS') return rss;
  if (!researchFeedGateEnabled(process.env.DATA_MODE, process.env.ALLOW_RESEARCH_ONLY_FEEDS)) {
    return rss;
  }
  const apiKey = (process.env.FINNHUB_API_KEY ?? '').trim();
  if (!apiKey) return rss;
  try {
    const news = await fetchFinnhubNews(fetch, { apiKey, timeoutMs: 6000 });
    if (news.status !== 'LIVE') return rss;
    const seen = new Set(rss.map((item) => normalizeHeadlineKey(item.headline)));
    const extra: LiveNewsItem[] = [];
    for (const item of news.items) {
      const headline = item.headline.replace(/\\/g, '').trim();
      if (!headline || isSeoSpamHeadline(headline)) continue;
      const key = normalizeHeadlineKey(headline);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const minutesAgo = minutesAgoFromPubDate(item.observedAt) ?? 0;
      extra.push({
        id: item.id,
        headline,
        summary: item.summary ?? '',
        source: item.source ? `${item.source} · Finnhub RESEARCH` : 'Finnhub RESEARCH',
        category: classifyNewsCategory(headline, item.summary ?? '', item.category, 'GLOBAL'),
        subCategory: item.category ?? 'Markets',
        time: item.observedAt ?? '',
        minutesAgo,
        impact: 'NEUTRAL',
        tags: item.related,
        isBreaking: false,
        isTrending: false,
        region: 'GLOBAL',
        url: item.url ?? '',
        pubDate: item.observedAt ?? '',
      });
    }
    return [...extra, ...rss].sort((a, b) => a.minutesAgo - b.minutesAgo);
  } catch {
    return rss;
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const region = searchParams.get('region');

    const rss = await aggregateLiveNews(region);
    const merged = await mergeResearchNews(rss, region);
    // Public /news surface: Markets, Finance, and Sports. Other regions
    // stay off the wire.
    const all = merged.filter((item) =>
      item.region === 'INDIA' || item.region === 'GLOBAL' || item.region === 'CRYPTO' || item.region === 'SPORTS',
    );

    return NextResponse.json(
      {
        news: all,
        count: all.length,
        generatedAt: new Date().toISOString(),
        maxAgeHours: MAX_AGE_MINUTES / 60,
        feedCount: liveNewsFeedCount(region),
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=240',
        },
      }
    );
  } catch (error) {
    // Rule 10 (R9 §18): generic outward, detailed inward. The previous body
    // leaked `detail: String(error)` — upstream exception text (vendor URLs,
    // connection errors) reached the client.
    console.error('[/api/news] fetch failed:', error);
    return NextResponse.json(
      { news: [], error: 'Failed to fetch news' },
      { status: 500 }
    );
  }
}
