# Market Pulse: the legacy header board and the duplicate CURRENCY IMPACT tile are removed; every tab owns one `<h1>` (2027-01-01)

Token: `pulse-remove-legacy-board`. Branch `fix/pulse-remove-legacy-board`. Base: `main` at `63c2cf46`.

## What changed

`app/pulse/page.tsx` (759 → 433 lines)

- Removed the page-level header board that sat above every tab: the globe-emoji `<h1>` and its
  "Macro Intelligence · Philosopher Council · Regime Analysis" subtitle, the `.page-title-note`
  disclaimer line (the shell's `LegalDisclaimer` already carries that block on every page), the
  boxed MARKET MOOD `<Tile>`, the lightning-bolt mood banner, the boxed CURRENT MACRO REGIME /
  CONSENSUS SCORE `<Tile>` and the persistent `<EconomistLens>` strip with its anchor row.
- Removed the duplicate CURRENCY IMPACT `<Tile>` under Macro & Brief, and with it the page's
  only consumer of `/api/pulse/currency` (state, fetch, "Fetching…" transient) and of
  `/api/news` + `/api/history/breadth` (the council "live context") — three fewer requests per
  visit. The honest FX-unavailable state now rides Macro & Brief's shock panel and the Global
  tab's Forex sub-view.
- Removed the code only those boxes used: `dynamicStances`, `consensus`, `regimeRead`,
  `lensAnchor`, `liveContext`, `hist30d`, `currencies`, `fxStarted`, `clamp`, `priceStr`, the
  per-locale data map (it carried the same EN data for every locale) and the bento imports.
- Added the locked design's flat masthead: `.pb-wordmark` ("Rishi **Market Pulse**", Newsreader,
  no emoji, not a heading) and ONE freshness badge derived from the breadth payload
  (`LIVE` / `CACHED` / `UNAVAILABLE`; no payload → no freshness claim).

The six tabs

- `OverviewTab`, `MacroBriefTab`, `DealsTab`, `EvidenceTab`: `<h2 class="pb-headline">` → `<h1 class="pb-headline">`.
- `GlobalTab`, `SectorsTab`: a derived `<h1 class="pb-headline">` + `<p class="pb-deck">` from
  `lib/pulse/tabStories.ts` (`globalStory`, `sectorsStory`) — computed from observed day changes
  only; an unobserved roster withholds its clause; every count states its universe.
- `OverviewTab`: the lens chooser now lives inside the collapsed lenses drawer beside the reads
  it reframes (the tab owns the persisted choice, `economyPlus.activeLens`).
- `RRGChart`: the rotation map's bento `<Tile>` + `<h2>` became the locked design's flat figure
  (title with the SIMULATED tag, figcaption; the caption stamp is IST).

## Red → green

`red.txt` — the new suite against the unchanged tree: `Tests 15 failed | 8 passed (23)` (the
eight passes are the pure story-logic tests of the new module, which the stash leaves in place).
`green.txt` — after the change: `Tests 23 passed (23)`.

Re-pointed pins (each now asserts the successor surface): `test/p0Parity.crossPage.test.ts`
(no regime banner; the disclaimer is the shell's block), `test/pulse.adviceVocabulary.test.ts`
(the council line is retired — no readout renders), `test/audit20261228.remaining.test.ts`
(no consensus surface left to withhold), `test/pulseShell6Tab.breadthBasis.test.ts` (the single
masthead badge), `test/smoke/ssr-content.spec.ts` and `test/smoke/hydration-pins.spec.ts`
(the HYD-PINS first-byte and failure-injection legs on the FX shock panel),
`test/smoke/v81-pulse.spec.ts` (one `<h1>` per tab; no regime banner; the lens chooser inside
the drawer).
