# P0-PARITY — cross-page data parity & layout fixes (Storybook v4 upgrade, phase P0)

Session `[zai-coder-1]`, token `P0-PARITY`, branch `feat/p0-parity-dock`, base `origin/main` **818502d80712ea570198ef4e0d09ccf265cdcd37**
(= the live ECS SHA at audit time: `/api/version` → `{"sha":"818502d8…","host":"aws-ecs"}`). Founder brief: v4 P0 (29 Dec 2026).

## 1. Premise audit on the deployed site (rule 28: reproduce before fixing)

Probes: `curl` of the SSR HTML + headless Chromium (Playwright, 1440×900, disclaimer acknowledged) at 2026-12-29 15:43–16:30 UTC, SHA 818502d8.

| Brief claim | Reproduced? | Evidence | Action |
|---|---|---|---|
| `/` news cards `— UNAVAILABLE` while `/news` serves articles | **NO** | `/` SSR + hydrated: 3 live news columns (Market/Finance/Sports); `/api/news` → `count = 305`; `/news` hydrated `All (333)`. `app/page.tsx` loads `loadHomeNewsBento` ("the same ONE source the /api/news route serves"), already pinned by `test/homeNewsBento.e328.test.ts:69`. | regression guard only |
| Market Mood conflict `/` vs `/pulse` | **YES** | `/` hydrated `28 / 100 · Bearish` (from `equityBreadth {14,36}`); `/pulse` `BEARISH Score: 27/100` (from `breadth.advanceDeclineRatio 0.1` + a NIFTY leg: 50+(0.1−1)·25 ≈ 27). Two formulas, two inputs. | one shared selector |
| `/commodities` KPIs + grid `— UNAVAILABLE` while the ticker has GOLD/SILVER/WTI | **YES** | SSR (+2 s): all 4 KPI tiles `UNAVAILABLE —`, every card `—`; +25 s after hydration: `LIVE $3,574.00`. Cause: the route is **static** (build table `○ /commodities`), so `app/commodities/layout.tsx` → `initialPriceSnapshot` was baked `{}` at build (`isBuildPhase` guard) and never regenerated — the same store/keys `/` reads. | ISR 60 s + warmer + CI gate |
| Screener `0 of 898` | **NO** | `/stocks`: `353 of 898 rows are screenable — the other 545 carry seed data or no live observation` + the mandated illustrative-seed banner; rows carry P/E, P/B, ROE. Real defect found: console `Failed to load resource: 401` from `GET /api/screens` (anonymous session probe). | fix the 401 |
| null `.trim()` crash on `/commodities` | **NO** | `grep -n "\.trim(" app/commodities components/commodities` → no matches. | regression pin only |
| Duplicate `CURRENT MACRO REGIME` on `/pulse` | **YES** | SSR text shows the block twice (banner above the lens bar, card below it). | remove duplicate; keep its content |
| Disclaimer wrap beside the Economy Plus heading | **YES** | Screenshot `p0-before/pulse-desktop.png`: "as-of shown per row" orphaned at far left. | own block |
| Ticker strip / news pills right-edge clipping | **YES** | `p0-before/today-desktop.png`: "BANK NIFTY 62,849.75" cut at the right edge. | scroll-fade mask + arrows |
| All Markets unequal card heights; `/lab` orphan KPI card | **YES** (lab by CSS arithmetic: 6 cards `auto-fit minmax(180px,1fr)` → 5+1 at 964–1159 px; the live lab needs holdings to show the grid) | fixed 3-column grid; `height: 100%` |

Console at baseline for the P0 gate routes `/`, `/news`, `/pulse`, `/commodities`: `console=0 pageerr=0` each (the only non-2xx responses are Next.js `?_rsc=` prefetch aborts, `net::ERR_ABORTED`).

## 2. Fail-first (C5) — `npx vitest run test/p0Parity.crossPage.test.ts` on unmodified main @ 818502d8

