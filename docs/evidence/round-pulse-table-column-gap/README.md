# Pulse tables keep a column gutter and scroll instead of overlapping (2027-01-01)

Token: `pulse-table-column-gap`. Branch `fix/pulse-table-column-gap`.

## Observed on production (sha cfb94fc4 — the six-tab stack without this fix)

Measured between adjacent header text runs on the live site (`before-production-390.txt`):

| viewport | table | smallest gap between adjacent headers |
|---|---|---|
| 1440 px | Macro & Brief › FX shock — "Est. EPS Impact" → "Sensitivity" | **0 px** (read as one run-on string) |
| 390 px | Macro & Brief › FX shock (5 columns) | **−67.3 px** (overlap) |
| 390 px | Block Deals (7 columns) | **−68.8 px** (overlap) |
| 390 px | Sectors (7 columns) | 1.4 px |
| 390 px | Macro & Brief › annual baseline | 0 px |

Cause: broadsheet cells are flush left (0 left padding) and right-aligned cells are flush
right, so a left-aligned column that follows a right-aligned one has no gutter; and a
table inside a `ScrollRegion` had no minimum width, so at 390 px it squeezed to the
container and its columns ran into each other instead of scrolling.

## Change

`app/pulse/pulse-broadsheet.css`:

- `.tbl-wrap > .pb-table { width: max-content; min-width: 100%; }` — inside a scroll region a
  table keeps its natural width (at 390 px it scrolls; at desktop it still fills the region).
- `.pb-table :is(thead th, tbody td).r + :is(th, td):not(.r) { padding-left: 18px; }` — a
  left-aligned column that follows a right-aligned one keeps a gutter.
- `@media (max-width: 600px)`: non-right-aligned cells get 18 px right padding, so every pair
  of columns keeps a readable gutter once the table scrolls.

`test/smoke/v81-pulse.spec.ts` ("the FX shock slider calculates from the published matrix")
measures the header text gaps: ≥ 16 px at desktop, ≥ 16 px at 390 px, and the table wider
than its scroll region at 390 px.

## Red → green

- `red.txt` — the new assertions against the build WITHOUT the fix: `Expected: >= 16`,
  `Received: 0` → `1 failed`.
- `green.txt` — against the build with the fix: `1 passed`.

## Local gates on the branch

`npx tsc --noEmit` exit 0 · `npx eslint test/smoke/v81-pulse.spec.ts` 0 problems ·
`npx vitest run` on the five suites that pin this stylesheet and the scroll regions
(`pulseGlobalSectors`, `pulseShell6Tab`, `v81.pulse.scrollRegion`, `pulseMacroDealsEvidence`,
`v81.pulse`) 122 passed · `npx next build` exit 0 · Playwright on the eight pulse-related
spec files 81 passed (incl. "no page-level horizontal overflow on any tab" and axe) ·
axe WCAG 2.2 AA at 390 px on the fixed build with every `/api/**` answering 503:
10 captures, 0 violations.

`after-local-390.txt` / `after-local-1440.txt`: the same measurement on the fixed build —
no negative gap; FX table 513 px wide inside a 302 px region (it scrolls), Block Deals
583 px inside 342 px.
