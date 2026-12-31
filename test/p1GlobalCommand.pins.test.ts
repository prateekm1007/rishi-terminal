/**
 * P1-GLOBAL-COMMAND — source pins. Fail-first at base b67a385e: no data-p1-*
 * hook, no GLOBAL COMMAND BRIEFING line, and ChatClient never read `q`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
function source(p: string): string {
  const src = read(p);
  expect(src.length, `${p} must exist with content`).toBeGreaterThan(200); // positive control
  return src;
}

// v88 (founder order 2026-12-30, Today hierarchy): the page's copy moved
// into the `today` catalog namespace (i18n in all eight locales); the source
// pins assert the catalog KEY the component renders, then the en text.
const en = JSON.parse(read("messages/en.json")) as { today: Record<string, string> };

describe("P1 — every PRESERVED section marker is still rendered", () => {
  it("the Today panel keeps its baseline hooks, CTAs and rows", () => {
    const today = source("components/dashboard/TodayPanel.tsx");
    // v88: the H1 is the catalog's "Today" (ONE identity block — the
    // "Today — Market Overview" literal is gone); the subtitle hook lives on
    // the as-of component, the hero hook on the identity <header>.
    for (const marker of ["data-today-panel", "data-today-sod-row", "data-today-verdicts-row", "data-today-tracking-footer", "Compare Stocks", "Screen {universeCount} Stocks", "data-today-identity"]) {
      expect(today, marker).toContain(marker);
    }
    expect(today).toMatch(/<TodayHeading[^>]*level=\{1\}[^>]*title="today\.title"/);
    expect(en.today.title).toBe("Today");
    expect(source("components/dashboard/p1/TodayAsOf.tsx")).toContain("data-today-subtitle");
    expect(today).toContain("<HomeNewsBento");
    expect(today).toContain("<MoversPanel");
    expect(today).toContain("<HomeMarketCards");
  });

  it("the movers empty-state copy exists when the session has not generated rows", () => {
    const movers = source("components/dashboard/MoversPanel.tsx");
    expect(movers).toContain("data-movers-notgenerated");
    expect(movers).toContain("Nothing is estimated in the meantime.");
    expect(movers).toContain("data-movers-empty");
  });

  it("the 3-card row, the news bento and the below-fold tail are intact", () => {
    const cards = source("components/dashboard/HomeMarketCards.tsx");
    // v88: the card titles render the catalog's keys (text unchanged)
    for (const marker of ["data-home-top-row", "data-home-indices", "data-home-mood", "data-home-yield-curve", "selectMarketMood(", 'title="today.indiaBenchmarks"', 'title="today.marketMood"', 'title="today.yieldCurve"', "Bonds →"]) {
      expect(cards, marker).toContain(marker);
    }
    expect(en.today.indiaBenchmarks).toBe("India Benchmarks");
    expect(en.today.marketMood).toBe("Market Mood");
    expect(en.today.yieldCurve).toBe("US Treasury Yield Curve");
    expect(source("components/dashboard/HomeNewsBento.tsx")).toContain("data-home-news-bento");
    const tail = source("components/dashboard/DashboardTail.tsx");
    for (const marker of ["allMarkets", "cryptocurrency", "Meet the Rishis", "data-verdict-buy-panel", "snapshotPriceFace(moversSnapshot"]) {
      expect(tail, marker).toContain(marker);
    }
    expect(source("messages/en.json")).toContain('"title": "21 Legendary Investors"');
    expect(source("app/page.tsx")).toContain("export const revalidate = 60");
  });

  it("the legal footer / shell stays in the root layout", () => {
    const layout = source("app/layout.tsx");
    expect(layout).toMatch(/legal/i); // the legal namespace the shell footer renders
    expect(layout).toContain("AuthProvider"); // positive control: the shell is present
  });
});

describe("P1 — each new section carries a stable data-* hook", () => {
  it("identity, world markets, desk, five things, lens, conviction", () => {
    const today = source("components/dashboard/TodayPanel.tsx");
    const command = source("components/dashboard/p1/TodayCommand.tsx");
    // v88: ONE identity block (data-today-identity) replaced the P1 hero
    // hook; the "GLOBAL COMMAND BRIEFING" strip is retired (spec §02: no
    // duplicate global headers) — asserted ABSENT, with the surviving
    // section hooks as the positive control.
    expect(today).toContain("data-today-identity");
    expect(today).not.toContain("data-p1-hero");
    expect(command).toContain("data-p1-world-markets");
    expect(command).toContain("data-p1-desk");
    expect(command).toContain("data-p1-five-things");
    expect(command).not.toContain("GLOBAL COMMAND BRIEFING");
    expect(command).not.toContain("HeroBriefing");
    expect(source("components/dashboard/p1/EconomistLens.tsx")).toContain("data-p1-lens");
    expect(command).toContain("data-p1-conviction");
  });

  it("the news loader stays the ONE aggregation — no second fetcher", () => {
    const bento = source("lib/news/homeBento.ts");
    // 2027-01-01 (founder order, sports removal): the SPORTS aggregation
    // retired from the public loader — 4 → 3 calls (INDIA/GLOBAL/CRYPTO),
    // one fewer RSS fetch per revalidate. The pin moves WITH the contract:
    // still the ONE aggregation, still no second fetcher.
    expect(bento.match(/aggregateLiveNews\(/g)?.length).toBe(3);
    expect(bento).toContain("selectFiveThings(");
    expect(bento).not.toContain("fetch(");
    expect(bento).not.toContain('aggregateLiveNews("SPORTS")');
  });
});

describe("P1 — /chat?q= prefills the composer and never auto-sends", () => {
  it("ChatClient reads q through useSearchParams and only hands it to RishiChat", () => {
    const client = source("components/chat/ChatClient.tsx");
    expect(client).toContain("searchParams.get('q')");
    expect(client).toContain("initialDraft={");
    expect(client).not.toContain("sendMessage(");
    expect(client).not.toContain("callGeminiAPI(");
  });

  it("RishiChat seeds its input from initialDraft and sends only from the user's actions", () => {
    const chat = source("components/chat/RishiChat.tsx");
    expect(chat).toContain("initialDraft?: string | null");
    expect(chat).toContain("useState(initialDraft ?? \"\")");
    expect(chat.match(/sendMessage\(/g)?.length).toBe(4); // the definition + Enter key, Send button, quick prompts — no mount send
    expect(chat).not.toMatch(/useEffect\(\(\) => \{\s*sendMessage/);
  });
});
