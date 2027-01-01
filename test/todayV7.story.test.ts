/**
 * today-v7-unified-intelligence — the lead story, the stories and the tape check.
 *
 * The six-frame lead story is built from the day's timestamped items in
 * reading order; a frame's panel always states what it establishes and what
 * it does not. A "tape check" appears ONLY when the matching instrument's
 * quote is observed on this render — never from a guess (C1/C36).
 *
 * Fail-first at origin/main 4fa4bc54: lib/today/story.ts does not exist.
 */
import { describe, expect, it } from "vitest";
import { buildLeadStory, buildStories, instrumentVocab, tapeCheckFor, type FeedItem } from "@/lib/today/story";
import type { MoverRow } from "@/lib/movers/types";

const item = (headline: string, minutesAgo: number, source = "Mint Markets", url = ""): FeedItem => ({ headline, source, minutesAgo, url });

const QUOTED = [{ label: "NIFTY 50", aliases: /\bnifty(?:\s*50)?\b/i, quote: { value: "25,280.4", changeText: "▼ 0.50%", at: "Tue 13 Oct, 15:15 IST" } }];
const UNQUOTED = [{ label: "Copper", aliases: /\bcopper\b/i, quote: null }];

describe("tapeCheckFor — only when the matching instrument quote is observed", () => {
  it("a headline naming a quoted instrument gets that instrument's own value, move and clock", () => {
    const t = tapeCheckFor("Nifty slips as banks drag; Bank Nifty weak", QUOTED);
    expect(t).not.toBeNull();
    expect(t!.instrument).toBe("NIFTY 50");
    expect(t!.observed).toBe(true);
    expect(t!.changeText).toBe("▼ 0.50%");
    expect(t!.at).toBe("Tue 13 Oct, 15:15 IST");
  });
  it("a headline naming an instrument with NO quote is reported as unobserved — not as a zero, not as another instrument's number", () => {
    const t = tapeCheckFor("Copper charts signalled the rally", UNQUOTED);
    expect(t!.observed).toBe(false);
    expect(t!.value).toBeNull();
    expect(t!.changeText).toBeNull();
  });
  it("a headline naming no known instrument returns null", () => {
    expect(tapeCheckFor("Monsoon outlook improves", QUOTED)).toBeNull();
  });
  it("word boundaries — 'SENSEX' must not match inside another word, and the match is case-insensitive", () => {
    const vocab = [{ label: "SENSEX", aliases: /\bsensex\b/i, quote: null }];
    expect(tapeCheckFor("the sensex rose", vocab)!.instrument).toBe("SENSEX");
    expect(tapeCheckFor("nonsensexplain", vocab)).toBeNull();
  });
  it("instrumentVocab derives its aliases from the page's own rows — never a number", () => {
    const mover: MoverRow = { symbol: "RELIANCE", name: "Reliance Industries", source: null, observedAt: null, price: 0, changePct: null, volume: null, kind: "gainer", rank: 1 };
    const v = instrumentVocab({
      indices: [{ label: "NIFTY 50", entry: null }],
      world: [{ label: "S&P 500", entry: null }],
      assets: [{ label: "WTI Crude", entry: null }],
      movers: [mover],
    });
    expect(v.map((x) => x.label)).toEqual(["NIFTY 50", "S&P 500", "WTI Crude", "RELIANCE"]);
    expect(v.every((x) => x.quote === null)).toBe(true);
    expect(tapeCheckFor("Reliance Industries gained", v)!.instrument).toBe("RELIANCE");
    expect(tapeCheckFor("S&P 500 fell", v)!.instrument).toBe("S&P 500");
  });
});

