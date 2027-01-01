/**
 * P4-SECONDARY-ROUTES — Phase P4 "Secondary routes polish". Fail-first.
 *
 *  1. /news: twist-reveal availability rule (reveal ONLY a snippet the feed
 *     carried; hide the toggle otherwise), the Ask-Rishi link, and the
 *     snippet backfill in the RSS normaliser (alternate text fields wired
 *     through when present — never a page scraper).
 *  2. /lab: story headline + shield mapping (0%, 50%, empty, unpriced).
 *  3. /alerts: sample-rule text builder (never a hard-coded price/yield).
 *  4. /rishis: debate cards from EXISTING documented data; "Not documented"
 *     when a record carries no limitation.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askRishiHref, askRishiQuestion, twistRevealState } from "@/lib/news/twist";
import { extractSnippetXml } from "@/lib/news/server";
import { buildLabHeadline, clampShieldPct, convictionRead, mapShieldSleeves, pickConviction, SHIELD_GSEC_SHARE, SHIELD_GOLD_SHARE } from "@/lib/lab/labStory";
import { describeMacroRule, describeSampleRule, parseReplayDraft, SAMPLE_RULES_LABEL } from "@/lib/alerts/sampleRules";
import { PERSONA_DISPLAY } from "@/lib/chat/registryDisplay";
import { buildDebateCards, buildDebateMessages, NOT_DOCUMENTED, sectionText } from "@/lib/investors/debateCards";
import { parseMarkdown } from "@/lib/methodology/markdown";

const read = (p: string) => readFileSync(p, "utf8");

describe("P4 /news — twist-reveal availability", () => {
  const base = { region: "INDIA", headline: "RBI holds repo rate, cites sticky core inflation" };

  it("a real feed snippet is revealable", () => {
    const s = twistRevealState({ ...base, summary: "The committee kept the rate unchanged; governor cited inflation and global uncertainty." });
    expect(s).toEqual({ available: true, state: "ok" });
  });

  it("no snippet → the toggle is hidden (never a written twist)", () => {
    expect(twistRevealState({ ...base, summary: "" }).available).toBe(false);
    expect(twistRevealState({ ...base, summary: base.headline })).toEqual({ available: false, state: "same-as-headline" });
    expect(twistRevealState({ ...base, summary: "short" })).toEqual({ available: false, state: "too-short" });
  });

  it("Google News link-only descriptions (headline + publisher) are NOT a snippet", () => {
    const headline = "European stocks steady, US futures weaken as AI fears linger - Reuters";
    expect(twistRevealState({ region: "GLOBAL", headline, summary: "European stocks steady, US futures weaken as AI fears linger Reuters" }))
      .toEqual({ available: false, state: "link-only" });
  });

  it("a non-public region never reveals", () => {
    expect(twistRevealState({ region: "OTHER", headline: "x".repeat(40), summary: "y".repeat(80) }).state).toBe("not-public");
  });

  it("Ask Rishi links to /chat?q=<url-encoded headline question>", () => {
    const href = askRishiHref("Nifty 50 & Sensex rise 1%");
    expect(href.startsWith("/chat?q=")).toBe(true);
    expect(decodeURIComponent(href.slice("/chat?q=".length))).toBe(askRishiQuestion("Nifty 50 & Sensex rise 1%"));
    expect(askRishiHref("x".repeat(1000)).length).toBeLessThan(600);
  });
});

describe("P4 /news — snippet backfill in the RSS normaliser", () => {
  it("a missing/empty <description> falls back to an alternate text field the feed carries", () => {
    expect(extractSnippetXml("<item><title><![CDATA[A]]></title><description><![CDATA[]]></description><media:description>Alt text</media:description></item>")).toBe("Alt text");
    expect(extractSnippetXml("<item><title>A</title><content:encoded><![CDATA[<p>Body text</p>]]></content:encoded></item>")).toBe("Body text");
    expect(extractSnippetXml("<item><title>A</title><dc:description>Desc</dc:description></item>")).toBe("Desc");
  });

  it("a present <description> is unchanged (the count path and every existing summary stay)", () => {
    expect(extractSnippetXml("<item><title>A</title><description><![CDATA[Primary]]></description><media:description>Alt</media:description></item>")).toBe("Primary");
  });

  it("no text field anywhere → empty (summary falls back to the title, as today)", () => {
    expect(extractSnippetXml("<item><title>A</title></item>")).toBe("");
    expect(extractSnippetXml("<item><title>A</title><description></description></item>")).toBe("");
  });

  it("the normaliser reads its snippet through the one extractor", () => {
    const src = read("lib/news/server.ts");
    expect(src).toContain("extractSnippetXml(itemXml)");
    expect(src).not.toMatch(/extractTag\(itemXml, 'description'\)\.slice/);
    expect(src).toContain("export function extractSnippetXml");
  });
});

describe("P4 /lab — story-arc headline (pure)", () => {
  it("empty portfolio → the honest fallback (the Empty state stays)", () => {
    const h = buildLabHeadline({ holdingsCount: 0, best: null, top5Pct: null });
    expect(h.state).toBe("empty");
    expect(h.text).toContain("Your Portfolio is Empty");
  });

  it("unpriced book → nothing estimated", () => {
    expect(buildLabHeadline({ holdingsCount: 3, best: null, top5Pct: null }).state).toBe("unpriced");
    expect(buildLabHeadline({ holdingsCount: 3, best: null, top5Pct: null }).text).not.toMatch(/\d+(\.\d+)?%/);
  });

  it("top winner + concentration risk from the portfolio's own numbers", () => {
    const h = buildLabHeadline({ holdingsCount: 4, best: { symbol: "TCS", plPct: 12.34 }, top5Pct: 72 });
    expect(h.state).toBe("ready");
    expect(h.text).toContain("TCS");
    expect(h.text).toContain("+12.3%");
    expect(h.text).toContain("72%");
    expect(h.text).toContain("high");
  });

  it("headline vocabulary is descriptive, never buy/sell advice", () => {
    const h = buildLabHeadline({ holdingsCount: 2, best: { symbol: "INFY", plPct: -3 }, top5Pct: 90 });
    expect(h.text).not.toMatch(/\b(buy|sell|should|recommend)\b/i);
  });
});

describe("P4 /lab — Diversification Shield sleeve mapping (pure)", () => {
  const book = [{ label: "TCS", value: 600 }, { label: "INFY", value: 400 }];

  it("0% → the portfolio weights unchanged, no shield sleeve", () => {
    const m = mapShieldSleeves(book, 0);
    expect(m.available).toBe(true);
    expect(m.shieldPct).toBe(0);
    expect(m.sleeves).toEqual([{ label: "TCS", pct: 60 }, { label: "INFY", pct: 40 }]);
  });

  it("50% → equity halves, G-Sec + Gold at the stated fixed ratio, sums to 100", () => {
    const m = mapShieldSleeves(book, 50);
    const g = m.sleeves.find(s => s.label === "India 10Y G-Sec")!;
    const gold = m.sleeves.find(s => s.label === "Gold")!;
    expect(g.pct).toBeCloseTo(50 * SHIELD_GSEC_SHARE, 1);
    expect(gold.pct).toBeCloseTo(50 * SHIELD_GOLD_SHARE, 1);
    expect(m.sleeves.reduce((s, x) => s + (x.pct ?? 0), 0)).toBeCloseTo(100, 0);
    expect(m.sleeves[0]!.pct).toBe(30);
  });

  it("bounds are clamped to 0–50; NaN reads as 0", () => {
    expect(clampShieldPct(80)).toBe(50);
    expect(clampShieldPct(-5)).toBe(0);
    expect(clampShieldPct(NaN)).toBe(0);
    expect(mapShieldSleeves(book, 999).shieldPct).toBe(50);
  });

  it("empty or unpriced portfolio → available:false, every pct null (never 0)", () => {
    expect(mapShieldSleeves([], 20).available).toBe(false);
    const m = mapShieldSleeves([{ label: "TCS", value: null }, { label: "INFY", value: 100 }], 20);
    expect(m.available).toBe(false);
    expect(m.sleeves.every(s => s.pct === null)).toBe(true);
  });

  it("Munger/Greenblatt conviction comes from the verdict set or is honestly unavailable", () => {
    expect(pickConviction(null)).toEqual({ munger: null, greenblatt: null, available: false });
    expect(convictionRead(pickConviction(null))).toBe("not available");
    expect(pickConviction([{ name: "Munger", score: 70 }, { name: "Greenblatt", score: 40 }, { name: "Buffett", score: 90 }]))
      .toEqual({ munger: 70, greenblatt: 40, available: true });
    expect(convictionRead(pickConviction([{ name: "Munger", score: 70 }, { name: "Greenblatt", score: 40 }]))).toBe("Munger more convinced");
    expect(convictionRead(pickConviction([{ name: "Munger", score: null }]))).toBe("not available");
  });
});

describe("P4 /alerts — sample rule text (pure)", () => {
  it("renders offered kinds with the caller's symbol; no threshold → '—' (no hard-coded price)", () => {
    expect(SAMPLE_RULES_LABEL).toBe("Sample rules — illustration, not active");
    expect(describeSampleRule({ kind: "price_above", symbol: "tcs", threshold: null })).toBe("Alert when TCS is at or above —");
    expect(describeSampleRule({ kind: "price_below", symbol: "RELIANCE", threshold: 2500.5 })).toBe("Alert when RELIANCE is at or below ₹2,500.5");
  });

  it("a kind the server never checks is refused (never a rule that cannot fire)", () => {
    expect(describeSampleRule({ kind: "score_above", symbol: "TCS", threshold: 70 })).toBeNull();
    expect(describeSampleRule({ kind: "filing_new", symbol: "TCS", threshold: 0 })).toBeNull();
  });

  it("macro rule renders '—' for a yield nobody observed", () => {
    expect(describeMacroRule("US 10Y", 15, null)).toBe("Alert when US 10Y moves +15 bps from —");
    expect(describeMacroRule("US 10Y", null, 4.123)).toBe("Alert when US 10Y moves — from 4.12%");
  });
});

describe("P4 /alerts — hand-off from a Bar Replay bar (the public /alerts query, pure)", () => {
  it("a STOCK symbol and a positive price under the API cap become a draft", () => {
    expect(parseReplayDraft({ symbol: "RELIANCE", price: "2861.05" })).toEqual({ symbol: "RELIANCE", threshold: 2861.05 });
    expect(parseReplayDraft({ symbol: "TCS", price: "4000" })).toEqual({ symbol: "TCS", threshold: 4000 });
    expect(parseReplayDraft({ symbol: "M&M", price: "0.01" })).toEqual({ symbol: "M&M", threshold: 0.01 });
  });

  it("everything else is refused (array, missing, non-numeric, zero, exponent, cap, odd or overlong input)", () => {
    for (const q of [
      {}, { symbol: "RELIANCE" }, { price: "10" },
      { symbol: ["RELIANCE"], price: "10" }, { symbol: "RELIANCE", price: ["10"] },
      { symbol: "reliance", price: "10" }, { symbol: "<script>", price: "5" }, { symbol: "A".repeat(21), price: "5" }, { symbol: "", price: "5" },
      { symbol: "TCS", price: "abc" }, { symbol: "TCS", price: "" }, { symbol: "TCS", price: "-5" }, { symbol: "TCS", price: "0" }, { symbol: "TCS", price: "00.5" },
      { symbol: "TCS", price: "1e3" }, { symbol: "TCS", price: "NaN" }, { symbol: "TCS", price: "Infinity" }, { symbol: "TCS", price: "1000000000" },
      { symbol: "TCS", price: "12; drop" }, { symbol: "TCS", price: "1.23456789" }, { symbol: "TCS", price: " 10" },
    ]) expect(parseReplayDraft(q), JSON.stringify(q)).toBeNull();
  });

  it("the draft renders as SAMPLE rules that carry the symbol and the bar's price (price kinds only — no new kind)", () => {
    const d = parseReplayDraft({ symbol: "RELIANCE", price: "2861.05" });
    if (!d) throw new Error("unreachable — asserted above");
    expect(describeSampleRule({ kind: "price_above", symbol: d.symbol, threshold: d.threshold })).toBe("Alert when RELIANCE is at or above ₹2,861.05");
    expect(describeSampleRule({ kind: "price_below", symbol: d.symbol, threshold: d.threshold })).toBe("Alert when RELIANCE is at or below ₹2,861.05");
  });
});

describe("P4 /rishis — debate cards from EXISTING documented data", () => {
  const docs = ["buffett", "greenblatt", "chanos"]
    .map(slug => {
      try { return { slug, title: "x", blocks: parseMarkdown(read(`docs/methodology/${slug}.md`)), raw: read(`docs/methodology/${slug}.md`) }; }
      catch { return null; }
    })
    .filter(Boolean) as { slug: string; blocks: ReturnType<typeof parseMarkdown>; raw: string }[];
  const sources = docs.map(d => ({ slug: d.slug, title: (d.blocks.find(b => b.type === "h1") as { text: string }).text, blocks: d.blocks }));

  it("positive control: the real docs were read", () => {
    expect(sources.length).toBe(2);
    expect(sources[0]!.title).toContain("(Warren Buffett)");
  });

  it("every Rishi gets a stance from its own record (philosophy + formula)", () => {
    const cards = buildDebateCards(PERSONA_DISPLAY, sources);
    expect(Object.keys(cards)).toHaveLength(PERSONA_DISPLAY.length);
    for (const p of PERSONA_DISPLAY) {
      expect(cards[p.id]!.stance.startsWith(p.philosophy)).toBe(true);
      expect(cards[p.id]!.stanceSource).toContain("persona record");
    }
  });

  it("a documented limitation is copied verbatim from the methodology doc; none → Not documented", () => {
    const cards = buildDebateCards(PERSONA_DISPLAY, sources);
    expect(cards.buffett!.blindSpot).toContain("Banks and financials"); // Sectors where it does not apply
    expect(cards.buffett!.blindSpot).toContain("mktcap = 0"); // Known failure modes
    expect(cards.buffett!.blindSpotSource).toContain("Known failure modes / Sectors where it does not apply");
    // #728 (live audit 2027-01-01, P0-2: "cards cite the document, not the
    // repository"): a repo file path WAS the internal dev artifact on the
    // customer card. The citation names the document by its TITLE now —
    // this supersedes the docs/methodology/buffett.md path expectation;
    // the traceability intent (source names the doc + the headings)
    // survives, and the repo-path form is banned outright.
    expect(cards.buffett!.blindSpotSource).toContain("(Warren Buffett)");
    expect(cards.buffett!.blindSpotSource).not.toContain("docs/");
    expect(cards.buffett!.blindSpotSource).not.toContain(".md");
    expect(cards.chanos!.blindSpot).toBeNull();
    expect(NOT_DOCUMENTED).toBe("Not documented");
    expect(cards.chanos!.blindSpotSource).toBeNull();
    // chanos has no methodology doc (chat-only, never scored)
    expect(sources.some(s => s.title.includes("Chanos"))).toBe(false);
  });

  it("no score is ever invented for a card", () => {
    const cards = buildDebateCards(PERSONA_DISPLAY, sources);
    for (const c of Object.values(cards)) expect("score" in c).toBe(false);
  });

  it("Send Debate builds the two /api/chat bodies of the existing debate mode", () => {
    const cards = buildDebateCards(PERSONA_DISPLAY, sources);
    const [m1, m2] = buildDebateMessages(cards.buffett!, cards.chanos!, "Banks in a rate cut cycle");
    expect(m1.personaId).toBe("buffett");
    expect(m2.personaId).toBe("chanos");
    expect(m2.message).toMatch(/potentially disagreeing/);
    expect(m2.message).toContain(NOT_DOCUMENTED);
    expect(m1.message).toContain("Banks in a rate cut cycle");
  });
});

describe("P4 /rishis — sectionText extracts only the named headings", () => {
  it("reads Rationale but not Known failure modes when only Rationale is asked", () => {
    const blocks = parseMarkdown(read("docs/methodology/munger.md"));
    const rationale = sectionText(blocks, ["Rationale"]);
    expect(rationale).toContain("Inversion");
    expect(sectionText(blocks, ["Not a heading"])).toBeNull();
  });
});
