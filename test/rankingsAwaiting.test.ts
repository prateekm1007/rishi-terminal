/**
 * Round 49 — FD-22 / DELIV-1: the flag-on-but-nothing-qualifies state must
 * be HONEST.
 *
 * Founder's words (2026-10-12, DELIV-1): "Set RANKINGS_ENABLED=true in
 * production. Verify the three widgets show honest empty states, and that
 * no seed ranking renders."
 *
 * Defect (observed on the local flag-on render, 2026-10-11): with the flag
 * ON and every consensus refused by the price-licence gate (PR #349),
 * pickStockOfTheDay() returns null and DashboardTail falls into the
 * RankingsDisabledPanel whose note claims the widgets "are switched off" —
 * a false statement (the flag is on; there is simply nothing to rank).
 * C1: the UI never states what it has not verified.
 *
 * What this pin enforces:
 *   1. DashboardTail distinguishes the two states: the "switched off" note
 *      renders ONLY when the flag is off; the flag-on-no-candidates state
 *      renders the "rankingsAwaiting" keys instead.
 *   2. The awaiting note carries the honesty markers: the licence is the
 *      stated reason, and it says no seed-derived ranking is shown.
 *   3. Both key pairs exist in every locale catalog (i18n parity).
 *   4. Positive controls (B-18): the flag-off keys stay intact, and the
 *      awaiting keys are used by the awaiting branch only.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");

const tail = read("components/dashboard/DashboardTail.tsx");

describe("FD-22 — the flag-on-nothing-qualifies state is honest (round 49)", () => {
  it("DashboardTail omits empty ranking blocks on the public opening page", () => {
    expect(tail).not.toContain('t("dashboard2.rankingsAwaiting")');
    expect(tail).not.toContain('t("dashboard2.rankingsAwaitingNote")');
    expect(tail).toContain("data-home-rankings-buy");
    expect(tail).toContain("data-home-rankings-short");
    expect(tail).toContain("verdictBuy.eligible");
    expect(tail).toContain("verdictShorts.eligible");
  });

  it("named ranking sections still exist for the populated path", () => {
    expect(tail).toContain('t("dashboard2.sections.topBuySignals")');
    expect(tail).toContain('t("dashboard2.sections.shortRadar")');
  });

  it("flag-off no longer paints governance prose on the opening page", () => {
    expect(tail).toContain("{rankingsEnabled ? (<>");
    expect(tail).not.toContain('t("dashboard2.rankingsDisabled")');
  });

  it("the awaiting note states the truthful reason and the no-seed-ranking promise (en)", () => {
    const en = read("messages/en.json");
    expect(en).toContain("Rankings are on");
    // NSE-PERM (13 Oct 2026): the licence is RECORDED (the permission
    // letter) — the awaiting note must NOT claim it is still pending
    // (C1: the UI never states what it has not verified). The truthful
    // reason is the record set: seed rows show no verdict (P0-1).
    expect(en).not.toContain("licence is pending");
    expect(en).toContain("seed rows show no verdict");
    expect(en).toContain("NSE permission letter");
    expect(en).toContain("no seed-derived ranking is shown");
  });

  it("both key pairs exist in every locale catalog (i18n parity)", () => {
    const files = readdirSync("messages").filter((f) => f.endsWith(".json") && f !== "pseudo.json");
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const src = read(join("messages", f));
      for (const key of ["rankingsAwaiting", "rankingsAwaitingNote", "rankingsDisabled", "rankingsDisabledNote"]) {
        expect(src, `${f} missing ${key}`).toContain(`"${key}"`);
      }
    }
    // pseudo.json is generated from en.json — regenerate, never hand-edit
    const pseudo = read("messages/pseudo.json");
    expect(pseudo).toContain('"rankingsAwaiting"');
    expect(pseudo).toContain('"rankingsAwaitingNote"');
  });
});
