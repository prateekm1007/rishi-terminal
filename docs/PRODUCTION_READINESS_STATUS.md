# Rishi Terminal — Production Readiness Status

**Snapshot date:** 2026-12-25  
**Audited repository:** `prateekm1007/rishi-terminal`  
**Baseline checked:** `main` at `cb393e10201733475510b1d5cde8d2cd00a90fb3`  
**Main commit time:** 2026-12-25 03:53:15 UTC  
**Roadmap:** [PRODUCTION_READINESS_ROADMAP.md](./PRODUCTION_READINESS_ROADMAP.md)  
**Status type:** dated evidence snapshot; recheck all live references before using it as current status.

## 1. Executive status

**Assessment:** PROVISIONAL MATURITY ESTIMATE

**Current estimate: 4.7/10. Production 10/10 certification: NOT GRANTED.**

The estimate is a weighted engineering/product-readiness assessment, not an empirical investment-performance score and not a claim that every route or instrument has been tested. It is deliberately provisional. The full category rationale is below.

The repository has a comparatively strong governance and engineering foundation. The critical gap is that financial data and market labels still have material correctness defects, active fixes are not all release-ready, and complete current production proof is not established.

## 2. Weighted current score

| Dimension | Weight | Current | Weighted points | Evidence-based reason |
|---|---:|---:|---:|---|
| Financial data integrity and provenance | 25% | 3.0 | 0.75 | Canonical provenance/sourced contracts exist, but live QA surfaced unit, currency, denominator, partial aggregation, bond identity and liveness defects in active PRs. Whole-field reconciliation is not complete. |
| Quantitative correctness and research validity | 15% | 5.0 | 0.75 | Canonical scoring/formula infrastructure and extensive tests exist; recent nullable-data changes exposed unhandled consumers, and independent point-in-time/OOS acceptance is not established here. |
| Product functionality and UX | 15% | 5.0 | 0.75 | Broad routes and features exist; complete authenticated end-to-end acceptance of every advertised workflow is not evidenced by this snapshot. |
| Data infrastructure and ingestion | 10% | 5.0 | 0.50 | Shared quote/data infrastructure and scheduled paths exist; rights, source coverage, point-in-time fundamentals, filings and some benchmarks remain partly pending or NOT WIRED. |
| Security, privacy and legal controls | 10% | 5.5 | 0.55 | Postgres/RLS and security invariants run in CI; independent staging Supabase is absent, some permissions await archived instruments and dependency risk requires triage. |
| Reliability and operations | 10% | 4.0 | 0.40 | CI, Lighthouse and Playwright controls exist, but recent runs have cadence failures/skipped jobs, and a 30-day unattended production proof is not present in this snapshot. |
| Grounded AI intelligence | 5% | 5.0 | 0.25 | A bounded canonical AI/tool/evidence/grounding architecture is documented; this snapshot does not independently prove every advertised AI workflow end to end under production conditions. |
| Engineering governance and delivery | 10% | 7.5 | 0.75 | Constitution C1–C33, branch/PR gates, merge cadence and strong audit discipline exist; current PR volume, old-base PRs and stale status reporting reduce operational clarity. |
| **Total** | **100%** |  | **4.70/10** | **Provisional; hard gates remain open.** |

The score must be recalculated from fresh evidence at each review. An unresolved P0 defect caps the readiness decision regardless of the numeric score.

## 3. Repository and governance baseline

- `main`: `cb393e10201733475510b1d5cde8d2cd00a90fb3`.
- Main commit: `feat(TODAY-NIFTY): the licensed Nifty 50 candidate set, refusal backoff, ledger rankings (mig 039)`.
- Constitution: v3; C1–C33 apply.
- `AGENT.md`: mandatory preflight, all-open-PR collision census, branch ownership, separate Actions/Vercel status and concise handoff.
- `docs/FOUNDER_DECISIONS.md`: single live founder/licensing decisions register.
- `docs/INTELLIGENCE_ROADMAP.md`: remains the master AI architecture sequence; do not create a competing AI system.
- `docs/ROADMAP-STATUS.md`: header says last updated 2026-10-12. Its task statuses are historical until individually revalidated against current main and evidence.
- `docs/PROVENANCE.md`: generated snapshot dated 2026-12-24; route classifications below.

