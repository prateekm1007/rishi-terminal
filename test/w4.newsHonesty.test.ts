/**
 * PR-W4.1 (master brief, /news) — fail-first contract.
 *
 * Live-audit defects pinned here:
 *  1. ZERO source links on 217 articles: headlines were mouse-only
 *     divs that window.open()ed the publisher URL — no <a href>, so no
 *     copy-link / middle-click / no-JS path to the source. Headlines
 *     must be real external anchors (rel="noopener noreferrer").
 *  2. Only relative time ("3h ago") — no absolute date/time. The card
 *     must show the absolute timestamp alongside the relative age.
 *  3. Broken "-- -" ticker tape: an unobserved symbol rendered the
 *     literal placeholder "--" next to the em-dash change.
 *  4. Sports/Cricket/IPL items (32 on the live page) carried financial
 *     sentiment — 14 tagged BULLISH/BEARISH, including player injuries
 *     — and flowed into Market Intelligence evidence. Sports items are
 *     impact-NEUTRAL at the source and excluded from news evidence.
 *  5. Keyword sentiment matched substrings ("up" inside "group"), so a
 *     cyberattack story could read BULLISH. Token/stem matching with an
 *     explicit attack lexicon.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectImpact, impactForItem } from "@/lib/news/server";
import { formatAbsoluteNewsTime } from "@/lib/newsApi";
import { isSportsNewsItem } from "@/lib/intelligence/newsEvidence";

describe("W4.1.5 — sentiment matching is token-based, attack-aware", () => {
  it("cyberattack/outage text reads NEGATIVE, never a substring accident", () => {
    expect(detectImpact("Cyberattack hits payment network as outage fears grow, shares fall")).toBe("NEGATIVE");
  });

  it("'up' inside unrelated words does not count as positive", () => {
    // Pre-fix: 'group'.includes('up') scored a positive hit.
    expect(detectImpact("Industry group discusses supply update and support programme")).not.toBe("POSITIVE");
  });

  it("clear market moves still classify both ways", () => {
    expect(detectImpact("Sensex surge to record high as profits beat estimates")).toBe("POSITIVE");
    expect(detectImpact("Markets crash as growth fears spark selloff")).toBe("NEGATIVE");
  });
});

describe("W4.1.4 — sports carries no financial sentiment anywhere", () => {
  it("SPORTS region / Cricket / IPL categories are NEUTRAL at the source", () => {
    expect(impactForItem("SPORTS", "Cricket", "Star striker ruled out with injury in record win surge")).toBe("NEUTRAL");
    expect(impactForItem("INDIA", "IPL", "Team announces record sponsorship surge")).toBe("NEUTRAL");
    expect(impactForItem("INDIA", "Markets", "Sensex surge to record high")).toBe("POSITIVE");
  });

  it("news evidence excludes sports items from Market Intelligence matching", () => {
    expect(isSportsNewsItem({ region: "SPORTS", category: "Cricket" })).toBe(true);
    expect(isSportsNewsItem({ region: "INDIA", category: "IPL" })).toBe(true);
    expect(isSportsNewsItem({ region: "INDIA", category: "Markets" })).toBe(false);
    expect(isSportsNewsItem({ region: undefined, category: undefined })).toBe(false);
  });
});

describe("W4.1.2 — absolute timestamp beside the relative age", () => {
  it("formats a valid ISO pubDate with day, month, year and time", () => {
    const out = formatAbsoluteNewsTime("2026-12-26T04:12:00.000Z");
    expect(out).not.toBeNull();
    expect(out).toContain("2026");
    expect(out).toMatch(/Dec/);
  });

  it("returns null for unparseable dates (caller keeps the relative age only)", () => {
    expect(formatAbsoluteNewsTime("not-a-date")).toBeNull();
    expect(formatAbsoluteNewsTime("")).toBeNull();
  });
});

describe("W4.1.1/.3 — card source links + ticker tape (source pins)", () => {
  const page = readFileSync("app/news/page.tsx", "utf8");

  it("headlines render real external anchors with noopener noreferrer", () => {
    expect(page).toContain('rel="noopener noreferrer"');
    expect(page).toContain('target="_blank"');
    expect(page).toContain("href={externalUrl}");
  });

  it("absolute time renders next to the relative age", () => {
    expect(page).toContain("formatAbsoluteNewsTime");
  });

  it("ticker tape never renders the literal '--' placeholder", () => {
    expect(page).not.toContain("price: '--'");
  });

  it("sports cards render neutral even from a stale cached payload", () => {
    expect(page).toContain("effectiveImpact");
  });
});
