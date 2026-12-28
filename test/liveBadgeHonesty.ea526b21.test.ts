/**
 * Full-tab audit 2026-12-27 (ea526b21) — presentation honesty pins.
 *
 * Live ECS probes showed CACHED stored observations wearing LIVE labels:
 *   - /crypto/BTC hero chip "LIVE" over a CACHED CoinMarketCap replay and a
 *     hard-coded "LIVE PRICE CHART" heading (the forex/commodity detail
 *     surfaces were already fixed to derive from presentationState — the
 *     crypto detail was not);
 *   - /commodities cards "⚡ LIVE" over CACHED stored quotes;
 *   - /bonds US-Treasury rows "LIVE" over stored FRED yields (the bonds
 *     enrichment keyed liveness on price-presence, not entry status);
 *   - the footer still claimed "live quotes from CoinGecko" although the
 *     CoinGecko transport was deleted in #569 (crypto is served from stored
 *     CoinMarketCap observations, labelled LIVE/CACHED per freshness);
 *   - /crypto rows rendered literal "$..." / "..." placeholders for coins
 *     with no observation;
 *   - the default news aggregate (homepage panel + /api/news) mixed SPORTS
 *     (cricket/IPL) items into the market feed, and Google-News items linked
 *     via news.google.com redirect URLs although the RSS <source url> names
 *     the publisher.
 *
 * These pins fail on the pre-fix sources (C5) and pass once every label is
 * derived from the ONE presentation owner (lib/pricePresentation).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  articleLinkFromItemXml,
  liveNewsFeedCount,
  selectRssFeeds,
} from "@/lib/news/server";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("footer source lines match the transports actually served", () => {
  const footer = read("components/ui/LegalDisclaimer.tsx");

  it("no longer claims live CoinGecko quotes (transport deleted in #569)", () => {
    expect(footer).not.toContain("live quotes from CoinGecko where labelled LIVE");
    expect(footer).toContain("CoinMarketCap");
  });

  it("forex/commodities lines no longer call the whole surface static", () => {
    expect(footer).not.toContain(
      "Forex: static reference dataset — illustrative, not current. Verify current rates with your broker before acting.",
    );
    expect(footer).not.toContain(
      "Commodities: static reference dataset — illustrative, not current.",
    );
  });
});

describe("commodity cards never badge a stored replay LIVE", () => {
  const src = read("app/commodities/page.tsx");

  it("the ⚡ LIVE badge is gated on the live presentation state, not price-presence", () => {
    expect(src).not.toContain("const isLive =");
    // P2-7 dedupe (live audit 2026-12-28): exactly ONE state badge per
    // card — the price-row ProvenanceChip. No duplicate header span.
    expect(src).not.toContain("⚡ LIVE");
    expect(src).toContain("ProvenanceChip state={chipStateForPresentation(cardState)}");
  });
});

describe("crypto detail derives chips + chart heading from presentationState", () => {
  const src = read("components/crypto/CryptoDetailClient.tsx");

  it("no hard-coded LIVE chart heading or live chip", () => {
    expect(src).not.toContain(">LIVE PRICE CHART<");
    expect(src).not.toContain('state="live" title="Chart from live price observations"');
    expect(src).not.toContain("hasLivePrice ? 'live' : 'reference'");
  });

  it("uses the shared presentation owner like the forex detail", () => {
    expect(src).toContain("priceChartHeading");
    expect(src).toContain("presentationState(livePriceData)");
  });
});

describe("crypto list rows render honest empties, never $-placeholders", () => {
  const src = read("app/crypto/page.tsx");

  it("no literal $... / ... placeholders remain", () => {
    expect(src).not.toContain("'$...'");
    expect(src).not.toContain(": '...';");
  });
});

describe("bonds list: stored FRED yields are CACHED, never LIVE-by-presence", () => {
  const src = read("app/bonds/page.tsx");

  it("liveness derives from entry status (live vs cached tracked separately)", () => {
    expect(src).toContain("presentationState(liveData)");
    expect(src).toContain("ytmIsCached");
    expect(src).not.toContain("LIVE ${liveYtms.length}/${enrichedBonds.length}");
    // A cached stored yield is titled a replay, never a live observation.
    expect(src).toContain("Cached stored yield — a replay, not a fresh observation");
  });

  it("the header clock no longer claims 'Live - Updated' for stored yields", () => {
    expect(src).not.toContain("Live - Updated");
  });
});

describe("bond detail hero label follows the observation state", () => {
  const src = read("components/bonds/BondDetailClient.tsx");

  it("derives from presentationState; no presence-based LIVE PRICE label", () => {
    expect(src).toContain("presentationState(livePriceData)");
    expect(src).not.toContain("priceState === 'live' ? 'LIVE PRICE' : 'PRICE UNAVAILABLE'");
  });
});

describe("news aggregation: markets by default, article links for Google items", () => {
  it("the default (no-region) selection excludes SPORTS feeds", () => {
    const feeds = selectRssFeeds(undefined);
    expect(feeds.length).toBeGreaterThan(0);
    expect(feeds.every((f) => f.region !== "SPORTS")).toBe(true);
    expect(liveNewsFeedCount(undefined)).toBe(feeds.length);
  });

  it("explicit ALL includes SPORTS; SPORTS selects the sports feeds", () => {
    expect(selectRssFeeds("ALL").some((f) => f.region === "SPORTS")).toBe(true);
    expect(liveNewsFeedCount("ALL")).toBe(selectRssFeeds("ALL").length);
    expect(selectRssFeeds("SPORTS").length).toBeGreaterThan(0);
    expect(selectRssFeeds("SPORTS").every((f) => f.region === "SPORTS")).toBe(true);
  });

  // P0 fix (live audit 2026-12-28): the Google News REDIRECT is the article
  // link. In real Google News RSS the <source url> is the publisher's
  // HOMEPAGE, so swapping to it sent readers to Mint's front page, not the
  // story. The redirect is kept verbatim; the homepage is a last resort.
  it("a Google News item keeps its article redirect (not the publisher homepage)", () => {
    const xml =
      '<title>Markets rally</title>' +
      '<link>https://news.google.com/rss/articles/CBMi0ABC?oc=5</link>' +
      '<source url="https://www.livemint.com">Mint Markets</source>';
    expect(articleLinkFromItemXml(xml)).toBe(
      "https://news.google.com/rss/articles/CBMi0ABC?oc=5",
    );
  });

  it("a non-Google item keeps its own link; a CDATA link parses to the article URL", () => {
    expect(
      articleLinkFromItemXml(
        '<link>https://www.livemint.com/markets/story-2</link><source url="https://other.example/x">X</source>',
      ),
    ).toBe("https://www.livemint.com/markets/story-2");
    // Mint wraps <link> values in CDATA — the old `[^<]+` regex died on the
    // `<![CDATA[` prefix and the homepage bento rendered the headline as
    // plain unlinked text (P0, live audit 2026-12-28).
    expect(
      articleLinkFromItemXml(
        "<link><![CDATA[https://www.livemint.com/markets/story-3]]></link>",
      ),
    ).toBe("https://www.livemint.com/markets/story-3");
    // Atom-style attribute form.
    expect(
      articleLinkFromItemXml('<link href="https://www.example.com/story-4"/>'),
    ).toBe("https://www.example.com/story-4");
    // A Google item with NO usable link still points at the publisher.
    expect(
      articleLinkFromItemXml(
        '<title>Only a homepage</title>' +
          '<guid isPermaLink="false">https://news.google.com/rss/articles/ZZZ</guid>' +
          '<source url="https://www.livemint.com">Mint</source>',
      ),
    ).toBe("https://www.livemint.com");
    expect(articleLinkFromItemXml("<title>No links at all</title>")).toBe("#");
  });

  it("a bare publisher homepage in <source> never replaces the Google redirect (P1-5)", () => {
    // Real Google News payloads: source url = publisher FRONT PAGE.
    // Substituting it strands readers on a homepage (audited defect).
    const xml =
      "<title>Markets rally</title>" +
      "<link>https://news.google.com/rss/articles/CBMi0ABC?oc=5</link>" +
      '<source url="https://m.economictimes.com">Economic Times</source>';
    expect(articleLinkFromItemXml(xml)).toBe(
      "https://news.google.com/rss/articles/CBMi0ABC?oc=5",
    );
    const xml2 =
      "<link>https://news.google.com/rss/articles/CBMi0XYZ?oc=5</link>" +
      '<source url="https://khelnow.com/">Khel Now</source>';
    expect(articleLinkFromItemXml(xml2)).toBe(
      "https://news.google.com/rss/articles/CBMi0XYZ?oc=5",
    );
  });

  it("a non-Google bare-origin feed link degrades to '#' (unlinked), never a homepage (P1-5)", () => {
    expect(
      articleLinkFromItemXml("<link>https://cryptoticker.io/</link>"),
    ).toBe("#");
    expect(
      articleLinkFromItemXml("<link>https://global.morningstar.com</link>"),
    ).toBe("#");
    // …while a real article path passes through untouched.
    expect(
      articleLinkFromItemXml("<link>https://www.livemint.com/markets/story-9</link>"),
    ).toBe("https://www.livemint.com/markets/story-9");
  });

  it("the /news page fetches the ALL aggregate including sports", () => {
    expect(read("lib/newsApi.ts")).toContain("/api/news?region=ALL");
    expect(read("app/news/page.tsx")).toContain("'SPORTS'");
  });
});
