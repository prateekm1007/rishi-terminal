# Phase −1 — `/news` empty-state root cause (measured 2026-12-29T19:49–19:51Z)

Live host: `https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws` (SHA `3af5c6ba`)

## Gate result: PASS

- API: `GET /api/news` → 306 items (markets-only aggregate, no-param contract);
  `GET /api/news?region=ALL` → 332 items (INDIA 122, GLOBAL 155, CRYPTO 29,
  SPORTS 26 — owner override 2026-12-28 includes sports on the /news ALL lane).
- Browser DOM after settle: **332 `.card-sacred` cards in `main`,
  "ALL MARKETS (332)" pill, empty-state and failure-state both NOT visible**
  (raw JSON: `news-count-2026-12-29.json`; console/request trace: probe run
  `t=3000/8000/15000ms` — count stable at 332 across all three windows).

## Root cause of the observed "empty state"

The empty state is **by design and transient, not a data defect**:

1. `app/news/page.tsx` is a `'use client'` route. Its first byte is an honest
   empty state (P0-8, rule 17: no fabricated static stories as fallback).
2. After hydration, `fetchAllNews()` fires `fetch('/api/news?region=ALL',
   { cache: 'no-store', AbortSignal.timeout(12000) })` (lib/newsApi.ts:59–66).
3. The grid then renders **progressively** — a mid-render snapshot shows a
   partial count (e.g. 12 of 332 at ~2.5 s), which an observer sampling early
   would read as "nearly empty".
4. On fetch failure `fetchAllNews()` returns `[]` (lib/newsApi.ts:76–79) and
   the page falls back to its explicit empty/failure copy ("No headlines yet" /
   "The news feed is unavailable right now") — also honest, also by design.

So the "empty state" has exactly two legitimate sources: (a) the pre-hydration
first paint, and (b) a real fetch failure. At capture time the API was healthy
and the page ended at 332 populated cards. No code change is required for the
gate; the measurement contract is "count after settle > 0", which holds.

## Non-defects observed (recorded so they are not re-investigated)

- `net::ERR_ABORTED` on `/stocks?_rsc=…` in the console trace: normal Next.js
  RSC prefetch abort when navigation/prefetch is superseded. Not a failure.
- `mains: 2` on /news: **systemic, confirmed.** The root layout
  (`app/layout.tsx:67`) wraps every route in `AppShell`, whose
  `components/shell/AppShell.tsx:123` renders `<main className="shell-main">`.
  The /news page **and 24+ other page files** each render a second
  `<main className="page-bg">` as a child of that shell main — i.e. a nested
  `<main>` (invalid HTML) + dual main landmark on each of those routes.
  Out of scope for this gate; this is a **Phase 5 WCAG/landmark** target:
  the shell should stop emitting a competing `<main>` (or the 24 page-level
  `<main>` wrappers should be de-nested). Do NOT fix in Phase −1.

## Raw evidence

- `news-count-2026-12-29.json` — gate JSON (domCards 332, PASS).
- `scripts/phase-minus-one/news-count.cjs` + `news-probe.cjs` — reproducers.
- Repro: `node scripts/phase-minus-one/news-probe.cjs` (console + request
  trace, three settle windows).
