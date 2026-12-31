# Issue #689 — prior-session movers labelled "Today Top 5" after IST midnight

Branch: `fix/date689-movers-calendar-label`
Base: `origin/main` @ `5a47f4454656039c91268e5badd53ca134326de2`
Repo: prateekm1007/rishi-terminal · Issue: <https://github.com/prateekm1007/rishi-terminal/issues/689>

## Root cause (verified by reading the code)

- `lib/marketHours.ts` `marketState()` (closed-before-open walk-back): at
  `now = 2026-12-30T19:00:00Z` (= **2026-12-31 00:30 IST**), the walk-back
  skips today (31 Dec, before the 09:15 open) and returns the prior trading
  day, so `marketState(now).sessionDate === "2026-12-30"`.
- `lib/movers/sessionGate.ts` `gateSnapshotToSession()` set
  `expected = marketState(nowMs).sessionDate`. Rows observed
  `2026-12-30T10:10:02Z` (30 Dec 15:40 IST) match that expected session, so
  `currentSession = true` and the old code set `labelText = "Today"` — even
  though the user's IST calendar date is **31 Dec** and the rows are the
  **30 Dec close**. The same mismatch occurs pre-open on 30 Dec
  (`03:00Z` / 08:30 IST) when the latest session is 29 Dec.

## Fix (label only — booleans untouched)

`lib/movers/sessionGate.ts`

- Added and exported a small pure helper
  `sessionLabelText({ currentSession, snapshotSessionIso, nowMs })`.
- The relative word **"Today" now requires**
  `currentSession === true` **AND** the snapshot session's IST date
  (`istParts(nowMs).isoDate` comparison) to equal the **current IST calendar
  date**.
- When the session is the latest completed session but its date is earlier
  than today's IST date, the existing
  `Last session: <d MMM yyyy>` form is returned using the file's unchanged
  `istLabel()` formatter (e.g. `Last session: 30 Dec 2026`).
- When the snapshot session date is `null`, the pre-#689 fallback is
  preserved exactly: `"Today"` if current, otherwise
  `Last session: <marketState(now).sessionDate>`.
- `currentSession`, `stale`, `pickIsToday` and all row/pick observation
  semantics are **byte-for-byte unchanged**; only the `labelText` string
  derivation moved into the helper. `gateSnapshotToSession` now calls it.

No components were modified (`components/dashboard/TodayPanel.tsx` is owned by
another lane and was not touched). The label string is already consumed as a
plain string by `MoversPanel` titles and `TodayAsOf` via `TodayPanel`.

## Tests

New file: `test/movers.sessionLabelCalendar.test.ts` (12 tests) — minimal
fully-typed `MoversSnapshot` fixtures built from `lib/movers/types.ts` (no
private fixtures imported):

1. Exact issue clock `2026-12-30T19:00:00Z`, rows observed
   `2026-12-30T10:10:02Z`, writtenAt `2026-12-30T10:15Z`: booleans stay
   `currentSession=true / stale=false`, but label is
   `Last session: 30 Dec 2026`, never `Today`.
2. Same calendar day post-close `2026-12-30T11:00Z`, rows `10:10Z` →
   `Today`.
3. Pre-open same day `2026-12-30T03:00Z`, latest session 29 Dec rows →
   `Last session: 29 Dec 2026`, not `Today`.
4. Null snapshot → `labelText === null`.
5. Null derived session date + current gate → old `Today` fallback.
6. Null derived session date + stale gate → expected-session fallback date.
7–12. Direct `sessionLabelText` contract cases (same-day, one-day-behind,
pre-open prior session, non-current same-date, both null branches).

### Fail-first RED (raw: `01-red-new-test.raw.txt`)

Command:

```
node node_modules/vitest/vitest.mjs run test/movers.sessionLabelCalendar.test.ts
```

Before the fix: **Test Files 1 failed (1); Tests 2 failed | 4 passed (6)**;
exit code **1**. The two cross-calendar cases failed with
`AssertionError: expected 'Today' not to be 'Today'`.

### GREEN (raw: `02-green-targeted-suites.raw.txt`)

Required command (all five suites together):

```
node node_modules/vitest/vitest.mjs run test/movers.sessionLabelCalendar.test.ts test/p0.moversSessionGate.test.ts test/movers.panel.test.ts test/p0.moversStaleRender.test.ts test/v88.todayHierarchy.test.ts
```

After the fix: **Test Files 5 passed (5); Tests 60 passed (60)**; exit **0**.

Focused new+gate run (`03-green-focused-files.raw.txt`):
**2 files passed; 24 tests passed** (new file 12, gate file 12); exit 0.

Extra blast-radius run (`06-extra-consumer-suites.raw.txt`):
`test/verdicts.today.test.ts` + `test/moversProvenance.contradiction.test.ts`
→ **2 files passed; 24 tests passed**; exit 0.

### Typecheck / lint

- `node node_modules/typescript/bin/tsc --noEmit` → exit **0**, no diagnostics
  (`04-tsc.raw.txt`).
- `npx eslint lib/movers/sessionGate.ts test/movers.sessionLabelCalendar.test.ts`
  → exit **0**, no problems (`05-eslint.raw.txt`).
- Also linted the modified `test/p0.moversSessionGate.test.ts`: exit 0,
  0 errors, 1 **pre-existing** warning (`GatedMovers` unused import at line 2;
  the import predates this change and was left untouched to keep the diff
  scoped).

## Existing-test change (required disclosure)

`test/p0.moversSessionGate.test.ts` — the holiday positive control
("a snapshot written in the CURRENT expected session is Today's") used
`NOW = 2026-12-25T09:16Z` (**25 Dec 14:46 IST**, Christmas) with a snapshot
observed/written **24 Dec 10:00Z** (the prior trading day). Its clock
deliberately represented a **cross-calendar-day holiday read**, not a
same-calendar-day intent (the comment says so explicitly). Under #689 that
label must now be `Last session: 24 Dec 2026`. The clock and every boolean
assertion were kept (`currentSession === true`, `stale === false`); only the
single label equality was updated to an exact, equally strong assertion
(`toBe("Last session: 24 Dec 2026")`) and the test title/comment were updated
to describe the new contract. No assertion was weakened or deleted. All other
`"Today"` assertions in the related suites use genuinely same-IST-calendar-day
clocks (13 Oct panel fixtures; 23 Nov stale-render positive control; 30 Dec
v88 fixture; 23 Dec C35 positive control) and remain unchanged and passing.

## Files changed

- `lib/movers/sessionGate.ts` (helper + label wiring + comments)
- `test/movers.sessionLabelCalendar.test.ts` (new, 12 tests)
- `test/p0.moversSessionGate.test.ts` (one label assertion + title/comment)
- `docs/evidence/date689/*` (this evidence)

## Risk / rollback

Risk is limited to the display string: gate booleans, row/pick freshness,
rendering components and data are untouched. The only user-visible change is
that a latest-completed session from an earlier IST calendar date now shows
its explicit date instead of "Today". Rollback is a straight revert of the
single commit (the test update reverts with it).

## Environmental notes

Only targeted suites were run, per the lane instructions; the known
pre-existing Windows-only full-suite failures (vercelIgnore bash, ss/lsof,
clientBoundary path separators) were not encountered in these Node/vitest
suites. Raw outputs were captured from the shell and written with the
`write` tool (UTF-8, no BOM) — no PowerShell `>`/`Tee` redirection was used.
