/**
 * lib/news/relevance — market-relevance faces for news items (PR-W).
 *
 * Two audit defects lived here:
 *  1. Sports items (Cricket/IPL feeds, and the static seed sports rows)
 *     carried a POSITIVE "BULLISH IMPACT" market verdict — a softball
 *     cricket result is not market intelligence. Sports items never
 *     carry a market impact, and market surfaces (the homepage news
 *     pick) exclude them.
 *  2. Region was inherited blindly from the feed: an India-search feed
 *     returning a Xerox (US-listed) headline tagged it IN INDIA. A
 *     headline naming a clearly non-India-listed company with no
 *     India-market cue is GLOBAL; an India cue in the same headline
 *     keeps it INDIA.
 */

export interface NewsRelevanceInput {
  region?: string;
  category?: string;
  subCategory?: string;
  impact?: string;
}

export function isSportsNews(item: NewsRelevanceInput): boolean {
  if (item.region === "SPORTS") return true;
  const cat = `${item.category ?? ""} ${item.subCategory ?? ""}`.toLowerCase();
  return cat.includes("cricket") || cat.includes("ipl") || cat.includes("sport");
}

/** The market impact a surface may claim for this item: sports → NEUTRAL. */
export function marketImpactFor<T extends string>(
  item: NewsRelevanceInput & { impact: T },
): T | "NEUTRAL" {
  if (isSportsNews(item)) return "NEUTRAL";
  return item.impact;
}

const NON_INDIA_LISTED = [
  "XEROX", "APPLE", "MICROSOFT", "NVIDIA", "TESLA", "META PLATFORMS",
  "ALPHABET", "AMAZON", "NETFLIX", "WALMART", "JPMORGAN", "GOLDMAN",
];
const INDIA_CUES = [
  "INDIA", "INDIAN", "NSE", "BSE", "NIFTY", "SENSEX", "RBI", "SEBI",
  "RUPEE", "INR", "MUMBAI", "DELHI",
];

export type NewsRegion = "INDIA" | "GLOBAL" | "CRYPTO" | "SPORTS";

/**
 * The region a headline may claim. Feed region stands unless the
 * headline names a non-India-listed company and carries no India cue,
 * in which case an INDIA tag corrects to GLOBAL.
 */
export function newsRegionFor(headline: string, feedRegion: string): NewsRegion {
  const base = (["INDIA", "GLOBAL", "CRYPTO", "SPORTS"].includes(feedRegion)
    ? feedRegion
    : "GLOBAL") as NewsRegion;
  if (base !== "INDIA") return base;
  const upper = headline.toUpperCase();
  const namesForeign = NON_INDIA_LISTED.some((n) => upper.includes(n));
  if (!namesForeign) return base;
  const hasIndiaCue = INDIA_CUES.some((c) => upper.includes(c));
  return hasIndiaCue ? base : "GLOBAL";
}