describe("buildLeadStory — six frames when the feed supports them", () => {
  const check = (h: string) => tapeCheckFor(h, QUOTED);
  const items = [
    item("Nifty opens firm; banks lead", 310),
    item("RBI holds rates, flags inflation risks", 200),
    item("Nifty trims gains by afternoon trade", 95),
    item("Brent climbs on supply worry", 40),
    item("Rupee steady against the dollar", 12),
    item("Metal stocks rally on China data", 5),
  ];

  it("frames are in the feed's own time order (oldest first) and never exceed six", () => {
    const s = buildLeadStory(items, check);
    expect(s.frames.length).toBe(6);
    expect(s.frames[0]!.title).toBe("Nifty opens firm; banks lead");
    expect(s.frames[0]!.role).toBe("FIRST REPORT");
    expect(s.frames.map((f) => f.no)).toEqual(["01", "02", "03", "04", "05", "06"]);
  });

  it("every frame's panel states what it establishes and what it does not", () => {
    const s = buildLeadStory(items, check);
    for (const f of s.frames) {
      expect(f.establishes.length).toBeGreaterThan(10);
      expect(f.doesNot.length).toBeGreaterThan(10);
      expect(f.doesNot).toMatch(/not|never|does not/i);
    }
  });

  it("a price-response frame exists only when a tape check is observed, and it refuses causation", () => {
    const s = buildLeadStory(items, check);
    const price = s.frames.find((f) => f.role === "PRICE RESPONSE");
    expect(price).toBeDefined();
    expect(price!.body).toContain("▼ 0.50%");
    expect(price!.doesNot).toMatch(/cause|caus/i);
  });

  it("the last two frames are the static catch and the next checkpoint", () => {
    const s = buildLeadStory(items, check);
    expect(s.frames.at(-2)!.role).toBe("THE CATCH");
    expect(s.frames.at(-1)!.role).toBe("NEXT CHECKPOINT");
  });

  it("a feed that cannot support six frames renders what it can and SAYS SO", () => {
    const s = buildLeadStory([item("Only one report today", 30)], () => null);
    expect(s.frames.length).toBeLessThan(6);
    expect(s.frames.length).toBeGreaterThan(0);
    expect(s.supported).toBe(s.frames.length);
    expect(s.note).toMatch(/of 6 frames/);
  });

  it("an empty feed renders no frames and says so", () => {
    const s = buildLeadStory([], check);
    expect(s.frames).toEqual([]);
    expect(s.note).toMatch(/no timestamped items|not observed/i);
  });
});

describe("buildStories — 'stories worth your time'", () => {
  const check = (h: string) => tapeCheckFor(h, QUOTED);
  const items = [
    item("Nifty slips as banks drag", 20, "Mint Markets", "https://example.com/a"),
    item("RBI holds rates, flags inflation risks", 35, "Business Standard", "https://example.com/b"),
    item("Brent climbs on supply worry", 50, "Marketcalls", ""),
    item("Rupee steady against the dollar", 65, "Mint Markets", "https://example.com/d"),
  ];

  it("three distinct stories, freshest first, each with why it matters / the catch / watch next", () => {
    const stories = buildStories(items, check, (m) => `${m}m ago`);
    expect(stories.length).toBe(3);
    expect(new Set(stories.map((s) => s.key)).size).toBe(3);
    for (const s of stories) {
      expect(s.why.length).toBeGreaterThan(10);
      expect(s.catch.length).toBeGreaterThan(10);
      expect(s.watch.length).toBeGreaterThan(10);
      expect(s.source.length).toBeGreaterThan(0);
      expect(s.age).toMatch(/m ago/);
    }
  });

  it("a story whose instrument is quoted carries its tape check; one without it says the tape is not observed", () => {
    const stories = buildStories(items, check, (m) => `${m}m ago`);
    const nifty = stories.find((s) => s.title.includes("Nifty"))!;
    expect(nifty.tape?.observed).toBe(true);
    const rbi = stories.find((s) => s.title.includes("RBI"))!;
    expect(rbi.tape).toBeNull();
    expect(rbi.catch).toMatch(/not observed/i);
  });

  it("the follow key is stable for the same headline and differs across headlines (it survives the next edition)", () => {
    const a = buildStories(items, check, (m) => `${m}m ago`);
    const b = buildStories([...items], check, (m) => `${m}m ago`);
    expect(a.map((s) => s.key)).toEqual(b.map((s) => s.key));
    expect(new Set(a.map((s) => s.key)).size).toBe(3);
    expect(a[0]!.key).toMatch(/^s-[0-9a-z]{1,8}$/);
  });

  it("fewer than three items → fewer stories; an empty feed → none", () => {
    expect(buildStories([items[0]!], check, (m) => `${m}m ago`).length).toBe(1);
    expect(buildStories([], check, (m) => `${m}m ago`)).toEqual([]);
  });
});
