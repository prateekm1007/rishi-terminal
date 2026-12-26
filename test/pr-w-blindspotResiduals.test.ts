/**
 * PR-W blind-spot residuals (auditor directions 2026-12-26).
 *
 * Fail-first pins for the residuals NOT owned by #532/#535/#536/#537/#539.
 * Each block names the user-visible defect it closes; the RED run on main
 * (pre-fix) is the evidence. Items already fixed by the queue PRs are
 * deliberately absent here (dropped after re-check, recorded in the PR body).
 *
 * CONVERGENCE (2026-12-26): parallel PR #540 (merged 48c2d72c) landed a
 * sibling PR-W covering the X-Ray relabel/Gain-Loss labels, best/worst
 * de-duplication, the TCS regime classification, and the search empty
 * state. Those hunks were dropped from this branch on sync; the pins
 * below were re-pointed at the shipped (#540) contracts so this suite
 * still fails if either implementation regresses. Residual pins (pulse,
 * safeBody, legal copy, methodology codes, Forex suffix, bonds gate,
 * lab formatting) are unchanged PR-W scope.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { formatCurrency, fmtPct, computeMacroRegimeFit } from "../components/lab/helpers";

const read = (p: string) => readFileSync(p, "utf8");

describe("PR-W: lab money/percent formatting honesty (helpers)", () => {
  it("formatCurrency carries the rupee sign (values were bare numbers)", () => {
    expect(formatCurrency(1234567)).toBe("₹12,34,567");
    expect(formatCurrency(0)).toBe("₹0");
  });

  it("formatCurrency puts the sign before the symbol for losses", () => {
    expect(formatCurrency(-1234)).toBe("-₹1,234");
  });

  it("formatCurrency still renders '—' for missing values (PR-O contract)", () => {
    expect(formatCurrency(null)).toBe("—");
    expect(formatCurrency(undefined)).toBe("—");
  });

  it("fmtPct never renders '-0.00%' for a rounds-to-zero move", () => {
    expect(fmtPct(-0.004)).toBe("0.00%");
    expect(fmtPct(0)).toBe("0.00%");
    expect(fmtPct(0.004)).toBe("0.00%");
  });

  it("fmtPct keeps signed rendering for real moves", () => {
    expect(fmtPct(2.5)).toBe("+2.50%");
    expect(fmtPct(-2.5)).toBe("-2.50%");
    expect(fmtPct(null)).toBe("—");
  });
});

describe("PR-W: chat body parsing never surfaces a JSON parser message (#538 salvage)", () => {
  it("safeBody parses defensively: empty / HTML / array bodies are null", async () => {
    const sb = await import("../lib/chat/safeBody");
    expect(sb.parseJsonBodyText('{"a":1}')).toEqual({ a: 1 });
    expect(sb.parseJsonBodyText("")).toBeNull();
    expect(sb.parseJsonBodyText("<html>503</html>")).toBeNull();
    expect(sb.parseJsonBodyText("[1,2]")).toBeNull();
    expect(sb.parseJsonBodyText("null")).toBeNull();
  });

  it("readJsonBody never throws and maps to the one unavailable message", async () => {
    const sb = await import("../lib/chat/safeBody");
    await expect(sb.readJsonBody({ text: async () => "" })).resolves.toBeNull();
    await expect(
      sb.readJsonBody({ text: async () => { throw new Error("boom"); } }),
    ).resolves.toBeNull();
    expect(sb.CHAT_UNAVAILABLE_MESSAGE).toContain("AI unavailable");
  });

  it("WisdomChat uses the safe reader (no raw res.json(), no 'Empty response from Gemini')", () => {
    const src = read("components/stock/WisdomChat.tsx");
    expect(src).toContain("readJsonBody");
    expect(src).not.toContain("await res.json()");
    expect(src).not.toContain("Empty response from Gemini");
  });
});

describe("PR-W: Portfolio X-Ray honesty (P&L is not a margin of safety)", () => {
  const src = read("components/portfolio/PortfolioXRay.tsx");

  it("the card no longer claims a margin of safety from unrealised P&L (#540 W3.2 canonical)", () => {
    expect(src).not.toContain("MARGIN OF SAFETY");
    expect(src).not.toContain("well below intrinsic value");
    expect(src).toContain("UNREALIZED RETURN");
  });

  it("stress scenarios label gains as gains (positive impacts were 'Loss:')", () => {
    expect(src).not.toMatch(/Loss:\s*\{Math\.abs/);
    expect(src).toContain("stressImpactLabel");
  });

  it("monetary values carry the rupee sign (sector + stress values were bare)", () => {
    expect(src).toContain("₹");
  });
});

describe("PR-W: Overview best/worst de-duplication", () => {
  it("a single rankable holding is not shown as both best and worst (#540 pickBestWorst canonical)", () => {
    const src = read("components/lab/OverviewTab.tsx");
    expect(src).toContain("pickBestWorst");
    const helpers = read("components/lab/helpers.ts");
    expect(helpers).toContain("sorted.length > 1");
  });
});

describe("PR-W: /pulse formatting + breadth honesty", () => {
  const src = read("app/pulse/page.tsx");

  it("percent rendering normalises -0.00% through one signedPct helper", () => {
    expect(src).toContain("signedPct");
    expect(src).not.toContain("+ pct.toFixed(2) + '%'");
    expect(src).not.toContain("+ cpct.toFixed(2) + '%'");
  });

  it("the overview breadth card shows advancing/declining counts (sub was blank)", () => {
    expect(src).not.toContain("? `  ·  ` :");
    expect(src).toContain("declines");
  });

  it("the breadth tab states its as-of time (no Saturday-as-live ambiguity)", () => {
    expect(src).toContain("breadth?.generatedAt");
  });
});

describe("PR-W: legal surface copy", () => {
  it("DisclaimerModal separates the source line from the next sentence ('marked.Data' fix)", () => {
    const src = read("components/ui/DisclaimerModal.tsx");
    expect(src).toContain("{sourceLine}{' '}");
  });

  it("the persistent footer links Terms and Privacy", () => {
    const src = read("components/ui/LegalDisclaimer.tsx");
    expect(src).toContain('href="/terms"');
    expect(src).toContain('href="/privacy"');
  });
});

describe("PR-W: global search empty state is honest (was silent)", () => {
  it("a settled zero-hit search shows 'No results found for …' instead of nothing (#540 W4.4 canonical)", () => {
    const src = read("components/ui/GlobalSearchBar.tsx");
    expect(src).toContain("showEmpty");
    expect(src).toContain("No results found for");
  });
});

describe("PR-W: internal tracking codes never render on /methodology", () => {
  it("the S2-03/S2-04 code phrase is gone from the rendered copy", () => {
    const src = read("app/methodology/page.tsx");
    expect(src).not.toContain("S2-03/S2-04 calibration track");
  });
});

describe("PR-W: a pure-TCS book is not '100% Defensive' (#540 W3.4a canonical)", () => {
  it("IT files under Growth, so a TCS-only book's defensive share is 0", () => {
    const fit = computeMacroRegimeFit([{ sector: "IT", value: 1000 }]);
    expect(fit.defensive).toBe(0);
    expect(fit.growth).toBe(100);
    expect(fit.label).toContain("Growth");
  });
});

describe("PR-W: Forex 'Unavailable%' suffix defect", () => {
  it("the unit renders only with a value (was 'Unavailable%')", () => {
    const src = read("components/forex/ForexDetailClient.tsx");
    expect(src).not.toContain(".toFixed(2)}{te.unit}");
  });
});

describe("PR-W: /bonds AVG YTM never spins on '...' ", () => {
  it("the average is not gated on the loading flag (live-only average, '—' when none)", () => {
    const src = read("app/bonds/page.tsx");
    expect(src).not.toContain("count: loading ? '...'");
    expect(src).toContain("avgYTM === null ? '—' : avgYTM + '%'");
  });
});
