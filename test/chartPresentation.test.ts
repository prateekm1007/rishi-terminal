// test/chartPresentation.test.ts
// F001: unit gates on the series-badge derivation (lib/chartPresentation).
// The badge may claim LIVE only when the server delivered rows AND
// disclosed their source — never on empty, UNAVAILABLE, or unknown
// provenance (the old charts showed a green "LIVE" on the fabricated
// empty-fallback payloads and on the route's new empty UNAVAILABLE
// responses alike).

import { describe, expect, it } from "vitest";
import { seriesBadge, SERIES_BADGE_STYLES } from "@/lib/chartPresentation";

describe("F001: seriesBadge derives from server provenance, never fetch success", () => {
  it("loading and error keep their honest states", () => {
    expect(seriesBadge({ rowCount: 0 }, true, null).label).toBe("LOADING…");
    expect(seriesBadge({ rowCount: 5, source: "screener" }, false, "HTTP 500").label).toBe("OFFLINE");
  });

  it("empty rows → UNAVAILABLE even with a disclosed source (never LIVE)", () => {
    const b = seriesBadge({ status: undefined, source: "screener", rowCount: 0 }, false, null);
    expect(b.label).toBe("UNAVAILABLE");
    expect(b.tone).toBe("unavailable");
  });

  it("server UNAVAILABLE status → UNAVAILABLE even with rows (never LIVE)", () => {
    const b = seriesBadge({ status: "UNAVAILABLE", source: "screener", rowCount: 4 }, false, null);
    expect(b.label).toBe("UNAVAILABLE");
    expect(b.tone).toBe("unavailable");
  });

  it("rows with NO disclosed source → UNAVAILABLE (fail closed)", () => {
    const b = seriesBadge({ status: null, source: null, rowCount: 4 }, false, null);
    expect(b.label).toBe("UNAVAILABLE");
    expect(b.tone).toBe("unavailable");
  });

  it("rows + disclosed source → LIVE · <SOURCE> (the only LIVE path)", () => {
    const b = seriesBadge({ status: undefined, source: "screener", rowCount: 4 }, false, null);
    expect(b.label).toBe("LIVE · SCREENER");
    expect(b.tone).toBe("live");
  });

  it("every tone has a complete style entry (no undefined style leaks into the DOM)", () => {
    for (const tone of ["loading", "error", "unavailable", "live"] as const) {
      const s = SERIES_BADGE_STYLES[tone];
      expect(s.background).toBeTruthy();
      expect(s.color).toBeTruthy();
      expect(s.border).toBeTruthy();
    }
  });
});
