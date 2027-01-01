#!/usr/bin/env node
// scripts/ci/moversSessionSmoke.mjs — the post-deploy smoke's homepage
// movers-session gate as a pure function, so the gate is unit-tested on real
// render markup without the network. Imported by postDeploySmoke.mjs §1b
// (the P0 gate of 2026-12-25: a stale movers panel is never "Today").
//
// Token: post-deploy-smoke-movers-relabel (2027-01-01). The gate was written
// against idealised strings and never matched what React emits:
//   • the panel title is `{label} {TITLE}` — three adjacent JSX text nodes —
//     so the served HTML reads "Last session: 31 Dec 2026<!-- --> <!-- -->
//     Top 5 Winners". The stale-relabel regex demanded the contiguous
//     sentence, so on 1 Jan 2027 (the first stale session since the gate
//     landed) the smoke FAILed an honest render — run 53089653234:
//     "stale movers panel without the full relabel (relabeled=false,
//     claimsToday=false)".
//   • the fresh label is "Today", not "Today's", so the today-wording branch
//     never matched either: run 53075676971 reported "movers panel absent
//     from first-byte HTML" while the panel was on the page — the row-date
//     audit was silently skipped (C42: a check that does not run is not a
//     pass).
//   • the row audit counted `data-movers-row` over the WHOLE document (30 =
//     15 rows + their 15 flight-payload echoes) and read as-of stamps from
//     every section of the homepage, not from the movers rows themselves.
//   • expectedSessionDate tested holidays against the legacy 2026 set, so an
//     adopted 2027 exchange holiday (26 Jan 2027, …) counted as a trading day.
//
// Rule here: every matcher runs on the markup a reader sees — HTML comments
// and <script> payloads stripped — the convention the smoke's seedleak
// detectors already document.

export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The adopted holiday facts for one year (data/nse-holidays.json carries
 * `years: { <year>: [iso…] }`; a year without an adopted array degrades to
 * weekend-only, as lib/marketHours does). */
function holidaysForYear(holidayFile, year) {
  if (holidayFile && holidayFile.years && Array.isArray(holidayFile.years[String(year)])) {
    return new Set(holidayFile.years[String(year)]);
  }
  return year === holidayFile?.year ? new Set(holidayFile.holidays) : new Set();
}

/** The expected NSE session date as "DD Mon YYYY" (IST): today when the IST
 * clock is past the open on a trading day, else the most recent prior trading
 * day. A watchdog must not import what it watches, so the holiday arithmetic
 * is independent of lib/marketHours but reads the same adopted facts. */
export function expectedSessionDate(nowMs, holidayFile) {
  const IST = 330 * 60_000;
  const d = new Date(nowMs + IST);
  const fmt = (x) =>
    `${String(x.getUTCDate()).padStart(2, "0")} ${MONTHS_SHORT[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
  const isTradingDay = (x) => {
    const wd = x.getUTCDay();
    const iso = `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
    return wd >= 1 && wd <= 5 && !holidaysForYear(holidayFile, x.getUTCFullYear()).has(iso);
  };
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (isTradingDay(d) && minutes >= 9 * 60 + 15) return fmt(d);
  for (let i = 1; i <= 7; i += 1) {
    const back = new Date(d.getTime() - i * 24 * 60 * 60_000);
    if (isTradingDay(back)) return fmt(back);
  }
  return fmt(d);
}

/** The homepage movers session gate. Returns the smoke's verdict for the
 * `movers-session` check; never throws on markup. */
