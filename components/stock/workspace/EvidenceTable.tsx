'use client';

// components/stock/workspace/EvidenceTable.tsx — v8.8 Stock Detail workspace.
// The "Evidence & Filings" section's table: every published number of the bundle
// with its state, observation time and derivation. It only ever renders on the
// CLIENT (the bundle arrives there), so it is its own lazy chunk and costs the
// first-load bundle nothing. Opened in the shared drawer by the section's button.

import { ProvenanceBadge } from '@/components/v81/ProvenanceBadge';
import type { StockDetailBundle } from '@/lib/stockDetail/bundle'; // type-only — the server-only bundle module is never reached
import { formatIstDateTime } from '@/lib/priceChartContract';
import { useLanguage } from '@/lib/language';

export function EvidenceTable({ evidence }: { evidence: StockDetailBundle['evidence'] }) {
  const { t } = useLanguage();
  return (
    <div className="sdw-table-wrap">
      <table className="sdw-evidence-table">
        <caption>{t('stockWorkspace.evidence.tableCaption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('stockWorkspace.evidence.metric')}</th>
            <th scope="col">{t('stockWorkspace.evidence.value')}</th>
            <th scope="col">{t('stockWorkspace.evidence.state')}</th>
            <th scope="col">{t('stockWorkspace.evidence.observed')}</th>
            <th scope="col">{t('stockWorkspace.evidenceDrawer.derivation')}</th>
          </tr>
        </thead>
        <tbody>
          {evidence.map((e) => (
            <tr key={e.metric_id}>
              <td>{e.metric_id}</td>
              <td>{e.value === null ? '—' : typeof e.value === 'number' ? e.value.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : e.value}{e.unit && e.value !== null ? ` ${e.unit}` : ''}</td>
              <td><ProvenanceBadge state={e.status} /></td>
              <td>{e.observationAge ? formatIstDateTime(Date.parse(e.observationAge)) : '—'}</td>
              <td>{e.derivation.kind}{e.derivation.lineage ? ` — ${e.derivation.lineage}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default EvidenceTable;
