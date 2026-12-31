/**
 * Homepage 2-category news bento (Market/Finance; Sports removed by founder order 2027-01-01) — split live RSS rows, never invent
 * headlines, and keep the Today panel free of empty dashed SOD/verdicts boxes.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { splitHomeNewsBento } from "@/lib/news/homeBento";
import type { LiveNewsItem } from "@/lib/news/server";

const read = (rel: string) => readFileSync(rel, "utf8");

function item(partial: Partial<LiveNewsItem> & { headline: string; region: LiveNewsItem["region"] }): LiveNewsItem {
  return {
    id: partial.headline,
    summary: "",
    source: partial.source ?? "Wire",
    category: partial.category ?? "Markets",
    subCategory: "",
    time: "",
    minutesAgo: partial.minutesAgo ?? 5,
    impact: "NEUTRAL",
    tags: [],
    isBreaking: false,
    isTrending: false,
    url: partial.url ?? "https://example.com/story",
    pubDate: "",
    ...partial,
  };
}

describe("splitHomeNewsBento", () => {
  it("maps INDIA to Market, GLOBAL+CRYPTO to Finance, caps at 3 — sports was removed (founder order 2026-01-01)", () => {
    const split = splitHomeNewsBento(
      [
        item({ headline: "M1", region: "INDIA", minutesAgo: 1 }),
        item({ headline: "M2", region: "INDIA", minutesAgo: 2 }),
        item({ headline: "M3", region: "INDIA", minutesAgo: 3 }),
        item({ headline: "M4", region: "INDIA", minutesAgo: 4 }),
      ],
      [item({ headline: "G1", region: "GLOBAL", minutesAgo: 8 })],
      [item({ headline: "C1", region: "CRYPTO", minutesAgo: 3 })],
    );
    expect(split.market.map((row) => row.headline)).toEqual(["M1", "M2", "M3"]);
    expect(split.finance.map((row) => row.headline)).toEqual(["C1", "G1"]);
  });

  it("drops blank headlines instead of inventing copy", () => {
    const split = splitHomeNewsBento(
      [item({ headline: "   ", region: "INDIA" })],
      [],
      [],
    );
    expect(split.market).toEqual([]);
    expect(split.finance).toEqual([]);
  });
});

describe("homepage news bento source pins", () => {
  it("TodayPanel mounts the bento and never the empty dashed SOD/verdicts boxes", () => {
    const panel = read("components/dashboard/TodayPanel.tsx");
    const page = read("app/page.tsx");
    expect(panel).toContain("HomeNewsBento");
    expect(panel).not.toContain("no live pick yet");
    expect(panel).not.toContain("illustrative seed data");
    expect(page).toContain("loadHomeNewsBento");
    expect(page).toContain("newsBento={newsBento}");
    expect(page).toContain("export const revalidate = 60");
    expect(read("components/dashboard/HomeNewsBento.tsx")).toContain("View All News");
    expect(read("components/dashboard/HomeNewsBento.tsx")).toContain("Market News");
    expect(read("components/dashboard/HomeNewsBento.tsx")).toContain("Finance News");
    // Sports News column removed by founder order (v8.8.4 live audit,
    // 2026-01-01) — superseding the 2026-12-28 ALL-includes-Sports override.
    expect(read("components/dashboard/HomeNewsBento.tsx")).not.toContain("Sports News");
    expect(read("components/dashboard/HomeNewsBento.tsx")).toContain("— UNAVAILABLE");
  });
});
