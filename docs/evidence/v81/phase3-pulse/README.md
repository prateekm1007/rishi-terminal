# Phase 3 — Economy Plus (nine tabs): evidence

Probe: `scripts/probe-pulse.mjs` (Playwright + axe-core `wcag2a`, `wcag2aa`, `wcag22aa`), production build of this branch, local server.

| File | What it is |
|---|---|
| `nine-tabs-36-combos-prefix-a11y-fix.json` | Nine tabs × 1440/390 × emerald-light/emerald-dark **before** the ScrollRegion fix. Zero overflow, one shared Economist Lens on every tab, zero page errors, axe clean at 1440; `scrollable-region-focusable` at 390 on overview (1), currency (2), breadth (1), blocks (1). |
| `nine-tabs-390-postfix-a11y-fix.json` | All nine tabs at 390 × both themes **after** the fix (commit `961c62d7`): 18 combos, zero axe violations, zero overflow, zero page errors. |
| `postfix-390-pulse-{overview,currency,breadth,blocks}-390-light.png` | The four previously flagged tabs at 390 after the fix. |
| `pulse-*.png/.json` (earlier) | 1440/390 captures of overview, currency, rotation and the registry drawer from the first pass. |

The desktop-only CI axe smoke could not see the 390 px findings; `test/v81.pulse.scrollRegion.test.ts` now pins that every Pulse scroll container is a focusable region.
