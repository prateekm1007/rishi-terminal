'use client';

// components/stock/workspace/ChartWorkspace.tsx — v8.8 Stock Detail workspace,
// zone B (the dominant chart). LOADED LAZILY (next/dynamic ssr:false) from
// StockPageClient so lightweight-charts never enters the first-load bundle;
// the root renders a fixed-height, honest fallback in the first byte.
//
// Spec §06 contract implemented here:
//   - nine timeframes 1D 1W 1M 3M 6M 1Y 3Y 5Y MAX (the bundle's own list);
//   - Candlestick / Area; overlays SMA 20, Bollinger (20, 2), VWAP (the period
//     VWAP from the first visible bar); volume; RSI(14); MACD(12, 26, 9);
//   - warm-up bars are excluded from the visible chart (chartSnapshot.ts);
//   - HUD, panes and the rail all read the SAME snapshot;
//   - a non-hover route to inspect bars: previous / next buttons + an
//     accessible <details> data table; every control is a real <button>.
// State honesty: loading / unavailable / error render WORDS in the reserved
// frame — never a number, never a stranding promise that cannot resolve.

import { useId, useState, type ReactNode } from 'react';
import { LwcCandleChart, type ChartMode, type ChartOverlays } from './LwcCandleChart';
import { CLIENT_TIMEFRAMES, type ClientTimeframe } from '@/lib/stockDetail/client/timeframe';
import { buildChartSnapshot } from '@/lib/stockDetail/client/chartSnapshot';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import type { EvidenceRequest } from '@/lib/stockDetail/client/evidence';
import { formatInstrumentPrice, formatIstDateTime, formatSignedPercent } from '@/lib/priceChartContract';
import { useLanguage } from '@/lib/language';

interface Props {
  snapshot: WorkspaceSnapshot | null;
  tf: ClientTimeframe;
  onTimeframe: (tf: ClientTimeframe) => void;
  /** The Evidence action hands over a DESCRIPTOR carrying this chart's own
   *  period-VWAP number — the lazy drawer builds the records. */
  onEvidence: (request: EvidenceRequest) => void;
}

const price = (v: number | null | undefined) => formatInstrumentPrice(v, 'inr-equity')?.text ?? '—';

/** Volume in the Indian market's own scale (lakh / crore), en-IN grouping below a lakh. */
function compactVolume(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  return Math.round(v).toLocaleString('en-IN');
}

