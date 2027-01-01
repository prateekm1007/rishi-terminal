import { SITE_URL } from '@/lib/seo/site';
import 'server-only';
import { classifyNewsCategory, isSeoSpamHeadline, minutesAgoFromPubDate, normalizeHeadlineKey } from '@/lib/news/classify';

// lib/news/server.ts — the server-side RSS aggregation, extracted from
// app/api/news/route.ts (TODAY-MOVERS, 2026-10-13).
//
// WHY the move (rule 14): the Today panel's news row needs the SAME live
// feed state the /api/news route serves — a second hand-rolled aggregation
// would be the same logic maintained twice. The route keeps its concerns
// (region param, response shape, cache headers, the rule-10 generic error
// body); the aggregation itself lives here as ONE function both call.
//
// Behavior is MOVED, not changed: the same feed list, the same parsing,
// the same stale filter, the same dedupe and sort. test/rule10-
// errorHygiene.round9.test.ts pins the route's error contract; the route
// delegates to aggregateLiveNews() below.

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
  pubDate: string;
}

// Fresh-only RSS feeds. Includes direct feeds + Google News RSS query feeds.
// No API key, no payment, no quota. Age filter below removes stale feed entries.
const RSS_FEEDS = [
  // INDIA: Markets, Economy, Earnings, Corporate, Tech, Regulation
  { url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', source: 'Economic Times', category: 'Markets', region: 'INDIA' },
  { url: 'https://www.livemint.com/rss/markets', source: 'Mint Markets', category: 'Markets', region: 'INDIA' },
  { url: 'https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms', source: 'ET Economy', category: 'Economy', region: 'INDIA' },
  { url: 'https://www.livemint.com/rss/economy', source: 'Mint Economy', category: 'Economy', region: 'INDIA' },
  { url: 'https://economictimes.indiatimes.com/news/company/corporate-trends/rssfeeds/13357270.cms', source: 'ET Corporate', category: 'Corporate', region: 'INDIA' },
  { url: 'https://www.livemint.com/rss/companies', source: 'Mint Companies', category: 'Earnings', region: 'INDIA' },
  { url: 'https://economictimes.indiatimes.com/tech/rssfeeds/13357270.cms', source: 'ET Tech', category: 'Tech', region: 'INDIA' },

  { url: 'https://news.google.com/rss/search?q=India%20stock%20market%20Nifty%20Sensex%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google India Markets', category: 'Markets', region: 'INDIA' },
  { url: 'https://news.google.com/rss/search?q=RBI%20SEBI%20India%20economy%20inflation%20GDP%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google India Economy', category: 'Economy', region: 'INDIA' },
  { url: 'https://news.google.com/rss/search?q=India%20company%20earnings%20quarterly%20results%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Earnings', category: 'Earnings', region: 'INDIA' },
  { url: 'https://news.google.com/rss/search?q=SEBI%20RBI%20regulation%20markets%20India%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Regulation', category: 'Regulation', region: 'INDIA' },
  { url: 'https://news.google.com/rss/search?q=India%20corporate%20business%20companies%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Corporate', category: 'Corporate', region: 'INDIA' },
  { url: 'https://news.google.com/rss/search?q=India%20technology%20startups%20AI%20IT%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Tech', category: 'Tech', region: 'INDIA' },

  // GLOBAL: Markets, Economy, Commodities/Forex mapped to Markets
  { url: 'https://www.investing.com/rss/news.rss', source: 'Investing News', category: 'Markets', region: 'GLOBAL' },
  { url: 'https://www.investing.com/rss/stock_market_news.rss', source: 'Investing Stocks', category: 'Markets', region: 'GLOBAL' },
  { url: 'https://www.investing.com/rss/economy.rss', source: 'Investing Economy', category: 'Economy', region: 'GLOBAL' },
  { url: 'https://www.investing.com/rss/commodities.rss', source: 'Investing Commodities', category: 'Markets', region: 'GLOBAL' },
  { url: 'https://www.investing.com/rss/forex_market_news.rss', source: 'Investing Forex', category: 'Markets', region: 'GLOBAL' },

  { url: 'https://news.google.com/rss/search?q=global%20markets%20stocks%20economy%20when:1d&hl=en-US&gl=US&ceid=US:en', source: 'Google Global Markets', category: 'Markets', region: 'GLOBAL' },
  { url: 'https://news.google.com/rss/search?q=Federal%20Reserve%20inflation%20GDP%20global%20economy%20when:1d&hl=en-US&gl=US&ceid=US:en', source: 'Google Global Economy', category: 'Economy', region: 'GLOBAL' },
  { url: 'https://news.google.com/rss/search?q=gold%20oil%20commodities%20market%20when:1d&hl=en-US&gl=US&ceid=US:en', source: 'Google Commodities', category: 'Markets', region: 'GLOBAL' },

  // CRYPTO
  { url: 'https://cointelegraph.com/rss', source: 'CoinTelegraph', category: 'Crypto', region: 'CRYPTO' },
  { url: 'https://coindesk.com/arc/outboundfeeds/rss/', source: 'CoinDesk', category: 'Crypto', region: 'CRYPTO' },
  { url: 'https://cointelegraph.com/rss/tag/bitcoin', source: 'CT Bitcoin', category: 'Crypto', region: 'CRYPTO' },
  { url: 'https://cointelegraph.com/rss/tag/ethereum', source: 'CT Ethereum', category: 'Crypto', region: 'CRYPTO' },
  { url: 'https://news.google.com/rss/search?q=bitcoin%20ethereum%20crypto%20market%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Crypto', category: 'Crypto', region: 'CRYPTO' },

  // SPORTS / CRICKET / IPL
  { url: 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml', source: 'ESPNCricinfo', category: 'Cricket', region: 'SPORTS' },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/-2128818991.cms', source: 'TOI Sports', category: 'Cricket', region: 'SPORTS' },
  { url: 'https://economictimes.indiatimes.com/news/sports/rssfeeds/1564431.cms', source: 'ET Sports', category: 'Cricket', region: 'SPORTS' },
  { url: 'https://news.google.com/rss/search?q=India%20cricket%20BCCI%20match%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google Cricket', category: 'Cricket', region: 'SPORTS' },
  { url: 'https://news.google.com/rss/search?q=IPL%20cricket%20RCB%20MI%20CSK%20KKR%20when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google IPL', category: 'IPL', region: 'SPORTS' },
];

/**
 * Feed selection per region (pure — unit-tested).
 *
 * Owner override 2026-12-28: Sports is a public news surface again.
 * no region -> markets aggregate (sports excluded) for callers that still
 * want the finance default; "ALL" -> every feed including sports;
 * SPORTS -> sports feeds only; any other region -> that region only.
 */
export function selectRssFeeds(region?: string | null): typeof RSS_FEEDS {
  if (!region) return RSS_FEEDS.filter(f => f.region !== 'SPORTS');
  if (region === 'ALL') return RSS_FEEDS;
  return RSS_FEEDS.filter(f => f.region === region);
}

/** True for a bare publisher origin (no article path) — e.g.
 *  "https://m.economictimes.com" or "https://cryptoticker.io/". A link to
 *  a homepage is not an article link (live audit 2026-12-28, P1-5). */
function isBareOriginUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.pathname === '' || url.pathname === '/';
  } catch {
    return false;
  }
}

