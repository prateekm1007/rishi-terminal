# post-deploy smoke — movers-session gate reads the real render (2027-01-01)

Token: `post-deploy-smoke-movers-relabel`. Branch `fix/post-deploy-smoke-movers-relabel`.

## The observation (production, sha b476d4a8 — the six-tab Pulse stack's merge)

Post-deploy smoke run 53089653234 (job 164397999529):

```
PASS  version — live sha b476d4a87557 (matches expected)
FAIL  movers-session — stale movers panel without the full relabel (relabeled=false, claimsToday=false)
post-deploy-smoke: FAIL — 1 failed check(s)
```

The homepage was honest — every movers title read `Last session: 31 Dec 2026 … Top 5 …`
and nothing claimed "Today". The gate could not see it: the title is
`{label} {TITLE}` (components/dashboard/MoversPanel.tsx), three adjacent JSX text
nodes, so React serves `Last session: 31 Dec 2026<!-- --> <!-- -->Top 5 Winners`;
the gate's regex demanded the contiguous sentence. The gate (5bd47831, 2026-12-25)
and the title JSX landed in the same commit, so the regex never matched the real
render. Earlier green smokes reached the gate only through "no snapshot yet" or
"movers panel absent from first-byte HTML" — the latter on run 53075676971 while the
panel was on the page (the fresh label is "Today", the regex wanted "Today's"):
the row-date audit had never run.

## What changed

- `scripts/ci/moversSessionSmoke.mjs` (new): the gate as a pure function —
  `moversSessionVerdict`, `expectedSessionDate`, `istOpenAt`. Matchers run on the
  markup a reader sees (comments and script payloads stripped, one left-to-right
  pass). The row audit counts rows on the movers panel's own markup and reads each
  row's `data-movers-attribution` line; both holiday lookups use the adopted facts
  of the session's own year (`data/nse-holidays.json` carries 2026 and 2027).
- `scripts/ci/postDeploySmoke.mjs`: calls the module; the inline copy, the legacy
  2026 holiday set and a helper that was already unused on main are removed.
- `test/postDeploySmoke.moversSession.test.ts` + `test/fixtures/movers-panel.production-2027-01-01.html`
  (the real first-byte markup of the production panel, captured 2027-01-01T04:46Z).

## Red → green

`red.txt` — the suite against the pre-fix logic (moved verbatim into the pure
function): `Tests 8 failed | 8 passed (16)`, exit 1. Failing: the 2027 holiday
date; the honest relabel; a stale panel claiming Today; and the five row-audit
cases (audit not run, foreign session not caught, an unstamped row not caught,
an unrelated older stamp and the flight payload's echo each causing a false failure).

`green.txt` — after the fix: `Tests 19 passed (19)`, exit 0 (the three `istOpenAt`
cases included).

Other local gates: `node scripts/ci/postDeploySmoke.mjs --self-test` GREEN;
`test/probeLiveness.selfTest.test.ts`, `test/isr60.quoteWarm.test.ts`,
`test/deployEcsPaths.test.ts` 21 passed; `npx eslint` on the changed files 0
problems; `npx tsc --noEmit` exit 0; `npm run validate:encoding` passed;
`scripts/provenanceAudit.ts` no drift.

## Live, with the fixed gate

`live-after-*.txt` — `node scripts/ci/postDeploySmoke.mjs --base <production>` at
2027-01-01T04:51Z: `PASS version — live sha cfb94fc48123`, `PASS movers-session —
stale snapshot honestly relabelled as last session`, `post-deploy-smoke: PASS`.
The same real capture relabelled "Today" with its 31 Dec rows is still rejected:
`movers claim Today but rows are stamped 31 Dec (expected session 01 Jan 2027)`.

## Not a pass before it ran

During the same audit, a manual run at 04:43Z reported six `render-freshness`
failures on the stock pages (1185-minute-old ticker observation lines during an
open session) while `/api/health` showed `quoteCache.equities fresh 0 / 898` — a
stalled price ingest on production, outside this change. By 04:51Z the same
probe was green without any deploy-side change from this branch.
