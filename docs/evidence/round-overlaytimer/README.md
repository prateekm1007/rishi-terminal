# round-overlaytimer — the fundamentals overlay fills from server boot

Token `overlaytimer` · 2026-12-31 · builder `[coder-1]` · auditor's v8.8.4
baseline item 3 ("live fundamentals → stock page wiring: why does `/stock/`
render `data quality: seed` when per-symbol fundamentals return Screener
values?").

## Symptom

Every `/stock/[symbol]` page rendered `data quality: seed` — no verdict
anywhere — although the per-symbol fundamentals endpoint returned Screener
values. The only things that filled the overlay were the cron-authed
`/api/ingest/fundamentals` route and the warm tick, and the warm tick
(`warm-aws-probe`) last ran on 2026-12-29.

## Root cause — reproduced on a local production build of `5794bfb2`

1. **The refresh clock was created inside a page render.** The overlay timer
   was started from `getFundamentalsOverlay()`, which `/stock/[symbol]` and
   `/stocks` call while rendering. `/stock/[symbol]` is ISR, so that render is
   a static-generation work unit, and a timer created inside it inherits that
   context: every tick then ran with Next.js's render-time `fetch`, which
   refuses `cache: "no-store"` fetches —
   `[Screener] fetch error for HDFCBANK: Dynamic server usage: Route /stock/[symbol] couldn't be rendered statically because it used … fetch`.
   The scrapers catch the error and return null, so the overlay never filled
   by itself. [`before-main.txt`](before-main.txt): with no request nothing
   runs; after three page renders the clock ticks and **every** scrape fails
   (72 `Dynamic server usage` errors — 2 ticks × 12 symbols × 3 providers);
   the status read then shows `size: 0`.
2. **A module-level "started" flag is one per bundle** (found while fixing 1).
   Next.js instantiates a server module once per bundle. With the clock
   started at boot, the first page render in the pages bundle still started a
   second, render-bound timer. Reproduced on the same build: a whole batch of
   12 symbols (RELIANCE, ITC, HINDUNILVR, …) failed per such tick and the
   cursor moved past them, so those pages stayed seed although the clock was
   running.

## Change

- `instrumentation.ts` (new): `register()` starts the overlay clock at server
  boot, under the `nodejs` runtime guard — in no request or render context.
- `lib/screener/liveOverlay.ts`: `startFundamentalsOverlayTimer()`; the
  started flag lives on the shared `globalThis` state, with the overlay
  itself (P1-1); `getFundamentalsOverlay()` starts nothing.
- Unchanged on purpose: the batch size (12), the 60 s politeness gap, the 6 h
  TTL, the cron-authed ingest route, the verdict gate.

## Proof

### Unit — `test/overlayTimerBoot.test.ts` (fail-first)

- RED against `5794bfb2`'s module and no hook: **4 failed** —
  [`unit-red.txt`](unit-red.txt), including `expected 1 to be +0` (the
  page-path getter created a timer).
- GREEN with the fix: **6 passed** (the 4 new cases and the existing
  cross-bundle suite) — [`unit-green.txt`](unit-green.txt). `tsc` 0 errors,
  `eslint` clean on the changed files.

### Production build — boot experiment (`scripts/probe-overlay-boot.sh`)

Protocol: boot → 130 s with **no** request → three page renders → 130 s →
one cron-authed status read. That read refreshes a batch itself when nothing
else did, so the figure for what the server filled on its own is
`filled_before_the_read = size − refreshed`.

| | main `5794bfb2` — [`before-main.txt`](before-main.txt) | fix — [`after-fix.txt`](after-fix.txt) |
|---|---|---|
| `Dynamic server usage` errors after the renders | 72 | **0** |
| Overlay entries filled before the status read | 0 | **21** (two batches in the 4.5-minute run) |
| Scraper log lines | 72, all failures | 6, none a failure |

### Page check — [`page-check.txt`](page-check.txt)

On the fix build, in a fresh process, with RELIANCE and TCS refreshed through
the cron-authed ingest route: the first request to each page is `STALE`
(ISR regeneration starts), the second is `HIT` and the served HTML reads
`Source ID: delayed`; `/api/rishis/RELIANCE` → `delayed 59`,
`/api/rishis/TCS` → `delayed 70`.

### Bundle budget on the fix build

`/stock/[symbol]` first-load JS 172.3 kB against the 171.2 kB ratchet —
within the +2 kB allowance (server-only change; no client module touched).

### What still reads `seed` — the founder's rule, not a wiring defect

[`gate-diagnostic.txt`](gate-diagnostic.txt) resolves one symbol exactly as
`lib/screener/overlayVerdict` does, outside any Next.js context. The verdict
gate is all-or-nothing (`lib/dataQuality.ts`: every one of the ten quality
fields must be live-sourced, otherwise the record is `seed`). Banks carry no
live OPM, D/E or promoter holding in the scrape, so HDFCBANK resolves
`pe live · roe live · roce live · opm seed · de seed (null) · promo seed` and
the record is `seed`; RELIANCE and TCS resolve all ten and are `delayed`.
This PR does not change that rule. It is flagged to the owner: whether a
record with live P/E, ROE and ROCE should stay verdict-less because the
vendor publishes no operating margin for banks is a product decision.

## Limits

- Local `next start` build of the repository, not the ECS deployment. The
  first production confirmation is after deploy: `/stock/RELIANCE` serving
  `delayed` with no cron call.
- Coverage is gradual: 12 symbols per batch and at least 60 s between
  batches (the gap starts when a batch ends, so in practice about one batch
  every two minutes). A page rendered before its symbol is covered stays
  `seed` until its next regeneration (ISR, 60 s).
- A failed scrape advances the cursor past that symbol; it is retried on the
  next lap (existing behaviour, unchanged).
- The `before` capture contains a Python traceback from the probe script's
  first version (a quoting error in its summary line, fixed before the
  `after` run). The JSON status line above it is complete and is the figure
  quoted.

## Rollback

Revert the merge commit. The overlay then fills only through the cron-authed
ingest route and the warm tick again.
