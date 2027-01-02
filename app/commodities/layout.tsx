import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { CommoditiesInitialPricesProvider } from '@/components/commodities/CommoditiesSnapshot';
import { UniverseProvider } from '@/components/commodities/UniverseProvider';
import { UnifiedTopBar } from '@/components/commodities/UnifiedTopBar';
import { CommodityRibbon } from '@/components/commodities/CommodityRibbon';
import { commodities, commoditiesUnified } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";
import { COMMODITIES } from '@/data/markets';
import { initialPriceSnapshot } from '@/lib/dashboardSnapshot';
import { getCommodityUniverseSnapshot } from '@/lib/commodities/universeServer';
import type { PriceData } from '@/hooks/useLivePrices';
import '@/components/commodities/commoditiesUnified.css';
import '@/components/commodities/commoditiesV8Shell.css';

// Round-5 audit (finding 18): client pages cannot export metadata —
// this server layout carries the per-route title/description.
//
// P0-PARITY (founder order, 29 Dec 2026): this route is ISR (60 s — the
// same cadence as the home page). It was static, so the quote-cache peek
// below was baked {} at build time and never regenerated: every KPI tile
// and grid card rendered "— UNAVAILABLE" on first paint while the home
// ticker strip carried the same GOLD / SILVER / WTI rows from the same
// `quote_cache` table (live probe at main @ 818502d8). With ISR the peek
// runs at REGENERATION, never per request; the build-time prerender stays
// hermetic (initialPriceSnapshot returns {} during `next build`), and every
// served row keeps its own observation time and CACHED state — nothing is
// fetched from a vendor in the render path (the Y1 contract).
//
// Commodities unified v4 (founder brief 2027-01-02): the persistent top
// commodity row (`nav.comm-ribbon`) rides this layout so it is visible on
// all three routes (/commodities, /commodities/screener, /commodities/[id]).
// The canonical universe payload is built from the SAME quote-cache peek
// (plus any warm bars-derived depth) and handed to the client store as an
// RSC prop — the first paint carries real observations, the client then
// polls /api/commodities/universe on the quote cadence. Still no vendor
// call in the render path.
//
// Commodities unified v8 (sprint 1): the shared shell gains the UnifiedTopBar
// (brand, breadcrumb, ← Screener, Jump… Ctrl+K, the Overview / Screener / Full
// Dossier switcher) above the ribbon on every /commodities* route. The bar
// owns the Ctrl+K binding and the command palette; both read the same
// UniverseProvider store, so a palette price is the screener's price.
export const revalidate = 60;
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
  const [snapshot, universe] = await Promise.all([
    initialPriceSnapshot(COMMODITIES.map((c) => c.symbol)),
    getCommodityUniverseSnapshot(),
  ]);
  const initialPrices: Record<string, PriceData> = {};
  for (const [symbol, row] of Object.entries(snapshot)) {
    initialPrices[symbol] = row;
  }
  return (
    <NamespaceProvider ns={{ commodities, commoditiesUnified }}>
      <CommoditiesInitialPricesProvider value={initialPrices}>
        <UniverseProvider initial={universe}>
          <UnifiedTopBar />
          <CommodityRibbon />
          {children}
        </UniverseProvider>
      </CommoditiesInitialPricesProvider>
    </NamespaceProvider>
  );
}
