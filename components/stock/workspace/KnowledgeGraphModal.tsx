'use client';

// components/stock/workspace/KnowledgeGraphModal.tsx — v8.8 Stock Detail
// workspace. The existing knowledge-graph modal (verdict content, reachable from
// the page's floating button only when verdicts are allowed), moved out of
// StockPageClient into its own lazy chunk so its markup is not paid in the
// first-load bundle, and re-homed on the ONE accessible overlay primitive
// (components/v81/Drawer: focus moves in, is trapped, Esc closes, focus returns
// to the opener). The graph view itself is the parent's dynamic component,
// passed in as `View` (the dynamic import of KnowledgeGraphView stays where
// test/copyAudit.zero.test.ts pins it).

import type { ComponentType } from 'react';
import { Drawer } from '@/components/v81/Drawer';
import SeedDataBanner from '@/components/shared/SeedDataBanner';
import type { EliteKnowledgeGraph } from '@/lib/consensus/eliteGraph';
import type { TrimmedVerdict } from '@/lib/consensus/sanitize';
import type { RishiScore, Stock } from '@/lib/types';
import { useLanguage } from '@/lib/language';

type ViewProps = {
  stock: Stock;
  graph?: EliteKnowledgeGraph | null;
  verdicts: RishiScore[];
  topBull?: TrimmedVerdict;
  topBear?: TrimmedVerdict;
};

interface Props {
  stock: Stock;
  graph: EliteKnowledgeGraph | null;
  verdicts: RishiScore[];
  topBull: TrimmedVerdict | null;
  topBear: TrimmedVerdict | null;
  View: ComponentType<ViewProps>;
  onClose: () => void;
}

export function KnowledgeGraphModal({ stock, graph, verdicts, topBull, topBear, View, onClose }: Props) {
  const { t } = useLanguage();
  return (
    <Drawer open title={<h2>{t('stock.knowledgeGraph')} <span className="sdw-word">{stock.name} — {t('stock.graphSubtitle')}</span></h2>} onClose={onClose} width={1200}>
      <SeedDataBanner />
      {/* D1 (Round 61): topBull/topBear are null on suppressed verdicts — the modal is only reachable when verdicts are allowed, so the summaries exist there; null maps to the view's own "—" path. */}
      <View stock={stock} graph={graph} verdicts={verdicts} topBull={topBull ?? undefined} topBear={topBear ?? undefined} />
    </Drawer>
  );
}

export default KnowledgeGraphModal;
