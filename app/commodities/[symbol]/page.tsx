import { Suspense } from 'react';
import { SITE_URL } from '@/lib/seo/site';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { COMMODITIES } from '../../../data/markets';
import { CommodityDetailClient } from '../../../components/commodities/CommodityDetailClient';
import { NamespaceProvider } from '../../../components/shared/NamespaceProvider';
import { chart, kg, storybook, replay } from '../../../messages/en.json';
import { commodityWorkspace } from '../../../messages/en.json';
import { commoditiesV8Dossier } from '../../../messages/en.json';
import { StorybookIsland } from '@/components/storybook/StorybookIsland';
import { ProDetails } from '@/components/storybook/ProDetails';
import { CommodityDossier } from '@/components/commodities/dossier/CommodityDossier';
import { resolveCommodityInstrument } from '@/lib/commodityDetail/instruments';

// X4 (Round 11): the commodity detail tree's namespaces (chart labels,
// knowledge-graph strings and the v8.8.4 workspace's own) arrive as RSC
// props — see the homepage's note in app/page.tsx.


// U5 (founder round 6): per-asset canonical + Open Graph (bonds had it;
// commodities did not).
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }): Promise<Metadata> {
  const { symbol } = await params;
  const commodity = COMMODITIES.find((c) => c.symbol.toUpperCase() === symbol.toUpperCase());
  if (!commodity) {
    return { title: 'Commodity not found | Rishi Terminal' };
  }
  const title = `${commodity.name} (${commodity.symbol}) — commodity Rishi consensus | Rishi Terminal`;
  const description = `${commodity.name} (${commodity.symbol}) reference price and commodity guru scores — dated reference values, labelled per field.`;
  const url = `${SITE_URL}/commodities/${commodity.symbol}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
  };
}

interface PageProps {
  params: Promise<{ symbol: string }>;
}

export async function generateStaticParams() {
  return COMMODITIES.map((c) => ({
    symbol: c.symbol,
  }));
}

export default async function CommodityPage({ params }: PageProps) {
  const { symbol } = await params;

  const commodity = COMMODITIES.find(
    (c) => c.symbol.toUpperCase() === symbol.toUpperCase()
  );

  if (!commodity) {
    notFound();
  }

  // v8.8.4: the workspace's one canonical instrument, resolved server-side
  // (the resolver reads lib/livePrice — server-only) and handed to the client.
  const instrument = resolveCommodityInstrument(commodity.symbol);

  return (
    /* `replay` stays the last namespace: test/p3BarsReplay.route.test.ts pins
       its presence here by position, and the fill-only overlay is order-free. */
    <NamespaceProvider ns={{ chart, kg, storybook, commodityWorkspace, commoditiesV8Dossier, replay }}>
      {/* Commodities unified v4 (founder brief 2027-01-02): the dynamic
          Full Dossier — ONE shell for all 23 instruments, hydrated from the
          canonical universe row (layout UniverseProvider) and the detail
          bundles. Its hero prints the same price / % / stamp / status as
          the screener, ribbon and drawer. The Storybook v4 shell and the
          v8.8.4 workspace stay mounted below (nothing deleted or hidden). */}
      {/* useSearchParams() inside the dossier reads ?tf=; a Suspense boundary
          lets the static shell prerender while the dossier streams in. */}
      <Suspense fallback={null}>
        <CommodityDossier symbol={commodity.symbol} />
      </Suspense>
      {/* P2-STORYBOOK-DOCK: the Storybook v4 shell rides ABOVE the existing
          modules, which stay mounted below inside the OPEN "Pro details"
          disclosure (data-storybook-pro-details) — nothing is deleted or hidden. */}
      <StorybookIsland asset="commodities" symbol={commodity.symbol} name={commodity.name} unit={commodity.unit} aliases={[commodity.name]} />
      <ProDetails>
      <CommodityDetailClient key={commodity.symbol} commodity={commodity} instrument={instrument ?? undefined} />
      </ProDetails>
    </NamespaceProvider>
  );
}
