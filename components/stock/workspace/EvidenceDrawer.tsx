'use client';

// components/stock/workspace/EvidenceDrawer.tsx — v8.8 Stock Detail workspace.
// The ONE shared Evidence Drawer (components/v81/Drawer — the accessible overlay
// primitive the shell already owns) showing, for one metric group, the registry's
// 7 dimensions (provenance, freshness, value type, cadence, derivation,
// observation age, expiry — lib/lab/metricRegistry METRIC_DIMENSION_KEYS) for
// every record in the group, with the record's value, badge and limitations.
// Spec §08: "A hidden record is not an evidence interaction" — every value the
// user sees has a button that opens this with its own record.
//
// LOADED LAZILY and the ONE place records are BUILT: the page raises a
// descriptor (EvidenceRequest) per entry point and hands over its data (the
// bundle snapshot, the valuation resolution, the verdict summary); the records
// are resolved here when the drawer opens (evidenceRecordsFor). Nothing that
// builds a record, and no registry badge, ships in the page's first load.

import { useMemo } from 'react';
import { Drawer } from '@/components/v81/Drawer';
import { ProvenanceBadge } from '@/components/v81/ProvenanceBadge';
import { METRIC_DIMENSION_KEYS, type MetricDimensions } from '@/lib/lab/metricRegistry';
import { evidenceRecordsFor, type EvidenceRequest, type ValuationFields } from '@/lib/stockDetail/client/evidence';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import type { VerdictSummary } from '@/lib/stockDetail/client/verdict';
import { formatIstDateTime } from '@/lib/priceChartContract';
import { useLanguage } from '@/lib/language';

interface Props {
  /** The descriptor the user's click raised; null = closed. */
  request: EvidenceRequest | null;
  /** The page's data the records are built from (the page root owns all three). */
  snapshot: WorkspaceSnapshot | null;
  valuation: ValuationFields | null;
  verdict: VerdictSummary;
  onClose: () => void;
}

const DIM_LABEL_KEY: Record<keyof MetricDimensions, string> = {
  provenance: 'stockWorkspace.evidenceDrawer.provenance',
  freshness: 'stockWorkspace.evidenceDrawer.freshness',
  valueType: 'stockWorkspace.evidenceDrawer.valueType',
  cadence: 'stockWorkspace.evidenceDrawer.cadence',
  derivation: 'stockWorkspace.evidenceDrawer.derivation',
  observationAge: 'stockWorkspace.evidenceDrawer.observationAge',
  expiry: 'stockWorkspace.evidenceDrawer.expiry',
};

/** A dimension's display text: ISO ages as IST stamps, expiry ms as hours. */
export function formatDimension(key: keyof MetricDimensions, value: string | number | null): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (key === 'observationAge') {
    const ms = Date.parse(String(value));
    return Number.isFinite(ms) ? formatIstDateTime(ms) : String(value);
  }
  if (key === 'expiry') {
    const ms = Number(value);
    return Number.isFinite(ms) && ms >= 0 ? `${Math.round(ms / 3_600_000)} h after the observation` : String(value);
  }
  return String(value);
}

export function EvidenceDrawer({ request, snapshot, valuation, verdict, onClose }: Props) {
  const { t } = useLanguage();
  // Built when the drawer is open (or closing), never while it is closed — and
  // read from the page's data at that moment, so a bundle that has landed since
  // the click is the one vouched for.
  const records = useMemo(
    () => (request ? evidenceRecordsFor(request, { snapshot, valuation, verdict }, t) : []),
    [request, snapshot, valuation, verdict, t],
  );
  return (
    <div className="sdw-drawer">
      <Drawer open={request !== null} onClose={onClose} title={<h2>{request?.title ?? ''}</h2>} width={640}>
        {request && (
          <div>
            <p className="sdw-note">{t('stockWorkspace.evidenceDrawer.intro')}</p>
            {records.length === 0 ? (
              <p className="sdw-note">{t('stockWorkspace.evidenceDrawer.noRecords')}</p>
            ) : (
              records.map((r) => (
                <article key={r.metricId} data-evidence-record={r.metricId}>
                  <h3>{r.label} <span className="sdw-word">{r.metricId}</span></h3>
                  <div className="sdw-dv">
                    <span>{r.value === null ? '—' : typeof r.value === 'number' ? r.value.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : r.value}{r.unit && r.value !== null ? ` ${r.unit}` : ''}</span>
                    {r.status ? <ProvenanceBadge state={r.status} /> : null}
                    {r.chip ? <span className="badge b-nt" data-chip={r.chip}>{r.chip}</span> : null}
                  </div>
                  <dl className="sdw-dims">
                    {METRIC_DIMENSION_KEYS.map((key) => {
                      const text = formatDimension(key, r.dimensions[key]);
                      return [
                        <dt key={`${key}-dt`}>{t(DIM_LABEL_KEY[key])}</dt>,
                        <dd key={`${key}-dd`} className={text === null ? 'sdw-nd' : undefined}>
                          {text ?? t('stockWorkspace.evidenceDrawer.notDisclosed')}
                        </dd>,
                      ];
                    })}
                  </dl>
                  {r.limitations.length > 0 && (
                    <ul className="sdw-lim">
                      {r.limitations.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  )}
                </article>
              ))
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

export default EvidenceDrawer;
