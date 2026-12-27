'use client';

/**
 * THE portfolio "Rishi Council Verdict" card (Task 3, 2026-12-27).
 *
 * Extracted from OverviewTab so the card can be RENDERED in a test — the
 * defect it fixes was a false verdict ("Strong Consensus — coherent
 * philosophy and consistent conviction") shown over holdings the council
 * never scored, and an assertion on a hidden panel would have passed
 * either way (C10: a missing panel passes any absence check).
 *
 * Two states, both visible:
 *   - a reading  → label, verdict sentence, bull/bear, disagreement/100;
 *   - no reading → "No Council Verdict" and the reason, stated plainly.
 */

import InfoTip from '@/components/lab/InfoTip';
import { useLanguage } from '@/lib/language';
import type { CouncilReading } from '@/lib/lab/portfolioCouncil';

const card: React.CSSProperties = {
  background: 'linear-gradient(135deg, rgba(212,175,55,0.08), rgba(15,23,42,0.6))',
  border: '1px solid rgba(212,175,55,0.25)',
  borderRadius: 8,
  padding: '16px 20px',
};

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  color: 'var(--text-muted)',
  letterSpacing: 1.5,
  fontWeight: 600,
};

export function CouncilVerdictCard({ reading }: { reading: CouncilReading | null }) {
  const { t } = useLanguage();

  return (
    <div style={card} data-testid="council-verdict">
      <div style={labelStyle}>◌ Rishi Council Verdict</div>
      {reading === null ? (
        <div data-testid="council-no-verdict">
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-muted)', marginTop: 8, marginBottom: 8 }}>
            No Council Verdict
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            No holding in this portfolio carries an observed council spread, so there is no verdict to report.
            A suppressed verdict is not unanimity.
          </div>
        </div>
      ) : (
        <div data-testid="council-reading">
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent)', marginTop: 8, marginBottom: 8 }}>
            {reading.spreadLabel}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 12 }}>
            {reading.verdict}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, fontSize: 11 }}>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t('overview.portfolioBull')}</div>
              <div style={{ color: 'var(--accent)', fontWeight: 600 }}>{reading.portfolioBull}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t('overview.portfolioBear')}</div>
              <div style={{ color: 'var(--neg-fg)', fontWeight: 600 }}>{reading.portfolioBear}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
                <InfoTip term="Disagreement Index" icon={false}>{t('overview.disagreementIndex')}</InfoTip>
              </div>
              <div style={{ color: '#F97316', fontWeight: 700 }}>{reading.avgSpread}/100</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CouncilVerdictCard;
