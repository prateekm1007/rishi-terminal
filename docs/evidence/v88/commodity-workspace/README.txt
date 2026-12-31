# v8.8.4 — Commodity instrument research workspace (v88) · evidence

Branch `feat/v88-commodity-workspace` (base `origin/main` 31bd69ba). Worktree-only;
no push, no PR. English only. Everything below is raw output captured on
2026-12-31 (UTC) from the production build (`next build` → `next start -p 3223`,
Yahoo reachable from this host; no local DB → `/api/prices/batch` served the
Yahoo quote path, never a DB row).

## What was built

- `lib/commodityDetail/{constants,instruments,freshness,types,bundle,clientBundle,workspaceStore}.ts`
  — the class contract (intervals `1D 1W 1M 3M 6M 1Y 2Y 5Y MAX`; modes Spot /
  Front month / Futures curve), ONE symbol-scoped bundle per
  `GET /api/commodity-detail/<SYMBOL>?tf=`, unit coherence through the ONE
  `normalizeFutureUnits` conversion (cents → USD, ×0.01, disclosed in the evidence
  record), CME Globex freshness (DELAYED / STALE / UNAVAILABLE — never LIVE),
  fail-closed 503 with `Cache-Control: no-store`, server-side symbol isolation.
- `app/api/commodity-detail/[symbol]/route.ts` — thin handler: rate limit, zod
  timeframe, registry gate, `s-maxage=60, stale-while-revalidate=300` on 200.
- `components/commodityWorkspace/*` + the reworked `CommodityDetailClient.tsx` —
  identity header, 5 scroll-aware anchors, chart panel (9 intervals / 3 modes),
  rail, 19 metric cards each with "Inspect evidence" → shared 7-dimension drawer,
  the legacy wisdom / knowledge / research modules kept as the Research anchor.
- `test/v88CommodityDetail.test.ts` (27), `test/v88CommodityWorkspace.test.ts` (21),
  `test/smoke/v88-commodity-workspace.spec.ts` (9), `commodityWorkspace` namespace
  in all eight `messages/*.json` (identical key sets).

## Fail-first (raw)

- `fail-first-red.txt` — the bundle tests against a builder whose cents→USD
  conversion and Globex freshness were disabled (factor 1, registry freshness
  bypassed): `Tests 8 failed | 19 passed (27) EXIT=1` — e.g. `expected 503 to be
  200` (the trust-boundary guard for a cents contradiction), `expected { kind:
  'DIRECT' … } to deeply equal { kind: 'DERIVED' … }`.
- `fail-first-green.txt` — restored: `Test Files 3 passed (3) Tests 54 passed (54)`.
- `provenance-red.txt` — the import-walk audit (`test/provenance.test.ts`) went RED
  on the first full run: `seed pages without <SeedDataBanner> in their import
  tree: ["/commodities/* (app/commodities/[symbol]/page.tsx)"]` — the audit
  regex followed the client's TYPE-ONLY import edge into the server-only stock
  bundle (and a comment quoting `import type`). `provenance-green.txt` — after the
  audit was taught to follow runtime edges only: `Tests 6 passed (6)`; the only
  route whose classification changed is `/commodities/*` (back to `sourced`, as on
  main) — `docs/PROVENANCE.md` is byte-identical to main.

## Gates (raw)

- `vitest-full.txt` — `Test Files 400 passed (400) Tests 4334 passed (4334) EXIT=0`
- `gates.txt` — `npx tsc --noEmit` EXIT=0; `npx eslint <changed files>` 0 errors
  (2 warnings, both pre-existing on main: `liveCommodity`, `writeDoc`);
  `lint:ratchet` 0 errors, 217 warnings, baseline lowered 236 → 217 and locked;
  `validate:encoding` passed; `routeAudit` PASS (90 routes, 128 hrefs);
  `provenanceAudit` 38 pages (seed 6 · sourced 14 · none 18), doc unchanged;
  `verify:isr` PASS; `bundle:budget` OK for the three baselined routes.
- `build.txt` — `✓ Compiled successfully`; `/commodities/[symbol]` is ISR-static,
  `/api/commodity-detail/[symbol]` dynamic.
- `playwright-full.txt` — the whole Playwright suite against the CI-equivalent
  production build (`EVIDENCE_FIXTURES_ENABLED=1 RANKINGS_ENABLED=true` at build
  and runtime): `129 passed (2.4m) EXIT=0` (new spec 9/9 included).
- First-load JS, measured by the budget script's own B4 method (the route has no
  baseline; the 200 kB hard budget applies):
  `/commodities/GOLD 172.8 kB (12 scripts)` · `/commodities/CORN 172.8 kB`
  (`/stock/[symbol]` for reference: 171.8 kB).
- `npm run check:branch` — run after the commits (see the final report).
- Tracked `.env` files: `.env.example` only (pre-existing on main).

## Real-data verdict (production build, 2026-12-31 ~02:15Z)

