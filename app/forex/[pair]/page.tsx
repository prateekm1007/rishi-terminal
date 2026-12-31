import { SITE_URL } from '@/lib/seo/site';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { FOREX_PAIRS } from '../../../data/forex';
import { ForexDetailClient } from '../../../components/forex/ForexDetailClient';
import { NamespaceProvider } from '../../../components/shared/NamespaceProvider';
import { chart, kg, storybook, replay } from '../../../messages/en.json';
import { StorybookIsland } from '@/components/storybook/StorybookIsland';
import { ProDetails } from '@/components/storybook/ProDetails';

// X4 (Round 11): the forex detail tree's namespaces (chart labels +
// knowledge-graph strings) arrive as RSC props — see the homepage's note
// in app/page.tsx.


// U5 (founder round 6): per-pair canonical + Open Graph (bonds had it;
// forex did not). The param is the compact pair symbol (USDINR).
export async function generateMetadata({ params }: { params: Promise<{ pair: string }> }): Promise<Metadata> {
  const { pair } = await params;
  const forexPair = FOREX_PAIRS.find((p) => p.symbol.toUpperCase() === pair.toUpperCase());
  if (!forexPair) {
    return { title: 'Forex pair not found | Rishi Terminal' };
  }
  const title = `${forexPair.name} (${forexPair.symbol}) — forex Rishi consensus | Rishi Terminal`;
  const description = `${forexPair.name} (${forexPair.symbol}) reference rate and currency guru scores — dated reference values, labelled per field.`;
  const url = `${SITE_URL}/forex/${forexPair.symbol}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
  };
}

export async function generateStaticParams() {
  return FOREX_PAIRS.map(pair => ({
    pair: pair.symbol,
  }));
}

interface PageProps {
  params: Promise<{ pair: string }>;
}

export default async function ForexDetailPage({ params }: PageProps) {
  const { pair } = await params;

  const forexPair = FOREX_PAIRS.find(
    p => p.symbol.toUpperCase() === pair.toUpperCase()
  );

  if (!forexPair) {
    notFound();
  }

  return (
    <NamespaceProvider ns={{ chart, kg, storybook, replay }}>
      {/* P2-STORYBOOK-DOCK: the Storybook v4 shell rides ABOVE the existing
          modules, which stay mounted below inside the OPEN "Pro details"
          disclosure (data-storybook-pro-details) — nothing is deleted or hidden.
          cross-asset-evidence-and-copy: the title slot carries the pair's
          LONG name ("Euro / Indian Rupee") — the pre-fix template put the
          same "EUR/INR" pair string in both the name and symbol slots, so
          the header read "EUR/INR · EUR/INR". */}
      <StorybookIsland asset="forex" symbol={forexPair.pair} name={forexPair.name} aliases={[forexPair.name]} />
      <ProDetails>
      <ForexDetailClient pair={forexPair} />
      </ProDetails>
    </NamespaceProvider>
  );
}