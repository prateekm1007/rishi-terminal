'use client';

// components/stock/workspace/ResearchArea.tsx — v8.8 Stock Detail workspace,
// zone D: the single-scroll research area under the scroll-aware anchor bar.
// Seven numbered sections. This file is the LAYOUT: it owns the anchor bar, the
// numbered headings, the per-section "Evidence" actions and the two charts that
// fetch their own data (QuarterlyChart, ShareholdingChart, next/dynamic — they
// were before and are not pinned in the first byte). The seed-derived verdict
// and metrics content arrives as SLOTS composed by the page root
// (StockPageClient), so it renders under the ONE page-level SeedDataBanner
// exactly as the pre-v8.8 children did — one label on the page, not four.
//
// Every "Evidence" action raises a DESCRIPTOR (lib/stockDetail/client/evidence
// EvidenceRequest — a type, erased here); the lazy drawer builds the records,
// so no record builder ships in the page's first load.
//
// First byte (the SSR pins of test/smoke/ssr-content.spec.ts): the no-verdict
// record, "Key Metrics" / "P/B Ratio" (MetricsPanelView), "Peer Comparison" and
// the Wisdom sidebar's "Chat" button all render STATICALLY through those slots.

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { WisdomSidebar } from '../WisdomSidebar';
import { AnchorBar } from './AnchorBar';
import { anchorElementId } from '@/lib/stockDetail/client/anchors';
import type { EvidenceRequest, ValuationFields } from '@/lib/stockDetail/client/evidence';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import type { HistoricalParallel } from '@/lib/wisdom/historicalParallels';
import type { RishiScore, Stock } from '@/lib/types';
import { useLanguage } from '@/lib/language';

const fallback = () => <div style={{ minHeight: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12, fontFamily: 'monospace' }} />;
const QuarterlyChart = dynamic(() => import('../QuarterlyChart').then((m) => m.QuarterlyChart), { ssr: false, loading: fallback });
const EvidenceTable = dynamic(() => import('./EvidenceTable').then((m) => m.EvidenceTable), { ssr: false });
const ShareholdingChart = dynamic(() => import('../ShareholdingChart').then((m) => m.ShareholdingChart), { ssr: false, loading: fallback });

interface Props {
  stock: Stock;
  /** The full verdict set — the Wisdom sidebar's scores (empty on seed data). */
  scores: RishiScore[];
  parallel: HistoricalParallel | null;
  /** Non-null once the page has a fundamentals resolution (the Evidence
   *  action is offered only then — a hidden record is not an interaction). */
  valuation: ValuationFields | null;
  snapshot: WorkspaceSnapshot | null;
  /** Composed by the page root: the verdict record / hero, the QVPS tile, the
   *  licence note and the Key Metrics panel (the MetricsPanel data path). */
  fundamentals: ReactNode;
  /** Composed by the page root: bull/bear, radar and the grid, or the no-verdict record. */
  wisdom: ReactNode;
  /** The peer table — rendered ONCE by the parent (StockPageClient forwards the
   *  SSR price peek into it; that forwarding is what test/y2.ssrPeek pins). */
  peers: ReactNode;
  onEvidence: (request: EvidenceRequest) => void;
}

function SectionHead({ headingId, index, title, evidence, onEvidence, request }: { headingId: string; index: number; title: string; evidence: string; onEvidence: Props['onEvidence']; request: EvidenceRequest | null }) {
  return (
    <div className="sdw-section-head">
      <h2 id={headingId}><span className="sdw-n" aria-hidden="true">{index}</span>{title}</h2>
      {request ? (
        <button type="button" className="sdw-btn" aria-label={`${evidence}: ${title}`} onClick={() => onEvidence(request)}>
          {evidence} · {title}
        </button>
      ) : null}
    </div>
  );
}

