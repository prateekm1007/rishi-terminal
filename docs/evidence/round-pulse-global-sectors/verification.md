# Verification pass — pulse-global-sectors (owner directive §5 + follow-up)

SHA under verification: this commit (fix/pulse-global-sectors, stacked on
`fix/pulse-shell-6tab` @ fbd48c12). Every check below ran in the worktree
`/home/z/work/pulse-global` against the exact tree of this commit; raw
outputs live beside this file (`playwright-run1.txt`, `playwright-run2.txt`,
`build.txt`, `battery.txt`, `screenshots/`).

## 1. Playwright browser + production build

```
$ PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers npx playwright install chromium
EXIT:0   (chromium-1243 + chromium_headless_shell-1243 + ffmpeg-1011)

$ npm run build
✓ Generating static pages (1024/1024) in 53s
EXIT:0   (raw output: build.txt)
```

Note (environment, honestly): the first build attempt died with
`ENOSPC: no space left on device` — the 9.9G sandbox rootfs was 100% full
(shared with two other worktrees). Freed this task's own artifacts (partial
`.next`, the full-chromium build — headless shell retained) and the build
completed. No check was weakened.

## 2. Ticker parity (§1) — one source, identical values

Spec: `test/smoke/pulse-global-sectors.spec.ts` (the parity describe block).
Both quote lanes (`/api/prices`, the pulse's snapshot; `/api/prices/batch`,
the shell TickerStrip's lane) are fulfilled from ONE fixed observation set,
then the two real render paths are compared symbol-for-symbol:

- World cards: NIFTY50, SENSEX, SPX, DJI, IXIC, DAX, FTSE, HSI — card price
  and change equal the ticker's rendered value and change, in BOTH themes.
- Crypto rows: BTC, ETH, SOL — row price equals the ticker's value.
- USD/INR is in the directive's parity set but the shell's `TICKER_SYMS`
  (15 symbols) does not carry it, so its parity rule reads "renders the
  pulse's snapshot value" — asserted directly against the source value.
- GOLD/SILVER/WTI/BANK NIFTY render no number on the Global tab
  (ticker-only symbols), so no Global number can diverge for them.

```
$ PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers npx playwright test \
    test/smoke/pulse-global-sectors.spec.ts test/smoke/v81-pulse.spec.ts
  ✓ 1  parity (emerald-light) (1.9s)
  ✓ 2  parity (emerald-dark) (1.1s)
  ✓ 3-6  axe + screenshot, 4 combos (9.8-11.2s each)
  ✓ 7-18 (v81-pulse: tab renders, rotation SIMULATED, FX slider,
          registry drawer, breadth axe, overflow, disclaimer…)
  18 passed
  1 failed  ← documented below (pre-existing on the stacked base)
EXIT:1  (raw output: playwright-run2.txt; the first run, playwright-run1.txt,
        additionally caught ONE defect of mine — see §4)
```

## 3. axe WCAG 2.2 AA + screenshots (light AND dark, 1440px AND 390px)

16 scans (Global world / crypto / forex + Sectors, × emerald-light /
emerald-dark, × 1440 / 390): **zero violations in every scan** (the
`assertClean` helper fails on any violation kind — no exclusions, the
ENG-4 contract). Screenshots (16 PNGs, 1.8M): `screenshots/
global-{world,crypto,forex}-{theme}-{width}.png` and
`screenshots/sectors-{theme}-{width}.png`.

Dark-theme active-pill ink (the E6-08 decision): verified BOTH ways —
axe's color-contrast rule passes on the dark-theme pill, and the
arithmetic (WCAG relative luminance):

```
ink #0E1613 on accent #22A376... (dark)  -> 5.76:1  passes 4.5:1  (kept)
white #FFFFFF on accent #22A378 (dark)   -> 3.19:1  FAILS         (mockup's white — not used in dark)
white #FFFFFF on accent #0A6C4F (light)  -> 6.42:1  passes        (locked light palette kept)
```

Per the directive's rule, the mockup's white would have failed in dark —
the dark ink stays.

## 4. Defects found by this pass, and their dispositions

1. **MINE — FIXED.** `v81-pulse` "the yield curve and breadth never render
   a fabricated point without a payload" failed on the first run: my merged
   Sectors tab changed the two honest-unavailable strings the browser spec
   pins (`playwright-run1.txt`, failure 2). Fixed by restoring the exact
   pinned vocabulary in `components/pulse/SectorsTab.tsx`
   ("No advance/decline observation in the current payload — nothing is
   estimated." / "No sector observation in the current payload — nothing
   is estimated."); the test passes in `playwright-run2.txt`. No check was
   weakened — the product copy was aligned to the pinned contract.
2. **PRE-EXISTING on the stacked base — NOT mine, reported, not fixed
   here (C26 scope).** `v81-pulse` "the shared Economist Lens reframes the
   takeaways" fails on `/pulse?tab=overview`: the "Lens off — …" callout
   renders INSIDE PR1's collapsible `<details className="pb-lenses">`
   drawer, so it is hidden until the drawer is expanded and the
   `toBeVisible` assertion fails. Evidence it is not from this diff:
   `git diff origin/fix/pulse-shell-6tab...HEAD -- components/pulse/OverviewTab.tsx`
   is EMPTY (0 lines) — the callout's DOM is entirely PR1's code, and the
   failure reproduces with the breadth payload mocked out. It surfaces now
   because this is the first Playwright run on the stacked branch (PR 1's
   battery ran vitest/tsc/lint only). Disposition for the merge queue: fix
   in the pulse-shell-6tab branch (open the drawer by default, or move the
   lens-off callout outside it) before this stacked PR lands — its CI
   runs the same blocking smoke suite.

## 5. Unit battery (final tree — all from this exact commit's tree)

```
npx vitest run                Test Files 425 passed (425) · Tests 4645 passed · EXIT:0
npx tsc --noEmit             (no output)                                        EXIT:0
npm run lint:ratchet         0 errors, 216 warnings vs baseline 217 — holds      EXIT:0
npm run validate:encoding    "Encoding validation passed — no mojibake"          EXIT:0
npx tsx scripts/provenanceAudit.ts   38 pages · docs/PROVENANCE.md no drift      EXIT:0
npm run check:branch -- --base origin/fix/pulse-shell-6tab         PASS          EXIT:0
(default-base check:branch reds on the stacked tokens below this commit —
 documented expected for a stacked PR; see battery.txt §6c)
```

(A mid-battery full vitest run with 39 ENOSPC failures was discarded and
re-run clean — the disk was momentarily 100% full from a concurrent build;
the clean rerun above is the recorded result. The discarded run is not
counted as a pass of anything.)

## 6. Directive items checklist

- §1 ticker parity (16 symbols, one source, no second fetch): implemented
  (the page's single `/api/prices?symbols=pulseSnapshotSymbols()` fetch;
  GlobalTab takes `prices` as a prop, no quote fetch) and verified by the
  parity spec legs (§2 above).
- §2 per-row freshness tags: crypto rows and forex rows each render their
  own presentation-state tag (CACHED when cached, LIVE when live, "—" when
  unavailable); pinned in `test/pulseGlobalSectors.test.ts`.
- §3 no internal-only controls on the pulse surfaces: absence check for
  "vs Competitors" / "Full Audit" / defect/QA drawers + a positive control
  that the customer controls (sub-nav, pills, sort headers, ThemeToggle)
  exist — pinned in `test/pulseGlobalSectors.test.ts` (36 tests, all pass).
- §5 Playwright + axe + screenshots: this file.
