# Live-data audit and provider wiring — 2026-12-27

Deep audit of <https://rishi-terminal.vercel.app/> plus the code work that turns
the founder's six commercial keys into real quote/news sources.

**Deployed SHA at audit time:** `40bed1d0` (`/api/version`, 2026-12-27T08:04Z) =
`main` = merge of #557. Nothing from this branch is deployed yet.

---

## 1. What the live site actually shows (measured, not recalled)

| surface | observation at 2026-12-27T08:00Z | verdict |
|---|---|---|
| `/` Today → Indices | `NIFTY 50 25,280.40 · Source: NSE · as-of not disclosed`, `SENSEX — no BSE observation yet (waiting for the warmer tick)` | the NSE slot has a number but no timestamp; the BSE slot is empty while the tile below shows `82,179.2` |
| `/` strip + Market Overview | `25,280.4 · Yahoo Finance (unofficial) · Thu 24 Dec, 15:41 IST`; SENSEX `82,179.2 · Thu 24 Dec, 15:42` | contradicts the panel above on both source and as-of |
| `/` Top 5 Winners / Losers | 5 NSE rows each, `Thu 24 Dec, 16:00 IST`, prices `ADANIENT ₹2,286.8`, `GRASIM ₹3,123.4` | correct for the last session — **24 Dec is the last trading session** (25 Dec Christmas, weekend) |
| `/` Top 5 Movers | `No movers to list yet` … footnote `Movers list: computed from this session's cached observations — 0 tracked symbols observed (Yahoo Finance (unofficial) transport)` | an NSE-credited block quoting a Yahoo observation count of 0 — the provenance contradiction, fixed in this branch |
| `/` banner | `DELAYED MARKET DATA` + `the data warmer has not succeeded recently` | **the warm cache never refreshes**: the `quotes-warm` workflow does not parse (see §4) |
| `/` verdicts | `3 verdicts produced today on live fundamentals — latest INFY (63.0/100, delayed live data (undated provider observations)) · fundamentals via Screener.in (unofficial)` | the three items are honest but thin; fundamentals remain the unofficial scrape |
| `/news` | Google News RSS: commodity headline, FPI story, **two cricket stories**, oil outlook; `27 Dec 2026, 02:45 • 18m ago` | has relative age but no machine-readable publication instant; mixed sports/finance under "Market Intelligence" is a product decision (W4.1.4), not a defect |
| crypto tiles | BTC `$49,538` / ETH `$1,588.99` / SOL `$60.18`, `CoinGecko · Sun 27 Dec, 13:33 IST` | the only genuinely intraday-fresh prices on the site — keyless CoinGecko, unlicensed for commercial use |

**Reading:** the site is not "stale" in the sense of showing yesterday's number
as today's — it labels the session. It is stale in the sense that **nothing
refreshes intraday**: the warmer does not run, and there is exactly one live
equity transport (NSE) plus one unofficial fallback (Yahoo). During a session,
a failed NSE leg leaves the cache untouched until the next successful warm.

---

## 2. The keys, and what each one buys

`lib/ingest/keyedFeeds.ts` (new) is the founder-keyed lane: same fail-closed
contract as the keyless lane (`lib/ingest/licenceSafeSources.ts`), same
observation-time rule (C35), same "never fabricate a field" rule (C4). The
census `KEYED_PROVIDERS` is the single list of env var → feed → what it buys,
and `test/keyedFeeds.test.ts` pins it against `FEED_LICENCE_REGISTER`
(`lib/licensing.ts`), so a key that is documented but never read — or read but
never documented — fails CI.

| env var | feed id | buys | auth |
|---|---|---|---|
| `TWELVE_DATA_API_KEY` | `twelvedata-quotes` | NSE equities, FX and crypto in **one** transport — the redundancy that keeps prices moving when the NSE/Yahoo legs fail | query param |
| `FINNHUB_API_KEY` | `finnhub-news` | market news **with a real publication instant** (the Google RSS lane has none) | header |
| `ALPHA_VANTAGE_API_KEY` | `alphavantage-fx` | intraday FX (USD/INR &c) — the keyless ECB/Frankfurter lane is a **daily** reference rate | query param |
| `FMP_API_KEY` | `fmp-quotes` | NSE quotes via `.NS`; and, separately, the filed-fundamentals route that would retire the Screener.in scrape (Lane C) | query param |
| `COINGECKO_API_KEY` | `coingecko-demo` | crypto with `last_updated_at` on the Demo plan (raises limits, makes attribution explicit) | header |
| `CMC_API_KEY` | `cmc-crypto` | CoinMarketCap crypto under the Basic plan's commercial-use terms (already wired in the keyless-first lane) | header |

