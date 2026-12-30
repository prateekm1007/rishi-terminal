# Phase 1 — shared design system: evidence (2026-12-30)

Branch `feat/v81-phase1-design-system` on `e069eab1` (main after Phase 0). Local production build (`next build` exit 0, `next start`), Playwright chromium.

## Screenshots (Today, shell) — `screenshots/`
| File | Viewport | Theme | Horizontal overflow |
|---|---|---|---|
| final-today-1440-light.png | 1440 | emerald-light | 0 px |
| final-today-1440-dark.png | 1440 | emerald-dark | 0 px |
| final-today-390-light.png | 390 | emerald-light | 0 px |
| final-today-390-dark.png | 390 | emerald-dark | 0 px |

## Accessibility — axe-core, tags wcag2a / wcag2aa / wcag22aa
`axe-12-routes-2-themes.txt` (Phase 1 build) vs `axe-baseline-live-main.txt` (live ECS at `e069eab1`, emerald-light):
- 0 violations in BOTH themes on `/`, `/lab`, `/pulse`, `/stocks`, `/rishis`, `/alerts`, `/pricing`.
- `/news` 2/2, `/crypto` 1/0, `/forex` 1/0, `/commodities` 1/0, `/bonds` 1/1 — identical to the live-main baseline (legacy hardcoded colours inside those routes' own components; addressed when those routes convert).

## Shell behaviour probe
All three drawers (Full Audit, Metric Registry, Ask Rishi): `role=dialog`, `aria-modal`, labelled, focus moves in, Esc closes, focus returns to the opener. Full Audit lists 26 rows. Ask Rishi: submit disabled when empty; the route's refusal renders verbatim. Mobile 390: hamburger visible, desktop nav hidden, drawer holds 12 destinations + Sign in + search + both theme toggles.
