# P4-SECONDARY-ROUTES — live ECS verification (C6)

**Deployed SHA** `16b1dd9bbf8688089c4ace0fe84a75c35952a7e9` (merge of PR #656), read from `GET /api/version` at 2026-12-29T22:33Z,
≈8 min after the merge (22:25:26Z). Raw: `p4-live/` (version.txt, routes12-live.txt, alerts-handoff.txt, alerts-handoff-draft.jpg, desktop +
mobile shots of `/news`, `/rishis`, `/lab`, `/alerts`, `/pricing`).

## Gate — clean console on all 12 routes

`/`, `/stocks`, `/lab`, `/alerts`, `/crypto`, `/forex`, `/commodities`, `/bonds`, `/pulse`, `/rishis`, `/news`, `/pricing` × desktop 1280 +
mobile 390: **24 of 24 captures** — HTTP 200, **0 page errors, 0 bad HTTP, 0 console errors**. The only console entry anywhere is the
pre-existing warning `…css was preloaded using link preload but not used within a few seconds` (1–4 per page; present before this phase).

## `/alerts` and the Replay-bar hand-off

| Request / step | Live result |
|---|---|
| `GET /alerts` anonymous | **200** — SAMPLE tag, "Sample rules — illustration, not active", `TCS is at or above —`, CTA "Sign in to create your own alerts" (`/auth/signin?next=/alerts`) |
| `GET /api/alerts` anonymous | **401** (fail-closed, unchanged) |
| `GET /alerts?symbol=RELIANCE&price=2861.05` | 200 — rules `RELIANCE is at or above / below ₹2,861.05`, line "From Bar Replay — the selected bar's close (delayed data, not a live quote) · RELIANCE · ₹2,861.05", CTA keeps the query through sign-in |
| `<script>` symbol · `1e3` · `0` · lower-case · `1e9` | no draft — the plain sample view |
| `/stock/RELIANCE` → replay bar | "Set alert at ₹1,217.00 →" (`/alerts?symbol=RELIANCE&price=1217`); click lands on the prefilled page |
| `/crypto/BTC` | 0 alert links (the server's kinds are NSE price rules) |

Not exercised here: the signed-in prefilled form (no session in this environment) — source-pinned, server re-validates on POST.

## Pages (desktop + mobile)

`/news` pills + "Ask Rishi" per card · `/rishis` starter chips and the Debate Arena · `/lab` keeps the Empty state (the Shield and conviction
blocks sit with holdings) · `/alerts` public preview · `/pricing` one free card with the Bar Replay bullet.
