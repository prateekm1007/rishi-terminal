/**
 * PULSE V7 DESK CHROME (token: pulse-v7-desk-chrome) — the depth toggle,
 * the route hint and the next-tab row.
 *
 * The v7 mockup's Skim | Deep segmented control persists under
 * rishi_pulse_depth_v3 (default Deep), the pulse root carries data-depth,
 * and the route hint + next-tab row are DERIVED from the six-tab URL
 * vocabulary (lib/pulse/pulseTabs.ts + lib/shell/subtabs.ts) — never typed.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_DEPTH,
  DEPTH_STORAGE_NAME,
  PULSE_TAB_ORDER,
  canonicalDepth,
  globalSubView,
  nextTabHref,
  routeHintPath,
} from "@/lib/pulse/desk/depth";
import { DeskBar } from "@/components/pulse/desk/DeskBar";
import { NextTabRow } from "@/components/pulse/desk/NextTabRow";
import { PULSE_TABS } from "@/lib/pulse/pulseTabs";
import { MARKETS_TABS } from "@/lib/shell/subtabs";

describe("v7 desk chrome — depth canonicalization", () => {
  it("the persisted key mirrors the mockup and the default is Deep", () => {
    expect(DEPTH_STORAGE_NAME).toBe("rishi_pulse_depth_v3");
    expect(DEFAULT_DEPTH).toBe("deep");
  });

  it("only the two vocabulary values survive; anything else is Deep", () => {
    expect(canonicalDepth("skim")).toBe("skim");
    expect(canonicalDepth("deep")).toBe("deep");
    expect(canonicalDepth("SKIM")).toBe("deep");
    expect(canonicalDepth("")).toBe("deep");
    expect(canonicalDepth(null)).toBe("deep");
    expect(canonicalDepth(undefined)).toBe("deep");
    expect(canonicalDepth({ mode: "skim" })).toBe("deep");
  });
});

describe("v7 desk chrome — the next-tab row", () => {
  it("every tab but the last advances to the NEXT tab in the six-tab order", () => {
    expect([...PULSE_TAB_ORDER]).toEqual([...PULSE_TABS]);
    for (let i = 0; i < PULSE_TABS.length - 1; i += 1) {
      const next = nextTabHref(PULSE_TABS[i]);
      const label = MARKETS_TABS.find((t) => t.href.includes(`tab=${PULSE_TABS[i + 1]}`))?.label;
      expect(next.label).toBe(`Next: ${label} →`);
      expect(next.href).toBe(`/pulse?tab=${PULSE_TABS[i + 1]}`);
    }
  });

  it("the last tab wraps back to Overview", () => {
    const last = nextTabHref(PULSE_TABS[PULSE_TABS.length - 1]);
    expect(last).toEqual({ label: "Back to Overview ↺", href: "/pulse?tab=overview" });
  });

  it("the row renders as a link to the derived href (SSR)", () => {
    const html = renderToStaticMarkup(createElement(NextTabRow, { tab: "macro" }));
    expect(html).toContain('class="next-tab-row"');
    expect(html).toContain('href="/pulse?tab=deals"');
    expect(html).toContain("Next: Block Deals →");
    const wrap = renderToStaticMarkup(createElement(NextTabRow, { tab: "evidence" }));
    expect(wrap).toContain("Back to Overview ↺");
    expect(wrap).toContain('href="/pulse?tab=overview"');
  });
});

describe("v7 desk chrome — the route hint", () => {
  it("shows /pulse?tab=<id> for every tab", () => {
    for (const tab of PULSE_TABS) {
      expect(routeHintPath(tab, null)).toBe(`/pulse?tab=${tab}`);
    }
  });

  it("appends &sub= only for a Global sub-view that is not the default World view", () => {
    expect(routeHintPath("global", "crypto")).toBe("/pulse?tab=global&sub=crypto");
    expect(routeHintPath("global", "forex")).toBe("/pulse?tab=global&sub=forex");
    expect(routeHintPath("global", "world")).toBe("/pulse?tab=global");
    // a sub-view on a non-Global tab is not a route the shell knows — dropped
    expect(routeHintPath("sectors", "crypto")).toBe("/pulse?tab=sectors");
    // an unknown value is not a sub-view
    expect(routeHintPath("global", "bogus")).toBe("/pulse?tab=global");
    expect(globalSubView("crypto")).toBe("crypto");
    expect(globalSubView("world")).toBe("world");
    expect(globalSubView("forex")).toBe("forex");
    expect(globalSubView("nope")).toBeNull();
    expect(globalSubView(null)).toBeNull();
  });
});

describe("v7 desk chrome — the Skim | Deep segmented control (SSR)", () => {
  it("both buttons carry data-depth-btn and aria-pressed follows the depth", () => {
    const deep = renderToStaticMarkup(
      createElement(DeskBar, { depth: "deep", tab: "overview", sub: null, onDepth: () => {} }),
    );
    expect(deep).toContain('role="group"');
    expect(deep).toContain('aria-label="Reading depth"');
    expect(deep).toMatch(/data-depth-btn="skim"[^>]*aria-pressed="false"/);
    expect(deep).toMatch(/data-depth-btn="deep"[^>]*aria-pressed="true"/);
    // Deep is the full view: no skim banner is rendered
    expect(deep).not.toContain("Skim mode active");
    // the route hint names the current tab
    expect(deep).toContain("/pulse?tab=overview");

    const skim = renderToStaticMarkup(
      createElement(DeskBar, { depth: "skim", tab: "global", sub: "crypto", onDepth: () => {} }),
    );
    expect(skim).toMatch(/data-depth-btn="skim"[^>]*aria-pressed="true"/);
    expect(skim).toMatch(/data-depth-btn="deep"[^>]*aria-pressed="false"/);
    expect(skim).toContain("class=\"skim-banner");
    expect(skim).toContain("Skim mode active");
    // the banner's own escape hatch is a deep button
    expect(skim).toMatch(/skim-banner[\s\S]*data-depth-btn="deep"[\s\S]*Switch to Deep view/);
    expect(skim).toContain("/pulse?tab=global&amp;sub=crypto");
  });
});
