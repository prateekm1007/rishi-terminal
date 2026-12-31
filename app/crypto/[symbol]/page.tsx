import { SITE_URL } from '@/lib/seo/site';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CRYPTO_ASSETS } from '../../../data/crypto';
import { CryptoDetailClient } from '../../../components/crypto/CryptoDetailClient';
import { NamespaceProvider } from '../../../components/shared/NamespaceProvider';
import { chart, kg, storybook, replay } from '../../../messages/en.json';
import { StorybookIsland } from '@/components/storybook/StorybookIsland';
import { ProDetails } from '@/components/storybook/ProDetails';

// X4 (Round 11): the crypto detail tree's namespaces (chart labels +
// knowledge-graph strings) arrive as RSC props — see the homepage's note
// in app/page.tsx.


// U5 (founder round 6): per-asset canonical + Open Graph — /crypto/BTC was
// canonicalised to /crypto and its og:url was the site root. Each asset now
// names itself exactly once for search and unfurls.
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }): Promise<Metadata> {
  const { symbol } = await params;
  const asset = CRYPTO_ASSETS.find((a) => a.symbol.toUpperCase() === symbol.toUpperCase());
  if (!asset) {
    return { title: 'Crypto asset not found | Rishi Terminal' };
  }
  // Task crypto-meta-title (2026-12-31): the heading's count is runtime data
  // (rishiScores.length — verdicts actually produced, 2 for BTC on 2026-12-31
  // while this title said 3), and metadata cannot know it. The title and
  // description state no count; the page's own heading keeps the live number.
  const title = `${asset.name} (${asset.symbol}) — crypto Rishi consensus | Rishi Terminal`;
  const description = `${asset.name} (${asset.symbol}) through the crypto Rishi lenses — heuristic reference scores, reference price and on-chain analytics, labelled per field.`;
  const url = `${SITE_URL}/crypto/${asset.symbol}`;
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
  return CRYPTO_ASSETS.map((a) => ({
    symbol: a.symbol,
  }));
}

export default async function CryptoPage({ params }: PageProps) {
  const { symbol } = await params;

  const asset = CRYPTO_ASSETS.find(
    (a) => a.symbol.toUpperCase() === symbol.toUpperCase()
  );

  if (!asset) {
    notFound();
  }

  return (
    <NamespaceProvider ns={{ chart, kg, storybook, replay }}>
      {/* P2-STORYBOOK-DOCK: the Storybook v4 shell rides ABOVE the existing
          modules, which stay mounted below inside the OPEN "Pro details"
          disclosure (data-storybook-pro-details) — nothing is deleted or hidden. */}
      <StorybookIsland asset="crypto" symbol={asset.symbol} name={asset.name} sector={asset.sector} aliases={[asset.name]} />
      <ProDetails>
      <CryptoDetailClient asset={asset} />
      </ProDetails>
    </NamespaceProvider>
  );
}