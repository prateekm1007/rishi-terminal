/**
 * PR-W2b (2026-12-26) — the /pulse W2 SALVAGE lane, narrowed twice:
 *   1. per the queue reconciliation #548, the rotation/currency/markets W2
 *      core is canonical #545 (earliest 05:32Z, C14);
 *   2. per the #532 merge (07:13:49Z), the clock-free Daily Brief is ALSO
 *      canonical (#532's `new Date(2026, 5, 15)` static-date + STATIC
 *      REFERENCE label) — this file no longer pins the brief.
 * Remaining UNIQUE deltas (verified absent from #545/#532/#542/#543 and
 * every other diff at rebase time):
 *
 *   blocks:   the Block Deals tab advertised "Live NSE block deal feed."
 *             with no timestamp (caught live on a Saturday, empty table),
 *             and rendered raw "12888.00" without ₹ or thousands commas.
 *             The provider's own as-of now renders on the tab; an empty
 *             payload renders an honest empty state.
 *   pct:      JPY/INR showed +0.08% for a +0.070% move (2-decimal render
 *             of a small FX move). formatSignedPctSmart renders 3
 *             decimals for |pct| < 0.1 and cannot emit a signed zero.
 *   bonds:    the literal unit "Unavailable bps" rendered under a missing
 *             value (a unit on a non-observation).
 *   language: the LanguageSelector trigger rendered native-script labels
 *             with no Indic font stack and no Latin fallback — tofu
 *             boxes on hosts without Indic fonts.
 *
 * Rule 21 (C5): written first and watched FAIL on main @ 1128bee (as the
 * original test/pulse.w2Integrity.test.ts suite import + per-item reds).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import { formatSignedPctSmart } from "@/lib/pulse/pctFormat";

const ROOT = path.resolve(__dirname, "..");
const text = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("PR-W2b: signed-percent precision (JPY/INR +0.070%, never -0.00%)", () => {
  it("renders 3 decimals for |pct| < 0.1", () => {
    expect(formatSignedPctSmart(0.0698)).toBe("+0.070%");
    expect(formatSignedPctSmart(-0.0004)).toBe("-0.0004%");
    expect(formatSignedPctSmart(0.08)).toBe("+0.080%");
  });
  it("renders 2 decimals otherwise", () => {
    expect(formatSignedPctSmart(1.234)).toBe("+1.23%");
    expect(formatSignedPctSmart(-0.15)).toBe("-0.15%");
    expect(formatSignedPctSmart(0.1)).toBe("+0.10%");
  });
  it("never emits a signed zero", () => {
    expect(formatSignedPctSmart(0)).toBe("0.00%");
    expect(formatSignedPctSmart(-0)).toBe("0.00%");
    expect(formatSignedPctSmart(-0.0001)).not.toBe("-0.00%");
    expect(formatSignedPctSmart(-0.00004)).toBe("-0.00004%");
  });
  it("missing observations render an em dash", () => {
    expect(formatSignedPctSmart(null)).toBe("—");
    expect(formatSignedPctSmart(undefined)).toBe("—");
    expect(formatSignedPctSmart(Number.NaN)).toBe("—");
  });
});

describe("PR-W2b: Block Deals tab honesty", () => {
  // Founder TRACK A (locked 6-tab design, 2027-01-01): the deals tab moved
  // from app/pulse/page.tsx's inline section to components/pulse/sixTab/
  // PulseDeals.tsx — the W2b honesty contract moves with it, verbatim in
  // intent (₹ + en-IN grouping; provider timestamp or an honest no-stamp
  // state; an honest empty payload state; never a live-feed claim).
  it("the value cell renders ₹ with en-IN thousands grouping", () => {
    const deals = text("components/pulse/sixTab/PulseDeals.tsx");
    expect(deals).toContain("en-IN");
    expect(deals).toContain("₹");
  });

  it("the banner shows the provider timestamp, not a live-feed claim", () => {
    const deals = text("components/pulse/sixTab/PulseDeals.tsx");
    expect(deals).toContain("blocks?.timestamp");
    expect(deals).toContain("no stamp disclosed yet");
    expect(deals.toLowerCase()).not.toContain("live nse block deal feed");
  });

  it("an empty payload renders an honest empty state", () => {
    const deals = text("components/pulse/sixTab/PulseDeals.tsx");
    expect(deals).toContain("No NSE block deals are on record for this window — none are estimated.");
  });

  it("messages no longer advertise a live feed (en)", () => {
    const en = JSON.parse(text("messages/en.json")) as { pulse: { blocks: { description: string } } };
    expect(en.pulse.blocks.description).not.toBe("Live NSE block deal feed.");
    expect(en.pulse.blocks.description).toMatch(/timestamp/i);
  });

  it("locale messages drop the old live-feed copy", () => {
    const old = new Set([
      "লাইভ NSE ব্লক ডিল ফিড।",
      "लाइव्ह NSE ब्लॉक डील फीड.",
      "நேரடி NSE பிளாக் டீல் ஃபீட்.",
      "లైవ్ NSE బ్లాక్ డీల్ ఫీడ్.",
      "लाइव NSE ब्लॉक डील फीड।",
      "[Live NSE block deal feed.××××××××××]",
    ]);
    for (const loc of ["bn", "mr", "ta", "te", "hi", "pseudo"]) {
      const m = JSON.parse(text(`messages/${loc}.json`)) as { pulse?: { blocks?: { description?: string } } };
      const desc = m.pulse?.blocks?.description;
      if (desc === undefined) continue; // gu has no pulse block; en fallback applies
      expect(old.has(desc), `${loc} still carries the old live-feed copy`).toBe(false);
    }
  });
});

describe("PR-W2b: bond spread unit honesty", () => {
  it("no literal unit on a missing observation", () => {
    expect(text("components/bonds/BondDetailClient.tsx")).not.toContain("Unavailable bps");
    expect(text("components/bonds/BondDetailClient.tsx")).toContain("No spread observation");
  });
});

describe("PR-W2b: LanguageSelector Indic fallback", () => {
  it("native-script labels carry an Indic font stack and a Latin fallback", () => {
    const sel = text("components/LanguageSelector.tsx");
    expect(sel).toContain("Nirmala UI");
    expect(sel).toContain("Noto Sans Devanagari");
    // compact trigger is EN ▼; native + Latin names remain in the dropdown
    expect(sel).toContain("cur.short");
    expect(sel).toContain("lang.nativeName");
    expect(sel).toContain("lang.name");
  });
});
