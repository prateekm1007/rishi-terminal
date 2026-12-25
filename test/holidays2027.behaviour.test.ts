/**
 * The behavioural half of the 2027 calendar adoption, kept in its own file on
 * purpose: it imports ONLY `marketState`, which exists before and after this
 * change. That way the fail-first evidence is a wrong answer, not a missing
 * export — at the base commit `marketState()` on a 2027 NSE holiday returned
 * `tradingDay: true` (the calendar file carried 2026 only), so every consumer
 * treated a closed market as open.
 *
 * Dates: NSE capital-market circular NSE/CMTR/78111 (21 December 2026), as
 * recorded in `data/nse-holidays.json` with its provenance block.
 */
import { describe, expect, it } from "vitest";
import { marketState } from "@/lib/marketHours";

/** 11:00 IST = 05:30Z — inside the NSE session. */
const AT_1100_IST = "T05:30:00.000Z";

describe("2027 NSE closures are honoured by marketState", () => {
  it.each([
    ["2027-01-26", "Republic Day (Tuesday)"],
    ["2027-03-10", "Id-ul-Fitr (Wednesday)"],
    ["2027-03-22", "Holi (Monday)"],
    ["2027-10-29", "Diwali-Balipratipada (Friday)"],
  ])("%s (%s) is not a trading day", (date) => {
    const state = marketState(Date.parse(`${date}${AT_1100_IST}`));
    expect(state.open).toBe(false);
    // Closed at 11:00 IST on a closure ⇒ the session label walks back, and it
    // must never name the closure day itself.
    expect(state.sessionDate).not.toBe(date);
    expect(state.freshness).toBe("close");
  });

  it("positive control: an ordinary 2027 Wednesday is open at 11:00 IST", () => {
    // 13 Jan 2027 — Wednesday, not on the adopted closure list.
    const state = marketState(Date.parse(`2027-01-13${AT_1100_IST}`));
    expect(state.open).toBe(true);
    expect(state.sessionDate).toBe("2027-01-13");
    expect(state.freshness).toBe("live-delayed");
  });

  it("the session label walks PAST a 2027 closure", () => {
    // Pre-open on Wed 27 Jan 2027 (after the Republic Day closure): the last
    // session is Tue 26 Jan only if 26 Jan traded — it did not, so it is Mon 25.
    const after = marketState(Date.parse("2027-01-27T02:30:00.000Z"));
    expect(after.open).toBe(false);
    expect(after.sessionDate).toBe("2027-01-25");
  });
});
