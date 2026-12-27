# The refresh loop, made real (2026-12-27, audit item 2)

## What was wrong

Two separate defects, both invisible to CI:

1. **Cadence.** `.github/workflows/licence-safe-ingest.yml` ran once per
   weekday (`32 15 * * 1-5`) while the register's budgets for those feeds are
   measured in hours (`cmc-crypto` = 2h, `frankfurter-ecb-fx` = 48h,
   `fred-csv-yields` / `world-bank-macro` = 72h). On 2026-12-27T11:46Z the
   status endpoint reported `cmc-crypto` **STALE**: BTC observed 06:56Z,
   budget 2h. FRED/ECB/World Bank/GLEIF had last fetched `2026-12-26T02:19Z`
   — 33 hours earlier. Nothing failed, because nothing was checking.
2. **Alarm.** `/api/ingest/licence-safe/status` knew all of this. A status
   page only speaks when a human opens it, so "the pipeline is stale" was a
   fact with no event attached.

The quote warmer had the same shape of defect one level up: its window began
at 03:07 UTC, *inside* the NSE session (09:15 IST = 03:45 UTC), so the
pre-open print on the strip was whatever the previous afternoon had left.

## What changed

| Lane | Cadence | Why |
| --- | --- | --- |
| `cmc-crypto` | `0 */3 * * *` + `30 1-22/3 * * *` → effective **1.5h** | Worst-case pipeline age ≈ 1.5h against a 2h budget — under budget with slack, so GitHub's cron throttling does not fabricate a STALE verdict |
| FX / FRED / World Bank / GLEIF | `19 2 * * *` (daily full sweep) | ECB publishes reference rates once per business day; FRED/World Bank/GLEIF are daily-or-slower. Their 48h/72h budgets are met without hammering free services |
| `quotes-warm` | `7-52/15 2-11 * * 1-5` | Starts 02:47 UTC, before the 03:45 UTC open; outside the session the endpoint no-ops honestly (200 + `{ skipped: "market closed" }`) so extra ticks cannot turn the run red |
| status alarm | `freshness-alert.yml`, `12,42 * * * *` | Red run = the alarm; job summary names the offender with age vs budget |

## The credit ceiling (why the crypto lane is NOT every 15 minutes)

CoinMarketCap Basic allows **10,000 credits/month**, and `quotes/latest` costs
**1 credit per symbol**. `CRYPTO_SYMBOLS` is 15 symbols, so each store run
costs 15 credits and the plan supports ~666 runs/month.

- every 15 min, 24/7 ⇒ ~2,880 runs ⇒ ~43,000 credits — the plan dies mid-month;
- every 15 min, weekdays only ⇒ ~2,500 runs ⇒ ~37,000 credits — same;
- **1.5h ⇒ ~480 runs ⇒ ~7,200 credits (72%)** — fits, with headroom for probes.

`test/refreshLoop.test.ts` recomputes this from the workflow file, the
register and `CRYPTO_SYMBOLS`, so a future "let's make it */15" edit fails CI
instead of the plan.

## The alarm's asymmetry

`checkFeedFreshness.mjs` fails on **STALE**, **MISSING**, an over-budget age
even when the verdict lags, a required feed absent from the payload, and a
status endpoint that does not answer at all (exit 3 — freshness cannot be
claimed when it cannot be measured).

It does **not** fail on `UNLICENSED` or `NOT_CONFIGURED`. Four founder keys
(`TWELVE_DATA_API_KEY`, `FINNHUB_API_KEY`, `ALPHA_VANTAGE_API_KEY`,
`COINGECKO_DEMO_API_KEY`) are still absent from the host; a build that goes red
for a key nobody has added yet trains people to ignore red builds, which is
worse than no alarm.

## Not yet proven

The schedules are merged, not verified in production. Until one full week of
runs lands, the honest status of this item is: **wired, tested, unobserved**.
The first thing to watch is whether the 1.5h crypto lane stays under budget
across a throttled hour — the alarm answers that by going red, which is the
point.

## Why these are staged, not installed

The four workflows live in `docs/pending-workflows/` with the exact bytes that
are meant to run. The Agent's GitHub App cannot push `.github/workflows/`
(`refusing to allow a GitHub App to create or update workflow … without
`workflows` permission`), and the honest response is to stage them where they
can be reviewed and tested rather than drop the work or pretend it landed.
`scripts/ci/installPendingWorkflows.mjs --apply` copies them into place for
whoever holds `workflows: write`; `--check` reports drift. `test/refreshLoop.test.ts`
reads the staged copies, so the cadence arithmetic is checked against the YAML
that will run.