/**
 * The article link for one RSS item (pure — unit-tested).
 *
 * P0 fix (live audit 2026-12-28, "5/9 open publisher homepage"): the
 * previous version REPLACED a Google News item's redirect link with the
 * publisher's `<source url>` — that url is the publisher's HOMEPAGE, so
 * readers landed on Mint's front page instead of the article. The
 * news.google.com redirect IS the article link (it 302s to the story);
 * it is kept verbatim now. The publisher homepage is used only as a
 * LAST resort — when the item carries no usable link at all.
 *
 * Link shapes handled (live feeds vary):
 *   1. plain  <link>https://…</link>
 *   2. CDATA  <link><![CDATA[https://…]]></link>   (Mint — the homepage
 *      bento's unlinked headlines were this shape: the old regex
 *      `[^<]+` dies on the `<![CDATA[` prefix, so the url fell back to '#'
 *      and the card rendered as plain text)
 *   3. attr   <link href="https://…"/>  (Atom-style)
 *   4. fallback <guid isPermaLink="true">https://…</guid>
 */
export function articleLinkFromItemXml(itemXml: string): string {
  let link = '';
  const linkTagMatch = itemXml.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
  if (linkTagMatch && linkTagMatch[1]) {
    link = unwrapLinkValue(linkTagMatch[1]);
  }
  if (!isUsableLink(link)) {
    const hrefMatch = itemXml.match(/<link[^>]*\bhref=["']([^"']+)["']/i);
    if (hrefMatch && hrefMatch[1]) link = hrefMatch[1].trim();
  }
  if (!isUsableLink(link)) {
    const guidMatch = itemXml.match(/<guid[^>]*isPermaLink=["']?true["']?[^>]*>([\s\S]*?)<\/guid>/i);
    if (guidMatch && guidMatch[1]) link = unwrapLinkValue(guidMatch[1]);
  }
  if (!isUsableLink(link)) {
    const anyHref = itemXml.match(/href=["']([^"']+)["']/i);
    if (anyHref && anyHref[1]) link = anyHref[1].trim();
  }
  if (!isUsableLink(link)) link = '#';
  // LAST resort only: a Google News item whose redirect is somehow unusable
  // still points the reader somewhere real — the publisher's site.
  if (link === '#' && itemXml.includes('news.google.com')) {
    const sourceMatch = itemXml.match(/<source[^>]*\burl=["']([^"']+)["']/i);
    const publisher = sourceMatch?.[1]?.trim();
    if (publisher && /^https?:\/\//i.test(publisher)) return publisher;
    return link;
  }
  if (/^https?:\/\//i.test(link) && isBareOriginUrl(link)) return '#';
  return link;
}

function unwrapLinkValue(raw: string): string {
  let v = raw.trim();
  const cdata = v.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) v = cdata[1].trim();
  return v;
}

function isUsableLink(link: string | undefined | null): link is string {
  return typeof link === 'string' && /^https?:\/\/\S+$/i.test(link.trim());
}

const MAX_AGE_MINUTES = 48 * 60;

function parseMinutesAgo(pubDate: string): number {
  try {
    const pub = new Date(pubDate);
    if (isNaN(pub.getTime())) return 99999;
    return Math.floor((Date.now() - pub.getTime()) / 60000);
  } catch {
    return 99999;
  }
}

// Mojibake repair (remediation T15).
//
// RSS/HTML sources are sometimes decoded as cp1252/latin-1 when they are
// actually UTF-8, producing sequences like "\u00e2\u20ac\u201d" for an em dash.
// Generic repair: any run of characters that all map to cp1252 bytes is
// re-decoded as UTF-8 when that yields a strictly better (replacement-free,
// different) string. This covers curly quotes, dashes, ellipsis, the rupee
// sign, bullets, trademark/copyright/degree signs and every C2/C3-prefixed
// accented letter, without enumerating each case.
// Patterns are written with unicode escapes so this file itself stays free
// of mojibake (validate:encoding and the CI grep scan every .ts file).
const CP1252_MAP: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026,
  0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
  0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019,
  0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153,
  0x9e: 0x017e, 0x9f: 0x0178,
};

const MOJIBAKE_RUN_RE = /[\u0080-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201d\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]{2,}/g;

function charToCp1252Byte(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code >= 0x00 && code <= 0xff) return code;
  for (const [byte, unicode] of Object.entries(CP1252_MAP)) {
    if (unicode === code) return Number(byte);
  }
  return -1;
}

function decodeMojibakeRun(run: string): string | null {
  const bytes: number[] = [];
  for (const ch of run) {
    const b = charToCp1252Byte(ch);
    if (b < 0) return null;
    bytes.push(b);
  }
  const decoded = Buffer.from(bytes).toString("utf8");
  if (decoded.includes("\ufffd")) return null;  // not valid UTF-8 after re-encode
  if (decoded === run) return null;             // no improvement
  return decoded;
}

function fixMojibake(s: string): string {
  return s.replace(MOJIBAKE_RUN_RE, (run) => decodeMojibakeRun(run) ?? run);
}


function decodeHtml(input: string): string {
  // Step 1: fix UTF-8 mojibake first
  let result = fixMojibake(input);

  // Step 2: decode named HTML entities
  result = result
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    // Curly quotes (named)
    .replace(/&#8216;/g, '\u2018')
    .replace(/&#8217;/g, '\u2019')
    .replace(/&#8220;/g, '\u201c')
    .replace(/&#8221;/g, '\u201d')
    // Dashes
    .replace(/&#8211;/g, '\u2013')
    .replace(/&#8212;/g, '\u2014')
    // Ellipsis
    .replace(/&#8230;/g, '\u2026')
    // Currency
    .replace(/&#8377;/g, '\u20b9')
    .replace(/&#x20B9;/gi, '\u20b9')
    .replace(/&#8364;/g, '\u20ac')
    .replace(/&#163;/g, '\u00a3')
    .replace(/&#165;/g, '\u00a5')
    .replace(/&#36;/g, '$')
    // Symbols
    .replace(/&#8226;/g, '\u2022')
    .replace(/&#169;/g, '\u00a9')
    .replace(/&#174;/g, '\u00ae')
    .replace(/&#8482;/g, '\u2122')
    .replace(/&#176;/g, '\u00b0');

  // Step 3: generic numeric entity decoder (catches anything above missed)
  result = result.replace(/&#(\d+);/g, (_m: string, dec: string) => {
    const code = parseInt(dec, 10);
    return (code > 31 && code < 1114111) ? String.fromCodePoint(code) : '';
  });

  // Step 4: hex entity decoder
  result = result.replace(/&#x([0-9A-Fa-f]+);/g, (_m: string, hex: string) => {
    const code = parseInt(hex, 16);
    return (code > 31 && code < 1114111) ? String.fromCodePoint(code) : '';
  });

  return result.trim();
}

function extractTag(xml: string, tag: string): string {
  const open = '<' + tag;
  const close = '</' + tag + '>';
  const start = xml.indexOf(open);
  if (start === -1) return '';
  const contentStart = xml.indexOf('>', start);
  if (contentStart === -1) return '';
  const end = xml.indexOf(close, contentStart);
  if (end === -1) return '';

  let content = xml.slice(contentStart + 1, end).trim();

  if (content.startsWith('<![CDATA[') && content.endsWith(']]>')) {
    content = content.slice(9, content.length - 3).trim();
  }

  content = decodeHtml(content);

  content = content
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return content;
}

// P4-SECONDARY-ROUTES: snippet backfill. The normaliser parsed only
// <description>; when a feed leaves it empty (ET video items carry
// <![CDATA[]]>) or omits it, other text fields the SAME item carries were
// dropped. This reads them THROUGH (no page scrape — only the item XML the
// aggregator already fetched). A present <description> is returned verbatim,
// so every existing summary and the item count path are unchanged.
// Live probe 2026-12-30 (30 feeds): no reachable feed carried one of these on
// an item that lacked <description> — the backfill is wired for when one does.
const SNIPPET_FALLBACK_TAGS = ['media:description', 'content:encoded', 'dc:description', 'summary', 'atom:summary'];

export function extractSnippetXml(itemXml: string): string {
  const primary = extractTag(itemXml, 'description');
  if (primary) return primary;
  for (const tag of SNIPPET_FALLBACK_TAGS) {
    const alt = extractTag(itemXml, tag);
    if (alt) return alt;
  }
  return '';
}

// W4.1.5 (master brief PR-W4): token/stem matching, not raw substrings.
// The pre-fix `t.includes(w)` counted 'up' inside "group"/"update" as a
// positive hit — a cyberattack headline could read BULLISH. A lexicon
// word now matches a token exactly, as a stem prefix ("surges"~"surge",
// "fears"~"fear"), or — for words of 6+ letters — as a contained stem
// ("cyberattack"~"attack"). Short words ('up','cut','ban') match whole
// tokens only.
const IMPACT_POSITIVE = ['surge','rally','gain','jump','rise','high','bull','growth','profit','beat','record','strong','boost','recover','up','win','victory','buy'];
const IMPACT_NEGATIVE = ['crash','fall','drop','plunge','loss','bear','decline','down','weak','miss','slump','cut','ban','risk','warn','concern','sell','fear','attack','hack','breach','outage','ransomware','fraud','scam','default','downgrade','recall'];

function lexiconHits(tokens: readonly string[], lexicon: readonly string[]): number {
  let hits = 0;
  for (const w of lexicon) {
    // Stem-prefix only for words of 4+ letters: 'up' must not fire on
    // "update", 'cut'/'ban'/'win' match whole tokens only.
    const hit = tokens.some(tok =>
      tok === w || (w.length >= 4 && tok.startsWith(w)) || (w.length >= 6 && tok.includes(w)),
    );
    if (hit) hits += 1;
  }
  return hits;
}

export function detectImpact(text: string): 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' {
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const ps = lexiconHits(tokens, IMPACT_POSITIVE);
  const ns = lexiconHits(tokens, IMPACT_NEGATIVE);
  if (ps > ns) return 'POSITIVE';
  if (ns > ps) return 'NEGATIVE';
  return 'NEUTRAL';
}

/** W4.1.4: sports items carry NO financial sentiment — a cricket injury
 *  is not a market signal, and tagging it BULLISH/BEARISH (14 live items
 *  at audit time) fed noise into Market Intelligence. Region SPORTS or
 *  Cricket/IPL categories are NEUTRAL at the source, whatever the
 *  headline says. */
export function impactForItem(
  region: string,
  category: string,
  text: string,
): 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' {
  if (region === 'SPORTS' || category === 'Cricket' || category === 'IPL') return 'NEUTRAL';
  return detectImpact(text);
}

function extractTags(text: string, category: string): string[] {
  const tags: string[] = [category];
  const patterns = [
    'NIFTY','SENSEX','HDFC','RELIANCE','TCS','INFOSYS','WIPRO','ADANI','TATA',
    'BITCOIN','BTC','ETHEREUM','ETH','SOLANA','SOL','CRYPTO',
    'IPL','CRICKET','VIRAT','ROHIT','RCB','MI','CSK',
    'RBI','SEBI','FED','GDP','INFLATION','CPI',
    'GOLD','SILVER','OIL','CRUDE','AI','TECH'
  ];
  const t = text.toUpperCase();
  patterns.forEach(p => {
    if (t.includes(p)) tags.push(p);
  });
  return [...new Set(tags)].slice(0, 6);
}

function headlineKey(headline: string): string {
  return normalizeHeadlineKey(headline);
}

async function fetchFeed(feed: typeof RSS_FEEDS[0]): Promise<LiveNewsItem[]> {
  try {
    const res = await fetch(feed.url, {
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': `Mozilla/5.0 (compatible; RishiTerminal/1.0; +${SITE_URL})`,
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!res.ok) throw new Error('HTTP ' + res.status);

        const xmlBuf = await res.arrayBuffer();
    let xml = new TextDecoder('utf-8').decode(xmlBuf);
    xml = fixMojibake(xml);
    const parts = xml.split('<item');    const items: LiveNewsItem[] = [];

    for (let i = 1; i < parts.length; i++) {
      const chunk = parts[i];
      const closeIdx = chunk.indexOf('</item>');
      const itemXml = closeIdx !== -1 ? chunk.slice(0, closeIdx) : chunk;

      const title = extractTag(itemXml, 'title');
      const desc = extractSnippetXml(itemXml).slice(0, 350);
      const pubDate = extractTag(itemXml, 'pubDate') || extractTag(itemXml, 'dc:date');

      // Extract link with raw regex to avoid URL stripping in extractTag
      // (articleLinkFromItemXml also resolves Google News redirects to
      // the publisher <source url> — full-tab audit 2026-12-27).
      const link = articleLinkFromItemXml(itemXml);

            if (!title || title.length < 5) continue;
      if (isSeoSpamHeadline(title)) continue;

      if (
        /^(Form\s+(13|424|DEF)|SC\s+13|Schedule\s+13)/i.test(title) ||
        /sells?\s+\$[\d\.]+/i.test(title) ||
        /director\s+.*\s+sells?/i.test(title) ||
        /CEO\s+.*\s+sells?/i.test(title)
      ) {
        continue;
      }

      const minutesAgo = minutesAgoFromPubDate(pubDate) ?? parseMinutesAgo(pubDate);

      // Hard stale filter: never return old articles.
      if (minutesAgo > MAX_AGE_MINUTES) continue;

      const impact = impactForItem(feed.region, feed.category, title + ' ' + desc);

      items.push({
        id: feed.source.replace(/\s/g, '-') + '-' + i + '-' + Date.now(),
        headline: fixMojibake(title),
        summary: fixMojibake(desc || title),
        source: feed.source,
        category: classifyNewsCategory(title, desc, feed.category, feed.region),
        subCategory: feed.category,
        time: new Date(pubDate || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        minutesAgo: Math.max(0, minutesAgo),
        impact,
        tags: extractTags(title + ' ' + desc, feed.category),
        isBreaking: minutesAgo < 30,
        isTrending: minutesAgo < 180,
        region: feed.region as LiveNewsItem['region'],
        url: link,
        pubDate: pubDate || new Date().toISOString(),
      });

      if (items.length >= 12) break;
    }

    return items;
  } catch (err) {
    console.error('Feed failed (' + feed.source + '):', String(err));
    return [];
  }
}

/** The ONE live-news aggregation (moved verbatim from the route): fetch
 * every feed for the region (or all), dedupe by headline key, sort by
 * recency. Failures degrade to an honest empty list — never a throw.
 *
 * NSEPERM tuning (round 57, founder order 2026-10-14: "finish and tune
 * it to world class"): ONE aggregation per region per TTL window, shared
 * by every caller. Without this, the homepage's ISR regeneration (every
 * 60 s) re-fetched EVERY feed on every regen — 28 outbound RSS requests
 * per minute from the render path alone, a freshness-behavior change
 * #434 introduced when the panel joined the route as a reader. The TTL
 * mirrors the route's own Cache-Control (s-maxage=120): same freshness
 * discipline, now enforced at the source so both callers share it.
 * Concurrent callers within a window await the SAME in-flight round
 * (never a thundering herd per lambda instance). */
const AGG_TTL_MS = 120_000;
const aggCache = new Map<string, { at: number; items: LiveNewsItem[] }>();
const aggInflight = new Map<string, Promise<LiveNewsItem[]>>();

export async function aggregateLiveNews(region?: string | null): Promise<LiveNewsItem[]> {
  // The no-region default is the MARKETS aggregate (sports excluded —
  // selectRssFeeds); "ALL" is a distinct key serving every feed.
  const key = region ?? 'markets';
  const hit = aggCache.get(key);
  if (hit && Date.now() - hit.at < AGG_TTL_MS) return hit.items;
  const existing = aggInflight.get(key);
  if (existing) return existing;
  const round = aggregateLiveNewsUncached(region)
    .then(items => {
      aggCache.set(key, { at: Date.now(), items });
      aggInflight.delete(key);
      return items;
    })
    .catch(err => {
      aggInflight.delete(key);
      throw err;
    });
  aggInflight.set(key, round);
  return round;
}

async function aggregateLiveNewsUncached(region?: string | null): Promise<LiveNewsItem[]> {
  const feedsToFetch = selectRssFeeds(region);

  const results = await Promise.allSettled(feedsToFetch.map(f => fetchFeed(f)));
  const seen = new Set<string>();
  const all: LiveNewsItem[] = [];

  results.forEach(r => {
    if (r.status !== 'fulfilled') return;

    r.value.forEach(item => {
      // Task news-xml-entities (2026-12-31): JSON-path headlines can arrive
      // HTML-escaped (Google News serves "S&amp;P 500"), and the page then
      // rendered the entity literally (React escapes the stored "&amp;" a
      // second time). The RSS path already decodes via decodeHtml; the JSON
      // path now does too — same rule for both ingests.
      const headline = decodeHtml(item.headline.replace(/\\/g, "").trim());
      if (isSeoSpamHeadline(headline)) return;
      const key = headlineKey(headline);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const pubDate = item.pubDate.replace(/\\/g, "").trim();
      const minutesAgo = minutesAgoFromPubDate(pubDate) ?? item.minutesAgo;
      all.push({
        ...item,
        headline,
        summary: decodeHtml((item.summary ?? "").replace(/\\/g, "").trim()),
        pubDate,
        minutesAgo,
        category: classifyNewsCategory(headline, item.summary ?? "", item.category, item.region),
      });
    });
  });

  all.sort((a, b) => a.minutesAgo - b.minutesAgo);
  return all;
}

/** Test seam: drop the aggregation caches so test legs never observe
 * each other's TTL windows. */
export function __resetLiveNewsCacheForTests(): void {
  aggCache.clear();
  aggInflight.clear();
}

/** The feed count for a region (the route's disclosure field). */
export function liveNewsFeedCount(region?: string | null): number {
  return selectRssFeeds(region).length;
}

export { MAX_AGE_MINUTES };
