// app/commodities/screener/page.tsx — Commodities unified v4, extended in
// v8 (sprint 2). The All-Commodities Screener route (23 rows). A server
// wrapper only: metadata; the screener itself is the client island
// (components/commodities/CommoditiesScreener) fed by the layout's
// UniverseProvider and dictionary namespaces.
//
// v8: the screener's own strings ride the `commoditiesV8Screener` namespace,
// overlaid here through NamespaceProvider (the same fill-only overlay the
// layout uses for `commodities` and `commoditiesUnified`) so the first byte
// renders translated text and the hydration output matches. The v8 stylesheet
// is imported on this route only — nothing in it is needed by the other
// Commodities routes.
import type { Metadata } from 'next';
import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { CommoditiesScreener } from '@/components/commodities/CommoditiesScreener';
import { commoditiesV8Screener } from '@/messages/en.json';
import { SITE_URL } from '@/lib/seo/site';
import '@/components/commodities/commoditiesV8Screener.css';

export const metadata: Metadata = {
  title: 'Commodities Screener — 14 Global USD + 9 MCX INR | Rishi Terminal',
  description: 'Screen every commodity on one canonical snapshot: four preset views including the Spreads & Ratios desk, a breadth bar and heat strip, filters, a side-peek snippet drawer, compare and filtered CSV export.',
  alternates: { canonical: `${SITE_URL}/commodities/screener` },
};

export default function CommoditiesScreenerPage() {
  return (
    <NamespaceProvider ns={{ commoditiesV8Screener }}>
      <CommoditiesScreener />
    </NamespaceProvider>
  );
}
