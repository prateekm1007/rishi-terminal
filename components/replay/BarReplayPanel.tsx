'use client';

// components/replay/BarReplayPanel.tsx — P3-BAR-REPLAY: real intraday bar
// replay & time machine (founder spec, consumer slide 4) for every asset
// class. Mounted by the Storybook shell inside the chart slot
// (data-storybook-chart-slot): in Story Mode after the Story chart, in Pro
// Mode after the comparative chart — one panel per detail page.
//
// THE non-negotiable — ZERO HINDSIGHT: the active bar is `replayIdx`; every
// derived value (VWAP, S/R, volume ratio, Delta Card, ask context) and every
// drawn candle is computed from bars[0..replayIdx] FIRST (deriveAt slices,
// then derives). While replay is on the live polling is paused, the
// "FUTURE HIDDEN" watermark shows and future candles are not drawn.
//
// Honest states (no bar is ever fabricated):
//   loading           → "LOADING BARS…", controls disabled — BOUNDED by
//                       LOAD_DEADLINE_MS: a request that never settles aborts
//                       into the unavailable state, never an eternal spinner
//   unavailable       → "— UNAVAILABLE" + the server's sourceLabel, controls disabled
//   delayed, 0 bars   → "no closed bar in this timeframe yet", controls disabled
// Unit/currency: PRICE_CONTRACT per class + the registry unit prop (never a
// hard-coded price). Yahoo data is DELAYED — the sourceLabel says so verbatim.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/lib/language';
import { BARS_TIMEFRAMES, barsInHour, type Bar, type BarsAsset, type BarsResponse, type BarsSource, type BarsTimeframe } from '@/lib/bars/types';
import { formatInstrumentPrice, formatSignedPercent } from '@/lib/priceChartContract';
import { deriveAt, supportResistance, vwapSeries } from '@/lib/replay/derived';
import { buildAskContext } from '@/lib/replay/askContext';
import { replayInstrument } from '@/lib/replay/instrument';
import { initialReplayState, replayReducer, visibleWindow, type PlaySpeed, type WinSize } from '@/lib/replay/reducer';
import { ReplayChart } from './ReplayChart';
import './p3-replay.css';

/** The window event the dock of the parallel phase receives at integration time. */
export const RISHI_ASK_EVENT = 'rishi:ask';
const PLAY_BASE_MS = 900;
const DEFAULT_POLL_MS = 60_000;
const EMPTY: Bar[] = [];

export interface BarReplayPanelProps {
  asset: BarsAsset;
  /** Registry symbol: RELIANCE / BTC / EUR/USD / GOLD / IN10YS. */
  symbol: string;
  name?: string | null;
  /** data/markets.ts unit for commodities ("$/oz") — never hard-coded here. */
  unit?: string | null;
  /** The pair's quote currency for forex (registry ForexPair.quoteCurrency). */
  quoteCurrency?: string | null;
  /** Receives the VERBATIM ask context (the same text rides `window` "rishi:ask"). */
  onAskWhatChanged?: (context: string) => void;
  /** Live-view poll cadence; paused while replay is on. */
  pollMs?: number;
}

interface FetchState {
  key: string;
  symbol: string;
  bars: Bar[];
  source: BarsSource;
  sourceLabel: string;
}

/** The wire contract read fail-closed: only a closed ascending series with a
 *  data source is a series; anything else is the explicit unavailable state. */
function readBars(key: string, body: Partial<BarsResponse>): FetchState {
  const bars = Array.isArray(body.bars) ? body.bars : [];
  const ascending = bars.every((b, i) => i === 0 || b.ts > bars[i - 1]!.ts);
  const isData = (body.source === 'delayed' || body.source === 'live') && ascending;
  return {
    key,
    symbol: body.symbol ?? '',
    bars: isData ? bars : [],
    source: isData ? (body.source as BarsSource) : 'unavailable',
    sourceLabel: typeof body.sourceLabel === 'string' ? body.sourceLabel : '',
  };
}

