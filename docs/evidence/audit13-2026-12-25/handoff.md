<!-- AUDIT13-EVIDENCE provenance: this file was produced during the AUDIT-13 read-only
audit session (2026-12-25 04:18Z-05:05Z) and is COMMITTED here per the independent auditor's
HOLD direction ("local-only artifacts are LOCAL_UNVERIFIED"). Post-audit addendum included.
Counts in §D are recalculated from the committed inventory.json in this same directory. -->

# AUDIT-13 — Deep Financial Integrity Audit — Auditor Handoff

**[coder-2] · 2026-12-25 04:45Z · read-only audit + one claimed unowned fix (PR #497)**
**A. Main SHA inspected: `cb393e10201733475510b1d5cde8d2cd00a90fb3`** (= deployed prod SHA, verified `/api/version`; deploy `dpl_ByqogeWE` READY 03:53Z — the Vercel fair-use block LIFTED: 3 deploys READY today).

Session tag `[coder-2]`; task token `AUDIT-13` (read-only audit, C16); the one code correction carries its own token `COTTON-STATIC` (PR #497, fail-first, zero collisions). All mandated documents read in full before any edit (CONSTITUTION C1–C33, AGENT.md, FOUNDER_DECISIONS.md, RELEASE.md X1, merge-steward handoff). English only (C10). This session touched NO other lane's branch (evidence comments only, C16) and NO founder-owned file.

## B. Repository structure & affected modules

Next.js 16.5.3 (App Router, Turbopack). 37 `page.tsx` routes, 41 API `route.ts`. Data modules: `data/stocks` (Record, 896), `data/crypto` (12), `data/forex` (10), `data/markets` (17 commodities + indexes), `data/bonds` (15), `data/nse-holidays.json` (single holiday source of truth). Scoring: `lib/scoring` (29 stock scorers flat + crypto/commodity/bond/forex dirs), `lib/consensus`, `lib/gurus` (display metadata; council 20, roster 21, chanos non-scorer — pinned). Live layer: `lib/livePrice.ts` (provider resolution order: FRED → bonds → forex → Yahoo commodities → MCX-via-NSE → static), `lib/quotePath.ts` (shared cache + serve), `lib/quoteCache`. Verdicts: `lib/verdicts/*` (036/037 ledger, 039 refusals, outcomes writer). News: `lib/news/server.ts` (RSS aggregation + heuristic impact lexicon). Health: `lib/health/*` (SLOs: prices 36 h, fundamentals 96 h wall-clock).

## C. Full route inventory (probed on production, 2026-12-25)

26 user routes probed: all HTTP 200 except three explained states — `/investors` 404 (founder round-55 order: dev-only, env-gated, fail-closed C2 ✓), `/auth` 404 (only `signin`/`callback` exist; `/auth/signin` 200 ✓), `/forex/USD-INR` 404 (canonical param is the compact `USDINR` → 200 ✓). `/alerts` → 307 to `/auth/signin?next=%2Falerts` (auth-gated ✓); `/api/alerts` → 401 `Sign in to use alerts.` (fail-closed ✓). `/api/chat` POST without persona → 400 `Unknown persona` (fail-closed ✓). Search, news (231 live items), portfolio (`import`/`summary` subroutes) all functional.

## D. Instrument inventory (machine-readable: `download/evidence/audit13-inventory.json`)

| Class | Count | Fields per record | Live source | Prod state |
|---|---|---|---|---|
| Equities | 896 | 24 (symbol…bvps) | Yahoo/NSE overlay + seed placeholder | seed `seedStatus: "placeholder"` on wire; live price overlay |
| Crypto | 12 | 13 | CoinGecko | LIVE, fresh (BTC 49,257; SKY 0.044) |
| Forex | 10 | 16+ | Yahoo / ExchangeRate-API | LIVE (USD/INR 92.93; EUR/USD 1.0709) |
| Commodities | 17 | 15 | Yahoo futures / static | 7 LIVE, 1 STATIC (cotton — the P0), 9 honest UNAVAILABLE |
| Bonds | 15 | 15 | static yields (ytm served as price) | STATIC (honest) |
| Indexes | INDIAN + FOREIGN | 7 | static + nulls (#489) | reference |
| Scorers | 29 stock + 12 crypto + 9 commodity + bond/forex dirs | — | engine `rishi-merit-v1` | parity 896/0 |

## E. Numerical field inventory
Per-class field lists are in the JSON artifact (`universe.<class>.fields`); prod observations captured verbatim (`production.observations.*`) with status/source/observedAt per instrument.

## F. Discrepancies (ranked; root causes traced)

**P0**
1. **COTTON static ¢→$ (~77×)** — `COMMODITY_STATIC_USD.COTTON = 68` (ICE cents/lb) served as $68.00/lb. Root cause: unit comment admits "cents" while the table name says USD. **FIXED by PR #497 this session** (fail-first red→green, 0.68 $/lb).
2. **#494 Docker build red** — `moving200d: number | null` widening not carried into bitcoin/ethereum scorers (8 × TS18047). Owner lane must push guards (evidence comment posted: 8055760004).
3. **#495 Docker build red** — `hasLivePrice` undefined at BondDetailClient.tsx:96 (TS2304). Evidence comment posted: 8055760293.

**P1**
4. **B-31 residue: 896-record seed incoherence** — 809/828 records' price/pe diverge >50% from np/sh; mktcap/(price×sh) ratios span 0.002–5. Wire mitigations exist (D1 nulls derived eps; overlay band 50×; SeedDataBanner), but the records still carry the fields and MetricsPanel paints seed P/E first (QA "28.0x→16.4x flash"). **UNOWNED** — founder-scale decision: re-source or null the seed fundamentals (S0G-for-equities). Recommended default: extend #489's null sweep to `data/stocks` price/pe/mktcap in a dedicated PR after #489 lands.
5. **TechnicalIndicators per-field `?? 0`** — null RSI/MACD render fabricated 0-valued gauges (panel-level null is guarded; per-field is not). Adjacent to #492 (chip only) — serialize after #492, same file.
6. **News sports leakage** — 32/231 default-feed items are cricket/IPL tagged POSITIVE by the win/victory lexicon; server region filter works, the DEFAULT view doesn't exclude SPORTS. **UNOWNED** (PR-N; no branch touches `lib/news/server.ts`).
7. **Forex bid/ask precision** — spread 0.0002 rendered at 3 dp → identical BID/ASK (1.071/1.071). **UNOWNED** (PR-M remainder; #484 and #489 both touch the forex pages — serialize after both).
8. **Forex stale forwards** — static forward1M 83.60 next to live spot 92.93. Unowned; same serialization constraint.
9. **US Treasury seed bonds directionally wrong** — price>100 while ytm>coupon (4 rows). Unowned small fix (null the face prices or restate).

**P2**
10. 82 legacy `verdicts_produced` rows carry `engine_version: null` (written pre-stamper 885b252; append-only, cannot backfill — C22).
11. `"10 INR Cross Rates"` caption counts all 10 pairs incl. EUR/USD, GBP/USD (i18n `forex.inrCrossRates`, 5 locales).
12. Ingest freshness SLOs are wall-clock (36 h/96 h) with no holiday/weekend adjustment — health shows "degraded" on a legit Christmas no-op day; the reasons strings are honest but the SLO semantics could be calendar-aware.

## G. Source-by-source provenance results
- **Yahoo futures**: copper HG=F $/lb (CME spec verified: 25,000 lb contract, "U.S. dollars and cents per pound") — #493's mapping CORRECT; grains ZW/ZC/ZS quote ¢/bu and ICE cotton CT=F ¢/lb → #493's "non-copper = seed unit" fallback premise FALSE for 4 rows (latent; feeds currently UNAVAILABLE; evidence comment 8055819184 tells the owner lane the exact additions).
- **CoinGecko**: fresh LIVE, correct denominated values.
- **Static yields**: bonds serve YTM as `price` (RELIANCE_CORP 8.35) — semantics mixed with face prices on pages; #484 relabels, #495 kills equity-proxy charts.
- **Seed dataset**: `seedStatus: "placeholder"` honest on the wire; UI banners honest; the fields themselves incoherent (F-4).
- **LIVE chips**: all status-gated (Shareholding/Quarterly/LivePriceWidget honest); #492 fixes the last ungated chip (TechnicalIndicators).

## H. Formula-by-formula verification
- RSI/MACD/ADX: `test/f004.technicalReference.test.ts` — independent textbook references, 4-dp pinning — **PASS** (run this session).
- PE/EPS: `test/d1.seedTruth.test.ts` — derived-EPS-null wire contract + whole-dataset no-derivation check — **PASS**.
- Scorer parity: `score:parity` — 896 symbols × 4 entry paths, 0 mismatches — **PASS**.
- Cross-field invariants (mktcap vs price×sh): **no test exists** — gap documented; rides with the F-4 owner decision.
- Bond coupon/ytm/price direction: 11/15 coherent; 4 US rows inconsistent (F-9).

## I. Feature-by-feature functional results
All advertised surfaces have production callers (C21): alerts evaluator scheduled (vercel_cron 13:45 UTC; real run `cc7a5ffa` in `alert_runs`), chat refuses structurally, search live, portfolio import/summary present, news RSS live, screener/static, filings ingest probe-proven OFF (NSE refuses GitHub egress — honest), filings-ingest environment + service-role key sealed. Nothing NOT-WIRED found beyond the documented `registrySlice` (deliberately unwired pending founder decision — C29).

## J. Security & licensing findings
- RLS: 0 public tables without RLS; 0 TRUNCATE grants to anon/authenticated/service_role (prod, queried live).
- C22: `verdicts_produced`/`verdict_outcomes` UPDATE+DELETE triggers live; grants revoked except the documented postgres-superuser residual (RELEASE.md: PITR backstop).
- Secrets: `git ls-files` → only `.env.example`; no token patterns in code; timing-safe bearer auth on ingest (verified fail-closed against a stale secret — 401). `ALERTS_UNSUB_SECRET` set in Vercel prod (unblocks #487). `CRON_SECRET`/`QUOTES_WARM_SECRET` rotated again 02:58/03:05Z by the parallel lane — deployed; warm run 99 green.
- Licensing: founder decisions file untouched; `FILINGS_DATA_PERMISSION`/`NSE_INDICES_PERMISSION` remain `founder-confirmed; letter pending archive`; NSE quote license reference recorded. No unlicensed source used for rankings (screener.ts still parked per C29).

## K. PR & branch collision table

| PR | Branch | Token | State | Collisions | Resolution |
|---|---|---|---|---|---|
| #484 | fix/audit-p0-honesty | AUDIT | cadence-only, current | ∩#493 10 lines, ∩#494 5, ∩#495 2 | **merges first**; J/K/L rebase after |
| #489 | arena/s0g-253d79a0 | S0G | cadence-only, current | data nulls (markets/crypto/forex/bonds) — composes with #493 (nulls then units) | after #484 |
| #493 | arena/pr-j-units-commodities | PR-J | run 1499 in flight | ∩#484; LIVE_UNITS gap (4 ¢-quoted rows) — evidence posted | after #489; add ¢ entries |
| #494 | arena/pr-k-crypto-coherence | PR-K | **Docker RED** (scorers) | ∩#484 crypto pages | owner fixes scorers → after #489 |
| #495 | arena/pr-l-bonds-proxy | PR-L | **Docker RED** (hasLivePrice) | ∩#484 BondDetailClient | owner fixes → after #489 |
| #487 | arena/0889afb7 | ARENA | cadence-only | none | merges (secret set) |
| #488 | arena/8a48752d | PR-G | cadence-only, ready | none | merges |
| #490/#491/#492 | arena/pr-f-F/H/I | PR-F/H/I | **branchCheck RED** (names lack tokens) | none | rename branches (proven pattern from #489), close+reopen |
| **#497** | **fix/cotton-static-cents** | **COTTON-STATIC** | **fresh (this session)** | **none** (verified: no branch modifies the block) | **queued per C8** |

Migrations: NO open PR adds a migration (all "-"); prod ledger 036→040 applied in order (S0.6 ✓).

## L. Tests and raw outputs (at `cb393e1`, clean checkout)

- `npx tsc --noEmit` → exit 0.
- `npm run lint:ratchet` → "0 errors, 211 warnings (total 211). Baseline: 236" → exit 0.
- `npm run validate:encoding` → "✅ Encoding validation passed — no mojibake detected" → exit 0.
- `npx tsx scripts/validateStocksImpl.ts` → "Validation complete — all T12 gates passed." → exit 0.
- `npx vitest run` → **Test Files 253 passed (253), Tests 2772 passed (2772)**.
- `npm run build` → exit 0 (the one failure mid-run was my sandbox's symlinked node_modules — Turbopack hermetic-root refusal, not a repo defect; clean `npm ci` rebuilt green).
- `npm run bundle:budget` → `/ 152.8 kB`, `/stocks 155.0 kB`, `/stock/[symbol] 164.6 kB` — all OK (200 kB budget + ratchet).
- `score:parity` → "Checked 896 symbols across 4 entry paths. 0 mismatches / 0 non-finite of 896" → exit 0.
- COTTON-STATIC fail-first: RED "expected 68 to be 0.68" → GREEN "Tests 3 passed (3)" (both runs captured above in session).

## M. Unresolved blockers (OWNER_ACTION)

1. **NSE-accepted egress** for the filings ingest worker (GitHub runners time out; probe-proven; `FILINGS_INGEST_ENABLED` stays unset).
2. **Vendor letter originals** for FILINGS + NSE_INDICES archive (`letterRef` still null — founder inspection).
3. **F-4 founder decision**: re-source vs null the 896-record seed fundamentals (recommended default: extend the S0G null sweep to `data/stocks` in a dedicated PR).

## N. Ordered next work assignments

1. Merge steward (me, next C8 window ≥ 05:53Z): rerun + merge **#484** → **#489** → **#487** → **#488** (one per window, 5/5 only).
2. Owner lane (evidence comments carry exact fixes): push #494 scorer guards, #495 hasLivePrice, rename #490/#491/#492 branches (close+reopen pattern).
3. Then: #493 (+¢/bu, ¢/lb LIVE_UNITS), #494, #495 rebased post-#489, **#497** (cotton), each one per window.
4. Unowned follow-ups I recommend claiming as small tokens (in this order): `NEWS-SPORTS-FILTER` (default feed excludes SPORTS region), `FX-BIDASK-PRECISION` + `FX-FORWARDS-STALE` (after #484/#489 land), `TECH-NULL-GAUGES` (after #492), `UST-BOND-PRICE-DIRECTION` (null the 4 face prices), i18n `inrCrossRates` title.
5. F-4 waits for the founder decision (M-3) — do not start unowned.


## Post-audit addendum (05:05Z, steward duties)

- **PR #497 (COTTON-STATIC) CI: 5/5 SUCCESS** — run 1501, cadence rerun at window 04:55:36Z. Queue-ready; merges after the serialization order below.
- **#484 new head `eb68a48` diagnosed**: Playwright job fails 4/4 evidence-fixtures specs. Root cause: the `EVIDENCE_FIXTURES_ENABLED` gate is read at BUILD time (static prerender), but the flag was added only to `playwright.config.ts` (test-process env) — the smoke job's `ci.yml` env block (which builds the server) still lacks it. Exact one-line fix posted as comment 8056641436. This keeps #484's own goal intact (prod builds omit the flag → route stays 404 publicly).
- **Queue reality**: #484 → #489 → #487 → #488 hold cadence-only-clean states; #493/#494/#495 need their owners' follow-ups (¢-unit entries / scorer guards / hasLivePrice); #497 green and unblocked.
