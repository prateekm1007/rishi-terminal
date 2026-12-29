/**
 * #619 P1-9 companions (carried from the parallel lane's #637 into #630):
 * the MCX India rows are DERIVED from the international future × USD/INR —
 * they must render with the DERIVED chip and the ₹ prefix (never a
 * hard-coded `$`), and the 52W-range bar must stay gated on a GENUINE
 * observation. Source-contract pins (the same style as g4.honesty): the
 * rendering lives inside the page component, so the contract is pinned on
 * the exact render expressions.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const page = readFileSync(path.join(REPO, "app/commodities/page.tsx"), "utf8");

describe("commodities page — MCX derived rows render honestly (#619 P1-9)", () => {
  it("the value prefix follows the unit's currency — '/'-prefixed units are ₹", () => {
    expect(page).toMatch(/function currencyPrefix\(unit: string\): string/);
    expect(page).toContain("unit.startsWith('/') ? '₹' : '$'");
  });

  it("the card price uses currencyPrefix(commodity.unit), not a hard-coded '$'", () => {
    expect(page).toContain("currencyPrefix(commodity.unit) + renderableCard.toLocaleString");
    expect(page).not.toContain("'$' + observed!.toLocaleString");
  });

  it("a DERIVED value renders (renderableCard = observed ?? derivedCardValue) with the DERIVED chip", () => {
    expect(page).toContain("const renderableCard = observed ?? derivedCardValue;");
    expect(page).toContain("chipStateForPresentation(cardState)");
    expect(page).toContain("Derived from the international future × USD/INR — not a direct MCX quote");
  });

  it("the 52W-range bar stays gated on a GENUINE observation (hasObservation), never on a derived figure", () => {
    const bar = page.indexOf("52W RANGE");
    const gate = page.lastIndexOf("hasObservation &&", bar);
    expect(gate).toBeGreaterThan(-1);
    // The gate must not reference the derived value.
    expect(page.slice(gate, gate + 80)).not.toMatch(/derived/i);
  });
});
