/**
 * P4-SECONDARY-ROUTES — source pins (fail-first). Existing honesty pins on
 * these routes stay green; these add the NEW contract on top.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROTECTED_PATHS, isProtectedPath } from "@/lib/auth/protectedPaths";
import { ALERT_KINDS } from "@/lib/alerts/kinds";
import { resolveTickerSymbol } from "@/lib/registry/registryAudit";

const read = (p: string) => readFileSync(p, "utf8");
const code = (p: string) => read(p).split("\n").filter(l => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");

describe("P4 — /news count path untouched", () => {
  const page = read("app/news/page.tsx");
  it("positive control", () => { expect(page.length).toBeGreaterThan(1000); });
  it("the items pipeline still ends in the same list (liveNews → filter → render)", () => {
    expect(page).toContain("const allNews = liveNews;");
    expect(page).toContain("fetchAllNews()");
    expect(page).toContain("filtered.map(news => <NewsCard");
    expect(page).toContain("ScrollFadeRow");
  });
  it("the card renders the twist toggle ONLY when a snippet exists, and an Ask Rishi link", () => {
    expect(page).toContain("twistRevealState(");
    expect(page).toContain("askRishiHref(");
    expect(code("lib/news/twist.ts")).toContain("/chat?q=");
    expect(page).toContain("t('news.revealTwist')");
    expect(JSON.parse(read("messages/en.json")).news.revealTwist).toBe("Reveal the twist");
    expect(page).toContain('rel="noopener noreferrer"');
  });
  it("the wire keeps every item (the API still serves the whole aggregated list)", () => {
    expect(code("lib/newsApi.ts")).toContain("/api/news?region=ALL");
    expect(code("app/api/news/route.ts")).toContain("aggregateLiveNews(region)");
  });
});

describe("P4 — /rishis list, weights and persona honesty stay", () => {
  const client = read("app/rishis/RishisClient.tsx");
  it("positive control", () => { expect(client.length).toBeGreaterThan(1000); });
  it("the searchable roster is still rendered", () => {
    expect(client).toContain("ALL_RISHIS.filter(");
    expect(client).toContain("Search rishis...");
    expect(client).toContain("{selectedRishi.formula}");
    expect(client).toContain("Simulated persona");
  });
  it("starter chips prefill the input; the send button is a solid emerald pill; the arena is mounted", () => {
    expect(client).toContain("P4_STARTER_PROMPTS");
    expect(client).toContain("p4-send-pill");
    expect(client).toContain("<DebateArena");
  });
  it("the scoring council's documented weights are untouched (20 scorers, chanos absent)", () => {
    const weights = read("lib/gurus/weights.ts");
    expect(weights.match(/\{ name:/g)?.length).toBe(20);
    expect(weights).not.toMatch(/\{ name: 'Chanos'/);
  });
});

describe("P4 — /alerts: the PAGE is public, the API stays 401 anonymous", () => {
  it("proxy.ts exempts ONLY the /alerts page path from the redirect and keeps the protected-path gate", () => {
    const proxy = code("proxy.ts");
    expect(proxy).toContain("isProtectedPath(pathname)");
    expect(proxy).toContain("NextResponse.redirect(");
    expect(proxy).toContain("P4_PUBLIC_ALERTS_PAGE");
    expect(proxy).toMatch(/pathname === '\/alerts' \|\| pathname === '\/alerts\/'/);
  });
  it("the protected-path list still names /alerts (hot lib/auth untouched) and matches by segment", () => {
    expect(PROTECTED_PATHS).toContain("/alerts");
    expect(isProtectedPath("/alerts")).toBe(true);
    expect(isProtectedPath("/alerts-foo")).toBe(false);
    expect(isProtectedPath("/api/alerts")).toBe(false);
  });
  it("every /api/alerts handler still refuses an anonymous caller with 401 (fail closed)", () => {
    const route = code("app/api/alerts/route.ts");
    for (const h of ["GET", "POST", "PATCH", "DELETE"]) {
      expect(route).toContain(`export async function ${h}(`);
    }
    expect(route.match(/if \(!user\) \{/g)?.length).toBe(4);
    expect(route.match(/status: 401/g)?.length).toBe(4);
  });
  it("the page renders a labelled SAMPLE preview with a Sign-In CTA for anonymous visitors, the alerts UI for signed-in", () => {
    const page = code("app/alerts/page.tsx");
    expect(page).toContain("if (!user)");
    expect(page).not.toContain("redirect(");
    expect(page).toContain("<AlertsSamplePreview");
    expect(page).toMatch(/<AlertsClient draft=\{draft\} \/>/); // re-pinned: the signed-in view receives the Replay hand-off
    expect(page).toContain('const sampleSymbol = "TCS"');
    expect(resolveTickerSymbol("TCS")).toBe("TCS"); // the sample symbol is registry-checked
    const preview = read("components/secondary/AlertsSamplePreview.tsx");
    expect(preview).toContain('next=/alerts');
    expect(preview).toContain("SAMPLE_RULES_LABEL");
    // P4_ALERTS_REPLAY_MARKER is gone: "set an alert from a Replay bar" ships in this phase.
    expect(preview).not.toContain("P4_ALERTS_REPLAY_MARKER");
    expect(preview).toContain("replayDraft");
    expect(page).toContain("parseReplayDraft(");
    expect(page).toMatch(/<AlertsSamplePreview\s+sampleSymbol=\{sampleSymbol\}\s+replayDraft=\{draft\}/);
    expect(page).toMatch(/<AlertsClient draft=\{draft\}/);
    expect(read("app/alerts/AlertsClient.tsx")).toContain("draft?.symbol ?? ''");
    const panel = read("components/replay/BarReplayPanel.tsx");
    expect(panel).toContain("asset === 'stocks'"); // the server's alert kinds are NSE price rules — no alert is offered on other asset classes
    expect(panel).toContain("data-alert-from-bar");
    expect(panel).toContain("/alerts?symbol=");
    expect(preview).toContain("describeSampleRule(");
  });
});

describe("P4 — /pricing single card + Bar Replay bullet", () => {
  const page = read("app/pricing/page.tsx");
  const en = JSON.parse(read("messages/en.json")) as { pricing: { free: Record<string, string> } };
  it("positive control: still one free card, no tiers", () => {
    expect(page).toContain("t('pricing.free.title')");
    expect(page).toContain("t('pricing.free.cta')");
    expect(page.match(/card-sacred/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it("mentions 10m Bar Replay (Story ↔ Pro) and keeps the 21-Rishi line", () => {
    expect(page).toContain("pricing.free.barReplay");
    expect(en.pricing.free.barReplay).toContain("10m Bar Replay (Story ↔ Pro)");
    expect(en.pricing.free.allRishis).toContain("21 Rishis: 20 frameworks, Jim Chanos chat-only");
  });
});

describe("P4 — /lab keeps the Empty state and layers the new blocks", () => {
  const tab = code("components/lab/OverviewTab.tsx");
  it("positive control", () => { expect(tab.length).toBeGreaterThan(1000); });
  it("the honest Empty state and the 3×2 KPI grid stay", () => {
    expect(tab).toContain("Your Portfolio is Empty");
    expect(tab).toContain("lab-kpi-grid");
    expect(tab).toContain("+ Add First Holding");
  });
  it("KPI cards are equal height", () => {
    expect(read("components/lab/OverviewTab.tsx").match(/height: '100%'/g)?.length).toBe(6);
  });
  it("headline + shield + conviction are mounted through the pure helpers", () => {
    expect(tab).toContain("buildLabHeadline(");
    expect(tab).toContain("<DiversificationShield");
    expect(tab).toContain("<ConvictionDuel");
    const shield = code("components/secondary/DiversificationShield.tsx");
    expect(shield).toContain("mapShieldSleeves(");
    expect(shield).toContain("Illustrative simulation · not advice");
    expect(shield).toContain("SHIELD_ASSUMPTION_TEXT");
    expect(shield).toContain("min={0}");
    expect(shield).toContain("max={SHIELD_MAX_PCT}");
  });
});

describe("P4 — i18n: every new string exists in BOTH en.json and hi.json", () => {
  const en = JSON.parse(read("messages/en.json"));
  const hi = JSON.parse(read("messages/hi.json"));
  const get = (o: Record<string, unknown>, path: string[]) => path.reduce<unknown>((a, k) => (a as Record<string, unknown>)?.[k], o);
  const keys = [
    ["news", "revealTwist"], ["news", "hideTwist"], ["news", "askRishi"],
    ["rishis", "debateTitle"], ["rishis", "stance"], ["rishis", "blindSpot"], ["rishis", "notDocumented"], ["rishis", "sendDebate"],
    ["alerts", "sampleTitle"], ["alerts", "sampleBody"], ["alerts", "signInCta"],
    ["alerts", "fromReplay"], ["replay", "alertAt"], // the Replay-bar → /alerts hand-off
    ["overview", "shieldTitle"], ["overview", "shieldAssumption"], ["overview", "shieldYield"], ["overview", "shieldGold"], ["overview", "convictionTitle"],
    ["pricing", "free", "barReplay"],
  ];
  for (const k of keys) {
    it(`${k.join(".")} is non-empty real text in en and hi`, () => {
      const e = get(en, k); const h = get(hi, k);
      expect(typeof e).toBe("string"); expect((e as string).length).toBeGreaterThan(2);
      expect(typeof h).toBe("string"); expect((h as string).length).toBeGreaterThan(2);
      if (k.join(".").startsWith("pricing")) expect(h).toMatch(/[\u0900-\u097F]/);
    });
  }
  it("the sample alert kinds are the server's own kind list (no invented kind)", () => {
    expect(ALERT_KINDS).toContain("price_above");
  });
});
