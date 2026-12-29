# P3-BARS-REPLAY — live ECS verification (C6)

**Deployed SHA** `dfa38cb6b37aa9e37c4467550bdfb11ec1c4171a` (merge of PR #654) — read from `GET /api/version` at 2026-12-29T21:27Z,
≈9 min after the merge (21:17:43Z). Raw: `p3-live/version.txt`, `bars-and-rollups.txt`, `replay-probes.txt`, `replay-3MINDIA-live.jpg`.

## `/api/v1/bars` on production (independent recomputation, `scripts/p3_verify.py`)

| Instrument | 10m bars | source · cache-control | 30m / 1H / 4H vs 10m aggregates |
|---|---|---|---|
| `3MINDIA` | 38 · `09:15 → 15:25` IST | `delayed` · "Yahoo Finance · delayed · 5m bars rolled to 10m" · `public, s-maxage=60, stale-while-revalidate=60` | 12 / 6 / 1 bars checked — **0 mismatches** |
| `BTC` | 42 | same | 13 / 6 / 1 — **0 mismatches** |
| `EUR/USD` | 42 | same | 13 / 6 / 1 — **0 mismatches** |

Fields `o h l c v label ts`, timestamps strictly ascending. The still-forming last bar is excluded from the rollup check by design.
`IN10YS` → `source:"unavailable"` · "no mapped intraday instrument" (`no-store`); `tf=1h` (lower-case) → `400 Invalid parameters`.

## Replay at −6 bars — Delta Card vs recomputation from `bars[0..idx]` only

| Route | GO TO | future hidden | VWAP past-only (recomputed / full series) | `Ask what changed →` |
|---|---|---|---|---|
| `/stock/3MINDIA` | 37 → 31 | 18 candles, last tick `14:25`, `↺ REPLAY · FUTURE HIDDEN` | ₹27,409.34 / ₹27,305.78 → `below +0.98%` | verbatim in the dock, **0 POST** |
| `/crypto/BTC` | 41 → 35 | ✓ | $48,042.21 → `below +0.23%` | ✓ 0 POST |
| `/forex/EURUSD` | 41 → 35 | ✓ | no volume → `—` (null, never 0) | ✓ 0 POST |
| `/commodities/GOLD` | 41 → 35 | ✓ | 3,575.44 → `below +0.57%` | ✓ 0 POST |
| `/stock/RELIANCE` (−10) | 37 → 27 | ✓ | ₹1,219.45 → `above +0.00%` | ✓ 0 POST |

All 14 checks true on every route (`REPLAY_PROBE_PASS`): index applied, replay flag, candle count = window ≤ idx+1, last tick = selected bar,
watermark, VWAP from past bars only and different from the full-series VWAP, Δ price, Δ %, volume ratio, selected close, support/resistance from
past only, verbatim hand-off. `/bonds/IN10YS` renders `UNAVAILABLE — intraday bars not observed · no mapped intraday instrument`.
