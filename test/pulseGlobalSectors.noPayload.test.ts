/**
 * Token: pulse-global-sectors. The Sectors tab withholds its counts when no
 * breadth payload exists (rule 16: null is not 0; C35: no freshness claim
 * without an observation).
 *
 * On the pre-fix tree a null payload rendered "0" advancing and "0" declining
 * in up/down colours beside "0 Sectors + Benchmark", and the declining cell
 * claimed "No sector declining in the observed set" — three statements about
 * a set that was never observed. The constituent-metric sub-lines also said
 * "constituents" while reading the sector-index fallback.
 *
 * Fail-first: the null-payload and fallback-basis cases fail on the pre-fix
 * component; the with-payload case is the positive control (the KPI strip
 * itself renders).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SectorsTab } from "@/components/pulse/SectorsTab";

function render(breadth: Parameters<typeof SectorsTab>[0]["breadth"], breadthStatus: string | null = null): string {
  return renderToStaticMarkup(createElement(SectorsTab, { breadth, breadthStatus }));
}

const PAYLOAD = {
  generatedAt: "2026-12-31T10:12:00Z",
  equityBreadth: { advances: 36, declines: 14, unchanged: 0 },
  sectors: [
    { sector: "NIFTY 50", changePct: 0.92, last: 25309.9, open: 25113.45, high: 25309.9, low: 25045.1, prevClose: 25078.65 },
    { sector: "Metal", changePct: 2.15 },
    { sector: "Pharma", changePct: -1.05 },
  ],
};

describe("SectorsTab without a breadth payload (pulse-global-sectors)", () => {
  it("positive control: a payload renders the counts and the row total", () => {
    const html = render(PAYLOAD, "CACHED");
    expect(html).toContain("2 Sectors + Benchmark");
    expect(html).toContain('pb-kpi-val pb-up">1<');
    expect(html).toContain('pb-kpi-val pb-down">1<');
    expect(html).toContain("36 ÷ 50 constituents");
  });

  it("withholds every count and claims no freshness when the payload is null", () => {
    const html = render(null);
    expect(html).toContain("UNAVAILABLE");
    expect(html).not.toContain("0 Sectors + Benchmark");
    expect(html).not.toContain("pb-up\">0<");
    expect(html).not.toContain("pb-down\">0<");
    expect(html).not.toContain("No sector declining in the observed set");
    expect(html).toContain("No sector observation in the current payload");
  });

  it("names the sector-index fallback as the basis of the constituent metrics", () => {
    const html = render({ ...PAYLOAD, equityBreadth: null, breadth: { advances: 9, declines: 1, unchanged: 0 } });
    expect(html).toContain("9 ÷ 10 sector indices");
    expect(html).toContain("Constituent metrics basis: sector indices");
    expect(html).not.toContain("constituents</p>");
  });
});
