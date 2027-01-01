/**
 * Token: pulse-global-sectors. The Global desk's analysis band says what it is.
 *
 * "Cross-Market Correlation" and "Capital Flow Analysis" are same-sign and
 * threshold tallies over same-day index moves (lib/pulse/marketsRegime.ts);
 * no correlation is computed and no capital flow is measured. Presented
 * untagged they read as observed facts (C1: never state what you have not
 * verified). Both headings now carry a HEURISTIC tag and the band carries one
 * caption naming the derivation. The locked mockup shows the same labels; the
 * Constitution governs how a derived figure is labelled.
 *
 * Fail-first: the tag/caption cases fail on the pre-fix component; the
 * heading case is the positive control (the band itself renders).
 */
import { describe, expect, it } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GlobalTab } from "@/components/pulse/GlobalTab";

function render(): string {
  return renderToStaticMarkup(createElement(GlobalTab, { prices: null } as ComponentProps<typeof GlobalTab>));
}

describe("GlobalTab analysis band is labelled as derived (pulse-global-sectors)", () => {
  it("positive control: the three analysis columns render", () => {
    const html = render();
    expect(html).toContain("Cross-Market Correlation");
    expect(html).toContain("Global Regime Map");
    expect(html).toContain("Capital Flow Analysis");
  });

  it("tags the correlation and capital-flow headings HEURISTIC", () => {
    const html = render();
    const tags = html.match(/pb-tag-sim">HEURISTIC</g) ?? [];
    expect(tags.length).toBe(2);
  });

  it("states the derivation in one caption", () => {
    const html = render();
    expect(html).toContain("Derived from same-day index moves");
    expect(html).toContain("no correlation is computed and no capital flow is measured");
  });
});
