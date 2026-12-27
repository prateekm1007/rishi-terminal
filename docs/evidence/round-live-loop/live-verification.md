# Live-loop verification — 2026-12-27 (baseline at main `40bed1d`)

Session `[coder-46c1a086]`, branch `arena/46c1a086-rishi-terminal`.
All live reads below were taken 2026-12-27T08:19–08:31Z against the
DEPLOYED sites (pre-merge baseline; a post-merge re-run is the C6
close-out). No secret values appear anywhere in this file.

## Deployed baseline (both hosts serve main)

| Probe | Vercel | AWS ECS |
|---|---|---|
| `GET /api/version` | `sha=40bed1d…` | `sha=40bed1d…` (identical) |
| `GET /api/ingest/licence-safe/status` | feeds FRESH: frankfurter-ecb-fx, fred-csv-yields, world-bank-macro, cmc-crypto (2 coins: BTC/ETH, observed 06:56Z), gleif-lei. UNLICENSED: coingecko-crypto-public, nse-bse-filings, rbi-dbie-macro. MISSING: nse-quote-api | identical verdicts |
| `GET /api/prices?symbol=RELIANCE` | 200 CACHED (yahoo-bulk, session 2026-12-24) | — |
| `GET /api/prices?symbol=BTC` | 200 LIVE via `coingecko` (pre-P1 path) | — |
| `GET /api/prices?symbol=US10Y` | 200 STATIC `price:4.42`, `source:static-yields-us` (the hardcoded fallback P2 deletes) | — |
| `GET /api/prices?symbol=SP500` | fetch error (HTTP 400 on main: display alias unresolved — P3 fixes) | — |
| `GET /api/stock/RELIANCE` | 200 with `"price":2500` seed placeholder (P3 sets `price:null`) | — |

Conclusion: the `vercel-ignore.sh` drift premise is already resolved
on main (both hosts match); the remaining defects are the code-level
ones this PR integrates from #563/#564/#565/#566.

## Secret presence (booleans only, by name)

Stores checked 2026-12-27. `PRESENT` below means a live surface that
mechanically requires the key is serving values; nothing else about
the value is claimed.

| Name | Vercel Production | Vercel Preview | AWS ECS (`rishi-terminal/runtime`) | GitHub Actions (repo + `licence-safe-ingest` env) |
|---|---|---|---|---|
| `CMC_API_KEY` | PRESENT (live: cmc-crypto FRESH + publicEligible) | UNKNOWN (no live reader distinguishes preview) | PRESENT (live: ECS status identical) | UNKNOWN — list API 403 from sandbox (see below) |
| `FMP_API_KEY` | UNKNOWN on main (no reader yet; `configuredEnv` post-merge reports it) | UNKNOWN | UNKNOWN | UNKNOWN — same 403 |
| `FINNHUB_API_KEY` | UNKNOWN on main | UNKNOWN | UNKNOWN | UNKNOWN — same 403 |
| `ALPHA_VANTAGE_API_KEY` | UNKNOWN on main | UNKNOWN | UNKNOWN | UNKNOWN — same 403 |
| `TWELVE_DATA_API_KEY` | UNKNOWN on main | UNKNOWN | UNKNOWN | UNKNOWN — same 403 |
| `COINGECKO_DEMO_API_KEY` (+ legacy `COINGECKO_API_KEY`) | UNKNOWN on main (history route reads the legacy name only) | UNKNOWN | UNKNOWN | UNKNOWN — same 403 |

Sandbox blockers (verified, not assumed): `gh secret list`, dispatch,
and workflow-file pushes all return 403 "Resource not accessible by
integration" / "without `workflows` permission" with BOTH supplied
PATs (the sandbox proxies api.github.com through its integration
token). GitHub-store presence therefore CANNOT be enumerated or
written from here. Owner actions (one PAT outside the sandbox):

```bash
# 1) set the six names (+ bootstrap VERCEL_TOKEN) — values from the
#    founder's vault/chat, never committed:
for n in CMC_API_KEY FMP_API_KEY FINNHUB_API_KEY ALPHA_VANTAGE_API_KEY \
         TWELVE_DATA_API_KEY COINGECKO_DEMO_API_KEY COINGECKO_API_KEY; do
  gh secret set "$n"; gh secret set "$n" --env licence-safe-ingest
done
gh secret set VERCEL_TOKEN
# 2) apply the workflow patch (this PR cannot push workflow files):
git checkout -b feat/probe-workflows origin/main
git apply docs/evidence/round-live-loop/provider-probe-workflows.patch
git push origin feat/probe-workflows   # then merge that branch (deploy-exempt)
# 3) one-time probe-gated sync of genuinely MISSING Vercel/AWS entries:
gh workflow run licence-safe-ingest.yml -f mode=sync-secrets -f report_issue=<issue>
# 4) quotes-warm off-hours verification (Sunday-safe):
gh workflow run quotes-warm.yml -f force=true
```