export function moversSessionVerdict(html, nowMs, holidayFile) {
  const ok = (message) => ({ ok: true, message });
  const fail = (message) => ({ ok: false, message });
  // What the reader sees: HTML comments (React's text separators) and the
  // flight payload (which echoes every row attribute as escaped JSON) are
  // not rendered text. One left-to-right pass: at each position a comment
  // or a script element, whichever opens first, is removed whole.
  const markup = html.replace(/<!--[\s\S]*?-->|<script\s[^>]*>[\s\S]*?<\/script>|<script>[\s\S]*?<\/script>/gi, "");
  if (markup.includes("data-movers-notgenerated")) {
    return ok("no snapshot yet (honest empty state)");
  }
  // The STALE attribute must not match the Today session-state row's
  // `data-movers-stale="false"` (the honest current-session marker the
  // Today trees render on the identity block) — a bare includes() matched
  // it and pushed a current-session render into the stale branch.
  if (/data-movers-stale(?!="false")/.test(markup)) {
    // Stale render is HONEST only with the relabel: "Last session:" must
    // replace every "Today" claim on the movers titles.
    const relabeled = /Last session: [0-9]{1,2} [A-Z][a-z]{2} [0-9]{4} Top 5 (Winners|Movers|Losers)/.test(markup);
    const claimsToday = /Today(?:&#x27;|')?s? Top 5/.test(markup);
    if (relabeled && !claimsToday) {
      return ok("stale snapshot honestly relabelled as last session");
    }
    return fail(`stale movers panel without the full relabel (relabeled=${relabeled}, claimsToday=${claimsToday})`);
  }
  // The gate's own fresh label is "Today" (lib/movers/sessionGate.ts);
  // "Today's" is accepted for a render that carries it.
  if (/Today(?:&#x27;|')?s? Top 5 (Winners|Movers|Losers)/.test(markup)) {
    // "Today" wording is only acceptable when the snapshot really is from
    // the expected session — every displayed row must disclose a usable
    // upstream timestamp stamped for the expected NSE session date.
    // Counted on the movers panel's own markup, row by row: the homepage's
    // other sections carry their own (legitimately older) stamps.
    const expected = expectedSessionDate(nowMs, holidayFile); // "DD Mon YYYY"
    const expectedParts = expected.split(" "); // ["24", "Dec", "2026"]
    const expectedDayMon = `${Number(expectedParts[0])} ${expectedParts[1]}`; // "24 Dec" (no leading zero)
    const panelStart = markup.indexOf('data-movers-panel="true"');
    const panelEnd = panelStart === -1 ? -1 : markup.indexOf("</section>", panelStart);
    const panel = panelStart === -1 ? "" : markup.slice(panelStart, panelEnd === -1 ? undefined : panelEnd);
    const rows = (panel.match(/data-movers-row="true"/g) || []).length;
    // Each row's attribution line ("Source: NSE · Thu 31 Dec, 16:00 IST" —
    // lib/pricePresentation.formatIstStamp; weekday, day, month, NO year).
    // A row whose observedAt is missing renders "Source · —".
    const attributions = [...panel.matchAll(/<span data-movers-attribution="true"[^>]*>([\s\S]*?)<\/span>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, ""));
    const stamps = attributions.map((text) => (text.match(/\b[A-Z][a-z]{2} (\d{1,2} [A-Z][a-z]{2}), \d{2}:\d{2} IST/) || [])[1]);
    const usable = stamps.filter((d) => typeof d === "string");
    // C35 hardening (auditor round 3): the panel may claim "Today" only
    // when EVERY displayed row discloses a usable upstream timestamp.
    const missing = rows - usable.length;
    if (rows > 0 && missing > 0) {
      return fail(`movers claim Today but ${missing}/${rows} row(s) carry no usable observedAt stamp (C35: a missing timestamp never permits a Today claim)`);
    }
    const norm = (d) => d.replace(/^0/, ""); // "04 Dec" -> "4 Dec"
    const foreign = [...new Set(usable.filter((d) => norm(d) !== expectedDayMon))];
    if (rows === 0) {
      return ok(`today wording matches the expected session (${expected}; no rows rendered)`);
    }
    if (foreign.length > 0) {
      return fail(`movers claim Today but rows are stamped ${foreign.slice(0, 3).join(", ")} (expected session ${expected})`);
    }
    return ok(`today wording matches the expected session (${expected})`);
  }
  return ok("movers panel absent from first-byte HTML (no today claim to audit)");
}

/** Whether the NSE cash session is open at `nowMs` (09:15–15:30 IST on a
 * weekday that is not an adopted exchange holiday of ITS OWN year). The
 * smoke's render-freshness rule applies only while the session is open; on
 * a holiday the site honestly computes closed and quotes are legitimately
 * stale. (The probe had read the legacy 2026 set, so an adopted 2027
 * holiday — 26 Jan 2027 — counted as an open session.) */
export function istOpenAt(nowMs, holidayFile, openMin = 9 * 60 + 15, closeMin = 15 * 60 + 30) {
  const ist = new Date(nowMs + 330 * 60_000);
  const wd = ist.getUTCDay();
  if (wd < 1 || wd > 5) return false;
  const isoDate = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
  if (holidaysForYear(holidayFile, ist.getUTCFullYear()).has(isoDate)) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= openMin && mins < closeMin;
}
