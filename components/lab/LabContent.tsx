'use client';

// N1 (round 3): the interactive lab shell (moved from app/lab/page.tsx).
// Receives the server-generated slim index and distributes it to the
// tabs — no client module imports the seed dataset or the engine.
import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { decodeSlimIndex, type SlimWirePayload } from '@/lib/transport/slimWire';
import ErrorBoundary from './ErrorBoundary';

import HoldingsTabView from './HoldingsTab';
import WatchlistTabView from './WatchlistTab';
import CompareTabView from './CompareTab';
import OverviewTabView from './OverviewTab';
import IntelligenceTabView from './IntelligenceTab';
import SeedDataBanner from '@/components/shared/SeedDataBanner'; // N3: seed-derived analytics in every tab

type LabTab = 'overview' | 'holdings' | 'watchlist' | 'compare' | 'intelligence';

function isValidTab(t: string | null): t is LabTab {
  return t === 'overview' || t === 'holdings' || t === 'watchlist' || t === 'compare' || t === 'intelligence';
}

interface Props {
  /** R16 C5 wire form: verdict metadata deduped into a legend (see wireIndex.ts). */
  wire: SlimWirePayload;
}

export function LabContent({ wire }: Props) {
  // Decode once per mount; every tab below keeps receiving SlimStockRow[].
  const rows = useMemo(() => decodeSlimIndex(wire), [wire]);
  const searchParams = useSearchParams();
  const rawTab = (searchParams.get('tab') ?? '').toLowerCase();
  const activeTab: LabTab = isValidTab(rawTab) ? rawTab : 'overview';

  return (
    <div className="page-bg">
      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h1 className="philosophy-heading" style={{ fontSize: 32, color: 'var(--accent)', letterSpacing: 2 }}>
                Rishi Portfolio Lab
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8, letterSpacing: 0.5 }}>
                One Lab. All Conviction.
              </p>
            </div>
            <Link
              href="/"
              style={{
                padding: '10px 20px',
                background: 'rgba(212,175,55,0.1)',
                border: '1px solid rgba(212,175,55,0.3)',
                borderRadius: 6,
                color: 'var(--accent)',
                fontSize: 12,
                fontFamily: 'monospace',
                cursor: 'pointer',
                letterSpacing: 1,
                textDecoration: 'none',
              }}
            >
              Back to Dashboard
            </Link>
          </div>

        </div>
      </div>

      {/* Tab Content — Row 2 shell sub-tabs own the strip (no duplicate). */}
      <div className="content-wrapper" style={{ padding: '32px 24px' }}>
        {/* N3 (round 3): consensus scores, council analytics and portfolio
            aggregates in every tab are seed-derived while the dataset is
            a placeholder. */}
        <SeedDataBanner suffix="scores and analytics in the Lab are illustrative placeholders" />
        {activeTab === 'overview'     && <ErrorBoundary name="OverviewTab"><OverviewTabView rows={rows} /></ErrorBoundary>}
        {activeTab === 'holdings'     && <ErrorBoundary name="HoldingsTab"><HoldingsTabView rows={rows} /></ErrorBoundary>}
        {activeTab === 'watchlist'    && <ErrorBoundary name="WatchlistTab"><WatchlistTabView rows={rows} /></ErrorBoundary>}
        {activeTab === 'compare'      && <ErrorBoundary name="CompareTab"><CompareTabView rows={rows} /></ErrorBoundary>}
        {activeTab === 'intelligence' && <ErrorBoundary name="IntelligenceTab"><IntelligenceTabView rows={rows} /></ErrorBoundary>}
      </div>
    </div>
  );
}
