'use client';

// components/stock/workspace/TechnicalRail.tsx — v8.8 Stock Detail workspace,
// zone C: the compact right rail. LOADED LAZILY from StockPageClient
// (next/dynamic, ssr:false) into a reserved frame (workspace.css) — every value
// it shows is either client-derived (the bundle) or already in the first byte
// of the research sections below (the Fundamentals panel, the verdict record),
// and the route's first-load budget is ratcheted (scripts/bundleBudget.ts).
//
// Three cards, every value an Evidence entry point (spec §08 "metric-level
// evidence entry points") — each raises a DESCRIPTOR; the lazy drawer builds the
// records from the page's data (lib/stockDetail/client/evidence):
//   · Technical pulse — RSI(14) with Neutral/Overbought/Oversold, ADX(14) with
//     Weak/Strong trend, MACD histogram, period VWAP. The oscillator values are
//     the bundle's OWN last points (technicals.last_valid_value) — the same
//     server-computed series the chart slices, so a pane's last value and the
//     rail can never disagree. The period VWAP is the one client-computed value:
//     bundleVwap over the same visible bars (the drawer vouches for the same
//     number through the same function).
//   · Quick valuation — P/E, P/B, ROE, D/E from the EXISTING fundamentals
//     resolution (the MetricsPanel data path — never recomputed here).
//   · Verdict — the screener's screening verdict and the 20-framework persona
//     mean, named as the separate things they are (lib/stockDetail/client/verdict).
//     On seed data both are withheld (P0-1: seed rows show no verdict).
// Desktop: the right column. ≤ ~1100px: stacks below the chart (workspace.css).

import { useMemo } from 'react';
import { DataValue } from '@/components/DataValue';
import { adxWording, bundleVwap, rsiWording, ADX_STRONG, RSI_OVERBOUGHT, RSI_OVERSOLD } from '@/lib/stockDetail/client/technicalPulse';
import type { EvidenceRequest, ValuationFields } from '@/lib/stockDetail/client/evidence';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import type { VerdictSummary } from '@/lib/stockDetail/client/verdict';
import { formatInstrumentPrice } from '@/lib/priceChartContract';
import { useLanguage } from '@/lib/language';

interface Props {
  symbol: string;
  sector: string;
  snapshot: WorkspaceSnapshot | null;
  valuation: ValuationFields | null;
  /** The two verdict numbers (or their absence) — summarised by the page root. */
  verdict: VerdictSummary;
  onEvidence: (request: EvidenceRequest) => void;
  onAsk: (question: string) => void;
}

const num = (v: number | null | undefined, digits: number) => (v === null || v === undefined ? '—' : v.toFixed(digits));
/** A money value in the page's ONE price format (the same contract zone A and the chart use). */
const price = (v: number | null | undefined) => formatInstrumentPrice(v, 'inr-equity')?.text ?? '—';

