import { SITE_URL } from '@/lib/seo/site';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { COMMODITIES } from '../../../data/markets';
import { CommodityDetailClient } from '../../../components/commodities/CommodityDetailClient';
import { NamespaceProvider } from '../../../components/shared/NamespaceProvider';
import { chart, kg, storybook, replay } from '../../../messages/en.json';
import { commodityWorkspace } from '../../../messages/en.json';
import { StorybookIsland } from '@/components/storybook/StorybookIsland';
import { ProDetails } from '@/components/storybook/ProDetails';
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
    <NamespaceProvider ns={{ chart, kg, storybook, commodityWorkspace, replay }}>
      {/* P2-STORYBOOK-DOCK: the Storybook v4 shell rides ABOVE the existing
          modules, which stay mounted below inside the OPEN "Pro details"
          disclosure (data-storybook-pro-details) — nothing is deleted or hidden. */}
      {/* story-snapshot (v8.8.4): the commodity bundle exists only CLIENT-side —
          CommodityWorkspace fetches GET /api/commodity-detail/<SYMBOL>, exactly
          one request per interval. This page holds no observation at SSR (the
          registry rows carry reference values, not observations — C35), so it
          hands the Story null rather than a second fetch: the Story shows its
          honest not-observed state for this instrument until the page can pass
          the workspace's own bundle down. */}
      <StorybookIsland asset="commodities" symbol={commodity.symbol} name={commodity.name} unit={commodity.unit} aliases={[commodity.name]} initialDetailBundle={null} />
      <ProDetails>
      <CommodityDetailClient key={commodity.symbol} commodity={commodity} instrument={instrument ?? undefined} />
      </ProDetails>
    </NamespaceProvider>
  );
}
