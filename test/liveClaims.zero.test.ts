/**
 * Round-47 P0-8-LIVE-CLAIMS (founder order, 2026-10-11):
 *
 *   "Remove 'live' claims you can't back on /pricing, /forex, /crypto
 *    and /news metadata. Hide News from the nav until a real feed
 *    exists."
 *
 * RESP-2 REVERSAL (founder order, 2026-10-12):
 *
 *   "News stays in the nav with an honest empty state, 'No headlines
 *    yet'. The PR must not hide News. Keep-or-remove stays with you."
 *   (and, from the confirmations list: "News: keep or remove. Current
 *    directive: keep, with an honest empty state.")
 *
 * The 11 Oct hide is REVERSED on the founder's exact words; the honest
 * copy fixes (title, claims) STAY. The empty-state copy is the
 * founder's exact string: "No headlines yet".
 *
 * What this pin enforces:
 *   1. UNBACKED "live" claims are gone:
 *      - /pricing copy ("live prices" x2) and the dashboard's
 *        rankingsDisabledNote ("live prices") — the equity price path is
 *        unofficial, delayed Yahoo-bulk (verified on production
 *        2026-10-11: /api/prices/batch serves yahoo-bulk with observedAt);
 *        "live prices" as a blanket promise is unbacked.
 *      - /news metadata title ("— live news") — the page aggregates RSS
 *        (revalidated, delayed), it is not a live wire.
 *      - the footer forex line "Verify live rates before acting" — the
 *        forex surface serves a static reference dataset with live pairs
 *        where labelled; the word "live" there reads as a claim.
 *   2. BACKED claims STAY (positive controls, B-18): the crypto footer
 *      line and the LIVE-label vocabulary remain — BUT the transport
 *      changed under this pin: the CoinGecko transport was deleted in
 *      #569 (2026-12-27), and the same-day production probe serves
 *      BTC/ETH as CACHED stored CoinMarketCap observations. The pin now
 *      requires the CoinMarketCap line and forbids the stale CoinGecko
 *      LIVE claim (full-tab audit 2026-12-27, ea526b21).
 *   3. News STAYS in the nav (sidebar + dashboard mobile nav) and the
 *      sitemap — the founder's 2026-10-12 RESP-2 words reverse the
 *      11 Oct hide; keep-or-remove remains the founder's. The route and
 *      the nav line both stay; the page renders the founder's honest
 *      empty state ("No headlines yet") when the feed is empty.
 *      Nav still carries its other items (positive control).
 *   4. The dead fabricated-data imports on the news list page are gone
 *      (rule 17): NEWS_FEED, TICKER_ITEMS, TRENDING_TOPICS, IPL_TEAMS,
 *      CRICKET_LIVE were imported and never used.
 *   5. The patterns bite (C5): embedded pre-fix strings must match.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");

function messageFiles(): string[] {
  return readdirSync("messages")
    .filter((f) => f.endsWith(".json"))
    .map((f) => join("messages", f));
}

describe("P0-8 — unbacked live claims removed; News stays in the nav (RESP-2)", () => {
  it("no 'live prices' claim remains in any locale's UI strings", () => {
    const files = messageFiles();
    expect(files.length).toBeGreaterThanOrEqual(8);
    const hits: string[] = [];
    for (const f of files) {
      const src = read(f);
      for (const [i, raw] of src.split("\n").entries()) {
        // the i18n VALUE, not the key name: "live prices" / "Live prices"
        if (/:\s*".*[Ll]ive prices/.test(raw)) {
          hits.push(`${f}:${i + 1}: ${raw.trim().slice(0, 100)}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("the pricing copy states the honest data story (positive control, B-18)", () => {
    const en = read("messages/en.json");
    expect(en).toContain("market data where available");
    // the feature bullet names what is actually served: delayed equities,
    // live crypto/FX where labelled (verified on production 2026-10-11)
    expect(en).toContain("Delayed equity quotes");
    expect(en).toContain("live crypto/FX where labelled");
    // the free-tier section still exists with its promise
    expect(en).toContain("No tiers, no subscriptions, no checkout");
  });

  it("the backed claims stay — crypto CoinMarketCap line and LIVE vocabulary", () => {
    const footer = read("components/ui/LegalDisclaimer.tsx");
    // #569 deleted the CoinGecko transport (2026-12-27): the footer must
    // name the stored CoinMarketCap feed actually served, labelled
    // LIVE/CACHED per freshness — never the dead CoinGecko LIVE claim.
    expect(footer).toContain("CoinMarketCap quotes where labelled LIVE or CACHED");
    expect(footer).not.toContain("live quotes from CoinGecko where labelled LIVE");
    const en = read("messages/en.json");
    // Round 53 (DELIV-4 item 5): the old "LIVE RSS" pin was STALE — the
    // news.liveRss key never had a renderer (grep of app/components/lib:
    // zero references; its only production appearance was the inert i18n
    // ns payload embedded in flight data, not a rendered label). The key
    // is deleted per rule 17 (dead code), pinned by the copyAudit
    // dead-keys-for-every-locale family. The honest liveness control for
    // the feed — which IS real (production probe 2026-10-11 returned 223
    // fresh RSS items) — is the auto-refresh disclosure:
    expect(en).toContain("Auto-refreshes every 5 minutes");
    expect(en).not.toContain("\"liveRss\"");
  });

  it("the /news metadata no longer claims 'live news'", () => {
    const layout = read("app/news/layout.tsx");
    expect(layout).not.toMatch(/live news/i);
    // positive control: the title still names the surface
    expect(layout).toContain("Market Intelligence");
  });

  it("the footer forex line no longer says 'Verify live rates'", () => {
    // comment lines are documentation, not UI strings (the P0-7 precedent)
    const code = read("components/ui/LegalDisclaimer.tsx")
      .split("\n")
      .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
      .join("\n");
    expect(code).not.toContain("Verify live rates");
    // positive control: the honest reference-row disclosure stays
    // (full-tab audit 2026-12-27: the surface now serves labelled
    // LIVE/CACHED observations, so REFERENCE rows carry the disclosure)
    expect(code).toContain("static dataset — illustrative, not current");
  });

  it("News stays in the sidebar nav and the dashboard mobile nav (RESP-2, founder words 2026-10-12)", () => {
    const sidebar = read("components/Sidebar.tsx");
    const nav = read("lib/shell/nav.ts");
    const dashboard = read("components/dashboard/DashboardClient.tsx");
    // RESP-2: "News stays in the nav" — the 11 Oct hide is reversed.
    expect(nav).toMatch(/href:\s*"\/news"/);
    expect(dashboard).toMatch(/href:\s*"\/news"/);
    // positive controls (B-18): the nav keeps its other destinations
    expect(nav).toMatch(/href:\s*"\/stocks"/);
    expect(nav).toMatch(/href:\s*"\/rishis"/);
    expect(nav).toMatch(/href:\s*"\/pricing"/);
    expect(sidebar).toMatch(/PRIMARY_ROUTES/);
    expect(dashboard).toMatch(/href:\s*"\/stocks"/);
  });

  it("the News empty state renders the founder's honest copy: 'No headlines yet' (RESP-2)", () => {
    const page = read("app/news/page.tsx");
    expect(page).toContain("No headlines yet");
    // positive control (B-18): the fetch-failure honesty stays its own state
    expect(page).toContain("Nothing is shown rather than made-up headlines.");
  });

  it("News is in the sitemap (RESP-2 reversal: the surface is nav-visible again)", () => {
    const sitemap = read("app/sitemap.ts");
    expect(sitemap).toMatch(/'\/news'/);
    // positive control: the sitemap still carries live routes
    expect(sitemap).toMatch(/\/stocks/);
  });

  it("the dead fabricated-data imports are gone from the news list page (rule 17)", () => {
    // comment lines are documentation, not code (the P0-7 precedent)
    const code = read("app/news/page.tsx")
      .split("\n")
      .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
      .join("\n");
    for (const name of ["NEWS_FEED", "TICKER_ITEMS", "TRENDING_TOPICS", "IPL_TEAMS", "CRICKET_LIVE"]) {
      expect(code).not.toContain(name);
    }
    // positive control: the page still types its card with the shared type
    expect(code).toContain("NewsItem");
  });

  it("the patterns bite (embedded pre-fix strings must match — C5)", () => {
    // pre-fix pricing subtitle (value on a JSON line) must match the scanner
    expect(
      '"subtitle": "Every feature on Rishi Terminal is free — all Rishis, AI chat, the full stock list, portfolio tools and live prices. No tiers, no subscriptions, no checkout.",'.match(
        /:\s*".*[Ll]ive prices/,
      ),
    ).not.toBeNull();
    // a key NAME containing LivePrices without a claim value must NOT match
    expect('"livePrices": "Market data where available",'.match(/:\s*".*[Ll]ive prices/)).toBeNull();
    // the nav pattern matches the pre-fix sidebar line
    expect('{ href: "/news",        label: t("nav.news"),           icon: "◈" },'.match(
      /href:\s*"\/news"/,
    )).not.toBeNull();
    // the sitemap pattern matches the pre-fix row
    expect("{ path: '/news', priority: 0.7, changeFrequency: 'daily' },".match(/'\/news'|\/news,/)).not.toBeNull();
  });

  it("the round-47 audit follow-up: no 'Everything Is Free' / 'every verdict' / 'Live currency markets' / fake progress claims in any locale", () => {
    const files = messageFiles();
    const hits: string[] = [];
    for (const f of files) {
      const src = read(f);
      for (const [i, raw] of src.split("\n").entries()) {
        if (/Everything Is Free|every verdict|Live currency markets/.test(raw)) {
          hits.push(`${f}:${i + 1}: ${raw.trim().slice(0, 100)}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("the honest replacements are present (positive controls, B-18)", () => {
    const en = read("messages/en.json");
    // the pricing title describes the CURRENT access model (FD-7 + 410
    // payment routes), not a permanence promise
    expect(en).toContain('"title": "Free — No Tiers, No Checkout"');
    // RULES-3 (founder, 12 Oct 2026): the count claim is the canonical
    // one-wording sentence — "every persona, every framework" phrasing is
    // retired with the "All 21 Rishis" form it rode in.
    expect(en).toContain("21 Rishis: 20 frameworks, Jim Chanos chat-only");
    // the forex subtitle qualifies liveness instead of claiming it wholesale
    expect(en).toContain("Currency markets with macro lenses — live rates where labelled LIVE, reference data otherwise");
    // the knowledge-graph unavailability renders honestly (nothing is 'building')
    expect(en).toContain('"unavailable": "Knowledge Graph unavailable"');
    const kgv = read("components/stock/KnowledgeGraphView.tsx");
    expect(kgv).toContain('t("kg.unavailable")');
    expect(kgv).not.toContain('t("kg.building")');
  });

  it("the dead wisdom-graph modules are gone (rule 17)", () => {
    const fileGone = (p: string) => {
      try { read(p); return false; } catch { return true; }
    };
    expect(fileGone("components/stock/WisdomGraph.tsx")).toBe(true);
    expect(fileGone("lib/wisdom/graph.ts")).toBe(true);
  });

  it("the forex macro-rishi section carries no unbacked superlative and discloses the simulated lenses", () => {
    // PR-U: the bios moved to the canonical roster (lib/forex/roster.ts);
    // the disclosure line stays in the detail client. Check both homes.
    const fx = read("components/forex/ForexDetailClient.tsx");
    const roster = read("lib/forex/roster.ts");
    expect(fx).not.toContain("Best macro track record in history");
    expect(roster).not.toContain("Best macro track record in history");
    expect(roster).toContain("Managed the Quantum Fund alongside Soros (public record)");
    // AUDIT 2026-12-27: the disclosure is GENERATED from the roster in
    // lib/forex/macroLens.ts (so it can never name a Rishi the page does not
    // show), and the client renders that function. The wording gate follows
    // the string to its new home; it does not stop biting.
    const lens = read("lib/forex/macroLens.ts");
    expect(lens).toContain("simulated lenses on public frameworks");
    expect(lens).toContain("NOT their views");
    expect(fx).toContain("forexLensDisclosure()");
  });

  it("the follow-up patterns bite (embedded pre-fix strings must match — C5)", () => {
    expect('"title": "Everything Is Free",'.match(/Everything Is Free/)).not.toBeNull();
    expect('"allRishis": "All 21 Rishis — every persona, every verdict",'.match(/every verdict/)).not.toBeNull();
    expect('"subtitle": "Live currency markets with macro analysis from legendary traders",'.match(/Live currency markets/)).not.toBeNull();
    expect("bio: 'Managed Soros Quantum Fund. Best macro track record in history.'".match(/Best macro track record in history/)).not.toBeNull();
  });
});
