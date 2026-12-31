import { Inter, IBM_Plex_Mono, Newsreader } from 'next/font/google';
import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { pulse } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";

// Round-5 audit (finding 18): client pages cannot export metadata —
// this server layout carries the per-route title/description.
export const metadata = routeMetadata({
  path: "/pulse",
  title: "Market Pulse — India macro dashboard | Rishi Terminal",
  description: "CPI, WPI, repo rate, G-Sec yields, GDP and money supply with regime analysis. Macro data is reference-labelled with per-row as-of dates.",
});

// The locked "WSJ meets Storybook" typefaces (founder TRACK A, 2027-01-01),
// scoped to the /pulse segment via CSS variables the .mp-shell scope
// consumes (app/globals.css). next/font self-hosts — no runtime Google
// fetch, no layout shift beyond the swap.
const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--mp-font-serif',
  display: 'swap',
});
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--mp-font-body',
  display: 'swap',
});
const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--mp-font-mono',
  display: 'swap',
});

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  // X4 (Round 11): this route's dictionary namespace arrives as an RSC
  // prop (streamed flight payload) instead of riding the client page's
  // first-load JS — see lib/languageShell.ts and app/page.tsx's note.
  return (
    <div className={`${newsreader.variable} ${inter.variable} ${plexMono.variable}`}>
      <NamespaceProvider ns={{ pulse }}>{children}</NamespaceProvider>
    </div>
  );
}
