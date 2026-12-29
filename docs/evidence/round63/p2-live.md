# P2-STORYBOOK-DOCK — live ECS verification at the merged phase (`3af5c6ba`)

`GET /api/version` → `sha 3af5c6ba7e973ffa6e65bc6cd22a3792db9f1da2` (aws-ecs) at 2026-12-29T19:11Z, ≈9 min after the merge
(19:01:42Z). Raw: `p2-live/` (version.txt, screens.txt, func.txt, axe-5-routes.txt, BTC + RELIANCE desktop/mobile shots).

## Gate on the deployed site — desktop + mobile, five assets

| Check | Live result |
|---|---|
| HTTP / console / page errors / bad HTTP | 200 × 10 captures; page errors **0**, bad HTTP **0**; the only console entry is the pre-existing CSS-preload warning |
| Shell | `[data-storybook-root]` mounted on `/stock/RELIANCE`, `/crypto/BTC`, `/forex/EURUSD`, `/commodities/GOLD`, `/bonds/IN10YS`; Story/Pro tabs present |
| Clipping / dead space | every measured block `clippedRight: false`; chart slot reserved 966×354 (desktop) / 308×113 (mobile); dock 340 / 342 wide |
| Dock | Ask tab selected, **empty query box** on load on all five assets |
| `Ask Rishi →` (Pro Mode) | handoffs 6 / 19 / 6 / 21 / 6; first click → Ask tab + the verbatim context with LIVE values (`KPI · 30 Dec 2026 · Price $47,870.71`, `Rate 1.0635`, `3,559.30 $/oz`, `IN10YS 6.84%`), `POST /api/chat` **0** |
| Bonds `Simulate US 10Y Shock` | End → `+100 bps`, Home → `-100 bps`, 5×→ → `-75 bps` |

## What the live data showed that the CI fixtures could not (→ fixed in the follow-up commit)

- **`/crypto/BTC` Story chart**: 90+ turning-point dots covering each other on desktop and mobile (`p2-live/btc-chart-90plus-dots.jpg`);
  axe `target-size` 78 nodes in the route scan and 93 in the attribution scan a minute later (same page) — **all** `.sb-dot` inside
  the shell, each 24×24 target partially obscured by its neighbours.
  Gold / EURUSD / RELIANCE had a handful of dots and no hit. The noisy crypto series is the case the fixture never produced.
- Hero dominance: `55.26182769183%` (raw float).
- Fixed by `placeStoryDots` (dated events first, then the most prominent extrema that keep a 24-px clearance, max 8) and `plainPct`.

## Legacy, pre-existing — reported, not touched (0 nodes inside the shell)

`color-contrast`: BTC 14, EURUSD 3, GOLD 8, IN10YS 24 — `#fb923c`, `#ef4444`, `#66ac99`, `#999999`, `#888888` on the old
detail modules (`.card-sacred`, inline-styled spans). `/stock/RELIANCE` carries 1 `link-in-text-block`: the footer
`<a style="color:var(--accent)" href="/methodology">methodology</a>` (1.1:1 against its paragraph).
