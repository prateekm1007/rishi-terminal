'use client';

// components/shared/EvidenceRecordList.tsx — the 9-field record rendering
// for the non-stock detail pages' Evidence Drawer (task
// cross-asset-evidence-and-copy).
//
// The stock workspace prints this same dl (components/stockDetail/
// StockDetailWorkspaceView.tsx): metric_id + badge, then the 7 registry
// dimensions and the value it labels, then the limitations. This component
// keeps the bond and forex drawers on the IDENTICAL shape, so all three
// asset classes present a metric's evidence the same way (the 9-field
// Metric Registry contract, lib/lab/metricRegistry.ts).

import type { StockEvidenceRecord } from '@/lib/stockDetail/evidence';

const fmt2 = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

const utcLabel = (iso: string): string => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC` : iso;
};

/** Elapsed text from the observation to the display clock (minutes→days). */
function ageText(observedIso: string, nowMs: number): string {
  const ms = Date.parse(observedIso);
  if (!Number.isFinite(ms) || nowMs < ms) return '—';
  const totalMin = Math.floor((nowMs - ms) / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function EvidenceRecordList({
  records,
  nowMs = null,
  emptyNote = 'No evidence records were returned for these metrics.',
}: {
  records: readonly StockEvidenceRecord[];
  /** Display clock for the age line (the page's display clock; null omits it). */
  nowMs?: number | null;
  emptyNote?: string;
}) {
  if (records.length === 0) return <p className="sdw-note">{emptyNote}</p>;
  return (
    <>
      {records.map((r) => (
        <div key={r.metric_id} className="sdw-evrow" data-testid="asset-evidence-record" data-metric-id={r.metric_id}>
          <h4>
            {r.metric_id} — {r.status}
          </h4>
          <dl>
            <div><dt>Value</dt><dd>{typeof r.value === 'number' ? fmt2(r.value) : (r.value ?? '—')}{r.unit ? ` ${r.unit}` : ''}</dd></div>
            <div><dt>Provenance</dt><dd>{r.source} ({r.provenance})</dd></div>
            <div><dt>Freshness</dt><dd>{r.freshness}</dd></div>
            <div><dt>Value type</dt><dd>{r.valueType}{r.derivation.kind === 'DERIVED' ? ' · DERIVED' : ''}</dd></div>
            <div><dt>Cadence</dt><dd>{r.cadence === 'ok' ? 'not applicable (market observation)' : r.cadence}</dd></div>
            <div><dt>Derivation</dt><dd>{r.derivation.lineage ?? 'Direct observation'}</dd></div>
            <div>
              <dt>Observation age</dt>
              <dd>
                {r.observationAge
                  ? `${utcLabel(r.observationAge)}${nowMs !== null ? ` · age at display ${ageText(r.observationAge, nowMs)}` : ''}`
                  : '— (no upstream observation time)'}
              </dd>
            </div>
            <div><dt>Expiry</dt><dd>{r.expiry != null && r.observationAge ? utcLabel(new Date(Date.parse(r.observationAge) + r.expiry).toISOString()) : '—'}</dd></div>
          </dl>
          {r.limitations.length > 0 && (
            <ul className="sdw-note">
              {r.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}
