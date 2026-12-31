/**
 * NEWS SPORTS REMOVAL — founder order (v8.8.4 live audit, 2026-01-01):
 * "remove Sports News from / and /news". This SUPERSEDES the recorded
 * 2026-12-28 owner override ("ALL includes Markets, Finance, and Sports"),
 * which lived as a code comment on app/news/page.tsx — the supersession is
 * now recorded in that comment with its source.
 *
 * Scope (customer surfaces): the homepage bento's Sports column and its
 * feed fetch, and the /news page's SPORTS region tab + Sports/Cricket/IPL
 * category pills, with sports excluded from the ALL list AND its counts
 * (the P1-6 partition contract — pills must sum to the All total — is
 * preserved by excluding sports from BOTH). The news API
 * (lib/news/server.ts, selectRssFeeds) still serves the SPORTS region as a
 * data endpoint — pipeline removal is serialized behind open PR #725, which
 * owns that file (C13). The W4.1.4 sentiment contract (sports never carries
 * financial sentiment) is UNCHANGED — the carve-out stays as defense in
 * depth even though sports rows no longer render.
 *
 * Fail-first: every pin REDs on main 2aa0aa77, then the removal lands and
 * the file goes GREEN (raw output in
 * docs/evidence/round-news-sports-removal/red-green.txt).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  EMPTY_HOME_NEWS_BENTO,
  splitHomeNewsBento,
} from "@/lib/news/homeBento";
import type { LiveNewsItem } from "@/lib/news/server";

/** Minimal but type-complete LiveNewsItem (the e328 factory's shape). */
function row(headline: string, minutesAgo: number): LiveNewsItem {
  return {
    id: headline,
    headline,
    summary: "",
    source: "Wire",
    category: "Markets",
    subCategory: "",
    time: "",
    minutesAgo,
    impact: "NEUTRAL",
    tags: [],
    isBreaking: false,
    isTrending: false,
    url: "https://example.com/story",
    pubDate: "",
    region: "INDIA",
  };
}

const read = (p: string) => readFileSync(p, "utf8");

describe("news-sports-removal — founder order 2026-01-01 (supersedes the 2026-12-28 override)", () => {
  it("the splitter takes three regional pools — the sports pool is gone", () => {
    expect(splitHomeNewsBento.length).toBe(3);
  });

  it("the split carries market + finance only; sports rows never enter the bento data", () => {
    const split = splitHomeNewsBento(
      [row("M1", 1)],
      [row("G1", 8)],
      [row("C1", 3)],
    );
    expect(Object.keys(split).sort()).toEqual(["finance", "market"]);
    expect(split.market.map((r) => r.headline)).toEqual(["M1"]);
    // freshest first inside finance (the split's own contract)
    expect(split.finance.map((r) => r.headline)).toEqual(["C1", "G1"]);
  });

  it("the empty bento constant carries no sports bucket", () => {
    expect(Object.keys(EMPTY_HOME_NEWS_BENTO).sort()).toEqual(["finance", "market"]);
  });

  it("the loader no longer fetches the SPORTS aggregate (one fewer RSS fetch per revalidate)", () => {
    expect(read("lib/news/homeBento.ts")).not.toContain('aggregateLiveNews("SPORTS")');
  });

  it("the homepage bento renders Market + Finance columns only", () => {
    const src = read("components/dashboard/HomeNewsBento.tsx");
    expect(src).not.toContain("Sports News");
    expect(src).not.toContain('"sports"');
  });

  it("the /news page offers no SPORTS region tab and no Sports/Cricket/IPL pills", () => {
    const src = read("app/news/page.tsx");
    expect(src).not.toMatch(/'ALL' \| 'INDIA' \| 'GLOBAL' \| 'CRYPTO' \| 'SPORTS'/);
    expect(src).not.toContain("'Sports', 'Cricket', 'IPL'");
    expect(src).not.toContain("r === 'SPORTS'");
  });

  it("the /news page excludes sports from the ALL list via the shared predicate, with the supersession recorded", () => {
    const src = read("app/news/page.tsx");
    expect(src).toContain("isSportsNewsItem");
    expect(src).toContain("SUPERSEDES the 2026-12-28");
  });

  it("positive control (unchanged contracts): the sentiment carve-out and the API-level SPORTS pins still hold", () => {
    // W4.1.4 stays: even though sports never renders, the page's impact
    // classifier still refuses to assign financial sentiment to sports rows.
    expect(read("app/news/page.tsx")).toContain("news.region === 'SPORTS'");
    // The API is a data endpoint and still serves the region (pipeline
    // removal is serialized behind #725) — liveBadgeHonesty's
    // selectRssFeeds("SPORTS") pins continue to hold.
    expect(read("lib/news/server.ts")).toContain("region: 'SPORTS'");
  });
});
