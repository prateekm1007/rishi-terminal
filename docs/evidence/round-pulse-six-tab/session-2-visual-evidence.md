# Round pulse-six-tab — session 2: per-figure provenance + visual evidence (C15 handoff continuation)

Session tag: `[coder]` · Base: PR #754 branch `fix/pulse-six-tab` · Builds on the
first session's locked six-tab shell (this file supplements, never rewrites,
`red.txt` / `red-green.txt`).

## What this session added (each item fail-first RED at its parent, GREEN at its own commit)

1. **Per-symbol IST tape stamps** (`92d4e2c6`): each Overview tape card carries ITS
   OWN observation time — the entry's server-disclosed `lastUpdated` via
   `formatIstStamp` (the ONE IST formatter) — or — when the feed disclosed none.
   Never the fetch time, never a shared snapshot stamp (C35).
2. **Forex per-row LIVE/CACHED** (`92d4e2c6`): the desk renders the batch wire's
   per-row state verbatim (`LIVE | CACHED` — the two states
   `app/api/prices/batch/route.ts` emits), `UNAVAILABLE` without an observation.
3. **IST dateline** (`92d4e2c6`): `/pulse` dateline + masthead stamp ride IST
   (arithmetic, SSR/hydration-stable); no UTC-rendered snapshot stamp.
4. **8 stale legacy-surface pins repaired** (`ce183181`): CI's test step ran for
   the first time (earlier runs aborted at the C8 gate before tests) and exposed
   8 failures in 4 files outside the original 87/87 neighborhood — v88 strip
   control (11→6), v81.phase4 Markets strip (locked six), P1-7 withheld-regime
   (moved to the locked Macro tab; legacy gate asserted ABSENT), p0Parity regime
   once + Economy Plus disclaimer superseded (+ dead `.page-title-note` CSS
   deleted), w2b deals honesty (repointed to `PulseDeals.tsx`),
   wp1 routeMetadata (vi.mock next/font — module-scope font loaders have no
   compiler under vitest).
5. **Breadth bar derives its split from the face** (`9cdd587e`): the mockup's
   fixed 72%/28% exemplar paint rendered a made-up proportion when the breadth
   face was unavailable; the segment width is now computed from the #742 face
   and the empty state renders an honest unavailable track.
6. **The tape reads the wire's disclosed percent** (`e9cabf4c`): B-41/C36-class
   aliasing — `getPct` never consulted `changePercent24h` and re-divided
   `change` (a percent on this wire) by price, collapsing NIFTY 50 +0.92% to
   0.00% and GOLD +1.56% to +0.04% on the tape while the shell ticker showed
   the true figures from the SAME snapshot. Empty sector faces render — on the
   aside and figure title (never observed-looking zeros).
7. **Empty faces render — on Sectors and Deals; World Bank annuals display-rounded**
   (`0adb3b8d`): Sectors' headline/deck/KPIs and Deals' count/value KPIs no
   longer assert observed zeros when no rows/payload exist; the World Bank
   cells round for display (payload keeps the exact figure).
8. **The crypto desk carries the full 6-KPI strip + category pills**
   (`33eb35f1`): Fear & Greed is LIVE from alternative.me via
   /api/crypto/analytics (value · classification · yesterday, source
   attributed); Coverage counts observed quotes on this snapshot (— before
   prices resolve, never 0/12); Avg RSI is an explicit — withholding cell
   (no licensed history source — the crypto history rights gate); the
   category pills derive from CRYPTO_ASSETS' own sector vocabulary and
   filter the desk table. Screenshots in this directory are refreshed to
   the final head.

## Verbatim local battery at HEAD `0adb3b8d` (TRUE exit codes, not pipe artifacts)

```
npx vitest run            -> exit 0; Test Files 426 passed (426); Tests 4641 passed (4641)
npx tsc --noEmit          -> exit 0
npx eslint .              -> exit 0 (0 errors; 213 warnings <= ratchet 217)
npm run validate:encoding -> exit 0 (no mojibake detected)
npm run build             -> exit 0
```

Fail-first ledger (RED → GREEN, `test/pulseSixTab.test.ts` grew 16 → 24 pins;
the three repair commits each watched their pins fail before the fix).

## Visual evidence (`screenshots/`, 32 files)

Local `next start` of the production build; data = the repo's real quote cache
(NIFTY 50 25,309.90 ▲0.92% LIVE yahoo Thu 31 Dec, 15:41 IST; GOLD ▲1.56%;
BTC honestly UNAVAILABLE). Surfaces the Supabase-backed breadth/blocks feeds
render their honest unavailable states — which is exactly what the
unavailable-state fixes above pin. Naming: `<tab>-<mode>-<width>.png`
(`macro-fx-slider-5pct-light-1440px.png` has the USD/INR shock slider moved to
+5.0% — IT +9.00% TAILWIND … Auto −4.00% HEADWIND).

- Light + dark × 1440px + 390px × {overview, global-world, global-crypto,
  global-forex, sectors, macro, deals, evidence} = 32 shots.
- The first-visit disclaimer modal is dismissed before capture.

## Known local-environment states visible in the shots (not defects)

- `/api/pulse/breadth` and `/api/pulse/blocks` need the Supabase env (present in
  CI/production) — locally they fail closed, so breadth/mood/sector rows and
  deals render the honest unavailable faces.
- The `Sectors: no sector observations` line sits flush against its jump link —
  inline spacing only; the link carries its own margin.
