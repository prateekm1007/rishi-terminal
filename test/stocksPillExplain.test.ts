/**
 * PILL-EXPLAIN (audit 2026-12-27, item 5) — "0" must say why it is zero.
 *
 * THE LIVE DEFECT (measured on the ECS deployment at 11:46Z): `/stocks`
 * renders five stat pills reading 0 / 0 / 0 / 0 / 0 directly above rows
 * showing `P/E 32.0x`, `ROE 20.0%`, `45.0x`… The counts were CORRECT — they
 * only pool rows whose data quality allows a verdict (`verdictsAllowed`), and
 * all 896 rows carry illustrative seed data — but the page printed the bare
 * number. To a reader that is indistinguishable from a broken screen, and the
 * product's whole claim is that a zero means "no observation" rather than
 * "no data".
 *
 * The contract pinned here:
 *   1. the pill counts now travel WITH their denominator (`eligible`/`total`);
 *   2. `pillExplanation` renders the reason in words when nothing qualifies;
 *   3. when every row is eligible there is nothing to explain (null), so the
 *      note never becomes permanent furniture;
 *   4. the explanation is derived from the SAME counts the pills show, so the
 *      note and the numbers can never disagree.
 */
import { describe, expect, it } from "vitest";

import { pillExplanation, statPillCounts } from "@/app/stocks/page";

const row = (over: Record<string, unknown> = {}) => ({
  symbol: "X",
  name: "X",
  sector: "Banking",
  consensus: null,
  category: "band",
  dataQuality: "seed" as const,
  pe: 32,
  roe: 20,
  mktcap: 1000,
  de: 0.4,
  revcagr: 8,
  ...over,
});

describe("stat pill explanation", () => {
  it("carries the denominator with the counts", () => {
    const rows = [row(), row({ symbol: "Y" }), row({ symbol: "Z", dataQuality: "live", consensus: 80 })];
    const counts = statPillCounts(rows as never);
    expect(counts.total).toBe(3);
    expect(counts.eligible).toBe(1);
    expect(counts.highConviction).toBe(1);
  });

  it("says why every pill is zero when no row can be screened", () => {
    const counts = statPillCounts([row(), row({ symbol: "Y" })] as never);
    expect(counts.eligible).toBe(0);
    expect(counts.lowPE).toBe(0);
    const note = pillExplanation(counts);
    expect(note).toBeTruthy();
    expect(note).toContain("0 of 2 rows can be screened");
    expect(note).toContain("no live-fundamentals row yet");
    expect(note).toContain("seed data");
  });

  it("names the split when only some rows are screenable", () => {
    const rows = [row({ dataQuality: "live", consensus: 80 }), row({ symbol: "Y" }), row({ symbol: "Z" })];
    const note = pillExplanation(statPillCounts(rows as never));
    expect(note).toContain("1 of 3 rows are screenable");
    expect(note).toContain("the other 2");
  });

  it("is silent when every row is eligible, and when there are no rows", () => {
    const all = [row({ dataQuality: "live", consensus: 80 }), row({ symbol: "Y", dataQuality: "live" as const })];
    expect(pillExplanation(statPillCounts(all as never))).toBeNull();
    expect(pillExplanation(statPillCounts([] as never))).toBeNull();
  });

  it("agrees with the pill counts it explains (no second opinion)", () => {
    const rows = [row(), row({ symbol: "Y" }), row({ symbol: "Z", dataQuality: "live", lowPEEligible: true })];
    const counts = statPillCounts(rows as never);
    const note = pillExplanation(counts) ?? "";
    expect(note).toContain(`${counts.eligible} of ${counts.total}`);
  });
});
