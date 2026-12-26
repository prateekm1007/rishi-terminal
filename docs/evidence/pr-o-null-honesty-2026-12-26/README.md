# PR-O — portfolio & watchlist null-price honesty

Consultant finding (2026-12-26): adding `10 TCS` at `₹2,000` with no live quote
displayed **`₹2,000` current price, `₹20,000` market value and `0.00%` return**.

## Root cause

Three tabs each hand-rolled the same fallback, so the defect had three homes:

| surface | base expression |
|---|---|
| `components/lab/HoldingsTab.tsx` | `quotePrice > 0 ? quotePrice : h.avgPrice` |
| `components/lab/IntelligenceTab.tsx` | `prices[sym]?.price ?? h.avgPrice` |
| `components/lab/OverviewTab.tsx` (×2 current-value, ×1 history series) | `prices[sym]?.price ?? h.avgPrice`, `p2 ?? h.avgPrice` |
| `components/lab/helpers.ts` | `Number.isFinite(n) ? n : 0` in `formatCurrency` / `fmtPct` / `plColor` |

A cost basis substituted for a price makes the return **identically zero by
construction** — the screen could never show anything but `0.00%`, which reads as
"the market says I'm flat" rather than "I have no observation".

## Fix

- **`lib/portfolio/valuation.ts`** (new, one owner for the question):
  `valuePosition()` → `costBasis` always known; `currentPrice`, `marketValue`,
  `unrealizedPnL`, `returnPct` are `null` unless a genuine quote exists (finite and
  `> 0`). `summarizePositions()` → a partial total is not a total: the portfolio
  market value is `null` unless **every** position is priced, with `partial`,
  `pricedCount`, `unpricedCount`, `unpricedSymbols` exposed so the UI can say
  "2 of 3 priced". `formatChangePct()` → `—` for a missing change.
- **Holdings / Intelligence / Overview** route through the helper. Unpriced rows
  render `Unavailable` / `—`; summary tiles render `Unavailable` instead of the
  cost basis; the risk gauges render `Unavailable` rather than a needle at 0;
  XIRR/TWRR/risk-score are `null` when nothing is priced.
- **Historical series** (`valueAt` / benchmark) now **skips** a date with no close
  instead of plotting the user's own buy price as if it were the market.
- **`formatCurrency` / `fmtPct` / `plColor`** return `—` and muted colour for
  `null`; every genuine number renders exactly as before.
- **Watchlist / Compare**: `changePercent24h ?? 0` → `?? null`, rendered through
  `formatChangePct` (`—`), sort places unpriced rows last.
- **"Add Position"** verified: it is a local form toggle (`setShowAdd`), not a site
  search redirect — no change needed, recorded here so it is not re-reported.

## Proof

| artifact | what it is | result |
|---|---|---|
| `fail-first.txt` | five lab components + `helpers.ts` at HEAD, `valuation.ts` absent | **exit 1 — 6 of 7 guard tests fail**, valuation spec fails at import |
| `post-fix.txt` | same command on this tree | **exit 0 — 18 passed (18)** |

`test/portfolioNullHonesty.test.ts` (11 tests) pins the base expressions verbatim
(`baseCurrentPrice`, `(v ?? 0).toFixed(2)`) and proves the shipped rule refuses
them, plus positive controls: a **measured** zero return stays `0`, and a real
quote still produces `₹25,000 / +25%`.

`test/portfolioNoCostBasisFallback.test.ts` (7 tests) is a **source guard** — labelled
as one — because the defect arrived as three hand-rolled copies and the real
regression risk is a fourth. It strips comments so quoting the removed fallback in
an explanatory comment does not fail the check.

Whole tree: `tsc --noEmit` 0 · `eslint` 0 errors · full Vitest suite · `build` 0 ·
`validate:encoding` clean.

## Not claimed

`MERGED ≠ DEPLOYED ≠ LIVE`. No deployment or live probe is implied; production was
serving `c73d997`/`6621d86` subject to the separate deploy gate, and nothing in
this lane has been verified against the live site.
