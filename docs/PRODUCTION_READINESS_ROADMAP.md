# Rishi Terminal — Production Readiness Roadmap (10/10)

**Task token:** PRR  
**Snapshot baseline:** `main` at `6621d867b6e9d80dcec04acf7a9116dd0e08ddcb` (2026-12-25 19:58:45Z, PR #527; refreshed 2026-12-25T20:1xZ — see `docs/evidence/prr-baseline-6621d86-2026-12-25/CENSUS.md`; Step-1 live probes, acceptance register and 24-PR classification at 2026-12-26T02:11Z in the status companion §13, deployment to this SHA verified via `/api/version`); previous baseline `a3589913e6516e9c06d73bd23f444dd2f9d1e73f` (2026-12-25 14:21:23 UTC) — refreshed from `cb393e1` on 2026-12-25T14:35Z; the previous baseline and its 4.7/10 estimate are historical, see the status companion and §10 addendum below
**Status companion:** [PRODUCTION_READINESS_STATUS.md](./PRODUCTION_READINESS_STATUS.md)  
**Governing law:** [CONSTITUTION.md](../CONSTITUTION.md)  
**AI architecture authority:** [INTELLIGENCE_ROADMAP.md](./INTELLIGENCE_ROADMAP.md)  
**Current licensing and founder decisions:** [FOUNDER_DECISIONS.md](./FOUNDER_DECISIONS.md) and [DATA_PROVIDER_MATRIX.md](./DATA_PROVIDER_MATRIX.md)

## 1. Purpose and authority

This document defines the product-level route from the audited repository baseline to a world-class, production-grade financial intelligence terminal.

It is an **acceptance and delivery overlay**, not a replacement for existing governance or architecture:

- `CONSTITUTION.md` remains the engineering law. Its C1–C42 controls and applicable appendices prevail over this roadmap.
- `docs/INTELLIGENCE_ROADMAP.md` remains the sequencing and architecture authority for the intelligence programme. Its canonical insight contract, temporal memory, event/materiality, cache, grounding and AI loop must be reused.
- `docs/FOUNDER_DECISIONS.md` remains the single live register for founder orders and licensing status.
- `docs/DATA_PROVIDER_MATRIX.md` remains the source-by-source provider and rights register.
- `docs/ROADMAP.md` is historical programme material. `docs/ROADMAP-STATUS.md` is an older status register and must not be treated as the current December 2026 snapshot without fresh evidence.
- `docs/PRODUCTION_READINESS_STATUS.md` records the dated current-state evidence for this roadmap. It is not a substitute for rechecking `main`, open PRs, deployments and CI at the start of each execution session.

The product north star remains the Constitution's: **every material claim must be sourced, every thesis must have falsifiable conditions and tripwires, and every scored judgment must be measured against what happened next.**

## 2. Definition of 10/10

10/10 does not mean that every provider is always available or every metric is populated. It means every displayed value is trustworthy, every absence is explicit, every feature behaves as advertised, and every failure is detected and handled safely.

A 10/10 release must satisfy all of the following:

1. Every displayed financial observation is instrument-correct, source-attributed, timestamped, correctly denominated and correctly labelled as live, delayed, cached, reference, derived or unavailable.
2. Every derived number has a documented formula, traceable inputs, explicit period and currency/unit rules, and independent reference tests.
3. Every ranking or score uses admissible data, a versioned methodology and the canonical scoring gate. Seed/placeholder data never drives a verdict.
4. Every advertised user workflow has a real production caller and a successful end-to-end test. Test-only helpers are `NOT WIRED`.
5. All critical data, security, persistence and authorization paths fail closed and have negative tests.
6. CI executes the required gates; downstream skips are visible and cannot be reported as passes.
7. Production is demonstrably serving the intended deployment-relevant `main` SHA, and positive-control smoke tests pass against that deployment.
8. Automated monitoring detects stale data, broken providers, job failures, unusual errors, security events and performance regressions.
9. Recovery, backup restoration, account isolation and incident procedures have been exercised with evidence.
10. A 30-day unattended operational run passes its pre-registered acceptance criteria.
11. Legal, licensing and data-retention claims are supported by the actual recorded instrument or external written approval; the system never infers permissions.
12. The independent Auditor accepts the evidence. The Builder never self-certifies.

**Hard cap:** an unresolved P0 defect in financial-data integrity, security, user-data isolation, misleading live claims, or production release integrity prevents a 10/10 rating regardless of the weighted average.

## 3. Maturity scoring model

The score is an engineering/product-readiness assessment, not an investment-performance rating. It is provisional until the Auditor has evidence for every category. A category cannot score above 5 solely because code or tests exist; it needs working end-to-end evidence. A category cannot score 10 while an applicable critical acceptance gate is open.

| Dimension | Weight | 10/10 evidence |
|---|---:|---|
| Financial data integrity and provenance | 25% | Full instrument/field inventory reconciles; every field is sourced and correctly labelled or explicitly unavailable; no unexplained discrepancies |
| Quantitative correctness and research validity | 15% | Independent golden references, edge-case and property tests; no look-ahead; reproducible scoring; honest out-of-sample evaluation |
| Product functionality and UX | 15% | Every advertised workflow passes route-level and authenticated end-to-end tests, including adverse states |
| Data infrastructure and ingestion | 10% | Licensed/approved sources, idempotent ingestion, point-in-time history, quarantine, second-source reconciliation and measured freshness |
| Security, privacy and legal controls | 10% | Independent threat review, RLS/tenant isolation, recovery tests, data-rights and legal scope evidence |
| Reliability and operations | 10% | Defined SLOs, alerting, safe failover, incident/recovery drills and sustained production evidence |
| Grounded AI intelligence | 5% | One bounded canonical loop, source-backed claims, refusal/uncertainty correctness, evaluation and production-path proof |
| Engineering governance and delivery | 10% | Current documentation, clean branch/PR ownership, green blocking CI, safe deployment, audit-ready evidence and no self-certification |
| **Total** | **100%** | **All category and hard gates accepted** |

The initial numeric baseline and the evidence/limitations behind it are in the status companion. Recompute the score only from fresh evidence. Do not use subjective completion percentages or average away a P0.

## 4. Delivery principles

- **Truth before coverage:** do not make a field available merely to fill a card.
- **One canonical path:** extend the existing security master, quote cache, sourced types, scoring registry, AI router, evidence/grounding model and migration system.
- **No shadow architecture:** do not add a parallel provider router, score engine, provenance vocabulary, AI loop or state store.
- **Whole-dataset verification:** tests cover every current record and every relevant response field, not a hand-picked sample.
- **Independent expected values:** expected calculation outputs must not be generated by the implementation under test.
- **Fail closed:** missing, stale, malformed, incompatible or unlicensed inputs cannot silently become zero, neutral, live or a positive verdict.
- **One task, one owner, one branch, one PR:** comply with C7 and C11–C16. Parallel work is allowed only with disjoint file scopes and one Merge Steward.
- **C8 remains binding:** at most one production-relevant merge per hour. Documentation-only changes do not owe a production deployment.
- **No unreviewed migrations:** reserve migration numbers across `main` and every open PR; declare deployment order.
- **No silent legal decisions:** preserve the exact status in the founder decision and licensing registers.
- **No manual work for routine engineering:** automate discovery, tests, evidence, PR preparation, deployment verification and status updates through the connected repository and CI systems. External acts requiring a legally accountable person's signature, a provider's written grant, or account-level authority are explicit exception gates; agents prepare the evidence and perform all permitted follow-through but never fabricate approval.
- **No self-certification:** the Builder supplies evidence; the independent Auditor decides whether each gate closes.

## 5. Phase plan and acceptance gates

### Phase 0 — Establish a clean delivery baseline

**Outcome:** one reconciled execution queue and a reliable release process.

Work:

- **PRR-0.1 — Baseline and ownership census.** At every session, fetch/prune remote state, record exact `origin/main` SHA, list every open PR and all active `arena/*` heads, identify task-token and file-scope collisions, and record old-base branches.
- **PRR-0.2 — Active PR reconciliation.** Inspect the complete diffs, migration numbers, CI jobs, comments and evidence for the existing data-integrity queue. Reuse existing work; close/supersede duplicates only under the repository's rules and with traceable handoff.
- **PRR-0.3 — Release-gate integrity.** Verify that typecheck, lint/ratchet, tests, migrations/RLS, security, build, Lighthouse and Playwright are actually run. A preceding failure that skips later jobs is a failed/incomplete gate, not a partial pass.
- **PRR-0.4 — Dependency risk.** Produce a lockfile-based dependency audit, classify direct/transitive and reachable/not-reachable issues, upgrade in bounded PRs, and rerun full CI. Never run a blind bulk `npm audit fix`.
- **PRR-0.5 — Current status automation.** Generate this status companion from machine-readable PR, CI, provenance, provider-health and deployment evidence; retain the source SHA and generation time. Human-authored commentary must not overwrite generated facts.

**Exit gate:** one current baseline; every open task has an owner, token, target files and disposition; no unresolved collision; required CI jobs run on a current-base candidate; no critical failure is hidden behind skipped jobs; production SHA is reconciled or explicitly recorded as unverified.

### Phase 1 — Financial truth and complete provenance

**Outcome:** every material value is explainable from source to screen.

Work:

- **PRR-1.1 — Instrument master audit.** Determine the real universe from the canonical registry and verified exchange/security-master data. Do not assume historical advertised counts are still correct. Verify symbol, ISIN/instrument identity, exchange, contract, aliases, listing/maturity state and corporate-action lineage.
- **PRR-1.2 — Financial field census.** Build a machine-readable inventory of every financial number rendered by every route and endpoint. Capture route/component, instrument, field, raw input, output, source/provider, source symbol, currency, unit, period, observation time, retrieval time, status and formula/version.
- **PRR-1.3 — Observation contract.** Reuse/extend the canonical sourced/observation types. Validate value, unit, currency, instrument, provider and timestamp as one coherent record. A quote and its label must derive from the same observation.
- **PRR-1.4 — Equity fundamentals.** Validate all current equity records, not only a sample: EPS, P/E, market cap, EV, ROE, ROCE, OPM, NPM, growth, leverage, cash flow, dividend, promoter/institutional ownership and filing period. Use sector-appropriate metrics; banks must not receive industrial D/E, OPM or FCF interpretations.
- **PRR-1.5 — Cross-asset truth.** Validate every crypto, FX, commodity, bond and index record against its actual provider/instrument denomination. Verify contract multiplier, quote convention, redenomination, currency, maturity and history identity.
- **PRR-1.6 — Macro truth.** Every macro figure must carry its observation period, release date, source, revision status and units. Do not mix fiscal years, calendar years, quarter periods or release dates in one current regime without explicit treatment.
- **PRR-1.7 — Whole-response invariants.** Check all displayed/returned fields, aggregates and derived classifications. Partial input sets return null/unavailable unless partial coverage is explicitly defined and labelled.
- **PRR-1.8 — Provenance UI.** Every market number has a discoverable source, original as-of time and state; stale/reference/unavailable data cannot display live styling.

**Exit gate:** all routes and financial values have been enumerated; all instrument-field pairs pass independent source/unit/currency/time checks or render explicitly unavailable; no unexplained cross-field discrepancy remains; all seed surfaces are honestly labelled and excluded from verdict/ranking logic.

### Phase 2 — Reliable data platform

**Outcome:** trustworthy observations arrive, persist and reconcile without manual repair.

Work:

- **PRR-2.1 — Provider and licensing register.** Reconcile each provider's technical capabilities with the actual written display, storage, calculation, commercial-use and redistribution rights in `docs/DATA_PROVIDER_MATRIX.md` and `docs/FOUNDER_DECISIONS.md`. A founder confirmation marked letter-pending is not an inspected letter.
- **PRR-2.2 — Security master and corporate actions.** Complete identifier mapping, history, delistings, splits, bonuses, dividends, mergers and adjusted-series golden fixtures.
- **PRR-2.3 — Idempotent price ingestion.** Build/verify approved EOD and permitted intraday feeds, trading-calendar gap detection, retry safety, deduplication and immutable source timestamps.
- **PRR-2.4 — Point-in-time fundamentals.** Store period end, filed-at date, restatements, units and source; prevent look-ahead by returning only information available at the requested historical as-of date.
- **PRR-2.5 — Shareholding and filings.** Wire only the approved filings/shareholding source. Verify fetched document bytes, hashes, publication dates and extracted claims under C31–C33. Keep unimplemented permission records NOT WIRED.
- **PRR-2.6 — Validation and quarantine.** Reject impossible values, suspicious jumps, wrong units, stale data and source conflicts before they reach user surfaces.
- **PRR-2.7 — Independent reconciliation.** Compare against a separately licensed/approved reference source. Store mismatch reason and resolution, not just a green status.
- **PRR-2.8 — Freshness SLO and outage behaviour.** Define explicit per-source/per-field freshness thresholds, alert on violations, and prove that every market route renders a truthful unavailable state during provider outages.
- **PRR-2.9 — Unattended ingestion.** Prove scheduled execution, idempotency, gap recovery, job health and alerting. The 30-day clock starts only after the accepted provider and ingestion paths are genuinely running.

**Exit gate:** approved source/rights evidence is current; no unexplained price/fundamental gaps in the declared universe; point-in-time and corporate-action tests pass; provider outages fail closed; scheduled jobs run unattended; 30 consecutive days of accepted ingestion/freshness evidence complete.

### Phase 3 — Quantitative correctness and research validity

**Outcome:** scores, indicators and verdicts are reproducible, calibrated and honestly evaluated.

Work:

- **PRR-3.1 — Formula registry.** Inventory every named formula and its inputs, units, periods, missing-data policy and version.
- **PRR-3.2 — Independent golden fixtures.** Validate P/E, EV/EBITDA, ROE, ROCE, margins, CAGR, free cash flow, RSI, MACD, ADX, FX cross-rates, commodity conversions, YTM, duration, portfolio P&L/XIRR and every other exposed calculation against independent references.
- **PRR-3.3 — Edge/property tests.** Cover nulls, zero denominators, negative earnings/equity, insufficient history, splits, dividends, redenomination, rounding, overflow, NaN/infinity, duplicates and out-of-order observations.
- **PRR-3.4 — Scoring parity.** Keep the single canonical scoring engine. Test all 20 scored investor models; preserve the 21-persona display rule with Jim Chanos chat-only. Verify weights, normalization, sectors, admissibility, missing-data refusal, score bounds and explanation parity.
- **PRR-3.5 — Model versioning.** Persist score engine version, methodology version and full admissible input snapshot with each verdict.
- **PRR-3.6 — Historical evaluation.** Use point-in-time data with survivorship/look-ahead controls, transaction costs, slippage, dividends applied consistently, benchmark comparability, drawdown and regime analysis.
- **PRR-3.7 — Out-of-sample validation.** Freeze evaluation sets and acceptance thresholds before tuning. Report failures and missing outcomes; never select only successful calls.
- **PRR-3.8 — Track-record integrity.** Keep verdicts and outcomes append-only; preserve losses, refusals and missing results. No public performance claim before required legal review.

**Exit gate:** every exposed formula has independent fixtures; every scorer has parity and failure tests; no seed-derived verdict exists; point-in-time and out-of-sample evaluation is independently reproducible; immutable outcomes are complete enough to support only the claims actually made.

### Phase 4 — End-to-end product completeness

**Outcome:** every advertised product workflow works for real users, including failure states.

Audit routes discovered from the current route inventory, including:

- Dashboard and Today panels.
- `/stocks`, screener/search/filter/sort/pagination.
- Stock detail, financial statements, technical indicators and peer comparisons.
- Portfolio Lab: create/read/update/delete holdings, transactions, cost basis, realised/unrealised P&L, allocation, returns and history.
- Watchlists and cross-session persistence.
- Alerts: create/edit/delete, server-side scheduled evaluation, idempotent delivery and failure recovery.
- Crypto, forex, commodities, bonds and indices.
- Economy/macro surfaces.
- Chat with Rishis, persona selection and contextual conversations.
- News retrieval, dates, source attribution and links.
- Authentication, account settings, privacy and account deletion.

For every workflow test normal, empty, stale, unauthenticated, forged, duplicated, concurrent, provider-down, database-down, slow-network, refresh and mobile states.

**Exit gate:** every advertised feature maps to a real user path, production caller and scheduler if periodic; complete end-to-end tests pass; no dead controls, endless spinners, false success, stale labels or silent empty states remain.

### Phase 4A — Consultant-led consumer clarity and product differentiation

**Purpose:** turn the financial-truth foundation into a terminal that consumers can understand and use quickly, without adding visual polish that conceals inconsistent data. This workstream extends Phase 4; it does not create a second design system, data model, provenance system or AI architecture.

**Source intake:** the Owner supplied the external consultant document *Rishi Terminal — Competitor Dive & Winning Product Blueprint* (rishi_terminal_competitor_dive_winning_product_blueprint.html, dated 2026-12-25). It reports a live click-through review of /stock/360ONE, /crypto/BTC, /commodities/GOLD, /bonds/RELIANCE_CORP, /forex/GBPUSD, /stocks, /pulse, /lab and /news. Those route-specific observations are **consultant assertions awaiting independent reproduction**, not verified Auditor findings. The original uploaded HTML is not itself a repository evidence artifact. Recheck every claim against the current deployed SHA; do not copy its scores or date-specific market numbers into product code.

**Execution order:** reproduce and fix data contradictions first; then fix navigation and functional gaps; only then complete visual-system work. Phase 1 and Phase 3 controls take precedence over any UX release.

Work:

- **PRR-4A.1 — Reproduce the consultant's route matrix.** For each cited route, capture the current deployed SHA, test time, route, instrument identity, API payload, header value, chart terminal observation, KPI inputs, unit/currency, source, observed-at time, retrieval time and rendered state. Include positive controls. Record each assertion as REPRODUCED, NOT REPRODUCED, or UNVERIFIED, with raw evidence. Explicitly test:
  - /stock/360ONE: quote/chart/KPI agreement, stale-vs-live labelling, illustrative-placeholder conflict, and filings/evidence availability.
  - /crypto/BTC: aggregate market-cap completeness, listing/detail volume consistency, source-consistent 200-day average and ATH drawdown, all advertised Rishi panels, and an Overview chart or explicit unavailable state.
  - /commodities/GOLD: denomination and currency formatting, 52-week range freshness/position, and dynamically calculated breakeven percentages.
  - /bonds/RELIANCE_CORP: bond-vs-issuer instrument identity, yield-vs-price labels and units, and a genuine yield/history series or explicit unavailable state.
  - /forex/GBPUSD: one-source bid/ask/mid/spread arithmetic and agreement between consensus badges and the actual scored object.
  - /stocks: global search across the complete current canonical universe, independent of the currently visible pagination page; verify the universe count from the registry rather than hardcoding the consultant's count.
  - /pulse, /lab and /news: date/source correctness, asynchronous state stability, badge/pill clipping, advertised-vs-implemented workflow scope and off-topic content.
- **PRR-4A.2 — Bind every surface to one canonical observation.** Reuse the Phase 1 observation contract so listing cards, detail headers, charts, KPIs, tooltips and score inputs cannot independently stitch different instruments, timestamps or providers. The contract must make instrument ID, quote kind (spot/price/yield), value, currency, unit, source, original observation time, retrieval time and provenance state explicit. Missing or incompatible inputs remain null/unavailable; they are never repaired by presentation code.
- **PRR-4A.3 — Standardise the three-zone detail anatomy.** Use a consistent structure across asset detail pages: (1) canonical observation header with value, denomination, source, exact as-of and state; (2) Overview chart and key facts sourced from the same instrument/observation contract; (3) Proof and Action area for source documents, explanations, Rishi score breakdowns and tripwire controls. A chart is shown only when it represents the requested instrument and has adequate history. Never substitute an issuer's equity chart for a bond, another asset's history, or a synthetic series.
- **PRR-4A.4 — Complete class-specific acceptance contracts.** Equities: synchronized quote/history/peer metrics and filing-period context. Crypto: same-snapshot aggregates and OHLCV-derived indicators. Commodities: explicit spot/futures contract, quote convention, multiplier, currency and unit. Bonds: yield, price, duration, credit and maturity clearly separated. Forex: coherent bid/ask/mid/forward observations and pair-specific precision. The exact fields shown remain subject to source availability and Phase 1 rights/provenance gates.
- **PRR-4A.5 — Make search and navigation complete.** Search must cover the whole current security master, return stable instrument identities and remain correct across pagination, filters and sorting. Add regression tests for matches beyond the first page (including TCS if still present in the registry), no-results, aliases, duplicate names and unknown symbols. No displayed universe count is permitted without a generated source and denominator.
- **PRR-4A.6 — Remove interaction and responsive-layout defects.** Test keyboard, pointer, touch, desktop and mobile paths. Eliminate floating controls that cover data, clipped badges/pills, broken input styling, duplicated cards, overflowing KPI grids and inaccessible controls. Loading skeletons must preserve layout and communicate pending state; asynchronous updates must not show stale or fabricated interim scores. Tooltips must explain financial terms in plain English without hiding the underlying source and as-of information.
- **PRR-4A.7 — Surface the trust differentiators only when wired.** Build toward source-linked filing quotations with byte/hash verification under C31–C32, one-tap factual tripwires with a real server-side scheduler and delivery path under C21/C33, and an append-only public verdict/outcome ledger under C22. A button, helper, mock or test fixture is not a shipped feature. Keep filings, tripwires and scored claims NOT WIRED/unavailable until their complete production paths, source permissions and evidence pass.
- **PRR-4A.8 — Explain sentiment and scorecards.** If a unified market-mood or sentiment dial is shipped, show each contributing input, source, period, timestamp, weighting and reason for movement; no opaque composite or fallback neutral. If Rishi scorecards are shown, disclose admissible inputs, formula/version and each persona's rationale; render all advertised personas or state honestly why one is unavailable. Reuse the canonical scoring/grounding architecture and its legal gates.
- **PRR-4A.9 — Test the proposed visual system before rollout.** Prototype the consultant's Saffron Editorial, Emerald Pulse and Royal Midnight directions against the existing design system. Select one coherent light/dark token system using legibility, contrast, mobile density, scan time and consistency tests. Prefer stable iconography and typography over platform-dependent emoji. Do not begin a broad rebrand while a P0 data contradiction remains open. The consultant's ad-free positioning is a product hypothesis, not an approved monetisation or pricing decision; record any such decision in FOUNDER_DECISIONS.md before implementation.
- **PRR-4A.10 — Make content and empty states truthful.** Daily Brief dates must come from the underlying content's actual publication/observation date, not the current date. A Portfolio Lab multi-asset promise must either be implemented and tested across every named asset class or narrowed to the working scope. Sample portfolios/previews must be visibly labelled as samples and must never leak into user data, live rankings or performance claims. News filters must enforce the product's declared coverage.

**Exit gate:** every consultant assertion is independently classified with raw current-SHA evidence; all known listing/detail/chart/KPI mismatches in the accepted route inventory are fixed or honestly unavailable; search spans the verified canonical universe; each detail route obeys the three-zone and instrument-identity contract; no responsive overlap/clipping or false loading/live state remains in the tested viewport matrix; advertised proof/alert/ledger features are either end-to-end proven or explicitly not advertised. Visual rollout is accepted only after Phase 1 P0 and applicable Phase 3 correctness gates pass.

**Competitive positioning guard:** the consultant's comparisons with Moneycontrol, CNN Markets and Tickertape are qualitative hypotheses, not independent market research or proof of consumer preference. The proposed wedge—calm presentation, transparent scorecards, explainable market mood, filing-level proof, tripwires and an append-only record—must be validated by current-product comparison and user testing. Do not add competitor performance claims or user-preference claims without evidence.

### Phase 5 — Security, privacy, licensing and legal readiness

**Outcome:** user data, credentials, data rights and operational boundaries are protected.

Work:

- **PRR-5.1 — Staging isolation.** Provision a truly independent staging database/environment through approved account capabilities. Verify that staging and previews can never point at production data. Until it exists, label affected tests blocked; do not disguise database-less tests as integration tests.
- **PRR-5.2 — RLS and tenant isolation.** Test cross-user reads/writes, service-role bypass boundaries, account deletion, append-only tables and privilege grants against real Postgres.
- **PRR-5.3 — Application security.** Test authentication, authorization, CSRF, XSS, injection, session fixation, rate limits, abuse controls, CORS/CSP, webhook validation and secret handling.
- **PRR-5.4 — Dependency security.** Track reachable direct/transitive vulnerabilities, patch bounded changes, verify lockfile and deployment image, and document accepted residual risk.
- **PRR-5.5 — Data rights.** Archive and inspect each permission instrument; record exact endpoints, use cases, display/storage/derived-use/redistribution rights, term, attribution and termination conditions. Do not generalize one letter to another provider or feed.
- **PRR-5.6 — Legal scope.** Preserve the owner/counsel decision process for regulated positioning, terms and privacy. Code cannot declare legal approval.
- **PRR-5.7 — Recovery.** Test backup restore, point-in-time recovery, account deletion and incident response.

**Exit gate:** no unresolved critical/high exploitable security issue without a formally accepted mitigation; RLS and tenant isolation pass; staging is distinct; required legal/licensing instruments are inspectable; recovery drills pass.

### Phase 6 — Reliability, observability and performance

**Outcome:** production health is measured and automatically acted upon.

Work:

- **PRR-6.1 — Service health.** Instrument API, database, cache, ingestion, provider and scheduled job health without exposing secrets or user data.
- **PRR-6.2 — Data SLOs.** Measure field-level freshness and observation coverage, not only endpoint HTTP status.
- **PRR-6.3 — Error observability.** Track browser exceptions, failed requests, validation refusals, provider timeouts, cache failures and alert delivery failures.
- **PRR-6.4 — Performance.** Measure complete user-page TTFB p50/p95, LCP, INP, CLS, API/database latency, cache hit rates and concurrency under representative loads.
- **PRR-6.5 — Resilience.** Verify bounded retries, exponential backoff, circuit breakers, rate-limit handling, safe cache semantics and provider recovery.
- **PRR-6.6 — Accessibility.** Preserve blocking automated WCAG checks and complete manual keyboard/screen-reader/contrast review for critical workflows.
- **PRR-6.7 — Operations.** Maintain incident, rollback, restore and provider-failure runbooks; test them.

**Exit gate:** every agreed SLO has measured production evidence; alerts fire on deliberate test failures; recovery is proven; performance budgets pass without weakening freshness or correctness.

### Phase 7 — Unattended operation and independent certification

**Outcome:** the system continues to behave correctly without routine manual supervision.

- **PRR-7.1 — Daily automated audit.** Run route smoke tests, provider freshness checks, data integrity invariants, score parity, RLS/security checks, dependency checks and deployment SHA checks.
- **PRR-7.2 — Conditional remediation.** Open a scoped task/PR automatically for reproducible failures. The Builder works only in its leased branch/worktree; the Auditor remains read-only; the Merge Steward alone merges.
- **PRR-7.3 — 30-day run.** Execute the accepted ingestion, freshness, product smoke, error, security and recovery checks for 30 consecutive days. Record skipped runs and outages; do not reset or hide a failed day.
- **PRR-7.4 — Release proof.** Confirm the deployment-relevant main SHA, Vercel deployment state, production `/api/version`, positive-control UI markers and actual user-path responses.
- **PRR-7.5 — Independent closeout.** Auditor re-runs applicable acceptance tests from a clean checkout and inspects raw evidence and production output.

**Exit gate:** 30-day run passes; every hard gate is green; no unresolved P0/P1 defect; all production content is verified at the expected SHA; independent Auditor signs off.

## 6. Closed-loop automation design

The end-to-end loop must automate routine engineering and operational work rather than rely on manual file transfers or repeated owner prompts.

1. **Observe:** GitHub Actions and scheduled checks read current main, open PRs, branch tips, CI, dependency state, provider health, data freshness and production version.
2. **Classify:** a deterministic triage job assigns severity, task token, impacted files, source evidence and dependencies.
3. **Lease:** the coordinator checks C11–C16/C27, claims one unique task token, creates an isolated branch/worktree and records ownership.
4. **Build:** the Builder reads governance and relevant architecture, adds fail-first tests, implements the minimum root-cause fix and records raw evidence.
5. **Verify:** CI runs the full required battery. A separate Auditor reviews diff, tests, data provenance, whole-response behaviour and deployment risk without writing to the Builder branch.
6. **Repair:** failed checks reopen the same leased task; do not create duplicate PRs or weaken gates. Stop and escalate only on true authority, legal, licensing, billing or credential boundary.
7. **Merge:** one Merge Steward verifies current base, all required checks, migration ordering and C8 cadence, then merges only eligible PRs.
8. **Deploy:** deployment workflow observes the platform result; HTTP 402/ignored/cancelled is a deployment state, not a code-pass state.
9. **Prove:** post-deploy smoke checks compare exact SHA and assert positive content/functional controls.
10. **Update:** machine-generated status registers update from raw outputs; historic evidence is immutable.
11. **Learn:** recurring defect patterns become regression tests and, where justified, constitutional or CI controls.

The loop must be idempotent. Re-running it must not create duplicate tasks, branches, PRs, migrations, alerts or verdicts.

### Delegation and non-delegable boundaries

Routine engineering tasks, repository edits, test execution, PR creation, evidence capture, deploy verification and status maintenance are delegated to the connected automation where permissions permit.

The agent must not invent or impersonate:
- a provider's written data licence;
- a counsel or regulator opinion;
- a signed contractual acceptance;
- an account owner's legally required signature or identity assertion;
- permission to spend, subscribe, upgrade or publish beyond an explicit approved limit.

For these cases the AI prepares the exact evidence and performs all permitted follow-through, records a typed `BLOCKED: <authority/evidence>` state, and keeps unrelated work moving. The absence of an authorized external act must never be disguised as completion.

## 7. Release and reporting rules

A task is:

- `NOT STARTED`: no implementation/evidence.
- `IN PROGRESS`: an owner and task token exist; work is active.
- `PARTIAL`: helper/schema/tests exist but the complete production path is not proven.
- `BLOCKED`: an explicit dependency or authority prevents the next step.
- `PASS — MERGED`: on current main with required checks.
- `PASS — DEPLOYED`: deployment serves the expected deployment-relevant SHA.
- `PASS — LIVE`: production positive controls and user-path probes pass.
- `CLOSED — AUDITOR ACCEPTED`: independent acceptance evidence exists.
- `NOT WIRED`: reachable only in tests or no production caller/scheduler has been proven.

Never count a skipped CI job as passed. Never infer deployment from a merge. Never count source presence as production use. Never write a percentage without a fixed denominator.

## 8. Required status update

Update [PRODUCTION_READINESS_STATUS.md](./PRODUCTION_READINESS_STATUS.md) after each material gate change. The status updater must capture:
- snapshot timestamp and exact `main` SHA;
- open PR/branch inventory and task ownership;
- current CI state per required job;
- current deployed SHA and smoke status;
- source/field audit counts from generated artifacts;
- phase-gate results and unresolved blockers;
- scoring inputs and calculated maturity score;
- evidence paths and Auditor disposition.

The status file is a current snapshot. Historical evidence files must never be rewritten. Reconcile this roadmap against `INTELLIGENCE_ROADMAP.md` before assigning any AI/intelligence task.

## 9. Immediate execution queue at the baseline

The dated, evidence-backed task order is in the status companion. The first work is to stabilize and reconcile the existing data-integrity PR queue, repair demonstrated build defects, complete full CI on current-base candidates, and then produce the complete financial-field inventory. Do not launch cosmetic redesign or new intelligence surfaces while P0 data-integrity defects remain. Execute PRR-4A.1 reproduction only after the financial-data P0 queue is reconciled; complete functional/search and detail-template work before theme rollout.

### 9.1 Refresh at `6621d86` (2026-12-26T02:11Z) — queue order

Evidence: status companion §13 (24-PR census, Step-1 live probes, acceptance register). Since the `a358991` census, main gained #520 (`ab96ee2`), #499 (`9bca9cc`), #521 (`ea53447`), #524 (`c517bb3`), #522 (`3f7923a`), #523 (`434969b`) and #527 (`6621d86`, migration 042). Production now serves `6621d86`; prices remain stale (last ingest 2026-11-23) until the founder sets the `licence-safe-ingest` environment secrets for #527's lane (OWNER_ACTION, see `docs/FOUNDER_DECISIONS.md`).

Execution order from this baseline:

1. **Triage the licence-safe lanes** #526 (ECB/Frankfurter FX) and #528 (World Bank macro) on their owner branches: update onto `6621d86`, distinguish cadence-gate Lint failures from code failures (C42), require 5/5 EXECUTED green on the exact head, then merge in C8 slots. Do not duplicate them from another branch (C27).
2. **#509 stays CI-only** until FD-33 is recorded ACCEPT/DECLINE; **#500 serialises after #509** (`lib/livePrice.ts` collision).
3. **Integrity queue, serial owner lanes:** #493 → #494 → #495 (all DIRTY at census; owner rebase first), with #488 serialised against #495 on `app/api/history/route.ts`; then the small PR-F lanes #490/#491/#492 rebased onto current main.
4. **Long-tail disposition:** #347–#430 each get an explicit rebase/reuse or close-as-superseded decision; docs-only PRs (#405/#406/#407) may merge exempt from C8 once clean and current-base green.
5. **Unowned follow-ups** (no open PR): US10Y static-coupon render, RRVL registry removal (896→895) with its count tests, APLAPOLLO movers-extreme quarantine pending corporate-action clearance, `/news` absolute dates, and the Step-1 residuals (fundamentals `lastUpdated` attestation, commodities Cotton REFERENCE-vs-0.68, `/pulse` macro render, five ex-404 routes).
6. **Founder-gated, unchanged:** FD-33 decision; `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_PAT` in env `licence-safe-ingest`; CMC Basic key issue; RBI DBIE counsel confirmation; NSE letter archive/scope verification; FBIL/CCIL permission for live G-Sec; staging project + approved RTO/RPO (C40/C41 NOT SATISFIED).

**Release principle:** accuracy before coverage; provenance before verdicts; production proof before completion; independent audit before 10/10.

## 10. Addendum 2026-12-25 — baseline `6621d86`, #527 landed, 24-PR classification (d4481038)

Evidence probed in-session (gh + live fetch, 2026-12-25/26): `origin/main` = `6621d86`; `/api/version` on production returns sha `6621d867b6e9d80dcec04acf7a9116dd0e08ddcb` — **C6 DEPLOYED+LIVE verified for #527** (auditor correction accepted; earlier "Vercel blocked" applied to pre-`6621d86` builds). #527 merge commit `6621d86`, merged 2026-12-25T19:58:45Z after C8 cadence waits behind #524 (16:38:40Z), #522 (17:44:36Z), #523 (18:51:14Z); final run 51839234213 all-green including Vercel. Next free migration: **043** (no open PR carries a migration — verified per-PR file lists).

Licence-safe lane (#527) state on main: workflow `.github/workflows/licence-safe-ingest.yml` present; **zero runs yet** — `apply-042 → probe → store` not executed (sandbox integration token gets 403 on dispatch/secrets APIs; secrets state unverifiable from sandbox). Owner action OA-5 stands: set env secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PAT`, dispatch `apply-042`, then `probe`, then `LICENCE_SAFE_INGEST_ENABLED=true`, then `store`. Until then freshness verdicts honestly read MISSING/NOT_CONFIGURED — measured, not claimed.

Reconciliation vs #527 (Step 1 — neither PR is superseded; both keep unique surfaces and must dedupe fetchers):
- **#526** (ECB/Frankfurter, `be519c2`, 3 files): unique surface = `GET /api/fx/reference` (live, DB-free). Duplicate = its own Frankfurter client vs #527 `lib/ingest/licenceSafeSources.ts`. Verdict: **rebase onto `6621d86`, delegate fetching to #527's exported fetcher, keep route + tests.** Session comment posted with exact mapping.
- **#528** (World Bank macro, `f481873`, 4 files): unique surface = `GET /api/macro/worldbank` + /pulse panel wiring (the follow-up #527 explicitly deferred). Duplicate = its `lib/macro/worldBank.ts` fetcher vs #527 `fetchWorldBankMacro`. Verdict: **update branch, delegate fetching to #527's, keep API + panel.**

All 24 open PRs classified (checks = latest rollup at probe time; most "failures" are stale cadence/Vercel-rate-limit runs from old heads — every lane re-runs green-or-red only after its branch update; BEHIND = mergeable but branch must be updated before merge, CONFLICTING = needs lane rebase):

| PR | Head | State | Class / next step |
|---|---|---|---|
| #528 World Bank macro API + pulse panel | `f481873` | MERGEABLE/BEHIND | REBASE+DEDUPE vs #527 (above) |
| #526 ECB FX via Frankfurter | `be519c2` | MERGEABLE/BEHIND | REBASE+DEDUPE vs #527 (above) |
| #509 P1 sweep (FD-33 gated) | `fe50925` | MERGEABLE/BEHIND | FD-33-GATED: CI-only until founder ACCEPT/DECLINE |
| #500 CoinGecko same-payload cap | `83219c7` | MERGEABLE/BEHIND | SERIALIZE-AFTER-#509 (`lib/livePrice.ts`) |
| #495 PR-L bond honesty | `a50ab88` | CONFLICTING/DIRTY | LANE-REBASE: branch-hygiene fail = foreign `AUDIT`-token commits in range; rebase PR-L commits onto `6621d86` (triage comment posted) |
| #494 PR-K crypto coherence | `47895b4` | CONFLICTING/DIRTY | LANE-REBASE onto current main, re-run |
| #493 PR-J units/commodities | `964bf8d` | CONFLICTING/DIRTY | LANE-REBASE onto current main, re-run |
| #492 PR-I indicators LIVE gate | `fbed386` | MERGEABLE/BEHIND | UPDATE-BRANCH in cadence order |
| #491 PR-H snapshotBatch gate | `4346534` | MERGEABLE/BEHIND | UPDATE-BRANCH in cadence order |
| #490 PR-F prices/batch channels | `46706ce` | MERGEABLE/BEHIND | UPDATE-BRANCH in cadence order |
| #488 PR-G history unavailable | `133fb39` | MERGEABLE/BEHIND | UPDATE-BRANCH in cadence order |
| #430 investor-universe verified | `a7ed6ec` | CONFLICTING/DIRTY | LANE-REBASE (feature lane) |
| #421 TanStack stocks table | `ec3fdef` | CONFLICTING/DIRTY | LANE-REBASE (stale Playwright fail) |
| #407 R55 datalic adoptions (docs) | `d32c408` | CONFLICTING/DIRTY | LANE-REBASE (deploy-exempt docs) |
| #406 licence register (docs) | `bec23e1` | MERGEABLE/BEHIND | UPDATE-BRANCH (deploy-exempt docs) |
| #405 unofficial sources (docs) | `24dfc0e` | MERGEABLE/BEHIND | UPDATE-BRANCH (deploy-exempt docs) |
| #390 ENG-2 formula contract (test) | `f5274a6` | MERGEABLE/BEHIND | UPDATE-BRANCH |
| #374 CI workflow_dispatch | `9730656` | MERGEABLE/BEHIND | UPDATE-BRANCH |
| #362 R5 advice identifiers | `86f6726` | CONFLICTING/DIRTY | LANE-REBASE |
| #358 FD13 seed residuals | `41b8c99` | CONFLICTING/DIRTY | LANE-REBASE |
| #357 chat FD-8 gate | `bc76f39` | MERGEABLE/BEHIND | FD-8-GATED (merge awaits FD-8 ruling) |
| #350 P1 live universe stage 1 | `73255c9` | CONFLICTING/DIRTY | LANE-REBASE (large; NSE route) |
| #348 routing shells (a) | `4cb8e2a` | CONFLICTING/DIRTY | LANE-REBASE |
| #347 methodology clean (b) | `98dddbb` | CONFLICTING/DIRTY | LANE-REBASE (28 files) |

Queue discipline unchanged: C8 one production merge/hour (docs-only exempt), Merge Steward owns order, FD-33 gates #509, #500 serializes after #509. Next production slot after #527: ≥2026-12-25T20:58:45Z.
