# Two unit/provenance defects from the deep production sweep

Session tag: `[coder-ff59712e]` · branch `arena/ff59712e-rishi-terminal` · base
`ab96ee2` (+ main `ea534470`) · carries audit directions 2(a) and 2(c).

Both defects were reported from production with verbatim evidence; both are
reproducible in the source, and neither depends on the undeployed state of main
(`MERGED ≠ DEPLOYED`, but these bugs exist in the code that will be deployed).

## (c) Index levels printed as dollars on the homepage

**Reported:** World Markets showed S&P **$7,430.93**, Dow **$50,539.15**, Nasdaq
**$25,187.15**, DAX **$26,305.62**, FTSE **$10,938**, Hang Seng **$22,697.41** —
index *levels*, not currency amounts. `/pulse/markets`, reading the same feed,
showed bare points.

**Cause:** `components/dashboard/DashboardClient.tsx` rendered every world row
with a hard-coded `tickerRowFace(prices[sym], { usd: true })`, while `STATS`
declared `usd` per row and `WORLD_MARKETS` declared nothing.

**Fix:** `WORLD_MARKETS` carries an explicit `usd: false` on every row (index
points are not USD) and the widget passes the row's own unit instead of a
constant. The row-unit field is *declared* — the test refuses an absent flag
rather than letting `undefined` buy a silent pass.

## (a) "Key Metrics LIVE" over a placeholder seed payload

**Reported:** `/stock/RELIANCE` displayed a **"Key Metrics LIVE"** chip over
metrics the stock API described as `seedStatus:"placeholder"` (page P/E 20.2 vs
API `pe:28`).

**Cause:** the chip's rule was `isLive = data.source !== "static"`. That answers
"did this come from the seed file?" — not "was this observed?". A placeholder
seed row in a live-shaped envelope answers `false` to the first question and
`true` to the second, so the chip claimed LIVE.

**Fix:** `lib/liveFundamentals.fundamentalsLiveness()` owns the question for the
chip, the hook and the tests (`live` / `seed` / `placeholder` / `no-payload`),
failing closed. `useFundamentals` derives `isLive` from it and also exposes
`liveness` so a caller can say *why*.

**Not fixed here, and deliberately not guessed:** the page-vs-API disagreement on
the metric values themselves (page P/E 20.2 against `/api/stock` `pe:28`). Two
endpoints resolve the same symbol through different code paths; deciding which
number is right needs a live capture of both payloads on the deployed SHA, which
this sandbox cannot reach. It stays open as direction 2(b) rather than being
"fixed" by picking one side blind.

## Proof

| artifact | what it is | result |
|---|---|---|
| `fail-first.txt` | the four source files at `5273ea3` (hard-coded `usd: true`; `isLive = source !== "static"`) with both specs kept | `Tests 7 failed \| 3 passed (10)`, exit 1 |
| `post-fix.txt` | same command on this tree | `Tests 10 passed (10)`, exit 0 |

The three pre-fix passes are all labelled controls (the pre-fix contrast that
shows `$7,430.93`, the genuine-USD positive control, the unsourced-row gate).
`fundamentalsLiveness` is a new export, so its file fails at import at base — the
first test states the base rule verbatim and asserts it says LIVE for the payload
the audit caught, so the contrast is pinned rather than implied.

Whole tree: `npx tsc --noEmit` 0 · `npx vitest run` **275 files / 2986 tests** ·
eslint 0 errors · `lint:ratchet` **213** (baseline 236) · build 0.

## Not claimed

Nothing here is a deployment claim, and none of it is verified against the live
site: production still serves `c73d997` behind Vercel's **402**
`DEPLOYMENT_DISABLED`. Direction 1 of this audit — re-running the sweep on the
deployed SHA — needs that cleared first.