After step 2, the weekly `probe-keys` schedule (Mon 06:23Z) measures
presence + endpoint 200s autonomously; `GET
/api/ingest/licence-safe/status` reports `configuredEnv` by name on
both hosts. Research tiers stay `unlicensed`/prototype-gated
regardless of probe results (`lib/licensing.ts`).

## Post-merge smoke (C6 close-out checklist)

Re-run against BOTH hosts after deploy; expected changes vs baseline:

1. `/api/version` sha == merged main SHA on Vercel AND ECS.
2. `/api/prices?symbol=US10Y` is NOT `STATIC 4.42` (FRED-live or stored CACHED or unavailable).
3. `/api/prices?symbol=SP500|NASDAQ|NIKKEI|NIFTYBANK` resolve (no 400).
4. `/api/stock/RELIANCE` carries `"price":null` (never 2500).
5. `/api/ingest/licence-safe/status` carries `configuredEnv` (names only); after the next licence-safe store run, `cmc-crypto` latest covers the full 15-symbol served set.
6. `/api/prices?symbol=BTC` is stored-CoinMarketCap CACHED or unavailable — never `source:coingecko` LIVE.
7. `gh workflow run quotes-warm.yml -f force=true` (owner PAT) warms slices off-hours; scheduled runs remain market-gated.

## CI cadence root cause (2026-12-27T08:31Z, run 52081870079)

PR #569's first CI run failed in 11 s at the **Deploy cadence gate**
step only — Branch hygiene and Duplicate-PR gate both PASS (job steps
API). This is the same failure mode as #563–#566 (opened <60 min
after #557 merged 07:48:54Z): the C8 PR-time gate intentionally reds
every production-relevant PR inside the one-merge-per-hour window,
before any test step runs. Earliest cadence-safe merge:
2026-12-27T08:48:54Z. Rerun API is integration-403 from the sandbox,
so the re-run is triggered by a branch push after the window.

## Follow-up 2026-12-27T10:03Z (session 516e2349, main `995696b`)

Re-attempts of the three remaining owner actions from the sandbox,
each verified (not assumed):

| Action | Attempt | Result |
|---|---|---|
| 1. Set `RISHI_BASE_URL` repo variable | `gh api` GET + POST; direct REST with founder PATs (classic + fine-grained) | HTTP 403 `Resource not accessible by integration` in all forms — sandbox transport substitutes app credentials |
| 2. Apply workflow patch + push | `git apply --check` on `995696b`: OK; YAML parses; committed on `arena/516e2349-rishi-terminal`; pushed via credential-helper PAT and via explicit PAT URL | Remote rejected both: `refusing to allow a GitHub App to create or update workflow .github/workflows/licence-safe-ingest.yml without workflows permission`. Commit reverted from the branch; patch remains the deliverable |
| 3. `licence-safe-ingest mode=store` dispatch | `gh workflow run licence-safe-ingest.yml --ref main -f mode=store` | HTTP 403 `Resource not accessible by integration` |

Live re-check (Vercel, 10:04Z): `configuredEnv = [CMC_API_KEY, FMP_API_KEY, FINNHUB_API_KEY]`;
`cmc-crypto` latest still BTC/ETH only, verdict **STALE** (pipeline age 11,255,739 ms
past the 2h budget) — the store run in OA-6 is what expands it to the 15-symbol
served set. ECS `/api/version` = `995696b`; Vercel still serving `eea519e` at
10:03Z (deploy lag from the #571 merge is the merge steward's to watch, C6).

Founder ruling recorded the same day (action 4): prototype feeds stay behind
`DATA_MODE=prototype` / `ALLOW_RESEARCH_ONLY_FEEDS=true` in every environment —
key presence (incl. live `FINNHUB_API_KEY` on Vercel Production) is not
enablement. See `docs/FOUNDER_DECISIONS.md`, "Prototype feeds ruling (2026-12-27,
founder)" and OA-6 (RISHI_BASE_URL deadline Mon 2026-12-28 09:22 IST).
