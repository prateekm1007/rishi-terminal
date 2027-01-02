# Evidence — stocks-unified-v9 (900-stock screener, 9-tab dossier, Rishi Wisdom Council)

Founder order 2027-01-02 (in-session): the v9 prototype
`rishi_stocks_unified_v9_clean_screener_styled_rishi_wisdom_council.html` and the
"Stocks 900-Stock Production Implementation Spec". It supersedes the earlier v2
scaling spec on two points (the screener scatter plot is removed; the Rishi
Wisdom Council is added) and keeps the rest of the v2 flow.

Branch `feat/stocks-unified-v9`, token `stocks-unified-v9`. Started on
`origin/main` `bed3a673`; rebased onto `ec7ea3b4` (PR #780 merged meanwhile)
before pushing. CI's first run passed every code gate and failed only in
Gitleaks, on a false positive (see below); the branch's own unmerged history
was rewritten and every gate below was re-run on the final code commit
`1ade3c28`. Session tag `[builder-stocks-unified-v9]`. All commands ran in
this sandbox; the pushed head is that commit plus documentation only.

Rebase note: #780 had already made the root locale READ storage-safe; this
branch keeps that and adds the same guard to the WRITE (`lib/language.tsx`).
`docs/PROVENANCE.md` was regenerated on the rebased tree, not merged by hand.

## Fail-first (C5)

| Gate | RED | GREEN |
|---|---|---|
| v9 contract layer — `npx vitest run test/stocksUnified.v9.test.ts test/stocksQuery.v9.test.ts` | exit 1 — `Cannot find module '@/lib/stocksUnified/v9'`; the query pipeline had no slider fields (6 failed) | exit 0 — 30 passed |
| screener API `dir` + sliders — `test/stocksUnified.routes.test.ts` | failed on my copy: `order=asc` reached the composer as `desc` (zod 4: `enum.default(x).optional()` returns `x` for a supplied value) | pass — `dir`/`order` and the three bounds reach the composer; a non-positive bound is 400 before any work |
| filtered medians — `test/stocksUnified.server.test.ts` | my first expectation was wrong (median over observed values is 205, not 10) — the test now states the rule | pass |
| customer-UI exclusions (§7) — `test/stocksUnified.v9.exclusions.test.ts` | new gate; its positive control proves the scanner finds a banned label in a scratch string | 3 passed |
| bundle budget `/stock/[symbol]` — `npm run bundle:budget` | **FAIL** at 173.2 kB against the 173.18 ceiling after the first v9 wiring | **PASS** at 172.8 kB after the page-level honesty record moved to the server page and the legacy tab map shrank to its true exceptions — no budget was changed |
| axe `/stocks` — `test/smoke/a11y-wcag.spec.ts` | **FAIL**: `target-size [serious] ×125` — the v2 scatter's dot links | **PASS** once the v9 explicit exclusion removed the scatter |
| axe `/stock/RELIANCE` — same spec | **FAIL**: `aria-allowed-attr [critical]` — `aria-selected` stamped on the rail's "Ask a Rishi" link | **PASS** after the shell restricted `aria-selected` to `role="tab"` |
| honest NO-VERDICT record — `test/smoke/smoke.spec.ts`, `test/demo/*` | **FAIL**: the record sat inside the hidden Wisdom panel | **PASS**: the record is page-level (server-rendered) and visible on every tab |
| Financials Chart ↔ Table — v9 spec | new gate; its negative control answers the island's feed with 503 and proves NO switch is rendered | pass — the same 8 rows both ways, newest first |
| Shareholding promoter bps QoQ — v9 spec + unit | new gate; one reported quarter → the line is absent, never "0 bps" (unit: null for 0/1 rows, null or NaN inputs) | pass |
| Financials Peak/Trough highlights — v9 spec + unit | new gate; a flat series, no observed value or a single quarter highlights nothing (unit) | pass — one mark of each kind in the chart and in the table |
| CI Gitleaks (secret scan) — run 53289855579 | **FAIL**: `generic-api-key` ×2 on the line that assigned the storage name `rishi_click_pref_v2` to a constant suffixed `_KEY` (entropy 3.54 against the rule's 3.5 floor) — a browser storage NAME from the spec, not a credential | **PASS**: reproduced locally with CI's own gitleaks 8.24.3 and command (2 leaks), fixed at the source by an identifier rename, history rewritten → `15 commits scanned … no leaks found`; no allowlist, gate untouched |

## CI finding — the Gitleaks false positive, and how it was closed

- What CI saw: every step 1–24 of "Lint, typecheck, test, validate" passed;
  step 25 (Gitleaks) failed on two commits of this branch, both the same line
  in `lib/stocksUnified/` (`suPrefs.ts:7`, and `dossierTabStore.ts:97` in the
  earlier commit). The matched "secret" is `rishi_click_pref_v2`, the
  localStorage name the spec's §1 table mandates — not a credential.
- Positive control: `gitleaks detect --redact --log-opts="--no-merges
  --first-parent origin/main^..HEAD"` (8.24.3, CI's command) on the
  pre-fix history → `leaks found: 2`.
- Fix at the source, the round-41 house pattern (`int-d2.md`, `int-a8-rec.md`):
  the constant is now `CLICK_PREF_STORAGE_NAME`, so the line no longer has the
  `…KEY = "…"` shape the rule reads as a credential assignment. A pure
  identifier rename was applied to every commit of this unmerged branch
  (`git filter-branch --tree-filter`; 3 files, 6 lines, nothing else differs
  from the pre-rewrite tree), and the reason is recorded in a comment at the
  constant. No `.gitleaks.toml`, no inline allow, no rule weakened.
- After: the same command → `15 commits scanned … no leaks found`.

## Defects the fail-first runs exposed in my own earlier code

- **Dossier islands could stay skeletons forever.** `useBundle` used a latest-wins
  gate shared by instrument key; a later island mounting invalidated an earlier
  island's valid response. Each hook instance now owns its abort controller.
  Playwright had caught it as "valuation panel never left `loading`".
- **The screener's lazy island was not mounted when its controls were first
  clicked.** The bar's JavaScript-dependent buttons now render disabled and the
  island enables them on mount (`data-su-v9="live"`), so there is never a dead
  click.

## Local CI replica of the `quality` job (this machine, final code commit `1ade3c28`)

```
EXIT[build]=0            EXIT[verify:isr]=0        EXIT[bundle:budget]=0
EXIT[validate:provenance]=0 (docs/PROVENANCE.md regenerated on the rebased tree; re-running the audit changes nothing)
EXIT[validate:encoding]=0  EXIT[validate:stocks]=0  EXIT[score:parity]=0
EXIT[freeAccessAudit]=0   EXIT[aiLoopAudit]=0       EXIT[routeAudit]=0
EXIT[lint:ratchet]=0     EXIT[check:branch]=0      EXIT[check:workflows]=0
EXIT[gitleaks]=0          15 commits scanned · no leaks found (8.24.3, CI's command)
EXIT[vitest]=0            Test Files 470 passed (470) · Tests 5295 passed (5295)
```

- Bundle budget: `/stocks 164.0 kB` (ratchet 162.9 + 2.0 tolerance = 164.86, OK);
  `/stock/[symbol] 172.9 kB` (ratchet 171.2 + 2.0 = 173.18, OK). Untouched
  `main` measured 172.4 kB for `/stock/[symbol]` on this machine, so the
  branch's true first-load delta is **+0.5 kB**: the tab controller, the
  visit gates and the lazy-island mounts. Every v9 module (pulse strip, X-ray,
  peer quadrant, Wisdom Council, screener tools, the Chart ↔ Table switch)
  sits behind `dynamic()` and costs the first load nothing.
- ESLint ratchet: `0 errors, 199 warnings` (baseline 217). The four warnings in
  the branch's source files sit on pre-existing lines (`Date.now()` during
  render on the stock page, etc.); the v9 modules lint clean.
- ISR manifest gate: `898 baked stock routes`.

## Browser acceptance — on the final code commit `1ade3c28`

Command (CI's smoke environment):

```
node scripts/ci/withCleanServer.mjs --port 3249 \
  --env EVIDENCE_FIXTURES_ENABLED=1 --env RANKINGS_ENABLED=true -- \
  npx playwright test <the 18 spec files below>
```

Result, verbatim: `112 passed (3.1m)`, `PW_EXIT=0`, no retries, no flaky.

| Spec file | Tests |
|---|---|
| `test/smoke/stocksUnifiedV9.spec.ts` (the v9 acceptance spec) | 31 |
| `test/smoke/pr-u-tab-coverage.spec.ts` · `test/smoke/shell.spec.ts` · `test/demo/demo-path.spec.ts` | 20 · 13 · 6 |
| `test/smoke/a11y-wcag.spec.ts` (axe, 7 routes incl. `/stocks` and `/stock/RELIANCE`) · `test/demo/a11y-demo-path.spec.ts` | 7 · 4 |
| `test/smoke/hydration-pins.spec.ts` · `evidence-fixtures.spec.ts` · `v88-equity-identity.spec.ts` · `a8-presentation.spec.ts` | 4 · 4 · 3 · 3 |
| `test/smoke/smoke.spec.ts` · `a5-navigation.spec.ts` · `theme-language-toggles.spec.ts` | 7 · 3 · 2 |
| `breadcrumb`, `c5-cls-stock`, `dossier-removed`, `b1-panel-removed`, `chat-slash-focus` | 1 each |

The two fixture-route suites (`a8-presentation`, `evidence-fixtures`) and the
chat focus spec had failed locally in earlier runs only because the smoke
environment above was not set; with it they pass (positive control that the
environment, not the code, was the difference).

## Notable environment facts (so a re-run can be interpreted)

- The sandbox has no database and limited outbound network: price observations
  are unavailable and the legal disclaimer cannot record acceptance when
  storage is blocked, so the blocked-storage tests dismiss it when it appears
  (the app's fail-safe is correct — it never claims an acceptance it cannot store).
- The Chart ↔ Table and promoter-bps browser tests answer the two islands'
  own feed (`/api/fundamentals?…type=quarterly|shareholding`) with fixed rows,
  so the assertions hold with or without outbound network; each carries a
  negative control that proves the control is absent when it should be.
- `npm run lint:ratchet` crashes (`ENOENT … test-results`) if it runs while
  Playwright is creating and removing `test-results/`. CI runs lint before the
  smoke job, so it never meets this; recorded as a finding, not changed here.
- The commit that adds this paragraph is documentation-only; every number
  above was produced on the code-identical parent `1ade3c28`.
