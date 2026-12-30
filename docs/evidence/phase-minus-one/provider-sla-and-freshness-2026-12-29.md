# Phase −1 — provider freshness & stale-fallback SLAs (Rishi Terminal v8.1)

Recorded 2026-12-29T19:45–19:52Z against the live ECS host
`https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws/`
(deployed SHA `3af5c6ba`, verified via `/api/version` — `shaSource: VERCEL_GIT_COMMIT_SHA`,
`host: aws-ecs`). Vercel production served `1934cd03` at 19:52Z (5 commits behind
main at the time; recorded, not claimed as current).

## Freshness model (what the numbers mean)

From `lib/ingest/freshness.ts` + `lib/licensing.ts` (`FEED_LICENCE_REGISTER`):

- **Pipeline budget** (`freshnessBudgetMs`) bounds the age of the last
  successful FETCH, not the upstream period age. `dataAgeMs` (upstream period
  age) is reported separately because e.g. an annual World Bank period is
  legitimately old the day it publishes.
- Verdicts: `FRESH` / `STALE` (pipeline age past budget) / `MISSING` (never
  fetched) / `NOT_CONFIGURED` (required key absent) / `UNLICENSED`
  (row not licensed for public display+derived) / `RESEARCH`
  (research-tier serve, default-on since the 2026-12-28 founder gate lift;
  `ALLOW_RESEARCH_ONLY_FEEDS=false` is the exact kill switch) / `UNKNOWN_FEED`.
- **Stale fallback rule (C18, T62):** a stale or unavailable licensed feed
  never serves invented values. The persistent cache is consulted ONLY after
  the entire live chain fails, and only for storage-entitled sources
  (`PERSISTABLE_SOURCES`: `fred-csv`, `exchangerate-api`, `ecb-fx`).
  Non-entitled sources (NSE/BSE/Yahoo/CoinGecko/screener scraped tiers)
  resolve to honest `UNAVAILABLE` — an outage shows `—`, not a guess.
- Stale-LIVE downgrade: an entry whose disclosed `observedAt` is older than
  `STALE_AFTER_MS` (15 min, #642 `observation-age-freshness`) downgrades to
  `cached`/`LAST OBSERVED` — a recent FETCH of an old observation is never a
  user-facing LIVE claim.

## Per-provider observed state (verbatim, 2026-12-29T19:45Z, `/api/ingest/licence-safe/status`)

| Feed | Budget | Last observed | Data age | Pipeline age | Verdict | Stale-fallback behaviour |
|---|---|---|---|---|---|---|
| frankfurter-ecb-fx | 48 h | 2026-12-28 | 157.6 h | 19.5 h | FRESH | daily reference; stale → last CACHED observation (storage-entitled) |
| fred-csv-yields | 72 h | 2026-12-24 (DGS10 5.04%) | 503.3 h | 19.5 h | FRESH | storage-entitled; last-known fallback after live-chain failure |
| world-bank-macro | 45 d | 2025-12-31 (annual) | 31.4 d | 3.6 d | FRESH | monthly re-fetch; pipeline age, not period age, is the budget |
| cmc-crypto | 2 h | 2026-12-29T00:16Z | 19.5 h | 19.5 h | STALE | STALE > 2 h budget — crypto beyond BTC/ETH stays Unavailable until next store run (OA-6) |
| coingecko-crypto-public | 1 h | — | — | — | UNLICENSED | never a public/commercial surface |
| fmp-quotes | 1 h | 19:45:48Z | 2.2 s | 2.1 s | RESEARCH | gap-fill only, never overwrites a good price; not a public-licensed surface |
| finnhub-quotes | 1 h | 19:45:19Z | 31.2 s | 2.1 s | RESEARCH | research tier; tagged RESEARCH/DELAYED, never LIVE |
| alphavantage-quotes | 1 h | — | — | — | RESEARCH | no observation this window (25 calls/day quota); fail-closed |
| twelvedata-quotes | 1 h | — | — | — | RESEARCH | no observation this window; fail-closed |
| coingecko-demo-crypto | 1 h | — | — | — | RESEARCH | backfills a missing CMC coin only; research-tier |
| gleif-lei | 90 d | 2026-12-10 | 19.4 d | 3.7 d | FRESH | on-demand reference; candidates stored as returned |
| nse-quote-api | 36 h | — (register row) | — | — | MISSING | quote_cache path (016/017), not this lane; see `/api/health` below |
| nse-bse-filings | 7 d | — | — | — | UNLICENSED | `founder-confirmed; letter pending archive`; reader NOT WIRED |
| finnhub-news | 6 h | 19:27:36Z | 18.2 min | 2.1 s | RESEARCH | real publication instants; research-tier (publicSurface false) |
| alphavantage-fx | 1 h | 19:45:49Z (USDINR 93.5675) | 1.2 s | 2.1 s | RESEARCH | only intraday FX lane; free-tier limits arrive as HTTP 200 `Note` → UNAVAILABLE, never empty success |
| rbi-dbie-macro | 7 d | — | — | — | UNLICENSED | NOT WIRED (terms unverified); World Bank/FRED carry macro meanwhile |

## Quote-cache (equities) — `/api/health` 2026-12-29T19:45Z

```json
"quoteCache": {
  "equities": { "fresh": 0, "total": 898, "coverage": 0 },
  "tiles":    { "fresh": 0, "total": 19,  "coverage": 0 },
  "windowSeconds": 1800,
  "asOf": "2026-12-29 19:45:48.832501+00"
}
```

- `fresh` is a 30-minute FETCH-window count. 0 fresh post-close is the
  closed-market no-op (B-44, #642): the last capture (`lastPriceIngestAt`
  10:29Z) is the session close; the metric is not a data defect.
- Stale fallback: NSE quotes are NOT storage-entitled (no persistence), so a
  failed NSE leg leaves the cache untouched until the next successful warm
  tick; equity surfaces then resolve via the keyed gap-fill legs (Twelve
  Data → FMP, research-tagged) or `UNAVAILABLE` — never a fabricated price.

## Max-observation-age summary (this window)

- Oldest PUBLIC-eligible licensed observation: world-bank-macro
  (pipeline 3.6 d vs 45 d budget — within budget by design).
- Oldest within-budget STALE flag: cmc-crypto (pipeline 19.5 h vs 2 h
  budget) — the one public feed outside its budget at capture time.
- All RESEARCH-tier rows: observed within minutes (fmp/finnhub/alphavantage-fx)
  or quota-blocked (alphavantage/twelvedata quotes this window).

## Open owner actions that affect these SLAs (from `docs/FOUNDER_DECISIONS.md`)

- **OA-6:** `RISHI_BASE_URL` → ECS + a `mode=store` ingest run to expand
  `cmc-crypto` 2 → 15 coins (without it, crypto beyond BTC/ETH stays
  Unavailable and cmc-crypto stays STALE on the 2 h budget).
- **OA-8:** EventBridge `warm-a/b/c` rule set is LIVE (cleared 2026-12-28T19:29Z);
  first in-session tick verification was due Tue 2026-12-29 09:15 IST —
  verify `quoteCache.equities.fresh > 0` on ECS `/api/health` after ~09:30 IST.
- **OA-4:** RBI DBIE reuse terms unverified → lane stays fail-closed.

*No SLA percentage is invented here (C38): budgets and verdicts above are the
register's own values and the live endpoint's own output.*
