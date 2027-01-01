import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { pulse } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";
// pulse-shell-6tab: the broadsheet theme, scoped to the /pulse tree (C13 —
// globals.css is owned by queued PRs). The @import'd Newsreader /
// IBM Plex Mono / Inter faces follow the repo's font convention
// (a CSS @import of Google Fonts, as app/globals.css does).
import './pulse-broadsheet.css';

// pulse-macro-deals-evidence + pulse-shell-6tab (HYD-PINS, founder direction
// 2026-10-10): the /pulse first byte must carry the honest state of the
// REQUESTED tab, not a prerendered Overview shell for every ?tab= value.
// Route segment config is only honored in server components, so the export
// lives here (the nearest server segment) — the page's client component
// then reads useSearchParams during the initial server render and renders
// the requested pane. Trade-off (C9, disclosed in #758): /pulse and
// /pulse/markets SSR per request instead of serving a prerendered shell;
// the pages' data still arrives via client-side fetches, and the Y1 ISR gate
// pins / and /stock/[symbol] only (test/y1.isrSegmentConfig.test.ts).
export const dynamic = 'force-dynamic';

// Round-5 audit (finding 18): client pages cannot export metadata —
// this server layout carries the per-route title/description.
export const metadata = routeMetadata({
  path: "/pulse",
  title: "Market Pulse — India macro dashboard | Rishi Terminal",
  description: "CPI, WPI, repo rate, G-Sec yields, GDP and money supply with regime analysis. Macro data is reference-labelled with per-row as-of dates.",
});

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  // X4 (Round 11): this route's dictionary namespace arrives as an RSC
  // prop (streamed flight payload) instead of riding the client page's
  // first-load JS — see lib/languageShell.ts and app/page.tsx's note.
  return <NamespaceProvider ns={{ pulse }}>{children}</NamespaceProvider>;
}
