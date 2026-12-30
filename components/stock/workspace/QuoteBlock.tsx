'use client';

// components/stock/workspace/QuoteBlock.tsx — v8.8 Stock Detail workspace, zone
// A's quote block. LOADED LAZILY from QuoteHeader (next/dynamic, ssr:false).
//
// The quote is the BUNDLE's (lib/stockDetail/bundle quote block): LTP, the
// absolute and the percentage change as TWO separate values (C36 — never one
// derived from the other), previous close, "as of <IST>", the provider and the
// registry's own badge (DELAYED / STALE … — Yahoo is never LIVE). The 52-week
// position is shown ONCE: label and pin read the same `range.range_position_pct`
// (lib/stockDetail/client/quote.ts rangeGauge).
//
// Before the bundle lands the block shows WORDS in the reserved frame (CLS) —
// never a number, never a stranding "fetching" promise (HYD-PINS). Nothing here
// exists in the first byte (the bundle is fetched by the browser), which is why
// the block is lazy. Its Evidence entry points raise DESCRIPTORS; the lazy
// drawer builds the records.

import type { EvidenceRequest } from '@/lib/stockDetail/client/evidence';
import { quoteView, rangeGauge } from '@/lib/stockDetail/client/quote';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import { formatInstrumentPrice, formatIstDateTime, formatSignedPercent } from '@/lib/priceChartContract';
import { useLanguage } from '@/lib/language';

/** The registry badge: a presentation-only import, loaded with this block (never in the first load). */
import { ProvenanceBadge } from '@/components/v81/ProvenanceBadge';

interface Props {
  snapshot: WorkspaceSnapshot | null;
  onEvidence: (request: EvidenceRequest) => void;
}

const price = (v: number | null | undefined) => formatInstrumentPrice(v, 'inr-equity')?.text ?? '—';
/** Signed money: the contract's ₹ formatting on the magnitude, the sign in front. */
const signedPrice = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${price(Math.abs(v))}`);

export function QuoteBlock({ snapshot, onEvidence }: Props) {
  const { t } = useLanguage();
  const q = quoteView(snapshot);
  const g = rangeGauge(snapshot);
  const chgClass = !q.available || q.absoluteChange === null ? 'flat' : q.absoluteChange > 0 ? 'pos' : q.absoluteChange < 0 ? 'neg' : 'flat';
  const pct = q.percentageChange === null ? null : formatSignedPercent(q.percentageChange);
  const bundle = snapshot?.bundle ?? null;
  const evidence = t('stockWorkspace.rail.evidence');
  const quoteTitle = t('stockWorkspace.rail.quote');
  const rangeTitle = t('stockWorkspace.rangePosition');

  return (
    <section className="sdw-quote" aria-label={quoteTitle}>
      <div>
        <div className="sdw-price-row">
          <span className="sdw-ltp">{q.available ? price(q.ltp) : '—'}</span>
          <span className={`sdw-chg ${chgClass}`}>{q.available ? signedPrice(q.absoluteChange) : '—'}</span>
          <span className={`sdw-chg ${chgClass}`}>{q.available ? (pct ?? '—') : '—'}</span>
          {q.status && q.available ? <ProvenanceBadge state={q.status} title={q.status === 'STALE' ? t('stockWorkspace.staleHint') : undefined} /> : null}
        </div>
        <dl className="sdw-kv">
          <dt>{t('stockWorkspace.previousClose')}</dt>
          <dd>{q.available ? price(q.previousClose) : '—'}</dd>
          <dt>{t('stockWorkspace.asOf')}</dt>
          <dd>{q.available && q.observedAtMs !== null ? formatIstDateTime(q.observedAtMs) : '—'}</dd>
          <dt>{t('stockWorkspace.provider')}</dt>
          <dd>{q.available ? (q.source ?? '—') : '—'}</dd>
        </dl>
        {q.available ? (
          q.limitations.length > 0 && (
            <ul className="sdw-lim">
              {q.limitations.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )
        ) : (
          <p className={`sdw-note ${snapshot && snapshot.phase !== 'loading' ? 'sdw-note--warn' : ''}`} role="status">
            {snapshot && (snapshot.phase === 'unavailable' || snapshot.phase === 'error')
              ? `${t('stockWorkspace.quoteUnavailable')}${snapshot.reason ? ` · ${snapshot.reason}` : ''}`
              : t('stockWorkspace.quoteLoading')}
            {' · '}{t('stockWorkspace.sourceLine')}
          </p>
        )}
      </div>

      <div className="sdw-range">
        <div className="sdw-range-head">
          <span>{rangeTitle}</span>
          <span className="sdw-range-pos" data-range-position={g.rawPct ?? ''}>{g.label ?? '—'}</span>
        </div>
        {g.rawPct !== null && g.pinPct !== null ? (
          <>
            <div
              className="sdw-track"
              role="img"
              aria-label={`${rangeTitle} ${g.label}, ${t('stockWorkspace.rangeLow')} ${price(g.low)} ${t('stockWorkspace.rangeHigh')} ${price(g.high)}`}
              data-range-pin={g.pinPct}
            >
              <span className="sdw-pin" style={{ left: `${g.pinPct}%` }} aria-hidden="true" />
            </div>
            <div className="sdw-range-foot">
              <span>{t('stockWorkspace.rangeLow')} <b>{price(g.low)}</b></span>
              <span><b>{price(g.high)}</b> {t('stockWorkspace.rangeHigh')}</span>
            </div>
            {g.clamped && <p className="sdw-note sdw-note--warn">{t('stockWorkspace.rangeClamped')}</p>}
            {bundle && bundle.range.limitations.length > 0 && g.rawPct !== null && (
              <ul className="sdw-lim">
                {bundle.range.limitations.map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
          </>
        ) : (
          <div className="sdw-track" aria-hidden="true" />
        )}
        <div className="sdw-rail-links">
          <button type="button" className="sdw-btn" disabled={!bundle} aria-label={`${evidence}: ${quoteTitle}`} onClick={() => onEvidence({ kind: 'quote', title: quoteTitle })}>
            {evidence} · {quoteTitle}
          </button>
          <button type="button" className="sdw-btn" disabled={!bundle} aria-label={`${evidence}: ${rangeTitle}`} onClick={() => onEvidence({ kind: 'range', title: rangeTitle })}>
            {evidence} · {rangeTitle}
          </button>
        </div>
      </div>
    </section>
  );
}

export default QuoteBlock;
