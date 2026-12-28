import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { CommoditiesInitialPricesProvider } from '@/components/commodities/CommoditiesSnapshot';
import { commodities } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";
import { COMMODITIES } from '@/data/markets';
import { initialPriceSnapshot } from '@/lib/dashboardSnapshot';
import type { PriceData } from '@/hooks/useLivePrices';

// Round-5 audit (finding 18): client pages cannot export metadata —
// this server layout carries the per-route title/description.
export const metadata = routeMetadata({
  path: "/commodities",
  title: "Commodities — gold, silver, crude, base metals | Rishi Terminal",
  description: "Precious metals, energy and base metals with per-row provenance chips and as-of times.",
});

export default async function RouteLayout({ children }: { children: React.ReactNode }) {
  // X4 (Round 11): this route's dictionary namespace arrives as an RSC
  // prop (streamed flight payload) instead of riding the client page's
  // first-load JS — see lib/languageShell.ts and app/page.tsx's note.
  // Cold /commodities also peeks the shared quote cache so the first
  // client paint can carry the same observations the ticker hydrates.
  const snapshot = await initialPriceSnapshot(COMMODITIES.map((c) => c.symbol));
  const initialPrices: Record<string, PriceData> = {};
  for (const [symbol, row] of Object.entries(snapshot)) {
    initialPrices[symbol] = row;
  }
  return (
    <NamespaceProvider ns={{ commodities }}>
      <CommoditiesInitialPricesProvider value={initialPrices}>
        {children}
      </CommoditiesInitialPricesProvider>
    </NamespaceProvider>
  );
}
