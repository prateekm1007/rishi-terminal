# Issue #688 — reproducible fundamentals-overlay coverage measurement

Branch: `feat/cov688-overlay-coverage` · Base: `5a47f445` (`origin/main`)

## Static baseline vs warmed runtime

The fundamentals overlay (`lib/screener/liveOverlay.ts`) is a **non-persistent
`globalThis` store**, filled by the ingest route/warmer in the long-running ECS
server. A fresh one-shot `tsx`/test process starts with an **empty** overlay,
so the 898/898 `seed` result below is the **static baseline**, not the warmed
ECS runtime count. The runtime gauge is the status route's
`fundamentalsOverlay` object.

## Verbatim static baseline (committed script)

Command:

```
node node_modules/tsx/dist/cli.mjs --conditions react-server scripts/dataQuality/seedOnlyCount.ts
```

Output (exit 0):

```
SEED_COUNT_TOTAL 898
OVERLAY_KEYS 0
DQ_TALLY {"seed":898}
SEED_ONLY_COUNT 898
```

Warmed code path (one synthetic admissible TCS entry injected through the
script's exported report builder; the one-shot process itself is empty):

```
SEED_COUNT_TOTAL 898
OVERLAY_KEYS 1
DQ_TALLY {"seed":897,"delayed":1}
SEED_ONLY_COUNT 897
```

## What changed

- `lib/screener/overlayCoverage.ts` — pure `summarizeOverlayCoverage(stocks,
  overlay, classify)`: no I/O, no `globalThis`, no `server-only`. Returns
  `{ total, overlayKeys, byDataQuality, seedOnly }`. `overlayKeys` counts
  **universe keys present in the overlay** (intersection), not raw map size.
- `scripts/dataQuality/seedOnlyCount.ts` — reproducer; wires real `STOCKS` +
  `getFundamentalsOverlay()` + real `overlayVerdict` through the pure function
  and prints the four labelled lines. Exports the report builder/formatter.
- `app/api/ingest/licence-safe/status/route.ts` — adds `fundamentalsOverlay:
  { symbols, total, overlayKeys, byDataQuality, seedOnly }` to BOTH the 200 and
  503 JSON bodies, computed from the live overlay + `STOCKS` +
  `overlayVerdict`. Auth, licensing, status codes and all prior fields are
  unchanged.
- `test/overlayCoverage.contract.test.ts` — fail-first contract: 3 fake
  stocks/classifier (incl. a stray map key and `seedOnly`), the real 898-stock
  registry with an empty overlay (every verdict `seed`, summary
  `{seed:898}`), and a warmed TCS entry (1 covered, 897 seed-only).
- `test/ingestLicenceSafeStatus.overlayCoverage.test.ts` — route contract:
  prior fields + new gauge on 200, warmed overlay reflection, and unchanged
  503 semantics on DB failure.

## Evidence index

| File | Contents |
|---|---|
| `contract-red.txt` | Fail-first RED: contract suite cannot resolve the missing module (exit 1). |
| `route-red.txt` | Fail-first RED: 2 route tests fail on the absent `fundamentalsOverlay` key; prior-field assertions already pass. |
| `contract-green.txt` | Contract GREEN: 5/5. |
| `route-green.txt` | Route GREEN: 3/3 (200 baseline, warmed, 503). |
| `script-baseline.txt` | Exact script output on the empty-overlay static baseline (898/0/seed 898/898). |
| `script-warmed-demo.txt` | Script report path with one injected warmed entry (1/897, delayed bucket). |
| `targeted-green.txt` | Combined targeted run: 5 files, 20/20 (new tests + wiring/parity/overlay-store regressions). |
| `tsc.txt` | `tsc --noEmit` exit 0, 0 errors. |
| `eslint.txt` | ESLint v9.39.4 on all five changed files, exit 0. |

The known Windows-only **full-suite** failures are environmental; this lane
runs targeted tests only.
