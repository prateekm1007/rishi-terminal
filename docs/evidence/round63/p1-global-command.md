# P1-GLOBAL-COMMAND — gate evidence for the merged phase (PR #647)

**Merged as `80cc5d3a` (tree `d4dbbf32`) → live `1934cd03`.** The heavy chain below ran on `c69a9d6e`, whose tree is the
same `d4dbbf32` (`git rev-parse c69a9d6e^{tree} 80cc5d3a^{tree}`); the final commit differs from it only in message.
Live-site proof: `p1-live.md` + `p1-live/`.

## Raw tails (local sandbox, CI env, `scripts/heavy_gates.sh`)

```
### HEAD c69a9d6e on feat/p1-global-command
 Test Files  368 passed (368)
      Tests  3722 passed (3722)
BUILD_EXIT=0
ISR manifest gate: PASS — / initialRevalidateSeconds=60s, /commodities initialRevalidateSeconds=60s, /stock/[symbol] template present, 898 baked stock routes (cap 60s)
/                       157.1 kB    200 kB   159.1 kB   OK  (10 scripts)
/stocks                 159.2 kB    200 kB   162.9 kB   OK  (10 scripts)
/stock/[symbol]         170.5 kB    200 kB   171.2 kB   OK  (12 scripts)
SMOKE_EXIT=0            (92 passed)
GATES_SCRIPT_EXIT=0

### tsc        TSC_EXIT=0
### eslint     ESLINT errors=0 warnings=228
```

## Fail-first

First full run at the phase commit `f1358d10`: `Tests 1 failed | 3721 passed (3722)` —
`test/copyAudit.zero.test.ts > DELIV-4 … 'live news' appears nowhere in the product scope`. The P1 "5 Things" empty copy
said "live news"; reworded to the news-feeds wording the audit pins (no threshold loosened). Re-run: 3722 passed.

## `/chat?q=` prefill (local build)

```
[{"placeholder":"Search stocks, crypto, commodities, forex...","value":""},
 {"placeholder":"TCS, RELIANCE, INFY...","value":""},
 {"placeholder":"Ask Damani TCS...","value":"What moved NIFTY today?"}]
composer carries q: true | POST /api/chat: 0
```

## Steward re-pins (same tree)

- `INR=X` alias never matched cache rows keyed by registry symbol → `'USD/INR'` added to the snapshot list.
- `PrefilledChat` prop typed `Stock` (never `null` — it mounts only under `selectedRecord`).
- copy audit: "live news" → "news feeds" / "aggregated news".
