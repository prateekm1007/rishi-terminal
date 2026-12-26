# PR-W round — audit remediation, second continuation (26 December 2026)

Session tag: `[coder-w]`. Branch: `arena/14c76302-rishi-terminal`.
Base: `48c2d72` (`main`, #540).

This file records what this round changed, with the command output that proves it.
It continues the first PR-W continuation recorded in the same branch's untracked
work (W1/W3/W4/W5/W6 partials, already green at the start of this round).

## 1. What this round fixed (each item names the live finding it closes)

| Finding | Fix | Owner |
| --- | --- | --- |
| `/lab` "0/100 Low Conviction" beside "Spread: 0 · Strong Consensus" | `lib/lab/spread.ts` — one band table, null spread = `No observed spread` + no verdict sentence; both tabs read it | W3 |
| `/lab` Overview vs Intelligence disagreed on the same spread | same module replaces both local tables | W3 |
| `/lab` seed rows scored/floated at `0` | `row?.consensus ?? null`, `row?.tensionSpread ?? null`; knowledge gaps only over observations | W3 |
| `/lab` bull/bear "Avg: 0" with no scored rishi | `portfolioBull ? portfolioBull.avg : '—'` | W3 |
| `/lab` `Rs ` / missing `₹` / `₹-1,234` | one `formatCurrency` (`₹`, sign before the mark); holdings tables delegate; price cells carry the mark | W3 |
| `/lab` X-Ray cost basis without a currency mark | `₹` added | W3 |
| Stress Test "Loss: ₹0" on a zero shock | `Impact: ₹0`, neutral tint | W3 |
| `/stocks` technical panel showed a green `LIVE` over daily closes | API returns the last retained bar date (`asOf`), hook forwards it, panel prints `CLOSE · 24 Dec` / `AS-OF DATE UNKNOWN` | W5 |
| `TCS` wisdom repeated the same sentence twice | `parallel.lesson` renders once; PARALLEL VIEW states what the analogy is | W5 |
| `SIMILAR COMPANIES` unsourced years | labelled illustrative teaching examples, no return claimed | W5 |
| `/pulse` `UNAVAILABLE` → `BEARISH` flash | `quotesPending` / `consensusPending` gates: `—` and a reading note while fetches settle | W2 |
| `/pulse` consensus score/dissent index changed after load | gated with the same pending state | W2 |
| `/pulse` `-0.00%` on NIFTY/SENSEX/BTC + colour from a missing change | `pctStr` uses the observed change only; `pctColor` returns muted for unobserved | W2 |
| `/pulse` Evidence "✓ CURRENT REGIME MATCH" over CPI 4.85% vs "CPI > 5%" | `lib/pulse/regimeCondition.ts` evaluates the condition against the snapshot; stored `regimeMatch` ignored; `✕ condition not met today` / `? condition unverified` | W2 |
| `/pulse` Economy Plus win rate / +8.4% unsourced | card states it is an authored estimate, not a backtest | W2 |
| `/pulse` Currency `Banking` (REV: None / COST: None) printing ±0.3% | no exposure → `—` + the actual FX channel named (`not modelled`) | W2 |
| `/pulse` Breadth "DECLINING: 11" above 10 rows | bucket pool = the sector rows the table renders (NIFTY 50 travels separately) | W2 |
| `/pulse` Block Deals "Live" on a Saturday with no date | description names the disclosure feed; tab prints the provider stamp or says none was disclosed | W2 |
| `/pulse` Daily Brief stamped with today's date over undated boilerplate | `STANDING READOUT · macro inputs as of <dataset as-of>` + "not a dated news briefing" | W2 |
| Markets map "India Neutral" beside cards "Defensive" | one classifier (`lib/markets/regime.ts`) for cards and regions | W2 |
| Markets `24h` on a three-day-old DAX close | chip reads `last session · <as-of date>` | W2 |
| Markets "Net Global Inflow (4/2)" beside a BEARISH read | flow counted over observed markets, coverage disclosed, no "net" claim while markets are unobserved | W2 |
| Homepage "No headlines yet" beside `/news` 215+ articles | scope stated: "none in this dashboard snapshot; open News for the live aggregation" | W4 |
| `/rishis` sticky header clipped the rishi name | `minWidth: 0` on the shrinkable group, ellipsis on the name, non-yielding right group | W4 |
| Indic language rows could render as tofu | native name is never the only label (Latin name always shown) | W4 |

## 2. Verification (executed on this branch, this round)

```
$ npx tsc --noEmit -p tsconfig.json          # exit 0 (no output)
$ npx eslint .                               # 0 errors, 217 warnings (ratchet baseline)
$ npx vitest run                             # 299 files, 3213 tests, all passed
$ npm run build                              # exit 0
```

Runtime smoke (production server, `next start`, this head):

```
200 /               200 /pulse      200 /lab         200 /stocks
200 /stock/TCS      200 /methodology 200 /bonds      200 /crypto
200 /forex          200 /privacy     200 /terms      404 /nonexistent-page

/stocks?q=TCS        -> one TCS row (whole-universe search)
/stocks?q=RELIANCE   -> one RELIANCE row
/stock/TCS           -> "HISTORICAL WISDOM"/"PARALLEL VIEW" present,
                        the lesson phrase rendered ONCE (HTML script payloads
                        excluded), "SIMILAR COMPANIES (ILLUSTRATIVE)" present
/nonexistent-page    -> "Page not found" + a way home (site 404 surface)
```

## 3. Contract updated with justification

`test/pulseNullSemantics.round9.test.ts` asserted the breadth bucket pool
included NIFTY 50 (a non-sector row). The null-semantics contract it exists for
(missing ≠ unchanged, count ≠ ratio) is unchanged and still pinned; only the
pool membership moved so the counts reconcile with the table (W2.9).

## 4. Still open at the end of this round

- W6 cosmetics not yet touched: forex copy items (`"10 INR Cross Rates"`,
  `"Earnings dont"`, `EUR/USDLIVE` spacing, `GBP/USD Central Bank` naming,
  `"real analysts"`), commodities `/oz` `/bbl` `/lb` units + double `LIVE`
  badges, `JI/RI/DA` vs `JR/RR/DY`, `/bonds` `—REFERENCE` spacing and
  `Unavailable bps`, `/forex` `Unavailable%`.
- W4: homepage-vs-methodology tracking line is now ONE source
  (`lib/demoState.trackingStatusFor` + the verdicts ledger) — the audit's
  mismatch was a stale ISR bake, not a second wording owner; `/methodology/README`
  stays a 404 by design (the index excludes it) and now lands on the site 404.
- PR-W1 `/stocks` and the earlier W3/W4/W5/W6 items already landed on this
  branch in the first continuation (their tests are in `test/w1.stocksQuery`,
  `test/w4.*`, `test/w5.*`, `test/w6.*`, `test/compareTab.nullGuard`).

No production merge or deploy was performed in this round.
