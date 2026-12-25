import { describe, expect, it } from "vitest";
import { holidaysForYear, marketState } from "@/lib/marketHours";

/**
 * P1 (auditor direction 3, 2026-12-25): the calendar file covered ONLY
 * 2026; after 31 Dec the module silently degraded to weekend-only (extra
 * refreshes on unknown holidays). The file now carries the sourced 2027
 * list (NSE capital-market circular NSE/CMTR/78111, 21 December 2026, as mirrored identically by Zerodha and Dhan;
 * both retrieved 25 Dec 2026 — see the file's provenance block).
 */
describe("2027 NSE calendar adoption", () => {
  it("holidaysForYear(2027) carries the 10 sourced weekday closures", () => {
    const h = holidaysForYear(2027);
    const expected = [
      "2027-01-26", "2027-03-10", "2027-03-22", "2027-03-26", "2027-04-14",
      "2027-04-15", "2027-04-19", "2027-05-17", "2027-06-16", "2027-10-29",
    ];
    for (const d of expected) expect(h.has(d), d).toBe(true);
    expect(h.size).toBe(10);
  });

  it("2026's adopted 15 dates are unchanged (no regression)", () => {
    const h = holidaysForYear(2026);
    expect(h.has("2026-01-26")).toBe(true); // Republic Day
    expect(h.has("2026-12-25")).toBe(true); // Christmas (the auditor's read day)
    expect(h.size).toBe(15);
  });

  it("marketState closes on a sourced 2027 holiday (26 Jan 2027, Tuesday, 11:00 IST)", () => {
    const at = Date.parse("2027-01-26T05:30:00.000Z"); // 11:00 IST
    const st = marketState(at);
    expect(st.open).toBe(false);
    // the prior trading day is Monday 25 Jan 2027
    expect(st.sessionDate).toBe("2027-01-25");
  });

  it("marketState opens on a 2027 NON-holiday weekday inside the session (Tue 2 Mar 2027, 10:00 IST)", () => {
    const at = Date.parse("2027-03-02T04:30:00.000Z");
    expect(marketState(at).open).toBe(true);
  });

  it("Muharram 2027 (Wed 16 Jun) closes; the day before is the session", () => {
    const at = Date.parse("2027-06-16T05:30:00.000Z");
    expect(marketState(at).open).toBe(false);
    expect(marketState(at).sessionDate).toBe("2027-06-15");
  });

  it("a year with no adopted facts degrades to weekend-only (honest default)", () => {
    // 2028 has no adopted list yet; a hypothetical Wednesday must not be a holiday
    const h = holidaysForYear(2028);
    expect(h.size).toBe(0);
    // Wed 5 Jan 2028 11:00 IST is an ordinary open session
    expect(marketState(Date.parse("2028-01-05T05:30:00.000Z")).open).toBe(true);
  });

  it("year boundary: the 31 Dec 2027 walk-back finds the last 2027 session", () => {
    // Fri 31 Dec 2027, 20:00 IST (post-close): session = today (a trading Friday)
    const at = Date.parse("2027-12-31T14:30:00.000Z");
    expect(marketState(at).sessionDate).toBe("2027-12-31");
    // Sat 1 Jan 2028 11:00 IST: the walk-back crosses INTO 2027 — must find
    // 31 Dec 2027 using the 2027 facts (the old flat set would miss this).
    const sat = Date.parse("2028-01-01T05:30:00.000Z");
    expect(marketState(sat).sessionDate).toBe("2027-12-31");
  });
});
