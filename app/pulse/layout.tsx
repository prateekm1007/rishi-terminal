import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { pulse } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";
// pulse-shell-6tab: the broadsheet theme, scoped to the /pulse tree (C13 —
// globals.css is owned by queued PRs). The @import'd Newsreader /
// IBM Plex Mono / Inter faces follow the repo's font convention
// (a CSS @import of Google Fonts, as app/globals.css does).
import './pulse-broadsheet.css';

// pulse-shell-6tab verification fix: /pulse renders the tab the URL names
// in the FIRST RESPONSE (the HYD-PINS contract). Route segment configs are
// read from SERVER files only — the old `export const dynamic` sat in the
// client page where Next ignores it (the route prerendered ○ Static with a
// baked default pane). Here it applies: the segment renders per request,
// and the useSearchParams Suspense boundary in the page resolves
// server-side with the real ?tab=.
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
