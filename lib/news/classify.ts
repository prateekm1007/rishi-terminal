/**
 * News classification, spam filter, and publication-time helpers.
 * Relative ages always come from the article's own publishedAt / pubDate,
 * never from fetch or ingest time.
 */

export const NEWS_CATEGORIES = [
  "Markets",
  "Economy",
  "Earnings",
  "Corporate",
  "Tech",
  "Regulation",
  "Crypto",
  "Sports",
  "Cricket",
  "IPL",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

const KNOWN = new Set<string>(NEWS_CATEGORIES);

export function isSeoSpamHeadline(headline: string): boolean {
  return /share\s+price\s+today/i.test(headline);
}

export function minutesAgoFromPubDate(pubDate: string | null | undefined, nowMs = Date.now()): number | null {
  if (!pubDate) return null;
  const ms = Date.parse(pubDate);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((nowMs - ms) / 60000));
}

export function normalizeHeadlineKey(headline: string): string {
  return headline
    .replace(/\s+[-|–—]\s+(reuters|bloomberg|pti|ani|ians)\s*$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 12)
    .join(" ");
}

export function classifyNewsCategory(
  headline: string,
  summary: string,
  hinted?: string | null,
  region?: string | null,
): string {
  if (region === "SPORTS") {
    if (hinted === "IPL" || /\bipl\b/i.test(headline + " " + summary)) return "IPL";
    return hinted === "Cricket" || hinted === "Sports" ? (hinted === "Sports" ? "Sports" : "Cricket") : "Cricket";
  }
  if (region === "CRYPTO") return "Crypto";
  if (hinted && KNOWN.has(hinted) && hinted !== "Markets") return hinted;

  const text = `${headline} ${summary}`.toLowerCase();
  // P1-6 (live audit 2026-12-28): deliberately NO keyword-Crypto branch.
  // A bitcoin headline in an INDIA/GLOBAL feed previously inflated the
  // Crypto category pill beyond the CRYPTO region count (20 vs 22).
  // Crypto FEEDS (region CRYPTO, handled above) own the Crypto category,
  // so the region pill and the category pill count the same set.
  if (/\b(ipl|cricket|bcci|wicket|test match)\b/.test(text)) return "Sports";
  if (/\b(earnings|quarterly results|q[1-4] results|profit after tax|net profit)\b/.test(text)) return "Earnings";
  if (/\b(sebi|rbi circular|regulation|regulator|compliance|penalty)\b/.test(text)) return "Regulation";
  if (/\b(rbi|inflation|cpi|gdp|fiscal|monetary policy|repo rate)\b/.test(text)) return "Economy";
  if (/\b(ai|software|startup|semiconductor|tech|it services|cyber)\b/.test(text)) return "Tech";
  if (/\b(merger|acquisition|ipo|board|ceo|corporate|shares of)\b/.test(text)) return "Corporate";
  if (hinted && KNOWN.has(hinted)) return hinted;
  return "Markets";
}