export function TechnicalRail({ symbol, sector, snapshot, valuation, verdict, onEvidence, onAsk }: Props) {
  const { t } = useLanguage();
  const allowed = verdict.allowed;
  const isBank = sector === 'Banking';
  const ready = snapshot?.phase === 'ready' && snapshot.bundle !== null;
  const bundle = ready && snapshot?.bundle ? snapshot.bundle : null;
  const lv = bundle?.technicals.last_valid_value ?? null;
  const rsi14 = lv?.rsi14 ?? null;
  const adx14 = lv?.adx14 ?? null;
  const macdHistogram = lv?.macd_histogram ?? null;
  const series = bundle?.price_series ?? null;
  const vwap = useMemo(() => bundleVwap(series), [series]);
  const timeframe = bundle?.technicals.timeframe ?? '';
  const ev = t('stockWorkspace.rail.evidence');
  const pulseTitle = t('stockWorkspace.rail.technicalPulse');
  const valuationTitle = t('stockWorkspace.rail.quickValuation');
  const verdictTitle = t('stockWorkspace.rail.verdict');

  const rsiWord = rsiWording(rsi14);
  const adxWord = adxWording(adx14);

  return (
    <aside className="sdw-rail" aria-label={t('stockWorkspace.rail.title')} data-zone="rail">
      <section>
        <h2>{pulseTitle}</h2>
        <ul className="sdw-rail-list">
          <li>
            <button type="button" className="sdw-rail-item" aria-label={`${ev}: ${t('stockWorkspace.rail.rsi')}`} onClick={() => onEvidence({ kind: 'pulse', title: pulseTitle })}>
              <span>{t('stockWorkspace.rail.rsi')}<span className="sdw-word">(&gt;{RSI_OVERBOUGHT} / &lt;{RSI_OVERSOLD})</span></span>
              <span className="sdw-val">{ready ? num(rsi14, 1) : '—'}{rsiWord ? <span className="sdw-word">{rsiWord}</span> : null}</span>
            </button>
          </li>
          <li>
            <button type="button" className="sdw-rail-item" aria-label={`${ev}: ${t('stockWorkspace.rail.adx')}`} onClick={() => onEvidence({ kind: 'pulse', title: pulseTitle })}>
              <span>{t('stockWorkspace.rail.adx')}<span className="sdw-word">(≥{ADX_STRONG})</span></span>
              <span className="sdw-val">{ready ? num(adx14, 1) : '—'}{adxWord ? <span className="sdw-word">{adxWord}</span> : null}</span>
            </button>
          </li>
          <li>
            <button type="button" className="sdw-rail-item" aria-label={`${ev}: ${t('stockWorkspace.rail.macdHistogram')}`} onClick={() => onEvidence({ kind: 'pulse', title: pulseTitle })}>
              <span>{t('stockWorkspace.rail.macdHistogram')}</span>
              <span className={`sdw-val ${macdHistogram === null ? '' : macdHistogram >= 0 ? 'pos' : 'neg'}`}>{ready ? num(macdHistogram, 2) : '—'}</span>
            </button>
          </li>
          <li>
            <button type="button" className="sdw-rail-item" aria-label={`${ev}: ${t('stockWorkspace.rail.periodVwap')}`} onClick={() => onEvidence({ kind: 'pulse', title: pulseTitle })}>
              <span>{t('stockWorkspace.rail.periodVwap')}<span className="sdw-word">{timeframe}</span></span>
              <span className="sdw-val">{ready ? price(vwap) : '—'}</span>
            </button>
          </li>
        </ul>
        {snapshot && snapshot.phase !== 'ready' && (
          <p className="sdw-note sdw-note--warn">{snapshot.phase === 'loading' ? t('stockWorkspace.quoteLoading') : t('stockWorkspace.quoteUnavailable')}</p>
        )}
      </section>

      <section>
        <h2>{valuationTitle}</h2>
        {valuation ? (
          <ul className="sdw-rail-list">
            {([
              ['pe', t('stockWorkspace.rail.pe'), 'x'],
              ['pb', t('stockWorkspace.rail.pb'), 'x'],
              ['roe', t('stockWorkspace.rail.roe'), '%'],
              ['de', t('stockWorkspace.rail.de'), 'x'],
            ] as const).map(([key, label, unit]) =>
              isBank && key === 'de' ? null : (
                <li key={key}>
                  <button type="button" className="sdw-rail-item" aria-label={`${ev}: ${label}`} onClick={() => onEvidence({ kind: 'valuation', title: valuationTitle })}>
                    <span>{label}</span>
                    <DataValue sourced={valuation[key]} digits={2} unit={unit} />
                  </button>
                </li>
              ),
            )}
          </ul>
        ) : (
          <p className="sdw-note">{t('stockWorkspace.evidenceDrawer.noBundle')}</p>
        )}
      </section>

      <section>
        <h2>{verdictTitle}</h2>
        {allowed ? (
          <div className="sdw-verdict">
            <div>
              <div className="sdw-label">{t('stockWorkspace.rail.screeningVerdict')}</div>
              <div className="sdw-val">{verdict.screening === null ? '—' : verdict.screening}</div>
            </div>
            <div>
              <div className="sdw-label">{t('stockWorkspace.rail.personaMean')}</div>
              <div className="sdw-val">{verdict.personaMean === null ? '—' : verdict.personaMean.toFixed(1)}<span className="sdw-word">({verdict.scoresCount})</span></div>
            </div>
            <p className="sdw-note">{verdict.category} · {verdict.dataQuality}</p>
          </div>
        ) : (
          <p className="sdw-note">{t('stockWorkspace.rail.noVerdict')}</p>
        )}
        <button type="button" className="sdw-btn" aria-label={`${ev}: ${verdictTitle}`} onClick={() => onEvidence({ kind: 'verdict', title: verdictTitle })}>
          {ev} · {verdictTitle}
        </button>
        <div className="sdw-rail-links">
          <a className="sdw-link" href="#section-wisdom">{t('stock.viewAllRishis')}</a>
          <button type="button" className="sdw-link sdw-link--ghost" onClick={() => onAsk(askQuestion(symbol))}>{t('stockWorkspace.rail.askRishi')}</button>
        </div>
      </section>
    </aside>
  );
}

/** The prefilled question for the shared Ask Rishi sheet — a question, never advice. */
function askQuestion(symbol: string): string {
  return `What should I look at when assessing ${symbol}?`;
}

export default TechnicalRail;
