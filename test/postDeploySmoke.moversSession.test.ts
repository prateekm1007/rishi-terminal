/**
 * Token: post-deploy-smoke-movers-relabel. The post-deploy smoke's homepage
 * movers-session gate must read the markup React actually serves.
 *
 * Why: the gate (2026-12-25) was written against idealised strings. The panel
 * title is `{label} {TITLE}` — three adjacent JSX text nodes — so production
 * serves "Last session: 31 Dec 2026<!-- --> <!-- -->Top 5 Winners". On
 * 1 Jan 2027, the first stale session since the gate landed, the smoke FAILed
 * an honest render (run 53089653234: "stale movers panel without the full
 * relabel (relabeled=false, claimsToday=false)"). The fresh label is "Today"
 * (not "Today's"), so the today-wording branch never matched either and the
 * row-date audit was silently skipped (run 53075676971: "movers panel absent
 * from first-byte HTML" while the panel was on the page).
 *
 * Fixture: the REAL first-byte markup of the production panel (sha b476d4a8,
 * 2027-01-01T04:46Z, stale state) — test/fixtures/movers-panel.production-
 * 2027-01-01.html. Fresh-state cases swap only the label to the gate's own
 * fresh wording ("Today", lib/movers/sessionGate.ts) and drop the stale
 * notice; the rows are the real rows.
 *
 * Fail-first on the pre-fix logic (verbatim, moved into the pure function):
 * 8 failed | 8 passed — the 2027 holiday date, the honest relabel, the
 * Today claim on a stale panel, and the five row-audit cases; the positive
 * controls and the no-claim states passed (docs/evidence/round-smoke-
 * movers-relabel/red.txt). istOpenAt moved with the same per-year fix.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expectedSessionDate, istOpenAt, moversSessionVerdict } from "../scripts/ci/moversSessionSmoke.mjs";

const STALE_HTML = readFileSync(new URL("./fixtures/movers-panel.production-2027-01-01.html", import.meta.url), "utf8");
const HOLIDAYS = JSON.parse(readFileSync(new URL("../data/nse-holidays.json", import.meta.url), "utf8"));

/** 10:00 IST on the given ISO calendar day. */
const ist1000 = (iso: string) => Date.parse(`${iso}T04:30:00Z`);

/** The same panel in its FRESH state: the gate's own fresh label ("Today")
 * where the stale label was, and no stale notice. Nothing else changes. */
function fresh(stale: string = STALE_HTML): string {
  return stale
    .replace(/<div data-movers-stale="true"[^>]*>[\s\S]*?<\/div>/, "")
    .replace(/Last session: 31 Dec 2026/g, "Today");
}

describe("expectedSessionDate reads the adopted holiday facts of the session's own year", () => {
  it("positive control: a weekday after the open is that day", () => {
    expect(expectedSessionDate(ist1000("2027-01-27"), HOLIDAYS)).toBe("27 Jan 2027");
  });

  it("an adopted 2027 exchange holiday (26 Jan 2027) is not a trading day", () => {
    expect(HOLIDAYS.years["2027"]).toContain("2027-01-26"); // the adopted fact this case rests on
    expect(expectedSessionDate(ist1000("2027-01-26"), HOLIDAYS)).toBe("25 Jan 2027");
  });

  it("before the open, the expected session is the prior trading day", () => {
    expect(expectedSessionDate(Date.parse("2027-01-01T03:00:00Z"), HOLIDAYS)).toBe("31 Dec 2026"); // 08:30 IST
  });

  it("a Saturday expects Friday's session", () => {
    expect(expectedSessionDate(ist1000("2027-01-02"), HOLIDAYS)).toBe("01 Jan 2027");
  });
});

describe("istOpenAt — the freshness clock reads the session's own holiday calendar", () => {
  it("positive control: mid-session on a weekday is open; before the open and at the close are not", () => {
    expect(istOpenAt(Date.parse("2027-01-27T06:00:00Z"), HOLIDAYS)).toBe(true); // 11:30 IST
    expect(istOpenAt(Date.parse("2027-01-27T03:44:00Z"), HOLIDAYS)).toBe(false); // 09:14 IST
    expect(istOpenAt(Date.parse("2027-01-27T10:00:00Z"), HOLIDAYS)).toBe(false); // 15:30 IST
  });

  it("an adopted 2027 exchange holiday is a closed session (no freshness owed)", () => {
    expect(istOpenAt(Date.parse("2027-01-26T06:00:00Z"), HOLIDAYS)).toBe(false); // Tue 26 Jan 2027, 11:30 IST
  });

  it("a Saturday is closed", () => {
    expect(istOpenAt(Date.parse("2027-01-30T06:00:00Z"), HOLIDAYS)).toBe(false);
  });
});

