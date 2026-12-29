# P3-BARS-REPLAY — gate evidence

**Branch `feat/p3-bars-replay`**: one code commit `c5ac6f17`, on the P2 follow-up `517afdc4` (which sits on main `3af5c6ba`).
Gates ran at `4b557947` (the code commit + this docs file): first run at `1e3e5c2e` on P2 `55dae498` gave the same bundle and
smoke figures with 3821 tests; the re-run after the rebase adds the five P2 follow-up tests. Raw files in `p3/`: agent `fail-first.txt`, `pass.txt`, `api-honest-states.txt`, `route-probe-3103.txt`, five page
screenshots; steward `runtime-bars-and-rollups.txt`, `runtime-replay-probes.txt`, `p3-replay-3MINDIA-desktop.jpg` / `-mobile.jpg` (the panel at −6 bars, 1280 px and 390 px viewports — Delta Card rows stacked, watermark, 18 candles ending at the selected bar).

## What shipped

- `app/api/v1/bars` — `GET asset+symbol+tf(10m/15m/30m/1H/4H)+from/to`; zod trust boundary, the persistent limiter, Yahoo intraday upstream
  through `lib/registry/yahooIntradayTicker`; source is always `delayed`, never `live`.
- `lib/bars` (rollup on the 09:15 IST session clock, closed bars only, holidays), `lib/replay` (reducer; `deriveAt` slices `bars[0..replayIdx]`
  FIRST, then VWAP / S-R / volume ratio / Delta Card; verbatim ask context), `components/replay` (lazy panel + SVG chart, honest states), `replay` i18n (en + hi).
- Mounts (steward): the panel lives in the Storybook shell — Story Mode after the Story chart (the `10m` pill jumps to it) and Pro Mode — so the
  five detail pages keep their P2 markup. `Ask what changed →` broadcasts its verbatim context on `rishi:ask`; the shell hands it to the dock.
- `lib/registry/yahooTicker`: `yahooTickerFromSymbol` moved verbatim out of `/api/history` (one mapping, two routes).

## Raw tails (local chain at `1e3e5c2e`)

```
      Tests  3826 passed (3826)          VITEST_EXIT=0 · BUILD_EXIT=0 · ISR_EXIT=0 · BUDGET_EXIT=0
/                       157.8 kB    200 kB   159.1 kB   OK      /stocks 159.9 kB OK      /stock/[symbol] 171.5 kB OK  (13 scripts)
server on 3103 status=200 · SMOKE_EXIT=0 → 92 passed (1.6m) · GATES_SCRIPT_EXIT=0
lint ratchet PASS (228 warnings, baseline 236) · encoding PASS · i18n hi 100% · routeIntegrity PASS
```
First-load JS for `/stock/[symbol]` is unchanged from P2 (171.5 kB): the panel is lazy.

## Runtime gate — real delayed Yahoo data on the local build

`/api/v1/bars` JSON (`p3/runtime-bars-and-rollups.txt`): **3MINDIA** 38 × 10m bars `09:15 → 15:25` (09:15 IST anchor), **BTC** 42, **EUR/USD** 42 —
keys `o h l c v label ts`, timestamps strictly ascending, `source:"delayed"`, `sourceLabel:"Yahoo Finance · delayed · 5m bars rolled to 10m"`,
`cache-control: public, s-maxage=60, stale-while-revalidate=60`. **IN10YS** → `source:"unavailable"` · "no mapped intraday instrument" (`no-store`).
`tf=1h` / wrong asset → `400 {"error":"Invalid parameters"}`.

**Multi-TF rollup** — every COMPLETE 30m / 1H / 4H bar equals the aggregate of its 10m members (o first, h max, l min, c last, v sum), recomputed
independently from the JSON: 3MINDIA 12/6/1 bars checked, BTC 13/6/1, EUR/USD 13/6/1 — **0 mismatches**; the still-forming last bar is excluded.

**Replay at −6 bars** (`scripts/p3_replay_probe.mjs`, `p3/runtime-replay-probes.txt`) on `/stock/3MINDIA`, `/crypto/BTC`, `/forex/EURUSD`,
`/commodities/GOLD`, and −10 on `/stock/RELIANCE` — all checks true on every route:

| Check | 3MINDIA −6 (raw) |
|---|---|
| GO TO applies | `idx 37 → 31`, `replayOn true`, watermark `↺ REPLAY · FUTURE HIDDEN` |
| Future hidden | 18 candles drawn (= window), last tick `14:25` = selected bar |
| VWAP from past bars only | displayed `below +0.98%`; recomputed over `bars[0..31]`: VWAP ₹27,409.34, −0.9827 % — while the FULL-series VWAP is ₹27,305.78 (different) |
| Delta Card | `₹27,175.00 → ₹27,140.00`, `-₹35.00 · ▼ -0.13%`, volume ratio `×0.81` (recomputed 0.8095 = bars[31].v / bars[30].v) |
| S / R from past only | support 27,140 · resistance 27,590 (visible window of the sliced past) |
| `Ask what changed →` | dock Ask tab selected, query box === `data-ask-context` (verbatim, includes "₹27,409.34"), `POST /api/chat` **0** |

EUR/USD carries no volume on Yahoo → its volume-ratio and VWAP rows read `—` (null, never 0). Bonds render the honest unavailable state.

## Fail-first and re-pins

- Agent fail-first: the three suites fail at import before implementation (`Test Files 3 failed (3) · no tests`), then 74 tests pass (`p3/pass.txt`); now 77 with the shell/handoff pins.
- Two P2 pins re-pinned to the shipped contract: the disabled `10m` pill and `chart.replayNote` ("Bar Replay arrives with P3") are gone — replaced by the mounted panel and the jump pill.
- Steward: Delta Card rows stack (a 220 px column wrapped "Above/Below VWAP" mid-label); the panel header no longer says "to be moved into the chart slot".
