// test/movers.percentDuplicate.test.ts — P0 follow-up (live audit
// 2026-12-28): the read-path guard against the percent-duplicate Δ₹.
//
// The live-analysis-variations endpoint family duplicates the PERCENT in
// `net_price`/`change` (nsetools' own sample: net_price 3.93 =
// perChange 3.93, while the real rupee move was 43.55). The pre-#596
// warmer persisted that percent into change_abs, so stored rows rendered
// "+2.02% (+2.02)" — a rupee figure no feed ever disclosed. The read
// path now nulls an absolute that equals the percent (the duplicate
// signature), and the panel renders the percent alone (#592's C36 rule)
// until the #596 warmer writes the REAL ltp − prev_price figure.
import { describe, expect, it } from "vitest";
import { percentDuplicateAbs } from "../lib/movers/store";

describe("the percent-duplicate Δ₹ guard (read path)", () => {
  it("flags the stored percent-duplicate signature (+2.02 abs on +2.02 pct)", () => {
    expect(percentDuplicateAbs(2.02, 2.02)).toBe(true);
    expect(percentDuplicateAbs(-2.02, 2.02)).toBe(true); // sign-flipped duplicate
    expect(percentDuplicateAbs(1.81, 1.81)).toBe(true); // the live 14:27 DRREDDY row
  });

  it("keeps a genuine rupee move — even a small one", () => {
    // Yahoo-computed real absolute: DRREDDY +24.73 was the back-calc
    // artifact; the REAL one is ≈24.10 on pct 1.81 — distinct.
    expect(percentDuplicateAbs(24.1, 1.81)).toBe(false);
    // a genuine tiny rupee move: ₹2.02 on pct +1.02 (price ≈ 200) is real
    expect(percentDuplicateAbs(2.02, 1.02)).toBe(false);
    // CYIENTDLM-class: -186.25 abs on -20.00 pct
    expect(percentDuplicateAbs(-186.25, -20.0)).toBe(false);
  });

  it("null/absent inputs never flag (absent stays absent)", () => {
    expect(percentDuplicateAbs(null, 2.02)).toBe(false);
    expect(percentDuplicateAbs(2.02, null)).toBe(false);
    expect(percentDuplicateAbs(undefined, 2.02)).toBe(false);
    expect(percentDuplicateAbs(NaN, 2.02)).toBe(false);
    expect(percentDuplicateAbs(2.02, NaN)).toBe(false);
  });

  it("boundary tolerance — 2dp persisted values that differ by ≥0.01 are kept", () => {
    expect(percentDuplicateAbs(2.02, 2.03)).toBe(false);
    expect(percentDuplicateAbs(2.025, 2.02)).toBe(true); // 0.005 tolerance edge
  });
});
