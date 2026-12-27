// lib/newsApi.ts
// Thin client wrapper around /api/news (server-side RSS aggregator).
// Do NOT do RSS parsing here — the server handles it via app/api/news/route.ts

export interface LiveNewsItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  category: string;
  subCategory: string;
  time: string;
  minutesAgo: number;
  impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  tags: string[];
  isBreaking: boolean;
  isTrending: boolean;
  region: 'INDIA' | 'GLOBAL' | 'CRYPTO' | 'SPORTS';
  url: string;
  imageUrl?: string;
  pubDate: string;
}

/**
 * W4.1.2: absolute publication stamp ("26 Dec 2026, 09:42") shown
 * alongside the relative age ("3h ago") — relative-only ages are
 * unverifiable on a page a reader may open hours later. Null when the
 * wire timestamp does not parse (the caller then shows age only).
 */
export function formatAbsoluteNewsTime(pubDate: string): string | null {
  const ms = Date.parse(pubDate);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export async function fetchAllNews(): Promise<LiveNewsItem[]> {
  try {
    // region=ALL: the /news page filters regions client-side (SPORTS tab
    // included). The plain no-region aggregate is markets-only since the
    // 2026-12-27 full-tab audit (homepage panel reads that default).
    const res = await fetch('/api/news?region=ALL', {
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return (data.news as LiveNewsItem[]) || [];
  } catch (err) {
    console.error('[newsApi] fetchAllNews failed:', err);
    return [];
  }
}

export async function fetchNewsByRegion(region: string): Promise<LiveNewsItem[]> {
  try {
    const res = await fetch('/api/news?region=' + encodeURIComponent(region), {
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return (data.news as LiveNewsItem[]) || [];
  } catch (err) {
    console.error('[newsApi] fetchNewsByRegion failed:', err);
    return [];
  }
}