export function ChartWorkspace({ snapshot, tf, onTimeframe, onEvidence }: Props) {
  const { t } = useLanguage();
  const tableId = useId();
  const [mode, setMode] = useState<ChartMode>('candlestick');
  const [overlays, setOverlays] = useState<ChartOverlays>({ sma20: true, bollinger: false, vwap: false });
  // The inspected bar, keyed to the snapshot it was chosen on: a new snapshot
  // (another symbol or timeframe) shows the latest bar again — no reset effect.
  const [selection, setSelection] = useState<{ key: string | null; index: number } | null>(null);

  const chart = buildChartSnapshot(snapshot);
  const symbol = snapshot?.bundle?.symbol ?? '';
  const count = chart?.bars.length ?? 0;
  const picked = selection && selection.key === snapshot?.key ? selection.index : null;
  const index = picked !== null && picked < count ? picked : count > 0 ? count - 1 : null;
  const setSelected = (i: number) => setSelection({ key: snapshot?.key ?? null, index: i });

  const bar = chart && index !== null ? chart.bars[index] : null;
  const hud = chart?.hud ?? null;
  const ariaChart = chart
    ? `${symbol} ${hud?.timeframe ?? ''} ${mode === 'candlestick' ? 'candlestick' : 'area'} chart: ${count} visible ${hud?.cadence ?? ''} bars from ${formatIstDateTime(chart.bars[0]?.time ?? 0)} to ${formatIstDateTime(chart.bars[count - 1]?.time ?? 0)}. Data table below.`
    : t('stockWorkspace.quoteUnavailable');

  const openEvidence = () => {
    if (!snapshot?.bundle || !chart) return;
    // the chart's OWN period VWAP rides the descriptor, so the drawer never
    // recomputes (and can never disagree with) the number the chart shows
    onEvidence({ kind: 'chart', title: t('stockWorkspace.chart.title'), vwap: chart.hud.vwap });
  };

  const toggle = (key: keyof ChartOverlays) => setOverlays((o) => ({ ...o, [key]: !o[key] }));

  let body: ReactNode;
  if (!snapshot || snapshot.phase === 'loading') {
    body = <div className="sdw-chart-fallback">{t('stockWorkspace.quoteLoading')}</div>;
  } else if (snapshot.phase === 'unavailable' || snapshot.phase === 'error' || !chart || count === 0) {
    body = (
      <div className="sdw-chart-fallback" role="status">
        {snapshot.phase === 'unavailable' ? t('stockWorkspace.quoteUnavailable') : t('stockWorkspace.quoteFailed')}
        {snapshot.reason ? <span className="sdw-warn"> · {snapshot.reason}</span> : null}
      </div>
    );
  } else {
    body = <LwcCandleChart snapshot={chart} mode={mode} overlays={overlays} ariaLabel={ariaChart} onSelectBar={setSelected} />;
  }

  const changeClass = hud?.lastChangeAbs === null || hud?.lastChangeAbs === undefined ? 'flat' : hud.lastChangeAbs > 0 ? 'pos' : hud.lastChangeAbs < 0 ? 'neg' : 'flat';

  return (
    // no id here: the anchor `#stock-chart` lives on the SSR'd chart column in
    // StockPageClient — this card is lazy and must not be a scroll target
    <div className="sdw-chart-card">
      <div className="sdw-toolbar">
        <div className="sdw-toolbar-group" role="group" aria-label={t('stockWorkspace.chart.timeframe')}>
          {CLIENT_TIMEFRAMES.map((option) => (
            <button
              key={option}
              type="button"
              className="sdw-btn"
              aria-pressed={option === tf}
              onClick={() => onTimeframe(option)}
            >
              {option}
            </button>
          ))}
        </div>
        <div className="sdw-toolbar-group" role="group" aria-label={t('stockWorkspace.chart.title')}>
          {(['candlestick', 'area'] as const).map((m) => (
            <button key={m} type="button" className="sdw-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'candlestick' ? t('stockWorkspace.chart.candlestick') : t('stockWorkspace.chart.area')}
            </button>
          ))}
        </div>
        <div className="sdw-toolbar-group" role="group" aria-label={t('stockWorkspace.chart.overlays')}>
          <button type="button" className="sdw-btn" aria-pressed={overlays.sma20} onClick={() => toggle('sma20')}>{t('stockWorkspace.chart.sma20')}</button>
          <button type="button" className="sdw-btn" aria-pressed={overlays.bollinger} onClick={() => toggle('bollinger')}>{t('stockWorkspace.chart.bollinger')}</button>
          <button type="button" className="sdw-btn" aria-pressed={overlays.vwap} onClick={() => toggle('vwap')}>{t('stockWorkspace.chart.vwap')}</button>
        </div>
      </div>

      <div className="sdw-chart-frame">{body}</div>

      {hud && (
        <dl className="sdw-hud">
          <div><dt>{t('stockWorkspace.chart.lastClose')}</dt><dd>{price(hud.lastClose)}</dd></div>
          <div><dt>{t('stockWorkspace.chart.change')}</dt><dd className={changeClass}>{price(hud.lastChangeAbs)} · {hud.lastChangePct === null ? '—' : `${formatSignedPercent(hud.lastChangePct)}`}</dd></div>
          <div><dt>{t('stockWorkspace.chart.lastVolume')}</dt><dd>{compactVolume(hud.lastBarVolume)}</dd></div>
          <div><dt>{t('stockWorkspace.chart.avgVolume')}</dt><dd>{compactVolume(hud.avgVolume20)}</dd></div>
          <div><dt>{t('stockWorkspace.chart.periodHigh')}</dt><dd>{price(hud.periodHigh)}</dd></div>
          <div><dt>{t('stockWorkspace.chart.periodLow')}</dt><dd>{price(hud.periodLow)}</dd></div>
          <div><dt>{t('stockWorkspace.chart.bars')}</dt><dd>{hud.barsShown} + {hud.warmUpBars}</dd></div>
        </dl>
      )}
      {hud && hud.warmUpBars > 0 && (
        <p className="sdw-note">{t('stockWorkspace.chart.warmUpNote')} ({hud.warmUpBars})</p>
      )}

      {chart && count > 0 && (
        <details className="sdw-a11y-table">
          <summary>{t('stockWorkspace.chart.dataTable')}</summary>
          <p className="sdw-note">{t('stockWorkspace.chart.dataTableHint')}</p>
          <div className="sdw-inspect" role="group" aria-label={t('stockWorkspace.chart.barInspect')}>
            <button type="button" className="sdw-btn" onClick={() => setSelected(Math.max(0, (index ?? count) - 1))} aria-label={t('stockWorkspace.chart.prevBar')}>
              ← {t('stockWorkspace.chart.prevBar')}
            </button>
            <button type="button" className="sdw-btn" onClick={() => setSelected(Math.min(count - 1, (index ?? count - 1) + 1))} aria-label={t('stockWorkspace.chart.nextBar')}>
              {t('stockWorkspace.chart.nextBar')} →
            </button>
            <div className="sdw-inspect-output" aria-live="polite" aria-atomic="true">
              {bar && index !== null
                ? `${t('stockWorkspace.chart.selectedBar')} ${index + 1}/${count} · ${formatIstDateTime(bar.time)} · O ${price(bar.open)} H ${price(bar.high)} L ${price(bar.low)} C ${price(bar.close)} · V ${compactVolume(bar.volume)}`
                : '—'}
            </div>
          </div>
          <div className="sdw-table-wrap">
            <table className="sdw-table" id={tableId}>
              <caption>{ariaChart}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('stockWorkspace.chart.barTime')}</th>
                  <th scope="col">O</th><th scope="col">H</th><th scope="col">L</th><th scope="col">C</th>
                  <th scope="col">{t('stockWorkspace.chart.volume')}</th>
                  <th scope="col">RSI(14)</th><th scope="col">MACD</th>
                </tr>
              </thead>
              <tbody>
                {chart.bars.map((b, i) => (
                  <tr key={b.time} className={i === index ? 'sdw-target-row' : undefined}>
                    <td>{formatIstDateTime(b.time)}</td>
                    <td>{price(b.open)}</td><td>{price(b.high)}</td><td>{price(b.low)}</td><td>{price(b.close)}</td>
                    <td>{compactVolume(b.volume)}</td>
                    <td>{chart.rsi14[i] === null ? '—' : chart.rsi14[i]!.toFixed(1)}</td>
                    <td>{chart.macd.histogram[i] === null ? '—' : chart.macd.histogram[i]!.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {chart && (
        <div className="sdw-evidence-bar">
          <button type="button" className="sdw-btn" onClick={openEvidence} aria-label={`${t('stockWorkspace.rail.evidence')}: ${t('stockWorkspace.chart.title')}`}>
            {t('stockWorkspace.rail.evidence')} · {t('stockWorkspace.chart.title')}
          </button>
        </div>
      )}
    </div>
  );
}

export default ChartWorkspace;