/** A stalled bars request is never an eternal "LOADING BARS…" (C1/C36: missing
 *  data is an explicit unavailable state, never a spinner): past this deadline
 *  the request aborts and the panel's state is the same UNAVAILABLE a settled
 *  "unavailable" answer renders. 12 s covers the route's own worst legitimate
 *  path (a 9 s Yahoo transport timeout plus overhead), so a merely slow answer
 *  still lands. */
export const LOAD_DEADLINE_MS = 12_000;
/** The honest label when no answer arrived before the deadline. */
export const REQUEST_TIMED_OUT_LABEL = 'the bars request timed out';

export async function loadBars(asset: BarsAsset, symbol: string, tf: BarsTimeframe, signal: AbortSignal): Promise<FetchState> {
  const params = new URLSearchParams({ asset, symbol, tf });
  const key = `${asset}:${symbol}:${tf}`;
  // The fetch is BOUNDED: a request that never settles (stalled connection,
  // held proxy) would otherwise leave "LOADING BARS…" as the permanent state.
  // The deadline aborts it into the explicit unavailable state below; an outer
  // abort (the caller's cleanup) propagates through the same controller and
  // the caller's `stopped` guard discards the result.
  const bounded = new AbortController();
  const onAbort = () => bounded.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  let timedOut = false;
  const deadline = setTimeout(() => { timedOut = true; bounded.abort(); }, LOAD_DEADLINE_MS);
  try {
    const res = await fetch(`/api/v1/bars?${params.toString()}`, { signal: bounded.signal });
    if (!res.ok) return { key, symbol, bars: [], source: 'unavailable', sourceLabel: '' };
    return readBars(key, (await res.json()) as Partial<BarsResponse>);
  } catch {
    // Deadline or transport failure: no numbers, no partial data — the
    // explicit unavailable state.
    return { key, symbol, bars: [], source: 'unavailable', sourceLabel: timedOut ? REQUEST_TIMED_OUT_LABEL : '' };
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener('abort', onAbort);
  }
}

