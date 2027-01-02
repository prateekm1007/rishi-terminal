# Evidence — stocks-unified-v9 (900-stock screener, 9-tab dossier, Rishi Wisdom Council)

Founder order 2027-01-02 (in-session): the v9 prototype
`rishi_stocks_unified_v9_clean_screener_styled_rishi_wisdom_council.html` and the
"Stocks 900-Stock Production Implementation Spec". It supersedes the earlier v2
scaling spec on two points (the screener scatter plot is removed; the Rishi
Wisdom Council is added) and keeps the rest of the v2 flow.

Branch `feat/stocks-unified-v9`, token `stocks-unified-v9`, based on
`origin/main` `bed3a673`. Session tag `[builder-stocks-unified-v9]`. All
commands ran in this sandbox on the pushed head named in the PR.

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

## Defects the fail-first runs exposed in my own earlier code

- **Dossier islands could stay skeletons forever.** `useBundle` used a latest-wins
  gate shared by instrument key; a later island mounting invalidated an earlier
  island's valid response. Each hook instance now owns its abort controller.
  Playwright had caught it as "valuation panel never left `loading`".
- **The screener's lazy island was not mounted when its controls were first
  clicked.** The bar's JavaScript-dependent buttons now render disabled and the
  island enables them on mount (`data-su-v9="live"`), so there is never a dead
  click.

## Local CI replica of the `quality` job (this machine, pushed head)

```
EXIT[build]=0            EXIT[verify:isr]=0        EXIT[bundle:budget]=0
EXIT[provenance]=0 (regenerated docs/PROVENANCE.md committed: /stocks/wisdom/* = seed, SeedDataBanner present)
EXIT[encoding]=0         EXIT[validate:stocks]=0   EXIT[score:parity]=0
EXIT[freeAccessAudit]=0  EXIT[aiLoopAudit]=0       EXIT[routeAudit]=0
EXIT[lint:ratchet]=0     EXIT[check:branch]=0      EXIT[check:workflows]=0
EXIT[vitest]=0
```

- Bundle budget: `/stocks 164.0 kB` (ratchet 162.9 + 2.0 tolerance = 164.86, OK);
  `/stock/[symbol] 172.8 kB` (ratchet 171.2 + 2.0 = 173.18, OK). Untouched
  `main` (`deb0018d`) measured 172.4 kB for `/stock/[symbol]` on this machine,
  so the branch's true first-load delta is **+0.4 kB**: the tab controller, the
  visit gates and four lazy-island mounts. Every v9 module (pulse strip, X-ray,
  peer quadrant, Wisdom Council, screener tools) sits behind `dynamic()` and
  costs the first load nothing.
- ESLint ratchet: `0 errors, 198 warnings` — unchanged from the branch's v2
  state; the v9 code added no net warning.
- ISR manifest gate: `898 baked stock routes (cap 60s)`.

## Browser acceptance — `test/smoke/stocksUnifiedV9.spec.ts`

Command: `node scripts/ci/withCleanServer.mjs --port N -- npx playwright test …`
Result: recorded verbatim in the PR body from the run on the pushed head
(spec-by-spec counts, including the positive and negative controls above).

## Notable environment facts (so a re-run can be interpreted)

- The sandbox has no database and limited outbound network: price observations
  are unavailable and the legal disclaimer cannot record acceptance when
  storage is blocked, so the blocked-storage tests dismiss it when it appears
  (the app's fail-safe is correct — it never claims an acceptance it cannot store).
