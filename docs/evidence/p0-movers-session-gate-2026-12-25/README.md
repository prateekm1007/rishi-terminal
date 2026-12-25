# P0 — the movers snapshot is gated to its own session at read time

Session tag: `[coder-3ba57cfd]` · branch `arena/3ba57cfd-rishi-terminal` · base
`17f89f5` (main at session start) · successor to **#508** (whose lane
`arena/f059a98b-rishi-terminal` carried this work but never got a typechecked run
in an open C8 window).

## The defect

`quotes-warm` has been failing for a month (HTTP **402 `DEPLOYMENT_DISABLED`**),
so `market_movers` froze at the **23 Nov 2026, 15:27 IST** snapshot. The homepage
read that row with no age check and rendered it as *"Today's Top 5 Winners /
Losers / Movers"*, with the Stock of the Day labelled *"today's session data"* —
a month-old session presented as the current one. That is the P0 the auditor
ordered (PRR-0.3): stale-as-current in production, on the first screen.

## The fix (carried from #508, verified here)

1. `lib/movers/sessionGate.ts` — a **pure** read-time gate (deterministic, no I/O,
   the same discipline as `marketState`). It computes the expected session
   (`marketState(now).sessionDate`: today post-open, the prior trading day on
   holidays/weekends/pre-open) and compares it against **the IST date of every
   displayed row's and the pick's upstream `observedAt`**. `writtenAt` is
   bookkeeping only — the exact failure mode is a warmer writing a fresh
   timestamp over days-old observations, so a gate that trusts `writtenAt` proves
   the write happened, not that the data was observed. A missing `observedAt` is
   **stale** (fail-closed, rule 16). Result: `currentSession`, `labelText`
   (`"Today"` or `"Last session: 23 Nov 2026"`), `pickIsToday`, `stale`.
2. `components/dashboard/MoversPanel.tsx` + `TodayPanel.tsx` — titles and the
   Stock-of-the-Day wording come from the gate; a stale snapshot keeps its rows
   (they are real history) and loses every "today" claim.
3. `app/page.tsx` — gates at read time: `gateSnapshotToSession(movers,
   isrRenderClock())`, so the guarantee holds whatever the warmer does or fails
   to do.
4. `scripts/ci/postDeploySmoke.mjs` — the post-deploy probe checks the same
   wording on the deployed page.

## Proof

| artifact | what it is | result |
|---|---|---|
| `fail-first.txt` | the five P0-related suites against **main `17f89f5`'s** `TodayPanel`/`MoversPanel`/`app/page.tsx` (the wiring reverted, the new spec tests kept) | `Test Files 4 failed \| 1 passed (5)`, `Tests 24 failed \| 32 passed (56)`, exit 1 |
| `post-fix.txt` | the same command on this branch | `Test Files 5 passed (5)`, `Tests 56 passed (56)`, exit 0 |

The pre-fix failures are behavioural, not import errors — the panel really did
render the stale session as current:

- `MoversPanel: titles say 'Last session: 23 Nov 2026', never "Today's"` → **×**
- `TodayPanel SotD: no 'traded today', no "today's session data"` → **×**

**One file passes at base and is labelled so, not hidden:** the `1 passed` file is
`test/p0.moversSessionGate.test.ts`. It tests a module that does not exist at
base, so it cannot fail before the module exists — it is a contract test, and the
fail-first bite lives in the two render tests and `test/movers.panel.test.ts`.

Whole tree on this branch: `npx tsc --noEmit` 0 · `npx vitest run` **271 files /
2963 tests passed** · `npx eslint` (touched files) 0 errors · `npm run
lint:ratchet` **211** warnings (baseline 236; removing #508's unused
`GatedMovers` import kept it at 211 instead of 212) · `npm run build` 0 ·
`branchCheck` PASS.

## What this PR is not

- It does not touch the warmer, the 402, or the Vercel account. **The ingest stays
  stalled and production stays undeployed until the founder clears the 402**; this
  PR only guarantees the page cannot lie about the age of what it has.
- It does not restore the freshness gate's data — with the gate merged and
  deployed, the homepage will read **"Last session: 23 Nov 2026"** and say so,
  which is the honest state until ingestion resumes.
- FD-33 is NOT decided here. The gate's wording does not depend on it.

## Cadence log for this lane

| push (UTC) | run | outcome |
|---|---|---|
| 13:41 | `51794134019` | **C8 cadence gate failed, every substantive job skipped** — inside the window opened by the #505 merge (13:15:11Z); Migrations and Vercel ran, typecheck never did |

That run is a skipped run, not a typecheck result. The re-trigger after 14:15:11Z
is what produces the battery the merge is judged on.