export function BarReplayPanel({
  asset, symbol, name, unit, quoteCurrency, onAskWhatChanged, pollMs = DEFAULT_POLL_MS,
}: BarReplayPanelProps) {
  const { t } = useLanguage();
  const [tf, setTf] = useState<BarsTimeframe>('10m');
  const [fetched, setFetched] = useState<FetchState | null>(null);
  const [replay, dispatch] = useReducer(replayReducer, 0, initialReplayState);
  const lastKeyRef = useRef<string | null>(null);
  const instrument = replayInstrument(asset, { symbol, unit, quoteCurrency });

  const key = `${asset}:${symbol}:${tf}`;
  /** The fetched series for the CURRENT (asset, symbol, tf) — null while loading. */
  const current = fetched !== null && fetched.key === key ? fetched : null;
  const ready = current !== null;
  const bars = current ? current.bars : EMPTY;
  const hasBars = bars.length > 0;

  const load = useCallback(
    async (signal: AbortSignal) => loadBars(asset, symbol, tf, signal),
    [asset, symbol, tf],
  );

  // Live polling — PAUSED while replay is on (the series under replay is frozen).
  useEffect(() => {
    if (replay.replayOn) return;
    const ctrl = new AbortController();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const next = await load(ctrl.signal);
        if (stopped) return;
        setFetched(next);
        const count = next.bars.length;
        // a new series (symbol / timeframe switch) resets replay; a refresh keeps the zoom
        dispatch(lastKeyRef.current === next.key ? { type: 'SERIES_REFRESHED', count } : { type: 'SERIES_LOADED', count });
        lastKeyRef.current = next.key;
      } catch {
        if (stopped || ctrl.signal.aborted) return;
        setFetched({ key, symbol, bars: [], source: 'unavailable', sourceLabel: '' });
        dispatch({ type: 'SERIES_LOADED', count: 0 });
        lastKeyRef.current = key;
      }
      if (stopped) return;
      timer = setTimeout(() => void tick(), pollMs);
    };
    void tick();
    return () => {
      stopped = true;
      ctrl.abort();
      if (timer) clearTimeout(timer);
    };
  }, [load, key, symbol, pollMs, replay.replayOn]);

  // The play timer — cleared whenever playing stops, the series changes or the end is reached.
  useEffect(() => {
    if (!replay.playing || !ready) return;
    const id = setInterval(() => dispatch({ type: 'STEP_FWD' }), Math.round(PLAY_BASE_MS / replay.playSpeed));
    return () => clearInterval(id);
  }, [replay.playing, replay.playSpeed, ready]);

  // ── ZERO HINDSIGHT: slice bars[0..replayIdx] BEFORE anything is derived or drawn ──
  const derived = deriveAt(bars, replay.replayIdx);
  const win = visibleWindow(replay);
  const visible = derived.past.slice(win.start, win.end);
  const vwapLine = vwapSeries(derived.past).slice(win.start, win.end);
  const sr = supportResistance(visible);
  const delta = derived.delta;

  const priceText = (v: number | null) => (v === null || !Number.isFinite(v) ? null : formatInstrumentPrice(v, instrument.kind)?.text ?? null);
  const dPriceText = delta && delta.dPrice !== null && Number.isFinite(delta.dPrice)
    ? `${delta.dPrice < 0 ? '-' : delta.dPrice > 0 ? '+' : ''}${priceText(Math.abs(delta.dPrice)) ?? '—'}`
    : '—';
  const dPctText = formatSignedPercent(delta?.dPct ?? null) ?? '—';
  const vrText = delta?.volumeRatio != null && Number.isFinite(delta.volumeRatio) ? `×${delta.volumeRatio.toFixed(2)}` : '—';
  const vwapPct = delta?.vwapPct ?? null;
  const vwapPctText = vwapPct === null || !Number.isFinite(vwapPct) ? '—' : `${vwapPct >= 0 ? t('replay.above') : t('replay.below')} ${formatSignedPercent(vwapPct) ?? ''}`;

  const sourceLabel = current ? current.sourceLabel : '';
  const askContext = delta
    ? buildAskContext({
      symbol, tf, kind: instrument.kind,
      prevLabel: delta.prevLabel, selectedLabel: delta.selectedLabel,
      prevClose: delta.prevClose, selectedClose: delta.selectedClose,
      dPrice: delta.dPrice, dPct: delta.dPct, volumeRatio: delta.volumeRatio,
      vwap: delta.vwap, vwapPct: delta.vwapPct,
      unitText: instrument.unitText, sourceLabel,
    })
    : null;

  function onAsk() {
    if (!askContext) return;
    onAskWhatChanged?.(askContext);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(RISHI_ASK_EVENT, { detail: { context: askContext } }));
    }
  }

  // P4-SECONDARY-ROUTES: "set an alert from a Replay bar". Offered for STOCK
  // bars only — the server's alert kinds are NSE price rules in ₹, so no alert
  // is offered (or invented) for other asset classes. The SELECTED bar's close
  // — the same bars[0..replayIdx] slice the Delta Card reads — is handed to
  // the public /alerts page as a prefilled SAMPLE rule + Sign-In CTA. Nothing
  // is created here; the server validates the alert when the user does.
  const alertClose = asset === 'stocks' && delta?.selectedClose != null && Number.isFinite(delta.selectedClose)
    && delta.selectedClose > 0 && delta.selectedClose < 1e9 ? delta.selectedClose : null;
  const alertHref = alertClose !== null
    ? `/alerts?symbol=${encodeURIComponent(symbol)}&price=${encodeURIComponent(String(alertClose))}`
    : null;
  const controlsDisabled = !hasBars;
  const lastIdx = Math.max(0, bars.length - 1);
  const activeLabel = bars[replay.replayIdx]?.label ?? '—';
  const chartAria = t('replay.chartLabel');

  let stateText: string | null = null;
  if (!ready) stateText = t('replay.loading');
  else if (!hasBars) {
    stateText = current?.source === 'unavailable'
      ? `${t('replay.unavailable')}${current.sourceLabel ? ` · ${current.sourceLabel}` : ''}`
      : `${t('replay.noClosedBars')} · ${current?.sourceLabel ?? ''}`;
  }

  return (
    <section
      className="p3-replay"
      data-p3-replay="true"
      data-replay-on={replay.replayOn ? 'true' : 'false'}
      data-source={current ? current.source : 'loading'}
      data-bar-count={bars.length}
      data-replay-idx={bars.length > 0 ? replay.replayIdx : ''}
      data-ask-context={askContext ?? undefined}
      aria-label={t('replay.title')}
    >
      <header className="p3-replay__head">
        <div className="p3-replay__heading">
          <span className="p3-replay__title">{t('replay.title')} · {name ?? symbol}</span>
          <span className="p3-replay__source" data-source-label={current ? current.sourceLabel : undefined}>
            {current && hasBars ? `${t('replay.source')}: ${current.sourceLabel}` : stateText}
          </span>
        </div>
        <div className="p3-replay__tf" role="group" aria-label={t('replay.tfLabel')}>
          {BARS_TIMEFRAMES.map((pill) => (
            <button
              key={pill}
              type="button"
              className="p3-replay__pill"
              aria-pressed={tf === pill}
              onClick={() => setTf(pill)}
            >
              {pill}
            </button>
          ))}
        </div>
      </header>

      <div className="p3-replay__controls" role="toolbar" aria-label={t('replay.controls')}>
        <button type="button" className="p3-replay__btn" aria-pressed={replay.replayOn} disabled={controlsDisabled} onClick={() => dispatch({ type: 'TOGGLE_REPLAY' })}>
          ↺ {t('replay.replay')}
        </button>
        <button type="button" className="p3-replay__btn" disabled={controlsDisabled} onClick={() => dispatch({ type: 'BACK_HOUR', barsInHour: barsInHour(tf) })}>
          ⏮ {t('replay.back1h')}
        </button>
        <button type="button" className="p3-replay__btn" aria-label={t('replay.backBar')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'STEP_BACK' })}>◂</button>
        {replay.playing ? (
          <button type="button" className="p3-replay__btn" aria-label={t('replay.pause')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'PAUSE' })}>❚❚</button>
        ) : (
          <button type="button" className="p3-replay__btn" aria-label={t('replay.play')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'PLAY' })}>▶</button>
        )}
        <span className="p3-replay__speed" role="group" aria-label={t('replay.speed')}>
          {([1, 2, 4] as PlaySpeed[]).map((s) => (
            <button key={s} type="button" className="p3-replay__pill" aria-pressed={replay.playSpeed === s} disabled={controlsDisabled} onClick={() => dispatch({ type: 'SET_SPEED', speed: s })}>{s}×</button>
          ))}
        </span>
        <button type="button" className="p3-replay__btn" aria-label={t('replay.fwdBar')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'STEP_FWD' })}>▸</button>
        <button type="button" className="p3-replay__btn" disabled={!replay.replayOn} onClick={() => dispatch({ type: 'GO_LIVE' })}>{t('replay.live')} ⏭</button>
        <label className="p3-replay__goto">
          <span>{t('replay.goTo')}</span>
          <select aria-label={t('replay.goTo')} value={hasBars ? replay.replayIdx : ''} disabled={controlsDisabled} onChange={(e) => dispatch({ type: 'JUMP', index: Number(e.target.value) })}>
            {hasBars && bars.map((b, i) => (
              <option key={b.ts} value={i}>{b.label}</option>
            ))}
          </select>
        </label>
        <span className="p3-replay__view" role="group" aria-label={t('replay.view')}>
          <span>{t('replay.view')}</span>
          {([12, 18, 'all'] as WinSize[]).map((w) => (
            <button key={String(w)} type="button" className="p3-replay__pill" aria-pressed={replay.winSize === w} disabled={controlsDisabled} onClick={() => dispatch({ type: 'SET_WIN', winSize: w })}>
              {w === 'all' ? t('replay.all') : w}
            </button>
          ))}
          <button type="button" className="p3-replay__btn" aria-label={t('replay.panLeft')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'PAN', delta: 1 })}>◂</button>
          <button type="button" className="p3-replay__btn" aria-label={t('replay.panRight')} disabled={controlsDisabled} onClick={() => dispatch({ type: 'PAN', delta: -1 })}>▸</button>
        </span>
      </div>

      <div className="p3-replay__scrub">
        <input
          type="range"
          aria-label={t('replay.scrubber')}
          min={0}
          max={lastIdx}
          value={hasBars ? replay.replayIdx : 0}
          disabled={controlsDisabled}
          onChange={(e) => dispatch({ type: 'JUMP', index: Number(e.target.value) })}
        />
        <span className="p3-replay__active">{t('replay.activeBar')}: {activeLabel}</span>
      </div>

      {stateText ? (
        <div className="p3-replay__state p3-replay__state--unavailable" role="status">
          {current && !hasBars && current.source === 'unavailable' ? '— ' : ''}{stateText}
          <span className="p3-replay__note">{t('replay.controlsDisabled')}</span>
        </div>
      ) : (
        <div className="p3-replay__body">
          <ReplayChart
            bars={visible}
            vwap={vwapLine}
            sr={sr}
            watermark={replay.replayOn}
            watermarkText={`↺ ${t('replay.watermark')}`}
            supportText={t('replay.support')}
            resistanceText={t('replay.resistance')}
            vwapText={t('replay.vwapLabel')}
            ariaLabel={chartAria}
            formatLevel={(v) => priceText(v) ?? '—'}
          />
          <div className="p3-replay__delta" data-p3-delta-card="true">
            <div className="p3-replay__delta-title">{tf} {t('replay.deltaTitle')}</div>
            <div className="p3-replay__row">
              <span>{t('replay.prev')} → {t('replay.selected')}</span>
              <strong>{delta ? `${delta.prevLabel} → ${delta.selectedLabel}` : '—'}</strong>
            </div>
            <div className="p3-replay__row">
              <span>{t('replay.prev')} → {t('replay.selected')}</span>
              <strong>{delta ? `${priceText(delta.prevClose) ?? '—'} → ${priceText(delta.selectedClose) ?? '—'}` : '—'}</strong>
            </div>
            <div className="p3-replay__row">
              <span>{t('replay.dPrice')} · {t('replay.dPct')}</span>
              <strong>{dPriceText} · {dPctText}</strong>
            </div>
            <div className="p3-replay__row">
              <span>{t('replay.volumeRatio')}</span>
              <strong>{vrText}</strong>
            </div>
            <div className="p3-replay__row">
              <span>{t('replay.vwapPct')}</span>
              <strong>{vwapPctText}</strong>
            </div>
            <div className="p3-replay__row">
              <span>{t('replay.pricesIn')}</span>
              <strong>{instrument.unitText}</strong>
            </div>
            <button type="button" className="p3-replay__btn p3-replay__ask" disabled={!askContext} onClick={onAsk}>
              {t('replay.ask')} →
            </button>
            {alertHref && (
              <Link href={alertHref} className="p3-replay__btn p3-replay__alert" data-alert-from-bar={symbol} data-alert-price={alertClose}>
                {t('replay.alertAt')} {priceText(alertClose)} →
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default BarReplayPanel;
