# P2-STORYBOOK-DOCK — gate evidence

**Branch `feat/p2-storybook-dock`**: phase commit `0e43afb2` + steward fix `990068fd`, on main `5419f264`. The gates ran
at `f3d79ac9` — the fix commit's SHA before the final rebase onto main; `git diff f3d79ac9 990068fd -- . ':!docs' | wc -l`
→ **0** (the rebase changed no non-docs file), so the raw tails below describe this code. This file and the screenshots are
a docs-only commit on top. Raw tails: `p2/gates.txt`, `p2/screens.txt`.
Screenshots (final build, local CI env, no database): `p2/<asset>-desktop.jpg` (1440 wide, full page) and
`p2/<asset>-mobile.jpg` (390 wide, full page laid out as 1700-px columns) for stock RELIANCE, crypto BTC, forex EURUSD,
commodities GOLD, bonds IN10YS.

## What shipped (layered on the five detail pages; every existing module stays mounted below in an open "Pro details")

- `components/storybook/StorybookShell` (one shared shell, per-asset accent/badge), `StoryMode` (pure hero, verdict badge
  from existing verdict data, timeframe pills, line chart with turning-point dots, Story Strip fed only by dated
  `/api/news` records, three chapter beats, Your Turn poll), `ProMode` (KPI strip, comparative chart, filterable feed,
  per-asset modules incl. the simulated US 10Y shock), `AdvisorDock` (Ask Rishi | AI Brief & Risks; empty query box;
  persona select + 2×2 grid + starter chips). Every `Ask Rishi →` goes through the one `askRishiWithContext` path.
- `test/p2StoryboardDock.storybook.test.ts` (22), `storybook` i18n namespace (en + hi), `components/storybook/storybook.css`.

## Gate — desktop + mobile on all five assets, no dead space, clean query box, handoffs, shock slider

| Check | Result |
|---|---|
| Shell mounted · mode tabs | `[data-storybook-root]` on all 10 captures; `story/none` (no verdict locally) |
| Console / page errors / bad HTTP | page errors **0**, bad HTTP **0** on all 10; console entries are only the pre-existing CSS-preload warning (all ten; also seen on the live site) plus one `ERR_SSL_PROTOCOL_ERROR` on the `/auth/signin` prefetch (desktop only; sandbox artefact — the probe hits `https://localhost`) |
| Clipping | every measured block `clippedRight: false` — desktop x=16…1424, mobile x=12…378 |
| Reserved chart slot (no collapse before data) | 966×354 desktop, 308×113 mobile on every asset |
| Dock | 340 wide desktop; empty query box on load on all five assets, Ask tab selected (`storybook_func` output) |
| `Ask Rishi →` (Pro Mode) | handoffs 6 / 29 / 7 / 19 / 6; first click → Ask tab, query box = the verbatim context (e.g. `KPI · 29 Dec 2026 · Price ₹1,221.00`), `POST /api/chat` **0** |
| Bonds `Simulate US 10Y Shock` | keyboard End → `+100 bps`, Home → `-100 bps`, 5×→ → `-75 bps`; `data-shock-bps` follows |

```
### HEAD f3d79ac9 on feat/p2-storybook-dock
 Test Files  369 passed (369)
      Tests  3744 passed (3744)
VITEST_EXIT=0 · BUILD_EXIT=0 · ISR_EXIT=0
/                       157.8 kB    200 kB   159.1 kB   OK  (11 scripts)
/stocks                 159.9 kB    200 kB   162.9 kB   OK  (11 scripts)
/stock/[symbol]         171.5 kB    200 kB   171.2 kB   OK  (13 scripts)
BUDGET_EXIT=0 · server on 3102 status=200 · SMOKE_EXIT=0 → 92 passed (1.7m) · GATES_SCRIPT_EXIT=0
### axe (wcag2a, wcag2aa, wcag22aa), final build
/stock/RELIANCE      axe violations=0
/crypto/BTC          color-contrast(5)   /forex/EURUSD color-contrast(3)
/commodities/GOLD    color-contrast(8)   /bonds/IN10YS color-contrast(20)
→ 0 of those nodes sit inside the Storybook shell (`.sb-*`); they are the legacy page colours
  (#888888, #999999, #ef4444, #fb923c, #66ac99 on `.card-sacred` …), present on the live site before P2.
```

## Defects the suite found on the phase commit, fixed in the steward commit

1. **axe contrast** (`a11y-wcag.spec` on `/stock/RELIANCE`): the per-asset accent was text colour — `#00d07a` on
   `#f8fafc` reads 1.94:1; opacity on labels → 3.73:1. Text now uses `--sb-ink` (accent on dark themes; a darkened
   sibling per asset on the light themes, all ≥ 4.5:1); opacity removed from text-bearing states. Stock page: 0 violations.
2. **CLS** (`c5-cls-stock.spec`, < 0.01): measured **0.0527** — the chart slot grew 98→279 px when the series arrived and
   the hero gained a line on live clauses. The slot reserves the 600:220 chart box in every state; the clause list keeps
   one line. Smoke suite green (92) after the fix.
3. **axe target-size** on `/commodities/GOLD`: the 14×14 turning-point dots had an 18 px safe space. The button is now a
   real 24×24 target (the 14 px dot is its `::after`) and the series pad is 22 viewBox units; measured `24x24`.

## Honest states (kept) — local build has no database / no vendor feed

`No series on record for this timeframe — nothing is drawn.` · `No dated events on record` · `No observation time disclosed` ·
`Verdict: No Verdict` · `Not observed — this input is not on record`. Where the CI fixtures supply a series, the page
shows the value with its own source and observation stamp (`Reliance Industries was observed at ₹1,221.00 (-0.76%) as of
Tue 29 Dec, 15:38 IST · yahoo-bulk.`). The dock carries the simulated-persona label; nothing is sent until the user asks.

## Known, deliberate

- The `10m` pill is a disabled `ships with Bar Replay (P3)` placeholder in this phase; P3 replaces it with the replay jump.
- The legacy contrast violations on the crypto / forex / commodities / bonds detail pages are **not** touched here (pre-existing,
  outside this phase's scope) and are reported, not fixed.