Every adapter: no key → `NOT_CONFIGURED` naming the var; provider error
envelope → `UNAVAILABLE` **even on HTTP 200** (Alpha Vantage's `Note`, FMP's
`Error Message`, Twelve Data's `status: "error"` all arrive as 200s); a
non-positive price is dropped, never coerced to 0; the key is redacted from
every reason string and rides a header wherever the provider supports one.

`GET /api/ingest/licence-safe/status` now also returns a `providers` array —
`{ envVar, feedId, configured, headerAuth, enables, docsUrl }` — so the
founder can see exactly which keys production has, without any value ever
being read out. That is the check to run after adding them.

---

## 3. What is NOT wired, and why (deliberate)

1. **No adapter outranks the licensed NSE transport — by construction, not by
   convention.** `lib/quoteResolution.ts` still decides which observation a
   surface renders (newest wins, NSE wins ties, otherwise `unavailable`), and a
   keyed provider may only fill a HOLE: `applyKeyedGapFills` refuses to touch a
   symbol that already has a finite positive price, so the keyed lane can turn
   an `unavailable` row into a labelled observation and can never relabel a
   good one. `/api/prices` calls it after the NSE pass, only for symbols still
   missing, only when `TWELVE_DATA_API_KEY` is present — zero extra network
   calls on a healthy system, and a failure leaves the row unavailable rather
   than guessed (5 tests: newest-wins, never-overwrite, hole-detection,
   requested-only, unusable-row).
2. **Every new feed row keeps `publicSurface: false`** until a human reads the
   plan's terms. The founder confirmed permission to use the keys; the plan
   tiers' redistribution terms are not machine-verifiable, and a key is not a
   licence (C34). The rows say exactly that instead of claiming "licensed".
3. **Live payload shapes are unverified.** This sandbox has outbound network
   access only to GitHub and npm/pypi — every provider host returns
   `000`/blocked. The parsers are written to each provider's documented shape
   and tested against recorded fixtures with the transport injected, so the
   **contract** is proven and the **wire format** is not. First run after the
   keys land must be treated as a probe: `/api/ingest/licence-safe/status`
   reports `configured: true`, then a fetch reports `LIVE` or `UNAVAILABLE`
   with the provider's own words.

---

## 4. Why prices do not refresh today (the real blocker, not the keys)

`.github/workflows/quotes-warm.yml` does not parse: a step fragment sits
between `on:` and `concurrency:`. Every scheduled run fails in seconds, so the
quote cache is never warmed. The repair is verified and published in
`docs/OPS_QUOTES_WARM_REPAIR.md`; it **cannot be pushed from an agent branch**
because the GitHub App installation lacks the `workflows` permission (attempted
— GitHub rejects the push). Owner action, either:
- grant the app `workflows: write`, or
- paste the file from that doc over `.github/workflows/quotes-warm.yml`.

Keys do not fix this. A perfectly configured Twelve Data key cannot help a
workflow that GitHub will not run.

---

## 5. Owner steps to switch the keys on (exact commands)

`vercel env add` prompts for the value on stdin, so the secrets never appear in
shell history or in this file:

```bash
cd ~/rishi-terminal
for k in TWELVE_DATA_API_KEY FINNHUB_API_KEY ALPHA_VANTAGE_API_KEY \
         FMP_API_KEY COINGECKO_API_KEY CMC_API_KEY; do
  vercel env add "$k" production
  vercel env add "$k" preview
done
vercel --prod        # or merge to main and let the Git integration deploy
```

Then verify — this is the only check that matters, and it never prints a key:

```bash
curl -s https://rishi-terminal.vercel.app/api/ingest/licence-safe/status \
  | jq '.providers[] | {envVar, configured}'
```

An agent cannot do this for you: the GitHub App returns `403 Resource not
accessible by integration` for Actions secrets, and there is no Vercel token in
this environment. Keys pasted into chat must go through `vercel env add` (or
the Vercel dashboard) — committing them would put them in git history forever,
and a key in a repo is a leaked key.

---

## 6. Ordering that keeps this honest

1. Repair `quotes-warm` (§4) — without it, nothing refreshes intraday whatever
   the keys say.
2. Add the keys (§5) and read `/api/ingest/licence-safe/status`.
3. Promote the remaining feeds the same way (`fmp-quotes` as a second
   gap-filler, `finnhub-news` into `/news`, `alphavantage-fx` into the FX
   lane) — gap-fill only, never a tie-breaker, always with the observation
   time rendered next to the number.
4. Only then does replacing the Screener.in fundamentals scrape with FMP make
   sense — and that is still a Lane C decision about filed data, not a key.

---

## 7. What actually shipped on 2026-12-27 (branch `arena/3d4c432a-rishi-terminal`)

The gap between "a key is configured" and "a pixel changes" was never the key.
It was dispatch. `lib/ingest/researchFeeds.ts` — the prototype-gated adapter set
— has exactly one caller in the whole repo (`scripts/probeProviderKeys.ts`), so
`DATA_MODE=prototype` would have changed nothing at runtime. The one keyed path
that *did* exist was Twelve Data, inline in `app/api/prices/route.ts`, and it was
invisible to `/api/prices/batch` — the route the client hook actually polls. Net
effect on production: `FMP_API_KEY` configured, `fmp-quotes` `UNLICENSED` with
`latest: []`, and every cached equity miss still `UNAVAILABLE`.

Shipped:

- `lib/ingest/keyedGapFill.ts` — one implementation of the keyed gap-fill, used
  by BOTH price routes (Rule 14). (Rebase note 2026-12-28: this module was
  dropped during the merge-steward rebase — main landed the gated
  `fillMissingQuotes` in `lib/ingest/liveQuoteFill.ts` (#589) first, which
  supersedes it: same Twelve Data → FMP legs via the shared keyedFeeds
  primitives, plus the research gate and C35 observation-time requirement.
  The bullet below describes the original module; filled rows in the landed
  mechanism are tagged `RESEARCH`, not `LIVE`.) Two legs, in order: Twelve Data, then FMP
  offered only the symbols Twelve Data did not fill. A symbol with a finite
  positive price is never asked about and never overwritten; no key means no
  network call; a throw / non-LIVE / empty row set leaves the row honestly
  `UNAVAILABLE` with `lastUpdated: null`.
- A filled row is written with `status: LIVE` (it briefly kept the
  `UNAVAILABLE` status it was given a moment earlier, which published a real
  observation that the presentation layer then reported as "no data"), its own
  `source` id and the provider's own observation instant.
- `twelvedata` and `fmp` are in `DELAYED_SOURCES`: a free/demo tier snapshot is
  not a realtime tick and must never upgrade the badge to "LIVE MARKET DATA".
- `lib/licensing.ts` `fmp-quotes` row: **no licence claim was raised.** It stays
  `display: unlicensed`, `derived: unlicensed`, `storage: false`,
  `publicSurface: false` — so `lib/ingest/freshness.ts` still excludes it from
  the licensed panel, and no score, verdict, ranking or filter may read it. Only
  `cadence` and `note` changed, to say what now reaches the adapter and where the
  founder's declaration is recorded (here, not as a vendor letter — C34).

Still owner-gated and unchanged: `TWELVE_DATA_API_KEY`, `FINNHUB_API_KEY`,
`ALPHA_VANTAGE_API_KEY`, `COINGECKO_DEMO_API_KEY` are not on the surviving host,
so on production these legs stay "not-run" until they are added (§5). Finnhub
news and Alpha Vantage FX are *still* unrouted: they need their own honest
surfaces (`/news` attribution, FX lane with observation stamps), not a slot in
the quote gap-fill.
