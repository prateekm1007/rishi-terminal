# Verification pass — pulse-macro-deals-evidence (PR #758, owner directive 2027-01-01)

Owner directive (session e317df10): run the repo's pulse Playwright specs plus an axe
color-contrast scan (the `test/demo/a11y-demo-path.spec.ts` AxeBuilder pattern) on the Macro
& Brief, Block Deals and Evidence tabs, light AND dark themes, 1440px AND 390px; screenshots
of each combination plus the FX shock slider moved OFF 0% (+3.0%); raw outputs saved (C42:
a skipped job is never a pass). All commands below were executed in the worktree
`/home/z/work/pulse-macro` on the tree that this round's final commit carries.

Environment prep (exit 0 each):

```
PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers npx playwright install chromium   # exit 0
npm run build                                                              # exit 0
```

## 1. The repo's pulse smoke specs — first run: 3 failed / 45 passed (exit 1)

Command: `PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers npx playwright test
test/smoke/v81-pulse.spec.ts test/smoke/hydration-pins.spec.ts
test/smoke/ssr-content.spec.ts test/smoke/pr-u-tab-coverage.spec.ts
test/smoke/a11y-wcag.spec.ts` — exit 1, raw output in `smoke-run1.txt` (committed alongside
this file). The three failures and their dispositions:

1. `v81-pulse › the FX shock slider calculates from the published matrix` — the final
   assertion checked the +5% shocked spot (98.1750) AFTER the test had already moved the
   slider to −3% (the panel showed 90.6950). A test bug in this round's own spec update:
   fixed by asserting 98.1750 right after the +5 fill and 90.6950 after the −3 fill
   (both values are the observed base 93.5 × (1 ± shock)).
2. `v81-pulse › the shared Economist Lens reframes the takeaways` — PRE-EXISTING on the
   stacked base `fbd48c12` (PR #756): the locked design renders the lens reads inside a
   collapsed `<details>` drawer, so the "Lens off" callout resolved hidden. Fixed by
   following the locked design's interaction — the test opens the drawer before asserting
   (every original assertion is retained; one added click).
3. `ssr-content › HYD-PINS: /pulse first byte carries the honest FX state` — PRE-EXISTING
   on the stacked base: `/pulse` was prerendered as an Overview shell for every `?tab=`
   value (route segment config is not honored in a Client Component page), so the macro
   pane — and its honest FX state — never reached the first byte. Root-cause fix (this
   round): `app/pulse/layout.tsx` (the nearest server segment) now exports
   `dynamic = 'force-dynamic'`, and the page initializes its tab from
   `useSearchParams` (available on the server during the initial render of a dynamically
   rendered route, Next 16 docs), so the requested pane rides the first byte; no-param
   `/pulse` still lands on Overview (`canonicalPulseTab(null)`). The red/green for this
   fix is the failing spec above → the passing run below.

## 2. Final run: ALL PASS (exit 0)

```
PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers npx playwright test \
  test/smoke/v81-pulse.spec.ts test/smoke/hydration-pins.spec.ts \
  test/smoke/ssr-content.spec.ts test/smoke/pr-u-tab-coverage.spec.ts \
  test/smoke/a11y-wcag.spec.ts test/smoke/mde-verification-probe.spec.ts
  62 passed (1.8m)                                          # exit 0
```

Per file (from the raw output in `smoke-run2.txt`): v81-pulse 13 · hydration-pins 4 ·
ssr-content 4 · pr-u-tab-coverage 20 · a11y-wcag 7 · the verification probe 14.

## 3. The axe verification probe — zero WCAG 2.2 AA violations on all 12 combinations

`probe.spec.ts` (committed alongside this file — the canonical copy; it was run as
`test/smoke/mde-verification-probe.spec.ts`, removed before the commit so CI does not
carry a screenshot-writing spec) scans each of Macro & Brief / Block Deals / Evidence with
the full WCAG AA tag set (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` — color-contrast
included) at 1440px and 390px in `emerald-light` and `emerald-dark` (the theme applied
pre-paint via `localStorage["rishi.theme"]`), then captures a full-page screenshot.

Result: **0 violations, all 12 combinations** (12 tests passed; any violation fails the
run — `assertClean` mirrors the repo's E6-08 gate, and a violation is fixed, never
waived). Scope note (rule 16, carried from E6-08): axe-core automates ~30-40% of WCAG;
manual obligations remain audit items.

## 4. The FX shock slider at +3.0% (screenshot proof)

`fx-slider-plus3-light-{1440,390}.png` — the slider moved OFF 0% to +3.0% via
`fill("3")` (the owner-directed 0.5-step grid) against a deterministic live-shaped
USD/INR observation (base 93.5). The passing assertions prove what the screenshot shows:
shocked spot **96.3050** (93.5 × 1.03), the IT row's **+5.40%** EPS impact (published
+1.8%/1% sensitivity × 3), and the **HEURISTIC** tag.

## 5. Screenshot inventory (screenshots/)

| File | Proves |
| --- | --- |
| macro-{light,dark}-{1440,390}.png | Macro & Brief: annual baseline + withdrawn tables, yield curve, sim panel, archival brief |
| deals-{light,dark}-{1440,390}.png | Block Deals: KPI strip + 7-column table (honest not-resolved state — the sandbox's NSE upstream is 403) |
| evidence-{light,dark}-{1440,390}.png | Evidence: manifesto + the 6-state freshness table |
| fx-slider-plus3-light-{1440,390}.png | The slider OFF 0% at +3.0%: spot 96.3050 + sector EPS impacts + HEURISTIC |

## 6. The rest of the battery on the final tree (owner-directive §5 + protocol Tier 1/2)

```
npx tsc --noEmit                       # exit 0, clean
npm run lint:ratchet                   # exit 0 — 0 errors, 209 warnings < baseline 217 (baseline not lowered)
npm run validate:encoding               # exit 0 — no mojibake detected
npm run verify:isr                      # exit 0 — PASS (/ 60s, /commodities 60s, /stock/[symbol] template, 898 baked routes; /pulse is not pinned by this gate)
npm run bundle:budget                   # exit 0 — all routes OK under the 200 kB budget
npx tsx scripts/provenanceAudit.ts      # exit 0 — no docs/PROVENANCE.md drift
npx vitest run                          # exit 0 — 425 files, 4641 tests passed (see below)
```

Full vitest suite: `425 passed (425) / 4637 tests` — exit 0 (raw tail in `battery.txt`,
updated by this round; the count is one higher than the pre-directive run because the
round's test file gained the spread-callout pin). Nothing was skipped; no gate is reported
as passed without its raw output above.

## 7. Owner-directive item (1) — confirmed in the implementation

- **Slider step 0.5% across −10%..+15%**: `lib/pulse/fxShock.ts` — `FX_SHOCK_RANGE.step`
  is `0.5`; `clampShock` snaps to the half-percent grid (2.6 → 2.5). Pinned by
  `test/pulseMacroDealsEvidence.test.ts` and `test/v81.pulse.test.ts`, and exercised by
  the slider screenshots/tests at +3.0%.
- **Yield curve vertical spread callout**: `components/pulse/MacroBriefTab.tsx` — the
  dashed vertical connector between the US 10Y and India 10Y points with the
  `Spread +X bps` label, computed from the curve's own `indiaUsSpread`. Pinned by
  `test/pulseMacroDealsEvidence.test.ts` ("the vertical spread callout…").
