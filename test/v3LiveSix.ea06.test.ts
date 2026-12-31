/**
 * v3-live-six — remaining live AWS defects after PR #589.
 * Source pins + pure helpers. Playwright covers post-hydration layout.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { marketMoodFromAdvancesDeclines, selectMarketMood } from "@/lib/pulse/marketMood";
import { formatAbsoluteNewsTime, isFinanceNewsItem, isPublicNewsItem, sanitizeNewsText } from "@/lib/newsApi";
import { nseIndexSchema } from "@/lib/validation/schemas";

const read = (rel: string) => readFileSync(rel, "utf8");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Row 2 ticker — label and track are non-overlapping flex siblings", () => {
  it("badge is flex-shrink-0 nowrap and the track is min-w-0 flex-1 overflow-x-auto", () => {
    const ticker = read("components/shell/TickerStrip.tsx");
    const css = read("app/globals.css");
    expect(ticker).toContain("flex-shrink-0 whitespace-nowrap");
    // P0-PARITY: the track is now the inner element of ScrollFadeRow (the
    // mask + arrows row). Its layout contract is unchanged and lives in the
    // two CSS rules below instead of utility classes on a local <div>:
    // the wrapper is the flex-1/min-w-0 sibling, the track scrolls x-only.
    expect(ticker).toContain("<ScrollFadeRow");
    expect(ticker).toMatch(/className="shell-ticker-track"/);
    expect(ticker).toMatch(/data-ticker-track/);
    expect(css).toMatch(/\.scroll-fade-track\s*\{[^}]*overflow-x:\s*auto[^}]*overflow-y:\s*hidden/);
    expect(css).toMatch(/\.shell-ticker-track\s*\{[^}]*flex:\s*1 1 auto[^}]*min-width:\s*0/);
    expect(ticker).toContain("data-ticker-label");
    expect(ticker).not.toContain("animate-ticker");
    expect(ticker).not.toContain("[...TICKER_SYMS, ...TICKER_SYMS]");
    expect(css).toContain(".shell-ticker-badge");
    expect(css).toMatch(/\.shell-ticker-badge \{[^}]*flex-shrink:\s*0/);
    expect(css).toMatch(/\.shell-row2[\s\S]*gap:\s*12px/);
    expect(css).not.toMatch(/\.shell-ticker-badge \{[^}]*position:\s*absolute/);
  });
});

describe("Market Mood — unsourced A/D stays UNAVAILABLE", () => {
  it("null, missing, and zero-total A/D never become 0 / 100 · Bearish", () => {
    expect(marketMoodFromAdvancesDeclines(null, null)).toBeNull();
    expect(marketMoodFromAdvancesDeclines(undefined, undefined)).toBeNull();
    expect(marketMoodFromAdvancesDeclines(0, 0)).toBeNull();
    expect(marketMoodFromAdvancesDeclines(0, 11)).toEqual({ score: 0, label: "Bearish" });
  });

  it("homepage mood reads equityBreadth through the shared selector, never sector-index breadth counts", () => {
    const src = read("components/dashboard/HomeMarketCards.tsx");
    // P0-PARITY: the card reads the ONE selector both / and /pulse use
    // (lib/pulse/marketMood.ts); the selector is what reads equityBreadth.
    expect(src).toContain("selectMarketMood(");
    expect(src).toContain("UNAVAILABLE");
    expect(src).not.toContain("bucket?.advances");
    expect(src).not.toContain("d?.breadth");
    const selector = read("lib/pulse/marketMood.ts");
    expect(selector).toContain("equityBreadth");
    // Sector-index counts never score; constituent A/D does.
    expect(selectMarketMood({ breadth: { advances: 6, declines: 4, advanceDeclineRatio: 1.5 } })).toBeNull();
    expect(selectMarketMood({ equityBreadth: { advances: 14, declines: 36 } })).toEqual({ score: 28, label: "Bearish" });
  });

  it("NSE schema keeps constituent advances/declines and breadth exposes equityBreadth", async () => {
    const parsed = nseIndexSchema.parse({
      indexSymbol: "NIFTY 50",
      last: 24000,
      advances: "32",
      declines: "18",
      unchanged: "0",
    });
    expect(parsed.advances).toBe(32);
    expect(parsed.declines).toBe(18);

    const { GET } = await import("@/app/api/pulse/breadth/route");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              indexSymbol: "NIFTY 50",
              last: 24000,
              variation: 1,
              percentChange: -1.2,
              high: 24100,
              low: 23900,
              open: 24050,
              previousClose: 24010,
              yearHigh: 26000,
              yearLow: 21000,
            },
            {
              indexSymbol: "NIFTY BANK",
              last: 51000,
              variation: 1,
              percentChange: -0.8,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    // Sector-index percentChange counts stay on breadth.* for /pulse.
    expect(body.breadth.advances).toBe(0);
    expect(body.breadth.declines).toBe(2);
    // No constituent A/D disclosed → equityBreadth is null, never 0/0.
    expect(body.equityBreadth).toBeNull();
  });

  it("NIFTY 50 constituent A/D is transported on equityBreadth", async () => {
    const { GET } = await import("@/app/api/pulse/breadth/route");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              indexSymbol: "NIFTY 50",
              last: 24000,
              percentChange: 0.4,
              advances: 31,
              declines: 19,
              unchanged: 0,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const res = await GET();
    const body = await res.json();
    expect(body.equityBreadth).toEqual({ advances: 31, declines: 19, unchanged: 0 });
  });
});

describe("/rishis — offline only when chatConfigured is false", () => {
  it("runtime status true enables the provider; catch does not force offline", () => {
    const src = read("app/rishis/RishisClient.tsx");
    expect(src).toContain("/api/runtime/status");
    expect(src).toContain("d.chatConfigured === false");
    expect(src).toContain("d.chatConfigured === true");
    expect(src).not.toMatch(/catch\(\(\) => \{\s*if \(!cancelled\) setProviderOnline\(false\);/);
    expect(read("app/rishis/page.tsx")).toContain("resolveAiProvider()");
  });
});

describe("/commodities — same observed quotes as the ticker cache", () => {
  it("cards and key stats render observedPrice, including RESEARCH/DELAYED", () => {
    const src = read("app/commodities/page.tsx");
    expect(src).toContain("useLivePrices");
    expect(src).toContain("observedPrice");
    expect(src).toContain("cardState === 'research'");
    expect(src).toContain("cardState === 'delayed'");
    expect(src).not.toContain("cardState === 'live' || cardState === 'cached'");
  });
});

describe("/bonds — FRED curve, no withheld-dev copy, AVG DURATION nowrap", () => {
  it("renders stored FRED yields or clean UNAVAILABLE, never withheld-prod prose", () => {
    const src = read("app/bonds/page.tsx");
    expect(src).toContain("/api/macro/live");
    expect(src).toContain("observedPrice(prices[tenor])");
    expect(src).toContain("US2Y");
    expect(src).toContain("— UNAVAILABLE");
    expect(src).not.toContain("Withheld in Prod State");
    expect(src).not.toContain("Yield Curve Area");
    expect(src).toContain("whiteSpace: 'nowrap'");
    expect(src).toContain("minmax(148px, 1fr)");
  });
});

describe("/news — public allowlist (Markets, Finance, Sports) and backslash sanitizer", () => {
  it("SPORTS / Cricket / IPL stay outside the finance helper and inside the public helper", () => {
    expect(isFinanceNewsItem({ region: "SPORTS", category: "Cricket" })).toBe(false);
    expect(isFinanceNewsItem({ region: "INDIA", category: "IPL" })).toBe(false);
    expect(isFinanceNewsItem({ region: "INDIA", category: "Markets" })).toBe(true);
    expect(isFinanceNewsItem({ region: "GLOBAL", category: "Economy" })).toBe(true);
    expect(isFinanceNewsItem({ region: "CRYPTO", category: "Crypto" })).toBe(true);
    expect(isFinanceNewsItem({ region: "LIFESTYLE", category: "Markets" })).toBe(false);
    expect(isPublicNewsItem({ region: "SPORTS" })).toBe(true);
    expect(isPublicNewsItem({ region: "INDIA" })).toBe(true);
    expect(isPublicNewsItem({ region: "LIFESTYLE" })).toBe(false);
  });

  it("strips literal backslashes from headlines and formatted times", () => {
    expect(sanitizeNewsText("Markets close 2026.\\")).toBe("Markets close 2026.");
    const stamped = formatAbsoluteNewsTime("2026-12-26T04:12:00.000Z");
    expect(stamped).not.toBeNull();
    expect(stamped).not.toContain("\\");
  });

  it("the news page tabs exclude Sports (founder order 2026-01-01 supersedes the 2026-12-28 restore)", () => {
    const page = read("app/news/page.tsx");
    expect(page).toContain("isPublicNewsItem");
    expect(page).toContain("(['ALL', 'INDIA', 'GLOBAL', 'CRYPTO'] as Region[])");
    expect(page).not.toContain("('ALL', 'INDIA', 'GLOBAL', 'CRYPTO', 'SPORTS'");
    // the API route still serves the SPORTS region as a data endpoint —
    // the surface removal does not change the API contract
    expect(read("app/api/news/route.ts")).toContain("item.region === 'SPORTS'");
  });
});
