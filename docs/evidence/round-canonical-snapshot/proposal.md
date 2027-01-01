# PROPOSAL — One canonical instrument snapshot across every surface (P0-1, live audit 2027-01-01)

Status: **PROPOSAL only — no contract change in this PR.** Cadence-exempt
(docs-only; `SKIP_PATHS` in `scripts/ci/deployCadence.mjs`). Sequenced
behind the in-flight #720 (story-snapshot-unify), which is Lane L1 below.

## The audit's finding (founder message, 2027-01-01, fix-sequence item 1)

> "P0 single-snapshot data consistency (header vs lower-page quotes/52W
> ranges on LUPIN/RELIANCE, screener vs detail fundamentals, LIVE vs
> DELAYED badge conflicts, /pulse Breadth A/D 10.00 vs 0.72)"

The /pulse A/D half is fixed separately (#742: one formula per label).
This proposal covers the remaining three: **cross-surface value parity
for one instrument.**

## What v8.8.4 already locked (the part that works)

The stock-detail workspace already consumes ONE canonical bundle per
instrument render (instrument_id-keyed; 7-state provenance badge +
DERIVED qualifier; 9-field metric registry):

> "Production tables, summary values, detail headers, metrics and
> evidence must consume the same canonical instrument snapshot."

`app/stock/[symbol]/page.tsx` builds the bundle server-side;
`components/stockDetail/StockDetailWorkspaceView.tsx` renders the header
price/change and the 52-week range from it (`range?.low_52w`,
`range?.high_52w`, `range?.range_position_pct`) with its Evidence Drawer
reading the same records. **Within the workspace, parity holds.**

## Where parity breaks (the violators, with code cites)

1. **Client-refetched fundamentals — `components/stock/detail/feedStatus.ts:40`**
   `fetch('/api/fundamentals?type=…&symbol=…')` runs CLIENT-side after
   hydration. The screener row (`lib/transport/slimWire` index,
   server-rendered) and the detail fundamentals can therefore be two
   observations of different ages on one user journey — the audit's
   "screener vs detail fundamentals". Two sources, no shared as-of.

2. **Story surfaces — `components/storybook/StorybookShell.tsx`**
   Story mode composed its own quote facts; #720 (open) re-points it at
   the page's ONE detail bundle. **Lane L1 = merge #720.**

3. **Freshness badges — per-surface classification**
   LIVE/DELAYED/CACHED states are derived per surface from the field each
   surface happens to hold (e.g. `BreadthDonut`'s `status === "LIVE"`,
   the workspace's 7-state badge, the screener's own gate). One
   observation can be "LIVE" in the header and "DELAYED" two cards down
   because two surfaces classify the same timestamp differently.

4. **Live captures (static HTML, 2026-12-31T20:38Z)** —
   `lupin-page-capture.html` (106,377 B) renders sizeably smaller than
   `reliance-page-capture.html` (221,329 B): LUPIN's render carries the
   "no live price observation on record — price not observed" fallback
   strings, i.e. a partial-observation page where header-parity is
   hardest to see and easiest to break. Kept raw for the implementation
   lane's before/after diff.

## The contract this proposes (extension of the locked v8.8.4 line)

> **Every rendered price, change, 52-week figure, fundamental and
> freshness state for an instrument on a page derives from that page's
> canonical instrument snapshot — server-rendered — or from a read the
> client makes THROUGH the same snapshot's cache entry (write-through,
> #641's lane), never from a second fetch path with its own observation
> clock.**

## Implementation lanes (small, serializable, each fail-first)

- **L1 — story parity**: merge #720 (in flight; unifies StorybookShell
  price/change/freshness/52W onto the page bundle).
- **L2 — overlay parity**: `feedStatus.ts` reads the fundamentals slice
  of the page's bundle (passed as props) or the shared quote cache the
  bundle was built from — the direct `/api/fundamentals` client fetch
  retires. RED pin: no `fetch('/api/fundamentals` in detail surfaces.
- **L3 — one freshness classifier**: a single module (e.g.
  `lib/instrument/freshness.ts`) classifies an observation's state from
  the bundle's timestamps; every badge (workspace 7-state, donut,
  screener) consumes it. RED pin: no surface-local `=== "LIVE"`-class
  heuristics on freshness.
- **L4 — screener/detail as-of contract**: the screener row and the
  detail fundamentals render the SAME source table's observation with an
  as-of stamp; a stale-vs-fresh pair is disclosed, never silently
  different.
- **L5 — the acceptance gate**: a smoke spec renders one detail page,
  scrapes every price/change/52W/fundamental render + badge state, and
  asserts set-size == 1 per field. This is the mechanical enforcement of
  the audit's manual check (the pattern of `test/pulse.breadthLabel.test.ts`
  applied at page scale).

## Why lanes, not one PR

C13 disjoint file scopes: L2 touches detail components, L3 touches every
badge consumer, L4 touches the slim wire. Serializing keeps each PR
fail-first-reviewable and lets C8 windows space them.

## Owner decisions requested

1. Approve the contract line above (or amend).
2. Priority among L2–L4 (proposal default: L3 first — the badge is the
   most visible lie; then L2; L4 last as it changes screener wire shape).
3. Whether L5's smoke spec should be blocking (proposal: yes — round-2
   precedent made smoke blocking for exactly this class).
