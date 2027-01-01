# pulse-shell-6tab — verification pass (axe + screenshots across the six tabs)

Owner directive, 2027-01-01: the verification matrix on PR #756 — chromium
install, production build, the pulse-related Playwright specs, an axe
color-contrast/WCAG 2.2 AA pass over all six tabs in BOTH themes at
1440px AND 390px, the default-route check, and per-tab screenshots.
Every required job below is reported with its command, exit code and
result (C42: a skipped job is never a pass; nothing was waived).

## Environment notes (deviations, stated honestly)

- `PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers` from the directive was
  installed to `/home/z/.cache/ms-playwright` instead: the shared sandbox
  rootfs was at 100% (a sibling lane's browser cache already lived there),
  and /tmp is on the same full rootfs. Same artifact, different directory.
- The original worktree was wiped by a sandbox recycle; it was recreated
  with `git worktree add /home/z/work/pulse-shell fix/pulse-shell-6tab`
  from the shared clone at the pushed HEAD fbd48c12. npm ci failed twice
  on cache corruption (raw: exit 254, then 228); node_modules was restored
  as an isolated private copy from the sibling lane's identical-lockfile
  install (`package-lock.json` blob verified identical; PR #756's commit
  is that lane's ancestor).

## Fail-first (C5) — two real defects the verification found, fixed in this commit

Raw RED: `verification-red.txt` (the full failed run: `npx playwright test
test/smoke/v81-pulse.spec.ts test/smoke/hydration-pins.spec.ts
test/smoke/ssr-content.spec.ts test/smoke/pr-u-tab-coverage.spec.ts
test/smoke/a11y-wcag.spec.ts --workers=2` → exit 1, **2 failed / 46
passed**):

1. `ssr-content.spec.ts:94 HYD-PINS: /pulse first byte carries the honest
   FX state` — with the Overview default, `/pulse?tab=macro`'s raw HTML no
   longer carried the currency section. ROOT CAUSE: `export const dynamic
   = 'force-dynamic'` sat in the client page where Next.js ignores route
   segment configs — the route was prerendered ○ Static with a baked
   default pane. FIX: the tab is now DERIVED from `useSearchParams()`
   inside a root Suspense boundary (one source of tab state — the sync
   effect and popstate listener are gone), and the live
   `export const dynamic = 'force-dynamic'` moved to the server layout
   (`app/pulse/layout.tsx`). Build output: `ƒ /pulse` (was `○ /pulse`);
   the first response now carries the pane the URL names.
2. `v81-pulse.spec.ts:41 the shared Economist Lens reframes the takeaways`
   — the lens reads on the Overview tab live inside the owner-locked
   collapsible drawer (`<details class="pb-lenses">`), which starts CLOSED
   ("Expand · Simulated personas"), so the read text was hidden. FIX: the
   spec opens the drawer before asserting (the test follows the locked
   design; the design is unchanged).

## What ran (raw commands, exit codes, results)

1. Browser install:
   `PLAYWRIGHT_BROWSERS_PATH=/home/z/.cache/ms-playwright npx playwright install chromium`
   → **exit 0** ("Chrome Headless Shell 153.0.8010.12 … downloaded").
2. Build: `npm run build` → **exit 0** ("✓ Compiled successfully in 18.0s",
   1024 static pages; `ƒ /pulse`, `ƒ /pulse/markets` after the layout fix;
   intermediate failed builds during the fix: exit 1 — the prerender
   error that motivated the Suspense boundary, raw in the session log).
3. Six-tab axe + screenshots gate (24 WCAG 2.2 AA scans = 6 tabs × 2 themes
   × {1440px, 390px}, the default-route check, 13 screenshots):
   `PULSE_6TAB_SHOTS=1 PLAYWRIGHT_BROWSERS_PATH=/home/z/.cache/ms-playwright npx playwright test test/smoke/pulseShell6Tab.spec.ts --workers=2`
   → **exit 0, 37 passed (1.8m)** — raw: `verification-6tab.txt`.
   - Axe violations found: **0** (no fixes needed; every scan asserted
     `violations === []` with the node target printed on failure).
   - Default-route check PASSED: `/pulse` with no query param renders the
     Overview tab — exactly one strip pill is `aria-current="page"` and it
     is Overview, the URL itself carries no query rewrite, the computed
     headline + 6-item tape render, the deals region does not.
     Screenshot: `screenshots/default-route-overview-light.png`.
4. Pulse-related Playwright specs:
   `PLAYWRIGHT_BROWSERS_PATH=… npx playwright test test/smoke/v81-pulse.spec.ts test/smoke/hydration-pins.spec.ts test/smoke/ssr-content.spec.ts test/smoke/pr-u-tab-coverage.spec.ts test/smoke/a11y-wcag.spec.ts --workers=2`
   → **exit 0, 48 passed (1.0m)** — raw: `verification-rest.txt` (includes
   the HYD-PINS first-byte leg against the now-dynamic /pulse, the FX
   settle + failure-injection legs, the drawer-open lens test, the FX
   shock slider on Macro & Brief, the QA registry fragment, the axe mood
   scan, and the 390px no-overflow pass over all six tabs).
5. Full vitest: `npx vitest run` → **exit 0 — Test Files 424 passed (424),
   Tests 4608 passed (4608)**.
6. `npx tsc --noEmit` → **exit 0**.
7. `npm run lint:ratchet` → **exit 0 — "Ratchet holds", 0 errors, 217
   warnings (baseline 217)**.
8. `npm run validate:encoding` → **exit 0 — "Encoding validation
   passed — no mojibake detected"**.
9. `TZ=UTC npx tsx scripts/provenanceAudit.ts` → **exit 0**, regenerated
   `docs/PROVENANCE.md` (snapshot follows the branch's last-app-commit
   date; committed with this change).

## Screenshots (13, this directory `screenshots/`)

Six tabs × {light, dark} at 1440px full-page + the default-route landing:
`overview-`, `global-`, `sectors-`, `macro-`, `deals-`, `evidence-` ×
`-light.png`/`-dark.png`, and `default-route-overview-light.png`.

## Honesty notes

- The WebServer stderr during the Playwright runs shows upstream-down
  paths (`[/api/pulse/blocks] fetch failed: NSE block-deal HTTP 403`,
  `[/api/pulse/breadth] fetch failed: NSE allIndices HTTP 403`, missing
  Supabase env) — the sandbox's datacenter IP is blocked by NSE and no
  database is configured; the pages render their designed honest
  unavailable states over those paths (C18), which the scans exercised.
- The axe scans cover the automatable WCAG subset (~30–40%); manual
  obligations remain audit items, not claims of this run.
