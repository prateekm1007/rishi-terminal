// app/commodities/screener/page.tsx — Commodities unified v4.
// The All-Commodities Screener route (23 rows). A server wrapper only:
// metadata; the screener itself is the client island
// (components/commodities/CommoditiesScreener) fed by the layout's
// UniverseProvider and dictionary namespace.
import type { Metadata } from 'next';
import { CommoditiesScreener } from '@/components/commodities/CommoditiesScreener';
import { SITE_URL } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Commodities Screener — 14 Global USD + 9 MCX INR | Rishi Terminal',
  description: 'Screen every commodity on one canonical snapshot: preset column views, filters, a side-peek snippet drawer and filtered CSV export.',
  alternates: { canonical: `${SITE_URL}/commodities/screener` },
};

export default function CommoditiesScreenerPage() {
  return <CommoditiesScreener />;
}
