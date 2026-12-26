/**
 * Consultant deep-pass (main @ 97e43d0) — PR-S / PR-T / PR-U fail-first pins.
 *
 * Every describe block below failed on the base commit:
 *  - PR-S: Compare crashed on a null verdict (TCS), Watchlist rendered 16
 *    humanized i18n keys, the stock-page chat showed the raw
 *    "Unexpected end of JSON input", /methodology/README 404'd.
 *  - PR-T: Portfolio said "Strong Consensus" over missing verdicts,
 *    Watchlist invented Rishi conviction 1, Forex rated missing data
 *    "NEGATIVE", the homepage said "today's session" on a Saturday and
 *    leaked "(P0-1)", the Wisdom panel repeated its lesson and claimed
 *    unsourced "similar companies".
 *  - PR-U: the "Light" toggle switched between two dark themes, the
 *    footer/Terms called licensed NSE data "unofficial ... under no data
 *    contract", the homepage promoted Commodities/Bonds that the nav
 *    hides, and /forex/rishis listed a different roster than USD/INR.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";

import {
  hasCompareVerdict,
  tensionFace,
  firstNameOrDash,
  pillarScore,
  disagreementFromSpreads,
  rankedByConsensus,
  type CompareVerdictLike,
} from "../lib/lab/compareFace";
import {
  rishiConvictionForScore,
  combinedConviction,
} from "../lib/lab/watchlistFace";
import {
  councilFace,
  portfolioScoreFace,
} from "../lib/lab/portfolioCouncilFace";
import { forexEdgeRating } from "../lib/forex/edgeFace";
import { MACRO_RISHIS } from "../lib/forex/macroRishis";
import {
  parseJsonBodyText,
  readJsonBody,
  CHAT_UNAVAILABLE_MESSAGE,
} from "../lib/chat/safeBody";
import { todayPanelFace } from "../lib/movers/sessionGate";
import { listMethodologyDocs } from "../lib/methodology/index";
import { TodayPanel } from "../components/dashboard/TodayPanel";

const REPO = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(REPO, p), "utf8");
const stripComments = (src: string) =>
  src
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");

// ── PR-S1: Compare must not crash on a verdict-less stock (TCS) ─────────────
describe("PR-S1 — Compare renders a null verdict honestly", () => {
  const tcs: CompareVerdictLike = {
    symbol: "TCS",
    consensus: null,
    tension: null,
    tensionSpread: null,
    topBull: null,
    topBear: null,
    scores: [],
  };

  it("a null tension renders 'No verdict', never throws", () => {
    expect(hasCompareVerdict(tcs)).toBe(false);
    expect(tensionFace(tcs.tension, tcs.tensionSpread)).toContain("No verdict");
    expect(firstNameOrDash(tcs.topBull?.full)).toBe("—");
    expect(pillarScore(tcs.scores, "Warren Buffett")).toBeNull();
  });

  it("disagreement over only-missing spreads is null, not 0", () => {
    expect(disagreementFromSpreads([null, null, undefined])).toBeNull();
    expect(disagreementFromSpreads([10, 20])).toBe(15);
  });

  it("ranking puts null verdicts last instead of coercing them to 0", () => {
    const ranked = rankedByConsensus([
      { symbol: "TCS", consensus: null },
      { symbol: "ABC", consensus: 62 },
    ]);
    expect(ranked.map((r) => r.symbol)).toEqual(["ABC", "TCS"]);
  });

  it("CompareTab no longer splits a possibly-null tension inline", () => {
    const src = stripComments(read("components/lab/CompareTab.tsx"));
    expect(src).not.toContain("e.tension.split");
    expect(src).toContain("compareFace");
  });
});

// ── PR-S2: Watchlist i18n keys exist in every locale ────────────────────────
describe("PR-S2 — no raw/humanized Watchlist i18n keys", () => {
  const watchlistSrc = read("components/lab/WatchlistTab.tsx");
  const usedKeys = [
    ...new Set(
      [...watchlistSrc.matchAll(/\bt\(\s*['"](lab\.[^'"]+)['"]/g)].map((m) => m[1]),
    ),
  ];

  it("WatchlistTab uses lab.* keys (positive control the extraction found them)", () => {
    expect(usedKeys.length).toBeGreaterThanOrEqual(15);
  });

  it("every lab.* key exists in every locale catalog", () => {
    const files = readdirSync(path.join(REPO, "messages")).filter((f) =>
      f.endsWith(".json"),
    );
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const catalog = JSON.parse(read(`messages/${f}`)) as Record<string, unknown>;
      const lab = catalog.lab as Record<string, unknown> | undefined;
      expect(lab, `${f} has no lab namespace`).toBeDefined();
      for (const key of usedKeys) {
        let v: unknown = catalog;
        for (const part of key.split(".")) {
          v = (v as Record<string, unknown>)?.[part];
        }
        expect(typeof v, `${f} missing ${key}`).toBe("string");
        expect((v as string).length, `${f} ${key} is empty`).toBeGreaterThan(0);
      }
    }
  });

  it("en.json carries the lab namespace (the bundle-gate baseline is fixed)", () => {
    const en = JSON.parse(read("messages/en.json"));
    expect(en.lab).toBeDefined();
    expect(en.lab.scoreHeader).toBe("Rishi Score");
  });

  it("/lab provides the lab namespace to the client tree", () => {
    expect(read("app/lab/page.tsx")).toMatch(/ns=\{\{[^}]*\blab\b/);
  });

  it("chat.aiUnavailable exists at the path the chat client reads", () => {
    for (const f of ["en.json", "hi.json", "bn.json", "mr.json", "te.json", "ta.json", "pseudo.json"]) {
      const catalog = JSON.parse(read(`messages/${f}`));
      expect(typeof catalog.chat?.aiUnavailable, `${f} chat.aiUnavailable`).toBe("string");
    }
  });
});

// ── PR-S3: chat JSON parse errors never reach the user ──────────────────────
describe("PR-S3 — chat handles empty/non-JSON error bodies cleanly", () => {
  it("empty and HTML bodies parse to null, valid JSON survives", async () => {
    expect(parseJsonBodyText("")).toBeNull();
    expect(parseJsonBodyText("   ")).toBeNull();
    expect(parseJsonBodyText("<html>503</html>")).toBeNull();
    expect(parseJsonBodyText('{"text":"hi"}')).toEqual({ text: "hi" });
    await expect(
      readJsonBody({ text: async () => "" } as Response),
    ).resolves.toBeNull();
    await expect(
      readJsonBody({ text: async () => "Service Unavailable" } as Response),
    ).resolves.toBeNull();
  });

  it("the unavailable message is human text, never a parser leak", () => {
    expect(CHAT_UNAVAILABLE_MESSAGE).toContain("unavailable");
    expect(CHAT_UNAVAILABLE_MESSAGE).not.toMatch(/JSON|Unexpected/i);
  });

  it("neither chat client calls res.json() unguarded", () => {
    for (const f of ["components/chat/RishiChat.tsx", "components/stock/WisdomChat.tsx"]) {
      expect(stripComments(read(f)), f).not.toContain("await res.json()");
      expect(read(f), f).toContain("safeBody");
    }
  });
});

// ── PR-S4: the methodology index must not link to a 404 ─────────────────────
describe("PR-S4 — every methodology slug resolves", () => {
  it("listed slugs are all valid route slugs (no README)", async () => {
    const docs = await listMethodologyDocs();
    expect(docs.length).toBeGreaterThanOrEqual(20);
    for (const d of docs) {
      expect(d.slug, `slug ${d.slug}`).toMatch(/^[a-z0-9-]+$/);
    }
    expect(docs.map((d) => d.slug)).not.toContain("README");
  });
});

// ── PR-T1/T2: no invented conviction or consensus ───────────────────────────
describe("PR-T1/T2 — missing verdict is never conviction 1 or Strong Consensus", () => {
  it("rishi conviction is null when there is no score", () => {
    expect(rishiConvictionForScore(null)).toBeNull();
    expect(rishiConvictionForScore(undefined)).toBeNull();
    expect(combinedConviction(null, 5)).toBeNull();
    // positive control: a real low score still maps to a real conviction
    expect(rishiConvictionForScore(40)).toBe(1);
    expect(rishiConvictionForScore(80)).toBe(9);
  });

  it("a portfolio with no verdicts has no score and no council consensus", () => {
    const rows = [
      { consensus: null, tensionSpread: null, topBull: null, topBear: null },
      { consensus: null, tensionSpread: null, topBull: null, topBear: null },
    ];
    expect(portfolioScoreFace(rows.map((r) => ({ score: r.consensus, current: 100 })))).toBeNull();
    const face = councilFace(rows);
    expect(face.hasVerdict).toBe(false);
    expect(face.avgSpread).toBeNull();
    expect(face.label).not.toContain("Strong Consensus");
    expect(face.verdict).not.toContain("consistent conviction");
  });

  it("a genuinely agreed portfolio still reads Strong Consensus (positive control)", () => {
    const face = councilFace([
      { consensus: 70, tensionSpread: 8, topBull: "Buffett", topBear: "Graham" },
    ]);
    expect(face.hasVerdict).toBe(true);
    expect(face.label).toBe("Strong Consensus");
  });

  it("Overview/Watchlist/Intelligence no longer coerce consensus to 0", () => {
    for (const f of [
      "components/lab/OverviewTab.tsx",
      "components/lab/WatchlistTab.tsx",
      "components/lab/IntelligenceTab.tsx",
    ]) {
      const src = stripComments(read(f));
      expect(src, f).not.toMatch(/consensus\s*\?\?\s*0/);
      expect(src, f).not.toMatch(/tensionSpread\s*\?\?\s*0/);
    }
  });
});

// ── PR-T3: Forex missing data is UNAVAILABLE, never NEGATIVE ────────────────
describe("PR-T3 — Forex edge rating on missing data", () => {
  it("null stock value or benchmark is UNAVAILABLE", () => {
    expect(forexEdgeRating(null, 1.5, true)).toBe("UNAVAILABLE");
    expect(forexEdgeRating(2, null, true)).toBe("UNAVAILABLE");
    expect(forexEdgeRating(undefined, 5, false)).toBe("UNAVAILABLE");
    expect(forexEdgeRating(2, 1.5, true)).toBe("POSITIVE");
    expect(forexEdgeRating(1, 1.5, true)).toBe("NEGATIVE");
  });

  it("ForexDetailClient never renders NEGATIVE for a missing value", () => {
    const src = stripComments(read("components/forex/ForexDetailClient.tsx"));
    expect(src).not.toContain("good ? 'POSITIVE' : 'NEGATIVE'");
    expect(src).toContain("forexEdgeRating");
  });
});

// ── PR-T4: Saturday is not \"today's session\"; no (P0-1) leak ──────────────
describe("PR-T4 — Today panel obeys the market-session state", () => {
  // Saturday 2026-12-26, 15:40 IST
  const saturdayMs = Date.parse("2026-12-26T10:10:00Z");

  it("Saturday face: weekend, closed, last session referenced", () => {
    const face = todayPanelFace(saturdayMs);
    expect(face.isWeekend).toBe(true);
    expect(face.isSessionToday).toBe(false);
    expect(face.headline).toContain("Last session");
    expect(face.sessionDate).not.toBe(face.istDate);
  });

  it("rendered panel on Saturday: no today's-session claim, no (P0-1)", () => {
    const html = renderToString(
      React.createElement(TodayPanel, {
        movers: { snapshot: null, currentSession: false, stale: true, labelText: null, pickIsToday: false },
        latestNews: null,
        verdicts: null,
        tracking: null,
        indices: null,
        nowMs: saturdayMs,
      } as Parameters<typeof TodayPanel>[0]),
    );
    expect(html).not.toContain("(P0-1)");
    expect(html).not.toContain("today&#x27;s session has not produced");
    expect(html).not.toContain("today's session has not produced");
    expect(html).toContain("Weekend");
  });
});

// ── PR-T5: Wisdom panel deduplicates and drops unsourced claims ─────────────
describe("PR-T5 — WisdomSidebar shows the lesson once, no similar-companies claim", () => {
  it("the lesson renders once and SIMILAR COMPANIES is gone", () => {
    const src = read("components/stock/WisdomSidebar.tsx");
    expect(src).not.toContain("SIMILAR COMPANIES");
    expect(src.match(/parallel\.lesson/g)?.length ?? 0).toBe(1);
  });
});

// ── PR-U1: no fake Light toggle ─────────────────────────────────────────────
describe("PR-U1 — the broken Light/Dark toggle is gone", () => {
  it("TopBar offers no Light/Dark toggle", () => {
    const src = stripComments(read("components/TopBar.tsx"));
    expect(src).not.toContain("toggleTheme");
    expect(src).not.toMatch(/>\s*Light\s*</);
    expect(src).not.toMatch(/>\s*Dark\s*</);
  });

  it("the layout no longer resurrects a stored dark theme", () => {
    expect(read("app/layout.tsx")).not.toContain("localStorage.getItem('rishi.theme')");
  });
});

// ── PR-U2: licensing wording matches lib/licensing.ts truth ─────────────────
describe("PR-U2 — equity licensing wording reconciles to lib/licensing.ts", () => {
  it("footer names licensed NSE use (letter ref) and scopes 'unofficial' to Yahoo", () => {
    const src = read("components/ui/LegalDisclaimer.tsx");
    expect(src).toContain("NSE/MD/DATA/PERM/2026/0847");
    expect(src).not.toContain("unofficial, delayed quotes from NSE India / Yahoo Finance");
  });

  it("Terms section 3 states the NSE licence, not 'under no data contract' for NSE", () => {
    const src = read("app/terms/page.tsx");
    expect(src).toContain("NSE/MD/DATA/PERM/2026/0847");
    expect(src).toMatch(/licensed/i);
    expect(src).not.toMatch(/unofficial, delayed public sources — NSE/);
  });
});

// ── PR-U3: homepage promotion matches nav visibility ────────────────────────
describe("PR-U3 — homepage does not promote nav-hidden markets", () => {
  it("DashboardTail markets list carries no Commodities/Bonds tiles", () => {
    const src = stripComments(read("components/dashboard/DashboardTail.tsx"));
    expect(src).not.toContain("href: '/commodities'");
    expect(src).not.toContain('href: "/commodities"');
    expect(src).not.toContain("href: '/bonds'");
    expect(src).not.toContain('href: "/bonds"');
  });
});

// ── PR-U4: one canonical Forex Rishi roster ─────────────────────────────────
describe("PR-U4 — /forex/rishis and USD/INR read one roster", () => {
  it("the roster is the scorer roster (Soros, Dalio, Druckenmiller, Tudor Jones)", () => {
    expect(MACRO_RISHIS.map((r) => r.name)).toEqual([
      "George Soros",
      "Ray Dalio",
      "Stanley Druckenmiller",
      "Paul Tudor Jones",
    ]);
  });

  it("both surfaces import the roster; Rajan is not a fifth unbacked name", () => {
    expect(read("app/forex/rishis/page.tsx")).toContain("macroRishis");
    expect(read("app/forex/rishis/page.tsx")).not.toContain("Raghuram Rajan");
    expect(read("components/forex/ForexDetailClient.tsx")).toContain("macroRishis");
  });
});