export function ResearchArea({ stock, scores, parallel, valuation, snapshot, fundamentals, wisdom, peers, onEvidence }: Props) {
  const { t } = useLanguage();
  const bundle = snapshot?.bundle ?? null;
  const evidenceWord = t('stockWorkspace.rail.evidence');
  const valuationTitle = t('stockWorkspace.rail.quickValuation');
  const verdictTitle = t('stockWorkspace.rail.verdict');
  // A section whose data is fetched by its own component carries no bundle
  // record — the drawer states that instead of inventing one.
  const outside = (metricId: string, title: string): EvidenceRequest => ({ kind: 'section', metricId, title, note: t('stockWorkspace.evidenceDrawer.outsideBundle') });
  const titles = {
    fundamentals: t('stockWorkspace.sections.fundamentals'), financials: t('stockWorkspace.sections.financials'),
    shareholding: t('stockWorkspace.sections.shareholding'), peers: t('stockWorkspace.sections.peers'),
    wisdom: t('stock.rishiWisdom'), evidence: t('stockWorkspace.sections.evidence'), chat: t('stockWorkspace.sections.chat'),
  };

  return (
    <div className="sdw-research" data-sdw-research>
      <AnchorBar />

      <section id={anchorElementId('fundamentals')} className="sdw-section" aria-labelledby="sdw-h-fundamentals">
        <SectionHead headingId="sdw-h-fundamentals" index={1} title={titles.fundamentals} evidence={evidenceWord} onEvidence={onEvidence}
          request={valuation ? { kind: 'valuation', title: valuationTitle } : null} />
        <div className="sdw-section-body">{fundamentals}</div>
      </section>

      <section id={anchorElementId('financials')} className="sdw-section" aria-labelledby="sdw-h-financials">
        <SectionHead headingId="sdw-h-financials" index={2} title={titles.financials} evidence={evidenceWord} onEvidence={onEvidence} request={outside('financials.quarterly', titles.financials)} />
        <div className="sdw-section-body"><QuarterlyChart symbol={stock.symbol} /></div>
      </section>

      <section id={anchorElementId('shareholding')} className="sdw-section" aria-labelledby="sdw-h-shareholding">
        <SectionHead headingId="sdw-h-shareholding" index={3} title={titles.shareholding} evidence={evidenceWord} onEvidence={onEvidence} request={outside('shareholding.history', titles.shareholding)} />
        <div className="sdw-section-body"><ShareholdingChart symbol={stock.symbol} /></div>
      </section>

      <section id={anchorElementId('peers')} className="sdw-section" aria-labelledby="sdw-h-peers">
        <SectionHead headingId="sdw-h-peers" index={4} title={titles.peers} evidence={evidenceWord} onEvidence={onEvidence} request={outside('peers.comparison', titles.peers)} />
        <div className="sdw-section-body">{peers}</div>
      </section>

      <section id={anchorElementId('wisdom')} className="sdw-section" aria-labelledby="sdw-h-wisdom">
        <SectionHead headingId="sdw-h-wisdom" index={5} title={titles.wisdom} evidence={evidenceWord} onEvidence={onEvidence} request={{ kind: 'verdict', title: verdictTitle }} />
        <div className="sdw-section-body">{wisdom}</div>
      </section>

      <section id={anchorElementId('evidence')} className="sdw-section" aria-labelledby="sdw-h-evidence">
        <SectionHead headingId="sdw-h-evidence" index={6} title={titles.evidence} evidence={evidenceWord} onEvidence={onEvidence}
          request={bundle ? { kind: 'all', title: titles.evidence } : outside('bundle', titles.evidence)} />
        <div className="sdw-section-body">
          {snapshot && snapshot.phase !== 'ready' ? (
            <p className="sdw-note sdw-note--warn" role="status">
              {snapshot.phase === 'loading' ? t('stockWorkspace.quoteLoading') : t('stockWorkspace.quoteUnavailable')}
            </p>
          ) : bundle ? (
            <EvidenceTable evidence={bundle.evidence} />
          ) : null}
        </div>
      </section>

      <section id={anchorElementId('chat')} className="sdw-section" aria-labelledby="sdw-h-chat">
        <div className="sdw-section-head">
          <h2 id="sdw-h-chat"><span className="sdw-n" aria-hidden="true">7</span>{titles.chat}</h2>
        </div>
        <div className="sdw-section-body">
          <WisdomSidebar stock={stock} scores={scores} parallel={parallel} />
        </div>
      </section>
    </div>
  );
}

export default ResearchArea;
