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
}

export interface HomeNewsBundle extends HomeNewsBentoData {
  /** P1-GLOBAL-COMMAND: "5 Things Moving Markets Today" — picked from the SAME
   *  four regional aggregations the bento reads (never a second fetcher). */
  fiveThings: FiveThing[];
}

export const EMPTY_HOME_NEWS_BENTO: HomeNewsBentoData = {
  market: [],
  finance: [],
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

export interface FiveThing extends HomeNewsHeadline {
  region: 'INDIA' | 'GLOBAL' | 'CRYPTO';
}

/** P1: pick the five things from the SAME live rows the bento splits —
 *  round-robin INDIA → GLOBAL → CRYPTO, freshest first inside each region,
 *  deduped by headline key. SPORTS is never a market mover; blank headlines
 *  are dropped, never invented. Pure. */
export function selectFiveThings(
  india: LiveNewsItem[],
  global: LiveNewsItem[],
  crypto: LiveNewsItem[],
  limit = 5,
): FiveThing[] {
  // Freshest first inside every region — the selector never assumes its
  // caller sorted (the aggregation does; the contract stays local and pure).
  const byAge = (rows: LiveNewsItem[]) => [...rows].sort((x, y) => x.minutesAgo - y.minutesAgo);
  const pools: Array<{ region: FiveThing['region']; rows: LiveNewsItem[] }> = [
    { region: 'INDIA', rows: byAge(india) },
    { region: 'GLOBAL', rows: byAge(global) },
    { region: 'CRYPTO', rows: byAge(crypto) },
  ];
  const cursors = [0, 0, 0];
  const seen = new Set<string>();
  const out: FiveThing[] = [];
  let progressed = true;
  while (out.length < limit && progressed) {
    progressed = false;
    for (let p = 0; p < pools.length && out.length < limit; p++) {
      while (cursors[p] < pools[p].rows.length) {
        const item = pools[p].rows[cursors[p]];
        cursors[p] += 1;
        progressed = true;
        const row = toHeadline(item);
        if (!row) continue;
        const key = (item.headline ?? '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ ...row, region: pools[p].region });
        break;
      }
    }
  }
  return out;
}

/**
 * Split live RSS rows into the homepage's two public columns. Sports was
 * removed from the terminal's customer surfaces by founder order
 * (v8.8.4 live audit, 2026-01-01 — supersedes the 2026-12-28 ALL-includes-
 * Sports override): the SPORTS aggregate is no longer fetched for the
 * bento, so sports rows never enter this data. The API
 * (lib/news/server.ts) still serves the SPORTS region as a data endpoint.
 */
export function splitHomeNewsBento(
  india: LiveNewsItem[],
  global: LiveNewsItem[],
  crypto: LiveNewsItem[],
): HomeNewsBentoData {
  const finance = [...global, ...crypto].sort((a, b) => a.minutesAgo - b.minutesAgo);
  return {
    market: takeHeadlines(india),
    finance: takeHeadlines(finance),
  };
}

export const EMPTY_HOME_NEWS_BUNDLE: HomeNewsBundle = { ...EMPTY_HOME_NEWS_BENTO, fiveThings: [] };

export async function loadHomeNewsBento(): Promise<HomeNewsBundle> {
  try {
    const [india, global, crypto] = await Promise.all([
      aggregateLiveNews("INDIA"),
      aggregateLiveNews("GLOBAL"),
      aggregateLiveNews("CRYPTO"),
    ]);
    return {
      ...splitHomeNewsBento(india, global, crypto),
      fiveThings: selectFiveThings(india, global, crypto),
    };
  } catch {
    return EMPTY_HOME_NEWS_BUNDLE;
  }
}
