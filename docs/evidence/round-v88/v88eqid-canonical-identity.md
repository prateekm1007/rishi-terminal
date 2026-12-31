# v88eqid — Canonical equity identity across the 898-stock registry

Session `[builder-v88eqid]` · token `v88eqid` · branch
`feat/v88eqid-canonical-equity-identity` · base `origin/main@3782f74408ec1d262f6dfda8acc87369600a8c3e`
(merge #681, 2026-12-30T20:15:52Z). One token / one branch / one PR (C7/C11).
This is a **Phase 1 identity slice**; it does not bundle Phase 2 (Today) or
Phase 3 (cross-asset) work.

## A. Implementation

### Phase 1 criterion addressed

"Implement canonical instrument identity. NSE and BSE listings of the same
company must remain distinct instruments where appropriate, with correct
exchange-specific resolution and no ambiguous symbol lookup." The merged
#678/#681 v88 workspace keyed the bundle by symbol and carried **no
`instrument_id`/ISIN**; this slice closes that identity gap and adds the
whole-universe identity gate.

### Authoritative registry identified (not invented)

- Authoritative listing: `data/security-master/nse_equity_l_2026-10-01.csv`
  — the official NSE EQUITY_L snapshot, **2,593 rows**, SHA-256
  `95f0d731f5858f71e876c45377dcefa79bc7a8db1e8161d0c92320252af4aa8f`
  (recorded in `data/security-master/SOURCES.md`).
- Product screener universe: the **898** `STOCKS` records
  (`data/stocks/index.ts`), all `exchange: "NSE"` after the one data fix below.
- The 17-row v8.8.4 HTML demo fixtures are **not** used as a registry; the
  production workspace has no LUPIN special case (unchanged from #681).

### Files changed / added

- `lib/registry/equityIdentity.ts` (new, pure/client-safe): identity
  vocabulary, ISO-7812 ISIN check, `EXCHANGE:SYMBOL:ISIN` id builder,
  `buildCanonicalRegistry` (duplicate-id and same-exchange-symbol/conflicting-ISIN
  rejection) and `resolveIdentity` — exchange-scoped resolution; bare-symbol
  lookup returns `ambiguous` when NSE and BSE both list the ticker.
- `lib/registry/equityIdentityBuild.ts` (new, pure): CSV parser + the
  documented resolution order (exact → punctuation-normalized → reviewed
  alias reverse lookup → `agreesEnough` name match → fail-closed
  UNRESOLVED), plus the whole-universe ISIN-collision downgrade pass.
- `scripts/generateEquityIdentity.ts` (new): deterministic generator for the
  committed table (no wall-clock field).
- `lib/registry/equityIdentity.generated.json` (new, generated, 271 KB):
  one identity record per 898 symbols.
- `lib/registry/equityIdentityTable.ts` (new, server-only): table accessor +
  lazy production canonical registry.
- `lib/stockDetail/bundle.ts`: `InstrumentBlock` gains required
  `instrument_id`, `isin`, `identity_status`, `identity_source`, `listed_on`;
  both the 200 and the fail-closed 503 bundles carry them from the table.
  Symbol-isolation assertions are unchanged.
- `components/stockDetail/StockDetailWorkspaceView.tsx`: identity line under
  the title (`id · ISIN · status`, fed by a server prop so it paints with the
  workspace shell) and an **Identity & registry** section inside the shared
  Evidence drawer (overlay — zero CLS contribution) with the
  BSE-not-connected honest state. No new client data fetch.
- `app/stock/[symbol]/page.tsx`, `StockDetailWorkspace.tsx`,
  `StockDetailWorkspaceLazy.tsx`: resolve the identity on the server and
  thread the prop through; the dynamic fallback reserves the identity line.
- `data/stocks/index.ts`: one data fix — `CHEMFAB` exchange was the literal
  string `"undefined"`; corrected to `"NSE"` (verified in the official CSV,
  ISIN `INE783X01023`).
- `test/v88EquityIdentity.test.ts` (new): 19 tests — ISIN vectors, NSE/BSE
  distinct identity + ambiguity + duplicate/exchange-symbol rejection +
  de-duplication, whole-898 coverage, unique ids/ISINs, UNRESOLVED honesty,
  pinned LUPIN/ABCL/CHEMFAB rows, the RRVL/JSLHISAR/MAHINDCIE/LTIM/KAPIL
  false-friend regression, the strict name-containment invariant,
  status/ISIN consistency, and the generator drift gate.
- `test/smoke/v88-equity-identity.spec.ts` (new): 2 browser tests — identity
  card + nine-interval (incl. 3Y) click/request/aria-pressed, and TCS→LUPIN
  identity replacement (no ISIN leak).
- `test/v88StockDetail_bundleAndRoute.test.ts`: the exact instrument-shape
  assertion extended with the five new fields (strengthened, not weakened).
- Screenshots (final fix head): `v88eqid-tcs-desktop-1440-light.png`
  (header identity line), `v88eqid-tcs-identity-drawer.png` (full identity
  evidence), `v88eqid-tcs-3y-desktop-light.png`,
  `v88eqid-lupin-mobile-390.png`, `v88eqid-lupin-mobile-390-drawer.png`.
- Raw pre-change live audit: `v88eqid-live-audit-pre-report.json`.

### Whole-universe identity result (verbatim generator output)

```
seeds=898 official=772 alias=3 name=43 unresolved=80 invalidIsin=0 exchangeCorrections=0
```

After the collision pass: **0 shared ISIN groups**. The one collision,
`KAPIL` ("Kapil Raj Feeds (Avanti)") name-matched Avanti Feeds and borrowed
`INE871C01038`; the weaker NAME_RESOLVED binding was downgraded to
UNRESOLVED (borrowed ISIN/name/date removed) while `AVANTIFEED` keeps the
official row. The 80 UNRESOLVED rows (renamed/delisted/name-mismatch/acronym
pending the same curation as `name_overrides.json`) carry `isin: null`,
`exchangeSymbol: null`, `companyName: null` (seed name retained as
`seedName`) and an explicit reason — no ISIN is invented. The independent
audit's RRVL finding tightened the name rule; see §E.

### Explicit remaining limitations (not claimed done)

1. **BSE registry not connected.** No authoritative BSE equity list exists in
   the repo; production instruments are NSE. The exchange-aware resolver and
   the NSE/BSE regression prove the behaviour with injected registries; the
   UI states BSE is unconnected rather than implying dual coverage. The
   `/stocks` subtitle still says "NSE / BSE stocks" — a copy correction is
   queued with the separate 404/copy PR.
2. The v88 bundle still carries no fundamentals/shareholding/peers/Rishi
   blocks (the #681 named follow-up); those sections remain on the legacy
   page paths. They are the next Phase 1 slices.
3. The proxy's empty-body 404 for unknown `/stock/<symbol>` (browser
   download) and the Peer Comparison self-anchor row are **separate narrow
   PRs** (`v88nf404`, `v88peer`) — not bundled here.
4. **80** identity rows are UNRESOLVED and await curation (the first attempt's
   `75 unresolved / 48 name` counts were superseded by the strict full-token
   name-containment rule plus the single-acronym-token guard; the current,
   single source of truth is **772 OFFICIAL · 3 ALIAS · 43 NAME · 80
   UNRESOLVED = 898**). Every unresolved row is disclosed individually.

## B. Evidence

### Base / head

- Base SHA: `3782f74408ec1d262f6dfda8acc87369600a8c3e` (`origin/main`).
- Final head SHA: recorded on the PR (the evidence file is part of that
  commit; the PR head equals the pushed commit).
- Live pre-change production parity: `GET /api/version` →
  `{"sha":"3782f74408ec1d262f6dfda8acc87369600a8c3e","host":"aws-ecs",...}`.

### Tests actually executed (this checkout, Windows + Node 26; CI is Linux/Node 22)

Targeted v88 + identity on the FINAL fix head (command, exit 0):

```
node node_modules/vitest/vitest.mjs run test/v88EquityIdentity.test.ts \
  test/v88StockDetail_bundleAndRoute.test.ts test/v88StockDetail_clientBundle.test.ts \
  test/v88StockDetail_workspaceView.test.ts test/v88StockDetail_indicatorSeries.test.ts \
  test/v88StockDetail_vwap.test.ts
→ Test Files  6 passed (6)   Tests  119 passed (119)   exit 0
```

(`v88EquityIdentity.test.ts` alone: 19/19. The first PR head `e237c78`
ran the same six files at 113/113 before the audit-driven additions.)

Full unit suite (verbatim summary):

```
Test Files  11 failed | 387 passed (398)
     Tests  35 failed | 4257 passed (4292)
  Duration  224.31s
```

The 35 failures are the pre-existing Windows-environment classes already
documented by the #681 lane (bash `ss`/`lsof`/vercel-ignore/cadence scripts
and path-separator static scans). Proof they are not introduced here: with
this branch stashed INCLUDING untracked files (`git stash -u`), the six
static-scan files produce the **identical** result on pristine main:

```
test/clientBoundary · test/provenance · test/screener.nl ·
test/chat.route.insightContext · test/rishis.route · test/deployEcsPaths
→ Test Files  6 failed (6)   Tests  8 failed | 74 passed (82)
```

The branch run of the same six files is also `8 failed | 74 passed`; the
full-suite failed-file list contains none of the new/changed identity
files. CI (Linux) is the authoritative full gate.

Other gates (all executed, exit 0 unless noted):

```
tsc --noEmit                                              → exit 0
eslint <8 changed/new ts/tsx files>                       → 0 problems
npm run validate:encoding                                 → PASS
node scripts/routeIntegrityAudit.mjs                      → PASS (89 routes, 125 hrefs)
node scripts/aiLoopAudit.mjs                              → OK (8/8)
node scripts/freeAccessAudit.mjs                          → PASS
node scripts/ci/workflowLint.mjs                          → PASS (14 workflows)
npm run build (placeholder Supabase env)                  → exit 0; /stock/[symbol] SSG 898 paths
npx playwright test test/smoke/v88-equity-identity.spec.ts
                                                          → 2 passed (12.3s)
npx playwright test c5-cls-stock + v88-equity-identity    → 3 passed (9.5s)
```

### Live provider evidence (pre-change production, read-only probes)

`GET /api/stock-detail/LUPIN?tf=1Y` → 200, real Yahoo-delayed OHLCV,
`ltp 2122.80`, 246 daily bars in the 52W window; `?tf=3Y` → 200 with
`timeframe:"3Y", interval:"1wk", range:"5y"` (the nine intervals, incl. 3Y,
already exist end-to-end on main — the directive §3 gap was closed by #678/#681;
this PR adds the identity contract and browser regression around it).
TCS `ltp 2470.70` and RELIANCE `ltp 1221.00` bundles are symbol-bound.
`/api/health`: `db:true`, `quoteCache.equities {fresh:0,total:898}` at
20:36 UTC (post-close; freshness window 1800 s — 0 fresh is the honest
closed-session state, not an outage).

### Browser evidence (local production build of THIS commit, real bundle)

- TCS desktop 1440 light/dark: identity line + Identity card render
  `NSE:TCS:INE467B01029`, `INE467B01029`, `NSE · OFFICIAL`, listed
  `2004-08-25`, source `nse:equity_l:2026-10-01`.
- 3Y click → `tf=3Y` request 200, `aria-pressed=true`, HUD updates to
  157 weekly bars; 1D → 76 intraday bars; no `NaN`.
- LUPIN mobile 390: card renders `NSE:LUPIN:INE326A01037`;
  `documentElement.scrollWidth <= 390` (no horizontal overflow); zero
  `pageerror` in the screenshot run.
- First-visit disclaimer modal is the legal gate and intercepts clicks until
  accepted (the exploratory audit's initial "3Y click timeout" was the
  un-dismissed modal, not a product defect; re-run with
  `rishi_disclaimer_v2=accepted` passed).

### Security / secret handling

No credential, token or secret is added to source, fixtures, screenshots or
this document. The PAT was used only for git/HTTPS owner actions and is not
written into the remote URL config or any committed file. The generated
table contains only public exchange reference data.

## C. Regression and risk

- Preserved: all nine timeframes, indicator math, symbol-isolation discard,
  fail-closed 503 shape, the existing peer/quote/evidence paths, the
  disclaimer gate, 44 px targets and the 390 px no-overflow behaviour.
- Contract change: `InstrumentBlock` gains five REQUIRED fields. The one
  exact-shape test was extended with the exact expected values; any external
  bundle consumer reads additive fields only.
- Risk: low — additive server fields + one presentational card + generated
  static JSON; no migration, no new env, no workflow change, no dependency.
- Known defects / dependencies: BSE registry connection (external data
  decision), 80 unresolved identities (curation; current audited count), proxy
  empty 404 and peer self-anchor (separate PRs), C38–C41 production
  certification unchanged.
- Rollback: revert the single PR merge. No schema/data migration to reverse;
  remove the generated JSON and the five bundle fields (additive only).

## D. Builder declaration

The evidence above is what was executed and observed on this branch and on
the pre-change live deployment. It establishes the identity slice and its
regression coverage; it does **not** establish full Phase 1 completion
(research sections, BSE registry, 80-row identity curation remain), Phase 2/3,
independent audit approval, or C38–C41 production readiness. CI and the
independent Auditor lane remain the acceptance gates; the Builder does not
self-certify. (Counts in this declaration were corrected to the audited
772/3/43/80; the earlier 75/48 figures describe only the superseded first
commit.)

## E. Correction round — independent audit FAIL (B1) + first-CI CLS failure, fixed

### E.1 First CI run on `e237c78` (run 52849550170)

Quality ✅ (lint/typecheck/full vitest/ratchet/build/gitleaks), Migrations ✅,
Docker ✅, Lighthouse ✅; **Playwright ❌ 121 passed / 1 failed**. The single
failure was the pre-existing `c5-cls-stock` gate: CLS **0.011089** vs
`< 0.01`. Root cause: the Identity & registry **rail card** mounted only when
the async bundle arrived, adding height and shifting below-fold content.
Fix (no threshold weakened):

- Identity is static reference data: `app/stock/[symbol]/page.tsx` resolves it
  server-side and passes a new `identity` prop through the Lazy wrapper and
  container to the view.
- The header identity line now renders on the first workspace paint (the
  dynamic fallback reserves the extra line).
- The full Identity & registry detail moved from the late rail card into the
  shared **Evidence drawer** (an overlay — zero document-flow shift).
- Local re-verification on the rebuilt app: `c5-cls-stock` + the identity spec
  → **3 passed**; identity/view/bundle/client suites → **79 passed** (4 files),
  full v88 group **119/119**; `tsc` 0; changed-file ESLint 0 errors (the one
  `Date.now` purity warning is the pre-existing page warning, shifted line).
- The first three CI runs still reported the identical `0.011089` c5 value, so
  a CLS-source probe was run (CDP + `layout-shift` sources). Root mechanism:
  the added identity line made the head's left column tall enough that the
  LATE observation-timestamp line (quote bundle arrival) pushed it past the
  84 px quote-box height, growing `.sdw-head` and moving `.sdw-toprow`/
  `.sdw-controls` by ~15 px. Final root-cause fix: the observation line is now
  an always-mounted reserved slot (`.sdw-observed-slot`, min-height 1.5 em) so
  its text cannot grow the head; the c5 spec now logs `CLS_FAILURE_SOURCES`
  (moving nodes) if the gate ever trips again — threshold unchanged. Probe
  after the fix: the toprow/controls shift is gone; the only first-3.2 s shift
  is the pre-existing global ticker track (`0.00342`, present on main).

### E.2 Independent Auditor verdict on `e237c78`: FAIL → B1 fixed

A fresh-context reviewer agent audited the committed diff and a separate
clean clone at `e237c78` re-ran the gates (**78/78** across the four
identity/bundle/view/client files; `tsc` 0; clean tree). The blocking finding:

- **B1 (C1/C34/C35):** the loose symmetric `agreesEnough` name fallback bound
  `RRVL` ("Reliance Retail Ventures", unlisted) to an unrelated micro-cap
  `RETAIL` / "JHS Svendgaard Retail Ventures" (`INE03DD01011`); only generic
  tokens were shared. The collision pass could not catch it because the true
  company is not in the 898. The same rule diverged from `populate.sql` for
  `JSLHISAR` and `MAHINDCIE`.

Fix:

- Name-only resolution now implements **SOURCES.md rule 2 exactly**: EVERY
  seed name token must be contained in the official name tokens and the
  candidate must be unique. The direct-symbol gate is unchanged (the exchange
  symbol is itself authoritative; the CSV row is the symbol's official identity).
- Regenerated table: `RRVL`, `JSLHISAR`, `MAHINDCIE`, `LTIM`, `KAPIL` are
  `UNRESOLVED` with null ISIN (matching `populate.sql`); `TATAMOTORS` binds
  `TMPV` under the current "Tata Motors Passenger Vehicles" seed name;
  `NAMINDIA` keeps the auditor-verified punctuation-normalized `NAM-INDIA`
  match (`INE298J01013`), a deliberate improvement over the stale SQL
  snapshot. The re-audit's residual LOW (single-acronym token `GSPL` binding
  to the distinct newly-listed `GSPLTRANS`) was also closed: name-only
  containment now requires **≥2 distinctive seed tokens**, so acronym seeds
  (`GSPL`, `HEG`, …) fail closed pending a sourced override. Final counts:
  **772 OFFICIAL · 3 ALIAS · 43 NAME · 80 UNRESOLVED**.
- New regression tests: the five false-friend symbols stay unbound; every
  NAME_RESOLVED row independently satisfies full-token containment; every
  non-UNRESOLVED row carries a checksum-valid ISIN; the registry also rejects
  same-`exchangeSymbol`/different-ISIN groups and de-duplicates identical
  rows; the fail-closed **503** bundle's five identity fields are asserted.
- Auditor nits addressed: evidence test count corrected (19 identity tests);
  smoke title no longer claims 3Y data correctness from a tf-independent
  mock (it asserts control/request/aria wiring; 3Y data math is covered by the
  unit/API suites); UNRESOLVED rows null `companyName` and keep `seedName`;
  invalid-checksum official ISINs downgrade to UNRESOLVED; alias limitation
  wording corrected. The pure `resolveIdentity` NSE/BSE ambiguity path remains
  the tested primitive for when a BSE registry is connected — the current
  NSE-only production table has no ambiguous app-symbol resolution by design.

The Auditor's re-review of `dac51485` returned **PASS-WITH-NITS**: B1 and all
eight original nits RESOLVED, the CLS prop/drawer refactor clean, client
boundary clean, 19/19 identity tests and 119/119 v88 tests reproduced in the
audit clone. The one residual LOW (GSPL acronym containment) was fixed in the
third commit on this PR with the ≥2-token guard above; the remaining nits are
non-blocking hardening (consume `name_overrides.json` in the generator; a
synthetic collision-pass test).

## F. Mid-flight collision with #685/#690 — merge integration (C11/C13/C27)

While PR #684 was in CI, a parallel Builder lane's **PR #685**
(`feat/v88-stock-detail`, "single-scroll research sections", token
`v88-stock-detail`) was merged to `main` at `7e516752` (2026-12-31 00:04 UTC),
followed by evidence PR **#690** at `31bd69ba` (00:24 UTC). `main` moved
`3782f744 → 31bd69ba`. PR #684 became `dirty` with conflicts in exactly three
files: `app/stock/[symbol]/page.tsx`,
`components/stockDetail/StockDetailWorkspaceView.tsx`, `app/globals.css`.

Collision analysis (re-checked against the new `origin/main`, C24/C27):

- The merged lane did **not** implement canonical identity: `git grep` for
  `instrument_id` / `equityIdentity` / `identity_status` / the TCS ISIN across
  the new `main` returned **zero** matches, and it did **not** touch
  `lib/stockDetail/bundle.ts`, the `/api/stock-detail` route, or the new
  identity modules — the data/contract core of this PR is fully disjoint.
- It independently implemented the same always-mounted observation slot
  (its View conflict side carries the identical "no layout shift when the
  bundle lands" reservation), validating the CLS root-cause direction.
- Its research-section work lives in new `components/stock/detail/*`
  (`AnchorNav`, `ChatSection`, `EvidenceSection`, `ResearchEvidence`, …) and
  `StockPageClient.tsx`; this PR does not modify those files.

Resolution (no overwrite of the merged lane): merged `origin/main` into the PR
branch; for the two content-conflicted files the merge took **their**
`origin/main` version as the base and re-applied only the additive identity
surface — the two identity imports + server `workspaceIdentity` const + prop
on their `StockDetailWorkspaceLazy`, and the `WorkspaceIdentity` prop/header
line/Evidence-drawer panel in their View. The duplicate `.sdw-observed-slot`
CSS hook was dropped (their slot uses the existing `sdw-sub`). `globals.css`
auto-merged. Verification on the merged tree: `tsc --noEmit` exit 0; the
identity + v88 + the lane's new `v88.stockWorkspace` suites **126/126**; the
full unit suite **4270 passed / 35 failed (11 files)** — the exact same
pre-existing Windows path/`ss`/`lsof`/bash failure set as the pre-merge
baseline (no new failure file); full Playwright result recorded in the merge
report. The merge commit and its CI run are the final PR head.

## Auditor repair — 2026-12-31 (steward, under the owner's delegation)

The parallel auditor's verdicts on `66e70277` (01:45Z, 01:54Z) blocked the PR on two identity-transport gaps and a stale summary. Resolved on this head:

| Finding | Fix | Test |
|---|---|---|
| `instrument_id` keyed by the app route key (`NSE:TATAMOTORS:INE155A01022`) | `identityFieldsFor(symbol)` builds the id from the **official** exchange symbol: `NSE:TMPV:INE155A01022`, `NSE:ABCAPITAL:INE674K01013`, `NSE:NAM-INDIA:INE298J01013`; the app key stays in `identifiers.symbol` | `test/v88eqid2.followups.test.ts` |
| Provider asked for the app symbol (`TATAMOTORS.NS` → Yahoo has no such instrument) | `providerSymbolFor(symbol)`: the official symbol for a resolved identity (`TMPV.NS`); Yahoo's own `meta.symbol` must still equal the requested symbol, so a wrong answer fails closed | two new cases in `test/v88StockDetail_bundleAndRoute.test.ts` |
| No whole-universe invariant | whole-898: every resolved row (772 + 3 + 43 = 818) names an official symbol and the provider is asked for exactly that symbol; the 80 unresolved rows keep the app symbol | `test/v88eqid2.followups.test.ts` |
| Stale counts (75 unresolved / 48 name) | Current table: **772 OFFICIAL · 3 ALIAS · 43 NAME · 80 UNRESOLVED = 898**; earlier figures in this file are superseded snapshots | drift gate in `test/v88EquityIdentity.test.ts` |
| One identity owner | the page's server identity prop and the bundle both read `identityFieldsFor`; an unresolved identity claims no venue (`UNKNOWN:APP`, drawer shows "—") | `test/v88eqid2.followups.test.ts` |
| Null price change in the "up" colour | neutral `sdw-flat` class | source pin + local probe |
| Quote source typed into the component | `quote.source` from the bundle | source pin |
| Equal-confidence ISIN tie kept an alphabetical winner | both bindings downgrade | synthetic builder test |

Decision recorded for the owner: an **UNRESOLVED** identity (80 symbols) keeps its provider lookup on the app symbol exactly as `main` does today; the bundle labels that identity UNRESOLVED and never borrows an ISIN. Refusing the chart for those symbols was not done — it would remove working charts for 80 companies and is an owner decision, not an identity-slice consequence.
