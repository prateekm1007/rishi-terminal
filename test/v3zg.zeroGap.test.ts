import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMODITIES } from "@/data/markets";

describe("V3ZG zero-gap contracts", () => {
  it("copper is quoted in USD/lb to match COMEX HG=F prices near $5", () => {
    const copper = COMMODITIES.find((c) => c.symbol === "COPPER");
    expect(copper?.unit).toBe("$/lb");
  });

  it("public shell never prints research-feed env flags", () => {
    const shell = readFileSync("components/shell/AppShell.tsx", "utf8");
    const ticker = readFileSync("components/shell/TickerStrip.tsx", "utf8");
    expect(shell).not.toContain("ALLOW_RESEARCH_ONLY_FEEDS");
    expect(ticker).not.toContain("ALLOW_RESEARCH_ONLY_FEEDS");
    expect(shell).not.toContain("ProvenanceStrip");
  });

  it("rishis page is force-dynamic and the client re-checks runtime chat status", () => {
    expect(readFileSync("app/rishis/page.tsx", "utf8")).toContain('dynamic = "force-dynamic"');
    expect(readFileSync("app/rishis/RishisClient.tsx", "utf8")).toContain("/api/runtime/status");
    expect(readFileSync("app/api/runtime/status/route.ts", "utf8")).toContain('dynamic = "force-dynamic"');
    expect(readFileSync("app/layout.tsx", "utf8")).not.toContain('dynamic = "force-dynamic"');
  });

  it("homepage opening view matches Slide 03 markers and omits the deleted chrome", () => {
    const today = readFileSync("components/dashboard/TodayPanel.tsx", "utf8");
    const dash = readFileSync("components/dashboard/DashboardClient.tsx", "utf8");
    // v88 (founder order 2026-12-30): ONE identity block — the H1 is the
    // catalog's "Today"; the "Today — Market Overview" title is retired.
    const en = JSON.parse(readFileSync("messages/en.json", "utf8")) as { today: Record<string, string> };
    expect(today).not.toContain("Market Overview");
    expect(today).toMatch(/<TodayHeading[^>]*level=\{1\}[^>]*title="today\.title"/);
    expect(en.today.title).toBe("Today");
    expect(today).toContain("Compare Stocks");
    expect(today).toContain("Screen {universeCount} Stocks");
    expect(today).not.toContain("Market date");
    expect(today).not.toContain("Portfolio Lab");
    expect(dash).not.toContain("Rishi Terminal");
    expect(dash).not.toContain("World Markets");
  });
});