## 4. Current repository/PR queue

The duplicate-PR gate output captured in the PR-K CI run reports **25 open PRs audited, 22 tokened, 0 task-token collisions**. Three open PRs had no task token. This is evidence from that run, not a substitute for a fresh census.

| PR | Current task | Snapshot disposition |
|---|---|---|
| #495 | Bond instrument/yield/history honesty | Open; Docker production build failed with TypeScript `hasLivePrice` undefined in `components/bonds/BondDetailClient.tsx`; Postgres/RLS job passed; C8 gate failed; later jobs skipped. |
| #494 | Crypto coherence and nullable 200D MA | Open; Docker production build failed because nullable `moving200d`/technical-edge values were not handled by all consumers; Postgres/RLS job passed; C8 gate failed; later jobs skipped. |
| #493 | Commodity unit/currency/52W honesty | Open; latest observed head `1186e89d11cac2d989e157dd09e89993e5901703`; Docker image build passed and Postgres/RLS passed; Lint/typecheck/test/validate job failed at C8 cadence gate, so Lighthouse and Playwright were skipped. |
| #492 | TechnicalIndicators LIVE label/provenance | Open; current-base PR; full acceptance not established in this snapshot. |
| #491 | snapshotBatch through canonical scoring gate | Open; current-base PR; full acceptance not established in this snapshot. |
| #490 | Nullable change vs changePercent24h | Open; current-base PR; full acceptance not established in this snapshot. |
| #489 | Null seed numerics and scorer guards | Open; current-base PR; review all dependent consumers. |
| #488 | History unavailable semantics | Open; current-base PR; verify complete gate. |
| #487 | Client IP trust, unsubscribe POST, test ports, migration gate and CSP | Open; current-base PR; security review required. |
| #484 | P0 honesty sweep | Open; current-base PR; verify all downstream consumers and all routes. |

