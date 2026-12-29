# P4-SECONDARY-ROUTES — gate evidence

**Branch `feat/p4-secondary-routes`**: `8a6ed252` (phase) + `a0d43640` (the Replay-bar → `/alerts` hand-off), on P3 `4b557947`.
Gates below ran at `a0d43640`. Raw files in `p4/`: agent (`fail-first-red.txt`, `pass-targeted.txt`, route-probe, eslint/i18n/ISR,
`shots/`) and steward (`heavy-gates.txt`, `routes12-local.txt`, `alerts-handoff.txt`, `alerts-handoff-draft.jpg`).

## What shipped (layered — every existing tab, filter and route stays mounted)

- `/news` — twist reveal: a card shows the toggle ONLY when the feed carried a snippet (`twistRevealState`); "Ask Rishi" per card; the RSS normaliser backfills snippets from alternate text fields (never a page scraper).
- `/rishis` — starter chips, emerald stance pill, **Live Debate Arena** built from EXISTING documented limitations ("Not documented" when a record carries none); the list keeps `listMethodologyDocs()` at request time.
- `/lab` — story-arc headline, **Diversification Shield slider** (0 % / 50 % / empty / unpriced → honest), Munger vs Greenblatt conviction read.
- `/alerts` — the PAGE is public: an anonymous visitor sees a calm, labelled SAMPLE preview + Sign-In CTA; `proxy.ts` exempts only that path. `/api/alerts*` stays **401** anonymous. **"Set alert at <close> →"** on a stock Replay bar hands the selected bar's close to `/alerts?symbol=&price=` (`parseReplayDraft`: symbol-shaped token + plain positive decimal under the API cap, else the plain view); the Sign-In CTA keeps the query; a signed-in user's form is prefilled with symbol + price (source-pinned; not exercised in the sandbox — there is no session here; the server re-validates on POST).
- `/pricing` — one free card, a Bar Replay bullet.

## Raw tails (local chain at `a0d43640`)

```
      Tests  3895 passed (3895)          VITEST_EXIT=0 · BUILD_EXIT=0 · ISR_EXIT=0 · BUDGET_EXIT=0
/ 157.8 kB OK · /stocks 159.9 kB OK · /stock/[symbol] 171.5 kB OK (13 scripts)   — first-load JS unchanged
server on 3104 status=200 · SMOKE_EXIT=0 → 92 passed (1.6m) · GATES_SCRIPT_EXIT=0
```

## Console — 12 routes × desktop + mobile (`p4/routes12-local.txt`)

20 of 24 captures are clean beyond the pre-existing CSS-preload warning: `/stocks`, `/lab`, `/alerts` (200 anonymous),
`/crypto`, `/forex`, `/commodities`, `/bonds`, `/rishis`, `/news`, `/pricing`. `/` and `/pulse` carry the sandbox's
no-database 500s from `/api/pulse/breadth` and `/api/pulse/blocks` ("Failed to fetch breadth") — environment only (those
endpoints answer on the deployed site; see the live verification added after deploy). Page errors: **0** on all 24.

## Replay-bar → `/alerts` hand-off (`p4/alerts-handoff.txt`)

```
/alerts (anonymous) → 200 · sample visible · GET /api/alerts 401 · CTA "/auth/signin?next=/alerts"
/alerts?symbol=RELIANCE&price=2861.05 → rules "RELIANCE is at or above ₹2,861.05" / "… at or below ₹2,861.05"
                                   line "From Bar Replay — the selected bar's close (delayed data, not a live quote) · RELIANCE · ₹2,861.05"
                                   CTA next=/alerts?symbol=RELIANCE&price=2861.05 (kept through sign-in)
?symbol=<script>&price=5 · price=1e3 · price=0 · lowercase symbol · price=1e9 → NO draft, plain sample view
/stock/RELIANCE → "Set alert at ₹1,217.00 →" href /alerts?symbol=RELIANCE&price=1217 → click lands on the prefilled page
/crypto/BTC → 0 alert links (the server's kinds are NSE price rules — nothing is offered or invented for other classes)
```

## Fail-first and re-pins

- Agent fail-first: `Test Files 2 failed (2) · Tests 30 failed | 33 passed (63)` before implementation (`p4/fail-first-red.txt`).
- Steward fail-first for the hand-off: `6 failed | 62 passed` (`parseReplayDraft is not a function`, the placeholder marker, two i18n keys) → `68 passed`.
- Re-pinned: `test/proxy.access.test.ts` (the `/alerts` page exemption, API still 401) and the `P4_ALERTS_REPLAY_MARKER` pin (now built).