| Section | GOLD (`GC=F`) | CORN (`ZC=F`, cents-quoted) | GOLDMCX (derived) |
|---|---|---|---|
| quote | Yahoo observation, DELAYED, 3533.60 $/oz (last daily close; abs −30.60 / pct −0.86% separate) | Yahoo observation converted cents → USD ×0.01: 4.44 $/bu | DERIVED (future × USD/INR): 106060.77 /10g, no native change |
| price_series | 1M: 21 daily bars visible (107 warm-up); 2Y: 104 weekly bars from the 3Y fetch; MAX: 269 monthly | same, every OHLC field converted | UNAVAILABLE — "no history instrument for MCX-derived rows" |
| technicals | DELAYED — SMA20 3689.77, RSI14 35.83, MACD hist −6.13 | DELAYED — SMA20 4.41, RSI14 50.58 | UNAVAILABLE |
| volume / range_52w | 103,476 / avg 122,951; 52w 3425.20–5586.20, position 5.0% | 155,890 / 93,344; 3.985–5.445 $/bu | UNAVAILABLE |
| spot · futures_curve · expiry · roll · inventory | UNAVAILABLE — "no dated contract-level observations…" (class rule) | same | same |
| contract_label | UNAVAILABLE (label null) — the shared transport does not expose Yahoo's `shortName` | same | UNAVAILABLE |
| 1D interval | 503 "no usable OHLCV bars" — Yahoo served zero 5m bars for `GC=F` (validRanges start at 1mo); 1W (15m) works | — | — |
| ZINC, COTTON | 503 "yahoo chart payload malformed" — shared zod schema rejects `regularMarketTime: null` | | |

Hero vs workspace numbers on the same page are two labelled observations (the
batch quote snapshot, "Delayed · Yahoo Finance", and the chart's "last daily
close · delayed snapshot") — never blended.

## Screenshots (agent-browser, production build, disclaimer dismissed)

- `gold-1440-hero.png` · `gold-1440-chart.png` · `gold-1440-futures-curve-unavailable.png`
  · `gold-1440-metrics.png` · `gold-1440-evidence-drawer.png`
- `gold-390-hero.png` · `gold-390-chart.png` · `gold-390-metrics.png`
- `corn-1440-chart.png` · `corn-1440-rail.png` (cents → USD ×0.01 disclosed)
  · `corn-390-chart.png` · `corn-390-hero.png`

No horizontal overflow at 390 / 768 / 1440 (`document.scrollWidth - clientWidth = 0`);
zero page errors on every visit (asserted in the smoke spec).

## Observations outside this slice (not changed)

- The shared `LwcDetailChart` draws the volume overlay scale's axis labels on
  top of the price axis labels (visible on `/stock/[symbol]` too), and picks one
  decimal for sub-10 prices (CORN axis reads 4.5 / 4.4 / 4.3 while quote, HUD and
  table carry two). `components/stockDetail/*` is wrapper-level only in this
  slice, so it is reported, not fixed.
- Yahoo `regularMarketTime: null` (ZINC, COTTON) is rejected by the shared zod
  schema in `lib/stockDetail/ohlcv.ts` (forbidden here) — those rows fail closed
  as "payload malformed" rather than serving a quote without an observation time.

## Review follow-ups (owner-delegate, after the build agent's handoff)

Raw: `one-day-{red,green}.txt`, `declared-reason-ui-red-green.txt`,
`first-load-final.txt`, `playwright-full-final.txt`, `vitest-full-final.txt`, `gates-final.txt`,
`screenshots-final.txt`, `api-local-probe.txt`.

- 1D is a DECLARED provider limitation, not an upstream failure. Measured against Yahoo's chart
  API on GC=F, CL=F, ZC=F, HG=F, SI=F, NG=F: `meta.validRanges` starts at `1mo`; 1-day/5-minute and
  5-day/15-minute answer zero bars; 7-day/15-minute answers ~580. Before: the whole workspace
  failed closed (503 "no usable OHLCV bars") on 1D. Now: no chart request is made; price_series,
  technicals and volume are an explicit UNAVAILABLE with the reason; quote and 52-week range
  still ship (200). RED with a provider-faithful fixture: `expected 503 to be 200`; GREEN 30/30.
- Identity header follows the live equity exemplar (/stock/[symbol]: the page's ONE h1 is the
  instrument). The first cut repeated the breadcrumb (eyebrow h1 above a full-width back box).
- The chart panel states a declared reason (`price_series.unavailable_reason`) instead of the
  generic empty-window line, and its close readout carries its own instant — the hero shows the
  latest delayed tick, the chart a DATED daily close; they can point in opposite directions and
  must not read as one competing live price. RED with the view change stashed (2 failed), GREEN.
- Final tree: vitest 402 files / 4,354 tests; Playwright 129 passed; tsc/eslint 0 errors;
  ratchet holds (217); routeAudit PASS; ISR PASS; PROVENANCE.md byte-identical to main;
  first-load /commodities/GOLD|CORN|GOLDMCX 172.8 kB (12 scripts) vs /stock/RELIANCE 171.8 kB,
  under the 200 kB hard budget. Screenshots retaken with the disclaimer dismissed.
- Today Ask-bar smoke spec (hydration race from #680; CI run 52876402730): proven under a harness
  holding ONLY the Ask bar's client chunk for 8 s — spec on main FAILS with the CI signature,
  fixed spec passes, plain run passes. Carried in its own PR (B-25 branch-token rule), which
  holds the raw battery output (`today-ask-hydration-battery.txt`).
- Not in this slice (reported): shared LwcDetailChart axis labels overlap and 1-decimal axis for
  sub-10 prices (same on /stock/[symbol]); ZINC/COTTON fail closed when Yahoo returns
  `regularMarketTime: null` (shared zod schema); `contract_label` null — the shared transport does
  not expose Yahoo `shortName`.