The remaining 15 open PRs in the captured census were older work (#444, #430, #421, #407, #406, #405, #390, #374, #362, #361, #358, #357, #350, #348 and #347) whose base SHA was `4473668813f44f9177e34fe2f220695c8660280f`, not the current main SHA. They need explicit stale-base disposition: rebase/reuse, close as superseded, or keep only with a documented reason. Do not assume their code is present on current main.

The active `arena/*` branch census contained 14 heads at this snapshot. Recheck all branches before leasing any task.

## 5. Current financial-data/provenance evidence

### Route classification

`docs/PROVENANCE.md` reports a generated snapshot dated 2026-12-24:

| Classification | Routes |
|---|---:|
| Seed (with SeedDataBanner) | 5 |
| Sourced | 13 |
| Static editorial | 1 |
| None | 18 |
| **Total classified routes** | **37** |

The five seed-labelled routes are `/`, `/chat`, `/lab`, `/stock/*` and `/stocks`. Labels are a necessary honesty control; they do not prove that every individual field or derived result is correct. The 13 sourced routes still require field-by-field source, unit, period, freshness and whole-response verification.

The provenance generator must be rerun after relevant route/import changes. Do not hand-edit its generated output.

### Concrete data-integrity defects in the active queue

- **Commodities:** #493 records a COMEX copper live quote in `$/lb` displayed alongside a seed `$/ton` label; MCX rows had a dollar prefix despite Indian rupee denomination; static 52-week ranges were being clamped against out-of-range live observations. On the latest checked #493 head, Docker and Postgres/RLS jobs passed, but C8 blocked the required validation job and caused later Lighthouse/Playwright jobs to skip.
- **Crypto:** #494 records SKY's stale MKR-era 200-day average being compared with the post-redenomination SKY price; a partial market-cap sum that could be lower than BTC alone; and a sub-$1B value displayed as `$0.0B`. Its Docker build failed TypeScript checks in `components/crypto/CryptoDetailClient.tsx`, `lib/scoring/scorers/crypto/bitcoin.ts` and `ethereum.ts` after the field became nullable.
- **Bonds:** #495 records issuer-equity history being shown as a bond history, a static yield labelled as a live price, a missing percent unit and an unbadged matured instrument. Its Docker build failed with `TS2304: Cannot find name 'hasLivePrice'` in `components/bonds/BondDetailClient.tsx`.
- These are active PR reports plus CI evidence. They are not yet claims that the fixes have merged or reached production.

### Licensing and provider decision state

- `lib/licensing.ts` records `PRICE_DATA_LICENSE.status = "licensed"` for NSE quote API scope under letter reference `NSE/MD/DATA/PERM/2026/0847`, with attribution and usage conditions.
- `docs/FOUNDER_DECISIONS.md` says the archive artifact for that reference was not verified in the checkout used for this snapshot. Verify the actual instrument and archive before recording independent legal-evidence closure.
- NSE/BSE filings and shareholding permission, and NSE Indices permission, are recorded in code as `founder-confirmed; letter pending archive` (2026-12-23), with `letterRef: null`. Do not describe those letters as inspected.
- `NIFTY_500_TRI_BENCHMARK` in `lib/licensing.ts` remains `status: "unavailable"`, `source: null`; `nifty500TriSeries()` returns null. The permission record is not a connected feed.
- The filings permission and NSE Indices permission are documented as NOT WIRED (C21) until actual production consumers exist.
- Preserve the source-specific limits in `docs/DATA_PROVIDER_MATRIX.md`; permission for one feed or use case does not automatically grant another.

## 6. CI, build and dependency evidence

- Latest inspected #493 run: GitHub Actions run `51723306688`. Migrations & RLS: success. Docker Space image: success. Lint/typecheck/test/validate: failure at the C8 deploy cadence gate. Lighthouse: skipped. Playwright: skipped. This is **not** a code-test pass; the required validation and browser jobs did not execute.
- #494 run `51723058154`: Postgres/RLS: success; Docker image: failure on nullable TypeScript values; Lint/validation job: C8 cadence failure; Lighthouse/Playwright: skipped.
- #495 run `51722753358`: Postgres/RLS: success; Docker image: failure on undefined `hasLivePrice`; Lint/validation job: C8 cadence failure; Lighthouse/Playwright: skipped.
- The C8 gate failure is a deliberate merge-control result, not a product-code test failure. It must not be bypassed. Re-run the remaining required gates after the safe merge window and current-base recheck.
- Docker dependency installation output reported 22 vulnerabilities: 2 low, 11 moderate, 7 high and 2 critical. This requires a lockfile-based reachability/impact audit and bounded fixes; it does not justify blind bulk upgrades.
- The Postgres/RLS CI job has passed on the cited #493/#494/#495 runs. This does not substitute for a real independent staging Supabase integration environment.
- Recent runs show downstream gates skipped. The status updater must distinguish `PASS`, `FAIL`, `BLOCKED` and `SKIPPED` per job.

## 7. Environment and production proof

- `docs/RELEASE.md` records that the staging Supabase project does not exist. Staging and previews are intentionally database-less until a separate project is provisioned; production drills are stopped. Do not wire staging to production.
- Production `/api/version` was not independently reconciled against the main SHA during this documentation snapshot. Therefore deployment-to-main identity is **UNVERIFIED**, not pass.
- A complete current production route-by-route authenticated browser run was not performed for this snapshot.
- No 30-day unattended acceptance artifact was verified for this snapshot.
- Production readiness is therefore not certified.

## 8. Phase status at this baseline

| Roadmap phase | Status | What is proven / what remains |
|---|---|---|
| Phase 0 — release and queue control | PARTIAL | Governance and collision gates exist; 25 open PRs, 15 older-base PRs, current CI cadence failures and skipped downstream checks remain to reconcile. |
| Phase 1 — financial truth | PARTIAL / P0 OPEN | Provenance and sourced contracts exist; concrete cross-asset defects are recorded in #493–#495; full instrument-field census and reconciliation not complete. |
| Phase 2 — data infrastructure | PARTIAL | Shared quote/data infrastructure exists; source-specific permission and integration gaps remain, including pending archived letters and NOT WIRED feeds. |
| Phase 3 — quantitative correctness | PARTIAL | Canonical scoring and formula test infrastructure exist; all current consumers of nullable/unavailable data must pass; full independent point-in-time and out-of-sample acceptance is not established. |
| Phase 4 — product completeness | PARTIAL / UNVERIFIED | Many product routes exist; full advertised workflow-by-workflow authenticated E2E proof not established. |
| Phase 5 — security/legal | PARTIAL | Postgres/RLS CI is active; independent staging DB absent; permission archives and legal acceptance must be handled strictly by their recorded authority. |
| Phase 6 — reliability/observability | PARTIAL | CI, Lighthouse and Playwright gates exist; latest required jobs are failing or skipped; production SHA, SLO and sustained run are unverified. |
| Phase 7 — independent certification | NOT STARTED | No accepted 30-day run or final independent production certification. |

## 9. Immediate next execution order

1. Recheck current `main`, all open PRs, changed files, migration numbers and active arena branches.
2. Repair #494 nullable-consumer TypeScript failures; add regression tests for every consumer of `moving200d: number | null` and nullable technical-edge values.
3. Repair #495 undefined `hasLivePrice`; add route/component behaviour tests for STATIC, LIVE, null and matured bond cases.
4. Re-run #493 required validation after C8 permits; scrutinize provider unit metadata for every commodity, not only copper; prove source symbol, unit, currency and contract multiplier.
5. Reconcile #489–#492 with #484 and the full P0 honesty scope; avoid duplicate or overlapping implementations.
6. Triage the 22 dependency advisories from the Docker install output, prioritizing the 2 critical and 7 high findings by reachability and runtime exposure.
7. Produce a complete generated financial-field inventory, then independent source/formula validation across the entire declared instrument universe.
8. Create the independent staging database only through an authorized account action and keep production isolated.
9. Reconcile production `/api/version`, run positive-control route probes and record the actual production SHA.
10. Advance the phase gates only with evidence. Start the 30-day unattended run only after ingestion, monitoring and product smoke paths are actually operating.

## 10. Automation and delegation contract

Routine repository work is delegated to the AI engineering loop: discovery, branch/PR census, issue classification, coding, tests, evidence capture, PR creation, CI monitoring, merge preparation, post-deploy proof and status regeneration.

The independent Auditor is read-only. The Builder cannot approve its own work. The Merge Steward is the only merge authority and must enforce C8, C11–C16, migration order and current-base checks.

Provider grants, external contracts, counsel opinions, account-owner identity assertions and irreversible billing/spend decisions remain typed authority gates. Agents must prepare the exact action/evidence and perform all permitted API work, but never invent approvals or write an authorization record that has not been granted.

## 11. Snapshot limitations

This file is a snapshot anchored to `cb393e10201733475510b1d5cde8d2cd00a90fb3`. PR status, branch tips, CI runs, deployment SHA, provider state and live production behaviour can change. Before acting on any row, re-fetch the relevant source. This document must be updated by the automated status workflow after material state changes; historical evidence must remain immutable.

## 12. External consultant blueprint intake — 2026-12-25

**Source:** Owner-supplied rishi_terminal_competitor_dive_winning_product_blueprint.html, titled *Rishi Terminal — Competitor Dive & Winning Product Blueprint*.

**Disposition:** INTAKE RECORDED — NOT INDEPENDENTLY VERIFIED. This is an external consultant's route-level assessment and product proposal. It is not a code audit, production acceptance report, market study, or authority to change licensing, pricing or monetisation decisions. The source's assertions about live observations, competitor weaknesses and target scores must not be repeated as current facts without independent evidence. The original HTML remains the conversation upload; this status entry records its intake but does not claim the source artifact was archived in Git.

### Consultant assertions awaiting reproduction

| Surface | Consultant-reported issue | Current disposition in this intake |
|---|---|---|
| /stock/360ONE | Header/chart/KPI divergence, stale-vs-LIVE conflict and no filings/evidence tab | UNVERIFIED — reproduce against current deployed SHA |
| /crypto/BTC | Aggregate-cap/volume inconsistency, 200D/ATH mismatch, missing persona/chart | UNVERIFIED — reproduce against current deployed SHA |
| /commodities/GOLD | Currency/unit/range/breakeven inconsistencies | UNVERIFIED — reproduce against current deployed SHA |
| /bonds/RELIANCE_CORP | Issuer-equity proxy history and ambiguous yield/price labelling | UNVERIFIED — reproduce against current deployed SHA |
| /forex/GBPUSD | Bid/ask/mid/spread mismatch and consensus/no-verdict conflict | UNVERIFIED — reproduce against current deployed SHA |
| /stocks, /pulse, /lab, /news | Search pagination, layout collisions, unstable loading, date/content and workflow-scope concerns | UNVERIFIED — reproduce against current deployed SHA |

The consultant recommends a common three-zone asset-detail layout (canonical observation header; Overview chart and key facts; Proof and Action area), full-universe search, class-specific correctness contracts, more stable loading/responsive layouts, explainable mood/scorecard outputs and filing/tripwire/ledger differentiation. The roadmap incorporates these as PRR-4A tasks, subject to existing Phase 1, Phase 2, Phase 3 and Constitution gates.

### Roadmap disposition

- Phase 4A is BACKLOG / NOT STARTED. No consultant defect is marked fixed or independently reproduced by this intake.
- The product-readiness score remains the historical 4.7/10 estimate from the original cb393e1 snapshot; this consultant input does not change or validate that score.
- The consultant's illustrative axis scores and targets are not adopted as acceptance metrics.
- Saffron Editorial, Emerald Pulse and Royal Midnight remain design prototypes to compare; no theme is selected by this intake.
- Ad-free remains a consultant positioning hypothesis, not a recorded founder monetisation/pricing decision.
- Filings, tripwires, market-mood and public scorecard work remains subject to real production callers, source permissions, evidence requirements, append-only constraints and C21/C31–C33. A mock or UI affordance is not completion.

**Next exact work:** after the current PR queue and financial-data P0s are reconciled, execute PRR-4A.1 on the current production SHA, publish route-by-route raw evidence, then assign disjoint repair tasks. Do not start broad visual redesign before financial coherence is accepted.

## 2026-12-25T14:35Z — PRR-0.4 census and acceptance refresh (on `a358991`)

Refreshed to `main` = `a3589913e6516e9c06d73bd23f444dd2f9d1e73f`. Re-derive every
line at the start of an execution session; this snapshot is a dated record, not
standing truth (C24, C30).

### Merged today, in order (production-relevant unless marked exempt)

| merge | SHA | lane | note |
|---|---|---|---|
| #503 | `0c9cbde` | c92340bb | C35 STATIC reference channel separation |
| #504 | `2d4cd34` | 5f8a89ab | docs-only (exempt) |
| #502 | `c73d997` | 7370195a | S0G null-seed successor |
| #507 | — | 2f42662c | docs-only handoff (exempt) |
| #510 | `c4305c0` | 261db1d8 | root/global error boundaries |
| #512 | `5bb18ce` | 3ab4feca | docs-only ledger (exempt) |
| #514 | `1719e95` | 3ab4feca | cotton STATIC `0.68 $/lb` (successor to #497) |
| #516 | `65a7f08` | 3ab4feca | index strip, migration renumbered to 041 (successor to #444) |
| #505 | `17f89f5` | c92340bb | commodity detail gated on an observation — C6 evidence, not C6 acceptance |
| #515 | `8aa2c7a` | c4a5b505 | docs-only ledger (exempt) |
| #518 | `76e2b55` | 3ab4feca | docs-only (exempt) |
| #517 | `a358991` | c783b093 | **P0 movers session gate** (successor to #508) |

### PRR-0.4 — open-PR census (26 open at 14:25Z) and conflicts

Six shared-file collisions, each needing a serialised lane:

| file | PRs | order |
|---|---|---|
| `app/api/gurus/route.ts` | #494, #509 | #509 first (P1 sweep), then #494's status gate |
| `lib/livePrice.ts` | #500, #509 | #509 first; #500 (market cap) after |
| `app/crypto/page.tsx` | #494, #500 | #494 first, #500 after |
| `app/api/history/route.ts` | #488, #495 | serialise; bond history must not reuse issuer-equity history |
| `scripts/ci/postDeploySmoke.mjs` | #508 (closed), #511 | #511 alone once rebased |
| `components/screener/StockTable.tsx` | #358, #421 | TanStack table (#421) after #358's seed work |

Closed this session as superseded: **#508** (its work landed as #517) and **#519**
(a duplicate carry of the same P0, closed 14:17:15Z). Stale and needing a
refresh before any CI claim: **#496** (base `c73d997`; this file is its refresh),
**#511** (BEHIND, conflicting), plus the long-tail PRs #347–#430 whose bases
predate today.

### Migrations

No open PR carries a migration. `main` holds `037_verdict_ledger_append_only`
(plus the frozen duplicate 030 pair) and `041_market_index_strip`. **#444 is
closed.** The next candidate prefix is **042**, and it may be reserved only after
a fresh scan of `main` and every open PR at that moment — 042 is not assumed free.

### Acceptance register (10/10) at 14:35Z

| item | state | why |
|---|---|---|
| 1 observations instrument-correct and state-labelled | PARTIAL | commodity detail now gated (#505); list card `⚡ LIVE` (#493), crypto/bond detail predicates (#494/#495) still open |
| 2 derived numbers have formulas and reference tests | PARTIAL | 52-week position now withheld across incompatible scales; #500's market-cap total open |
| 3 no seed data drives a verdict | PASS locally, unverified in production | null-seed contract merged (#502); FD-33 still unrecorded |
| 4 advertised workflows have real callers | PARTIAL | P0 movers gate merged (#517) |
| 5 fail-closed critical paths | PARTIAL | C40/C41 unmet |
| 6 CI gates execute, skips visible | PASS | cadence-only runs are recorded as skips, never passes |
| 7 production serves the intended SHA | **FAIL** | `/api/version` = `c73d997`; #510/#514/#516/#517/#518 undeployed; Vercel 402 `DEPLOYMENT_DISABLED` |
| 8 monitoring | NOT ESTABLISHED | ingest stalled since 23/24 Nov with no alert |
| 9 recovery exercised | NOT ESTABLISHED | C40 PITR/RTO/RPO pending founder authority |
| 10 30-day unattended run | NOT STARTED | foundations unmet |

### Issue → acceptance map (requested)

- **#363** (value, unit, source, as-of and state on every row) → item 1. Still open; #493/#494/#495/#500 are its carriers.
- **#364** (honest demo path spec) → item 4.
- **#365** (activation events, counsel wording pending) → item 8's instrumentation prerequisite; blocked on founder wording.
- **#366** (Today view + "tracking since") → items 1 and 4; the P0 session gate (#517) is the prerequisite it now has.

### Production truth, unchanged by any merge here

Ingestion has been stalled since 2026-11-23 (prices) / 2026-11-24 (fundamentals)
because Vercel returns **402 `DEPLOYMENT_DISABLED`** to function execution; every
merge since then is undeployed. `MERGED ≠ DEPLOYED ≠ LIVE ≠ ACCEPTED`. FD-33 has
no recorded ACCEPT/DECLINE; FD-23 remains in effect; `QUEUE_STATE` is still
outside the repository (C26 open).