describe("movers-session gate — stale snapshot (real production markup)", () => {
  it("positive control: the fixture is the stale render with three relabelled titles and 15 rows", () => {
    expect(STALE_HTML).toContain('data-movers-stale="true"');
    expect(STALE_HTML.match(/data-movers-title=/g)).toHaveLength(3);
    expect(STALE_HTML.match(/data-movers-row="true"/g)).toHaveLength(15);
    expect(STALE_HTML).toContain("Last session: 31 Dec 2026<!-- --> <!-- -->Top 5 Winners");
  });

  it("the honest relabel passes — React's text separators do not hide it", () => {
    const v = moversSessionVerdict(STALE_HTML, ist1000("2027-01-01"), HOLIDAYS);
    expect(v).toEqual({ ok: true, message: "stale snapshot honestly relabelled as last session" });
  });

  it("a stale panel that still claims Today fails, naming the claim", () => {
    const html = STALE_HTML.replace(/Last session: 31 Dec 2026/g, "Today");
    const v = moversSessionVerdict(html, ist1000("2027-01-01"), HOLIDAYS);
    expect(v.ok).toBe(false);
    expect(v.message).toBe("stale movers panel without the full relabel (relabeled=false, claimsToday=true)");
  });

  it("a stale panel without the relabel fails", () => {
    const html = STALE_HTML.replace(/Last session: 31 Dec 2026/g, "Session");
    const v = moversSessionVerdict(html, ist1000("2027-01-01"), HOLIDAYS);
    expect(v.ok).toBe(false);
    expect(v.message).toContain("relabeled=false");
  });

  it("the Today session-state row's data-movers-stale=\"false\" attribute is NOT the stale marker (regression: a current-session render was pushed into the stale branch)", () => {
    // The Today trees render the identity block's session-state line with
    // data-movers-stale="false" when the gate says current — a bare
    // includes() matched it and the verdict demanded the "Last session:"
    // relabel on an honestly-current panel (the live post-deploy-smoke
    // failures of 2027-01-01 19:53Z and 21:02Z, both with
    // relabeled=false/claimsToday=true on an honest page).
    const html = `${fresh()}<p class="rt-session-state" data-today-session-state="closed" data-movers-stale="false">NSE session closed · today’s completed session</p>`;
    const v = moversSessionVerdict(html, Date.parse("2026-12-31T05:30:00Z"), HOLIDAYS);
    expect(v.ok).toBe(true);
  });

  it("a truly stale render carrying the false attribute still fails (the fix did not blind the gate)", () => {
    const html = `${STALE_HTML.replace(/Last session: 31 Dec 2026/g, "Today")}<p data-movers-stale="false"></p>`;
    const v = moversSessionVerdict(html, ist1000("2027-01-01"), HOLIDAYS);
    expect(v.ok).toBe(false);
    expect(v.message).toBe("stale movers panel without the full relabel (relabeled=false, claimsToday=true)");
  });
});

describe("movers-session gate — today wording (real rows under the fresh label)", () => {
  it("positive control: the fresh fixture carries the real wording React emits", () => {
    const html = fresh();
    expect(html).not.toContain("data-movers-stale");
    expect(html).toContain("Today<!-- --> <!-- -->Top 5 Winners");
    expect(html.match(/data-movers-attribution="true"/g)).toHaveLength(15);
  });

  it("rows stamped for the expected session pass — and the audit runs (not 'absent')", () => {
    const v = moversSessionVerdict(fresh(), Date.parse("2026-12-31T05:30:00Z"), HOLIDAYS); // 31 Dec 2026, 11:00 IST
    expect(v).toEqual({ ok: true, message: "today wording matches the expected session (31 Dec 2026)" });
  });

  it("rows stamped for another session fail while the panel claims Today", () => {
    const v = moversSessionVerdict(fresh(), ist1000("2027-01-01"), HOLIDAYS);
    expect(v.ok).toBe(false);
    expect(v.message).toBe("movers claim Today but rows are stamped 31 Dec (expected session 01 Jan 2027)");
  });

  it("a row without a usable observedAt stamp fails (C35) even when every other row is current", () => {
    const html = fresh().replace(">Source: NSE · Thu 31 Dec, 16:00 IST<", ">Source · —<");
    expect(html).toContain("Source · —");
    const v = moversSessionVerdict(html, Date.parse("2026-12-31T05:30:00Z"), HOLIDAYS);
    expect(v.ok).toBe(false);
    expect(v.message).toBe(
      "movers claim Today but 1/15 row(s) carry no usable observedAt stamp (C35: a missing timestamp never permits a Today claim)",
    );
  });

  it("an older stamp OUTSIDE the movers panel (another homepage section) does not fail the movers audit", () => {
    const html = `<div class="shell-ticker-item">DAX · Wed 30 Dec, 22:30 IST</div>${fresh()}`;
    const v = moversSessionVerdict(html, Date.parse("2026-12-31T05:30:00Z"), HOLIDAYS);
    expect(v).toEqual({ ok: true, message: "today wording matches the expected session (31 Dec 2026)" });
  });

  it("the flight payload's echo of the row attributes does not double the row count", () => {
    const echo = `<script>self.__next_f.push([1,"${'\\"data-movers-row\\":true,'.repeat(15)}"])</script>`;
    const html = `${fresh()}${echo}`;
    expect(html.match(/data-movers-row/g)).toHaveLength(30); // 15 rows + 15 payload echoes, as on production
    const v = moversSessionVerdict(html, Date.parse("2026-12-31T05:30:00Z"), HOLIDAYS);
    expect(v).toEqual({ ok: true, message: "today wording matches the expected session (31 Dec 2026)" });
  });
});

describe("movers-session gate — states without a claim to audit", () => {
  it("no snapshot yet is the honest empty state", () => {
    expect(moversSessionVerdict('<div data-movers-notgenerated="true"></div>', ist1000("2027-01-01"), HOLIDAYS)).toEqual({
      ok: true,
      message: "no snapshot yet (honest empty state)",
    });
  });

  it("no panel on the page is reported as such", () => {
    expect(moversSessionVerdict("<html><body><h1>Rishi Terminal</h1></body></html>", ist1000("2027-01-01"), HOLIDAYS)).toEqual({
      ok: true,
      message: "movers panel absent from first-byte HTML (no today claim to audit)",
    });
  });
});