```
     × the live payload yields ONE score and ONE label for both surfaces (28 / 100 · Bearish) 5ms
     × a sector-index ratio or an index move ALONE never yields a score (the old formula scored 27 from them) 1ms
     × null, malformed, and zero-total constituent A/D stay unavailable — never a default score 0ms
     × the home label and the pulse label come from the same band table at every score 0ms
     × both surfaces read the shared selector; neither page carries its own scoring legs 7ms
     × the commodities layout exports the literal revalidate = 60 (ISR, the same cadence as /) 1ms
     × the ISR manifest CI gate covers /commodities (the gate bites on a static bake) 4ms
     × the warmer keeps /commodities regenerated alongside / 1ms
     × /pulse renders CURRENT MACRO REGIME once; the banner keeps the description + historical analog 2ms
     × the Economy Plus disclaimer wraps as its own block under the heading 1ms
     × the ticker track and both /news pill rows carry the scroll-fade mask and arrow controls 2ms
     × Today's All Markets cards stretch to equal height 1ms
     × the anonymous screener never requests /api/screens (no 401 console error) 2ms
     × the /lab KPI grid is balanced (no orphan card on row 3) 3ms
⎯⎯⎯⎯⎯⎯ Failed Tests 14 ⎯⎯⎯⎯⎯⎯⎯
      Tests  14 failed | 1 passed (15)
```

The single pass is the `.trim()` regression guard — expected, since that crash does not reproduce.

## 3. After the fix — `npx vitest run test/p0Parity.crossPage.test.ts test/auditP0.honesty.test.ts test/v3LiveSix.ea06.test.ts`
```
 Test Files  3 passed (3)
      Tests  36 passed (36)
```

Existing pins re-based on the new contract (not weakened — each still asserts the honesty property):
- `test/auditP0.honesty.test.ts`: "pulse mood needs current inputs" now pins that a sector-index ratio + index move alone yield NO score (the retired formula scored 75/60 from them) and that constituent A/D does.
- `test/v3LiveSix.ea06.test.ts`: the home card reads `equityBreadth` through the shared selector; the ticker-track layout contract moved from utility classes to the `.shell-ticker-track` / `.scroll-fade-track` rules.
- `test/isr60.quoteWarm.test.ts`: the warmer pin now asserts `/commodities` is revalidated + self-pinged (`revalidated = quick + 2`).

## 4. Full unit battery — `npx vitest run`

```
 Test Files  366 passed (366)
      Tests  3704 passed (3704)
VITEST_EXIT=0
```

## 5. Tier-1 fast gate
```
### npx tsc --noEmit
TSC_EXIT=0
### npx eslint . (json summary)
ESLINT errors=0 warnings=228
### npm run lint:ratchet
Baseline: 236
Count (228) is below the baseline (236).
RATCHET_EXIT=0
```
No new lint warning in any touched file (baseline on main before the change: 229 warnings).

## 6. Production build + ISR manifest gate (bite proof) + audits

Env as CI: `NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co`, `EVIDENCE_FIXTURES_ENABLED=1`, `RANKINGS_ENABLED=true`.
```
├ ƒ /api/stock/[symbol]
├ ○ /commodities                             1m      1y
├   /stock/[symbol]
BUILD_EXIT=0
ISR manifest gate: PASS — / initialRevalidateSeconds=60s, /commodities initialRevalidateSeconds=60s, /stock/[symbol] template present, 898 baked stock routes (cap 60s)
ISR_EXIT=0
ISR manifest gate: FAIL — /commodities is absent from the prerender manifest (route is dynamic?)
ISR_BITE_EXIT=0
ISR manifest gate: PASS — / initialRevalidateSeconds=60s, /commodities initialRevalidateSeconds=60s, /stock/[symbol] template present, 898 baked stock routes (cap 60s)
ISR_RESTORED_EXIT=0
/                       155.8 kB    200 kB   159.1 kB   OK  (10 scripts)
/stocks                 159.2 kB    200 kB   162.9 kB   OK  (10 scripts)
/stock/[symbol]         170.5 kB    200 kB   171.2 kB   OK  (12 scripts)
Ratchet: fails on increase beyond +2 kB, and the 200 kB hard budget stays fatal alongside it (C3, founder Round 16).
BUDGET_EXIT=0
FREE_EXIT=0
AILOOP_EXIT=0
ROUTE_EXIT=0
PROVENANCE: no drift
I18N_EXIT=0
ENC_EXIT=0
STOCKS_EXIT=0
PARITY_EXIT=0
```
Bite proof (rule 24): with `/commodities` deleted from the built `.next/prerender-manifest.json` the gate printed `FAIL — /commodities is absent from the prerender manifest`; restored → PASS.

## 7. Playwright smoke (blocking) — `npx playwright test` against the production build
```
  92 passed (1.6m)
SMOKE_EXIT=0
```

## 8. Production verification (C6: merged + deployed + live)

Appended to the PR thread after the ECS deploy: `/api/version` SHA, positive-control probes of the NEW content on `/`, `/pulse`, `/commodities`, `/news`, `/stocks`, and console counts per route.
