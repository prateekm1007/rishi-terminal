// components/commodityWorkspace/CommodityWorkspaceView.tsx — v8.8.4 Commodity
// instrument research workspace, PRESENTATIONAL half.
//
// The container (CommodityWorkspace.tsx) owns fetching + the chart instance;
// this view owns everything the user reads, from ONE bundle snapshot: the
// nine class intervals, the three class modes (only Front month is
// populated — Spot and Futures curve show the class rule text as
// Unavailable), the bar-inspection HUD, the provenance rail (data state /
// observation age / provider / expiry / unit), the instrument metric cards
// with metric-level evidence entry points, and the accessible data table.
// Every surface is present in every phase (v8.8 §09 — no layout shift when
// the bundle lands): loading holds the skeleton, unavailable shows the rail
// and the metrics with UNAVAILABLE badges and the reason, never a number.
// Numbers come only from the bundle; missing values render `—`. A metric
// card whose RESOLVED state is UNAVAILABLE renders Unavailable even when the
// bundle still carries a value beside that state (defence in depth behind the
// server's own fail-closed — never the surface that prints such a number).
//
// Evidence entry points use the blueprint's document-level `[data-evidence]`
// convention — `commodities:<symbol>:<metric>` keys
// (lib/commodityDetail/workspaceStore.recordsForEvidenceKey); a key naming
// ANOTHER symbol never opens this drawer. Every entry point resolves to the
// records that carry the number it sits under: the MCX spot fallback (the
// derived quote, card and Spot-mode line alike) uses the quote key — never
// the null UNAVAILABLE `curve.spot` record, which substantiates nothing.
"use client";

import { useEffect, useState, type ReactNode } from "react";
import { COMMODITY_MODES, type CommodityInstrument, type CommodityMode, type CommodityTimeframe } from "@/lib/commodityDetail/constants";
import {
  COMMODITY_CHART_INTERVALS,
  evidenceKey,
  type CommodityDetailBundle,
  type DetailBar,
} from "@/lib/commodityDetail/clientBundle";
import { recordsForEvidenceKey, type WorkspacePhase } from "@/lib/commodityDetail/workspaceStore";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import type { DetailChartMode, OverlayKey } from "@/components/stockDetail/StockDetailWorkspaceView";
import { formatIstDateTime } from "@/lib/priceChartContract";
import { useLanguage } from "@/lib/language";
import { EvidenceDrawer } from "@/components/ui/EvidenceDrawer";
import { ProvenanceBadge, ProvenancedValue } from "@/components/v81/ProvenanceBadge";

export type { DetailChartMode, OverlayKey, WorkspacePhase };

/** The blueprint's title-case mode labels — stable attribute values (the
 *  API constant stays snake_case; the visible text is translated). */
export const MODE_ATTRIBUTE: Record<CommodityMode, string> = { spot: "Spot", front_month: "Front Month", futures_curve: "Futures Curve" };

export interface CommodityWorkspaceViewProps {
  symbol: string;
  instrument: CommodityInstrument;
  timeframe: CommodityTimeframe;
  onTimeframeChange: (tf: CommodityTimeframe) => void;
  mode: CommodityMode;
  onModeChange: (mode: CommodityMode) => void;
  phase: WorkspacePhase;
  bundle: CommodityDetailBundle | null;
  unavailableReason: string | null;
  selectedIndex: number | null;
  onSelectBar: (index: number) => void;
  onRetry: () => void;
  visible: DetailBar[];
  sma20: readonly (number | null)[];
  bollingerMiddle: readonly (number | null)[];
  rsi14: readonly (number | null)[];
  macdHistogram: readonly (number | null)[];
  chart: ReactNode;
}

const fmt2 = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtInt = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : Math.round(v).toLocaleString("en-US");
const fmtSigned = (v: number | null | undefined, pct: boolean): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : "−"}${pct ? Math.abs(v).toFixed(2) : fmt2(Math.abs(v))}${pct ? "%" : ""}`;
const fmtPct1 = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toFixed(1)}%`);

// Task commodity-percent-unit (2026-12-31): fmtSigned(_, true) and fmtPct1 already
// append "%" to the value; their metric rows therefore carry NO unit — the
// renderer prints `{value} {unit}`, and a "%" unit produced the live
// "−3.26% %" / "32.3% %" double-percent on /commodities/WTI.

/** Elapsed text from the observation to the bundle's generation instant. */
function fmtAge(observedMs: number | null, generatedIso: string | null): string {
  if (observedMs === null || !Number.isFinite(observedMs) || !generatedIso) return "—";
  const generatedMs = Date.parse(generatedIso);
  if (!Number.isFinite(generatedMs) || generatedMs < observedMs) return "—";
  const totalMin = Math.floor((generatedMs - observedMs) / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

interface DrawerState { group: string; records: StockEvidenceRecord[] }

interface MetricCard {
  key: string;
  label: string;
  value: string;
  unit: string | null;
  state: ProvenanceState;
  derivation?: "DERIVED";
  /** The blueprint evidence key suffix (`commodities:<symbol>:<metric>`). */
  metric: string;
  /** Shown in place of a value the class contract withholds. */
  withheld?: string | null;
}

/** Defence in depth (C2/C18): a card whose RESOLVED state is UNAVAILABLE reads
 *  Unavailable — never a value the bundle may still carry beside that state (a
 *  served bundle can carry `ltp` under an UNAVAILABLE quote status; the server
 *  fails closed on it, and this surface must not be the one that prints it).
 *  A non-UNAVAILABLE state with a null value keeps `—` (a missing value). */
const withheldIfUnavailable = (word: string) => (m: MetricCard): MetricCard =>
  m.state === "UNAVAILABLE" ? { ...m, value: word, unit: null, derivation: undefined } : m;

export function CommodityWorkspaceView(props: CommodityWorkspaceViewProps) {
  const { t } = useLanguage();
  const {
    symbol, instrument, timeframe, onTimeframeChange, mode, onModeChange, phase, bundle, unavailableReason,
    selectedIndex, onSelectBar, onRetry, chart, visible, sma20, bollingerMiddle, rsi14, macdHistogram,
  } = props;
  const [drawer, setDrawer] = useState<DrawerState | null>(null);

  // v8.8 §08 — every [data-evidence] control on the page naming THIS
  // instrument's groups opens one drawer here (one fetch, one drawer per data source).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-evidence]")?.dataset.evidence;
      const { group, records } = recordsForEvidenceKey(bundle, symbol, key);
      if (!group) return; // another symbol's key, or a foreign convention: never this drawer
      setDrawer({ group, records });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [bundle, symbol]);

  // The unavailable (503) reason carrier carries every section as an explicit
  // UNAVAILABLE record; only a READY bundle may lend a number.
  const settled = bundle !== null && bundle.symbol === symbol;
  const ready = phase === "ready" && settled;
  const series = settled ? bundle.price_series : null;
  const quote = settled ? bundle.quote : null;
  const range = settled ? bundle.range_52w : null;
  const lastValid = ready ? bundle.technicals.last_valid_value : null;
  const quoteEv = settled ? bundle.evidence.find((e) => e.metric_id === "quote.ltp") : undefined;
  const un = settled ? bundle.unavailable : null;

  const selected = selectedIndex ?? (visible.length > 0 ? visible.length - 1 : null);
  const bar = selected !== null ? visible[selected] : undefined;
  const lastClose = ready && visible.length > 0 ? visible[visible.length - 1]!.close : null;
  // A DECLARED limitation (FD-37 rule 4) names itself: when the bundle states why the
  // chart window cannot exist (e.g. no 1-day history for a continuous futures contract),
  // that reason is shown — never the generic empty-window line in its place.
  const declaredReason = series?.status === "UNAVAILABLE" && series.unavailable_reason ? series.unavailable_reason : null;
  const unit = instrument.unit;
  const unitLabel = `${instrument.currency ?? "—"} · ${instrument.unit}`;
  const conversion = ready ? series?.unit_conversion ?? null : null;
  const ev = (metric: string): string => evidenceKey("commodities", symbol, metric);
  /** A registry badge, or UNAVAILABLE while nothing verified is loaded. */
  const stateOf = (s: string | undefined): ProvenanceState =>
    ready && (s === "DELAYED" || s === "STALE" || s === "CACHED") ? s : "UNAVAILABLE";
  const unavailableWord = t("commodityWorkspace.unavailableWord");

  // The cards as declared, then the one defence-in-depth pass over all of them.
  const declaredCards: MetricCard[] = ready && quote && range
    ? [
        { key: "referencePrice", label: t("commodityWorkspace.referencePrice"), value: fmt2(quote.ltp), unit, state: stateOf(quote.status), metric: "quote" },
        { key: "previousClose", label: t("commodityWorkspace.previousClose"), value: fmt2(quote.previous_close), unit, state: stateOf(quote.status), metric: "quote" },
        { key: "changeAbs", label: t("commodityWorkspace.changeAbs"), value: fmtSigned(quote.absolute_change, false), unit, state: stateOf(quote.status), derivation: "DERIVED", metric: "quote" },
        { key: "changePct", label: t("commodityWorkspace.changePct"), value: fmtSigned(quote.percentage_change, true), unit: null, state: stateOf(quote.status), derivation: "DERIVED", metric: "quote" },
        { key: "low52w", label: t("commodityWorkspace.low52w"), value: fmt2(range.low_52w), unit, state: stateOf(range.status), derivation: "DERIVED", metric: "range_52w" },
        { key: "high52w", label: t("commodityWorkspace.high52w"), value: fmt2(range.high_52w), unit, state: stateOf(range.status), derivation: "DERIVED", metric: "range_52w" },
        { key: "position52w", label: t("commodityWorkspace.position52w"), value: fmtPct1(range.range_position_pct), unit: null, state: stateOf(range.status), derivation: "DERIVED", metric: "range_52w" },
        { key: "lastClose", label: t("commodityWorkspace.chartClose"), value: fmt2(lastClose), unit, state: stateOf(series?.status), metric: "price_series" },
        { key: "rsi14", label: t("commodityWorkspace.rsi14"), value: fmt2(lastValid?.rsi14 ?? null), unit: null, state: stateOf(bundle.technicals.status), derivation: "DERIVED", metric: "technicals" },
        { key: "sma20", label: t("commodityWorkspace.sma20"), value: fmt2(lastValid?.sma20 ?? null), unit, state: stateOf(bundle.technicals.status), derivation: "DERIVED", metric: "technicals" },
        { key: "macdHist", label: t("commodityWorkspace.macdHist"), value: fmtSigned(lastValid?.macd_histogram ?? null, false), unit, state: stateOf(bundle.technicals.status), derivation: "DERIVED", metric: "technicals" },
        { key: "volumeLatest", label: t("commodityWorkspace.volumeLatest"), value: fmtInt(bundle.volume.latest), unit: null, state: stateOf(bundle.volume.status), metric: "volume" },
        { key: "volumeAvg20", label: t("commodityWorkspace.volumeAvg20"), value: fmtInt(bundle.volume.avg_20d), unit: null, state: bundle.volume.avg_20d === null ? "UNAVAILABLE" : stateOf(bundle.volume.status), derivation: "DERIVED", metric: "volume" },
        { key: "contractLabel", label: t("commodityWorkspace.contractLabel"), value: bundle.contract_label.label ?? unavailableWord, unit: null, state: stateOf(bundle.contract_label.status), metric: "contract_label", withheld: bundle.contract_label.reason },
        // The spot fallback is the DERIVED quote, so its evidence entry point is the QUOTE
        // records (which carry the value and its lineage) — never the null UNAVAILABLE
        // `curve.spot` record, which substantiates nothing. A continuous row has a real
        // `curve.spot` section and keeps that key (the class rule, with its reason).
        { key: "spot", label: t("commodityWorkspace.spot"), value: un?.spot ? unavailableWord : fmt2(quote.ltp), unit: un?.spot ? null : unit, state: un?.spot ? "UNAVAILABLE" : stateOf(quote.status), derivation: un?.spot ? undefined : "DERIVED", metric: un?.spot ? "curve.spot" : "quote", withheld: un?.spot?.reason ?? bundle.quote.derivation },
        { key: "futuresCurve", label: t("commodityWorkspace.futuresCurve"), value: unavailableWord, unit: null, state: "UNAVAILABLE", metric: "curve.futures_curve", withheld: un?.futures_curve.reason },
        { key: "expiry", label: t("commodityWorkspace.expiryLabel"), value: unavailableWord, unit: null, state: "UNAVAILABLE", metric: "curve.expiry", withheld: un?.expiry.reason },
        { key: "roll", label: t("commodityWorkspace.roll"), value: unavailableWord, unit: null, state: "UNAVAILABLE", metric: "curve.roll", withheld: un?.roll.reason },
        { key: "inventory", label: t("commodityWorkspace.inventory"), value: unavailableWord, unit: null, state: "UNAVAILABLE", metric: "curve.inventory", withheld: un?.inventory.reason },
      ]
    : [];
  const metricCards: MetricCard[] = declaredCards.map(withheldIfUnavailable(unavailableWord));

  /** The class rule text a mode shows instead of a chart. */
  const modeNote = (m: CommodityMode): string | null => {
    if (!un) return null;
    if (m === "spot") return un.spot?.reason ?? null;
    if (m === "futures_curve") return un.futures_curve.reason;
    return null;
  };

  const railCard = (title: string, rows: Array<[string, ReactNode]>, hidden = false) => (
    <div className="sdw-card" aria-hidden={hidden || undefined}>
      <h3>{title}</h3>
      <dl>
        {rows.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  const dimension = (dt: string, dd: ReactNode, key: string) => (
    <div key={key}>
      <dt>{dt}</dt>
      <dd>{dd}</dd>
    </div>
  );
  const groupLabel: Record<string, string> = {
    quote: t("commodityWorkspace.referencePrice"),
    price_series: t("commodityWorkspace.chartClose"),
    technicals: t("commodityWorkspace.technicalsWord"),
    range_52w: t("commodityWorkspace.position52w"),
    volume: t("commodityWorkspace.volumeLatest"),
    contract_label: t("commodityWorkspace.contractLabel"),
    "curve.spot": t("commodityWorkspace.spot"),
    "curve.futures_curve": t("commodityWorkspace.futuresCurve"),
    "curve.expiry": t("commodityWorkspace.expiryLabel"),
    "curve.roll": t("commodityWorkspace.roll"),
    "curve.inventory": t("commodityWorkspace.inventory"),
  };
  const statusLine = `${t("commodityWorkspace.unavailableTitle")} ${symbol} (${timeframe}). ${unavailableReason ?? ""}`;
  /** The Spot mode on an MCX-derived row: no spot section exists, so the panel shows the
   *  DERIVED quote — and its evidence entry point is the QUOTE records (the value and its
   *  lineage), the same key as the spot card. */
  const spotDerived = ready && mode === "spot" && un !== null && !un.spot;

  return (
    <section className="sdw cw-workspace" data-phase={phase} data-cw-symbol={symbol} aria-label={t("commodityWorkspace.chartTitle")}>
      <div className="cw-chart-head">
        <div>
          <h3 className="cw-title">{t("commodityWorkspace.chartTitle")}</h3>
          <p className="sdw-note">{t("commodityWorkspace.chartNote")}</p>
        </div>
        {ready && quote && (
          <div className="sdw-quotebox">
            <div className="sdw-price">{fmt2(quote.ltp)} <span className="cw-price-unit">{unit}</span></div>
            <div className={quote.absolute_change !== null && quote.absolute_change < 0 ? "sdw-change sdw-down" : "sdw-change sdw-up"}>
              {fmtSigned(quote.absolute_change, false)} ({fmtSigned(quote.percentage_change, true)})
            </div>
            <div className="sdw-basis">
              <ProvenanceBadge state={stateOf(quote.status)} derivation={quote.value_type === "derived" ? "DERIVED" : undefined} />
              {" · "}{unitLabel} · {t("commodityWorkspace.dailyCloseBasis")}
              {/* Two labelled observations share the page: the headline is the latest delayed
                  tick (stamped in the hero); this readout is a DATED daily close, so it carries
                  its own instant — never a competing "live" price. */}
              {quote.observed_at != null ? ` · ${formatIstDateTime(quote.observed_at)}` : ""}
            </div>
          </div>
        )}
      </div>

      <div className="sdw-controls" role="group" aria-label={t("commodityWorkspace.intervalsLabel")}>
        {COMMODITY_CHART_INTERVALS.map((tf) => (
          <button key={tf} type="button" className="sdw-btn" aria-pressed={tf === timeframe} data-asset-tf={tf} onClick={() => onTimeframeChange(tf)}>
            {tf}
          </button>
        ))}
      </div>
      <div className="sdw-controls" role="group" aria-label={t("commodityWorkspace.modesLabel")}>
        {COMMODITY_MODES.map((m) => (
          <button key={m} type="button" className="sdw-btn" aria-pressed={mode === m} data-chart-mode={MODE_ATTRIBUTE[m]} onClick={() => onModeChange(m)}>
            {t(`commodityWorkspace.modes.${m}`)}
          </button>
        ))}
        <span className="sdw-note">{t("commodityWorkspace.modeNote")}</span>
      </div>

      <div className="sdw-main" aria-busy={phase === "loading"}>
        <div>
          {phase === "loading" && (
            <>
              <div className="sdw-chartbox">
                <p className="sdw-state" role="status">{`${t("commodityWorkspace.loading")} ${symbol} ${timeframe}`}</p>
              </div>
              <div className="sdw-hud sdw-skel-hud" aria-hidden="true"><span /></div>
              <div className="sdw-skel-summary" aria-hidden="true">{t("commodityWorkspace.tableSummary")}</div>
            </>
          )}
          {phase === "unavailable" && (
            <div className="sdw-unavail" role="status" data-cw-unavailable="">
              <p>{statusLine}</p>
              <p>{t("commodityWorkspace.noValues")}</p>
              <button type="button" className="sdw-btn" onClick={onRetry}>{t("commodityWorkspace.retry")}</button>
            </div>
          )}
          {ready && (
            mode === "front_month" && series && series.status !== "UNAVAILABLE" && visible.length > 0 ? (
              <>
                <div className="sdw-chartbox" data-sdw-chart="">{chart}</div>
                <div className="sdw-hud" aria-live="polite">
                  <button type="button" className="sdw-btn sdw-icon" aria-label="Previous bar" disabled={selected === null || selected <= 0} onClick={() => selected !== null && onSelectBar(selected - 1)}>‹</button>
                  <span>
                    {bar && selected !== null
                      ? `Bar ${selected + 1} of ${visible.length} · ${formatIstDateTime(bar.timestamp)} · O ${fmt2(bar.open)} H ${fmt2(bar.high)} L ${fmt2(bar.low)} C ${fmt2(bar.close)} ${unit} · Vol ${fmtInt(bar.volume)} · SMA20 ${fmt2(sma20[selected] ?? null)} · Boll ${fmt2(bollingerMiddle[selected] ?? null)} · RSI ${fmt2(rsi14[selected] ?? null)} · MACD hist ${fmt2(macdHistogram[selected] ?? null)}`
                      : "No visible bars"}
                  </span>
                  <button type="button" className="sdw-btn sdw-icon" aria-label="Next bar" disabled={selected === null || selected >= visible.length - 1} onClick={() => selected !== null && onSelectBar(selected + 1)}>›</button>
                  <button type="button" className="sdw-btn" disabled={visible.length === 0} onClick={() => onSelectBar(visible.length - 1)}>Latest bar</button>
                </div>
                <p className="sdw-note" data-cw-unit-label="">
                  {`${t("commodityWorkspace.pricesIn")} ${unitLabel} · ${t("commodityWorkspace.yahooContinuous")} ${instrument.yahoo_instrument ?? ""}`}
                  {conversion ? ` · ${t("commodityWorkspace.converted")} ×${conversion.factor} (${conversion.from} → ${conversion.to})` : ""}
                </p>
                <details className="sdw-tablebox">
                  <summary>{`${t("commodityWorkspace.tableSummary")} (${visible.length})`}</summary>
                  <div className="sdw-tablewrap">
                    <table>
                      <caption>{`${symbol} ${timeframe} · ${unit} · IST`}</caption>
                      <thead>
                        <tr><th scope="col">Date (IST)</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Volume</th></tr>
                      </thead>
                      <tbody>
                        {visible.map((b, i) => (
                          <tr key={`${b.timestamp}-${i}`} aria-current={i === selected ? "true" : undefined}>
                            <td>{formatIstDateTime(b.timestamp)}</td>
                            <td>{fmt2(b.open)}</td><td>{fmt2(b.high)}</td><td>{fmt2(b.low)}</td><td>{fmt2(b.close)}</td><td>{fmtInt(b.volume)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            ) : (
              <div className="sdw-unavail" role="status" data-cw-mode-unavailable={MODE_ATTRIBUTE[mode]}>
                <p>
                  {spotDerived && quote
                    ? `${t("commodityWorkspace.spotDerived")} ${fmt2(quote.ltp)} ${quote.unit} · ${quote.derivation ?? ""}`
                    : modeNote(mode)
                      ?? (mode === "front_month" ? declaredReason ?? (visible.length === 0 ? t("commodityWorkspace.noVisibleBars") : null) : null)
                      ?? bundle.price_series.limitations.join(" ")}
                </p>
                {spotDerived && (
                  <button type="button" className="sdw-btn" data-evidence={ev("quote")}>
                    {t("commodityWorkspace.inspect")}
                  </button>
                )}
                {mode === "front_month" && <p>{t("commodityWorkspace.modeFrontMonthNote")}</p>}
              </div>
            )
          )}
        </div>

        <aside className="sdw-rail" aria-label={t("commodityWorkspace.railTitle")} data-cw-rail="">
          {railCard(t("commodityWorkspace.dataState"), [
            [t("commodityWorkspace.quoteState"), <ProvenanceBadge key="b" state={stateOf(quote?.status)} derivation={quote?.value_type === "derived" ? "DERIVED" : undefined} />],
            [t("commodityWorkspace.valueType"), ready && quote ? quote.value_type : unavailableWord],
            [t("commodityWorkspace.basis"), ready ? t("commodityWorkspace.dailyCloseBasis") : unavailableWord],
          ], phase === "loading")}
          {railCard(t("commodityWorkspace.observationAge"), [
            [t("commodityWorkspace.observed"), ready && quote?.observed_at != null ? formatIstDateTime(quote.observed_at) : "—"],
            [t("commodityWorkspace.ageAtFetch"), ready ? fmtAge(quote?.observed_at ?? null, bundle.generated_at) : "—"],
          ], phase === "loading")}
          {railCard(t("commodityWorkspace.provider"), [
            [t("commodityWorkspace.source"), t("commodityWorkspace.yahooChartApi")],
            [t("commodityWorkspace.contract"), instrument.yahoo_instrument ?? t("commodityWorkspace.noYahooContract")],
            [t("commodityWorkspace.contractLabel"), ready ? bundle.contract_label.label ?? unavailableWord : "—"],
          ], phase === "loading")}
          {railCard(t("commodityWorkspace.expiry"), [
            [t("commodityWorkspace.expiresAt"), ready && quote?.observed_at != null && quoteEv?.expiry != null ? formatIstDateTime(quote.observed_at + quoteEv.expiry) : "—"],
            [t("commodityWorkspace.unitLabel"), unitLabel],
            [t("commodityWorkspace.conversionLabel"), conversion ? `${conversion.from} → ${conversion.to} ×${conversion.factor}` : ready ? t("commodityWorkspace.none") : "—"],
          ], phase === "loading")}
        </aside>
      </div>

      <section id="cw-sec-metrics" className="sd-section cw-metrics" aria-labelledby="cw-h-metrics" data-phase={phase}>
        <div className="sd-sec-head">
          <div><span className="lbl">2 · {t("commodityWorkspace.nav.metrics")}</span><h2 id="cw-h-metrics">{t("commodityWorkspace.metricsTitle")}</h2></div>
        </div>
        <p className="sdw-note">{t("commodityWorkspace.metricsNote")}</p>
        {ready && metricCards.length > 0 ? (
          <div className="cw-metric-grid">
            {metricCards.map((m) => (
              <div className="sdw-card cw-metric" key={m.key} data-cw-metric={m.key}>
                <h4>{m.label}</h4>
                <ProvenancedValue state={m.state} derivation={m.derivation}>
                  <span className="cw-metric-value">{m.value}{m.unit ? ` ${m.unit}` : ""}</span>
                </ProvenancedValue>
                {m.withheld ? <p className="sdw-note">{m.withheld}</p> : null}
                <button type="button" className="sdw-btn" data-evidence={ev(m.metric)}>
                  {t("commodityWorkspace.inspect")}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="sdw-note" role="status">
            {phase === "unavailable" ? statusLine : `${t("commodityWorkspace.loading")} ${symbol} ${timeframe}`}
          </p>
        )}
      </section>

      <EvidenceDrawer
        open={drawer !== null}
        title={`${t("commodityWorkspace.drawerTitle")}${drawer ? ` · ${groupLabel[drawer.group] ?? drawer.group}` : ""}`}
        onClose={() => setDrawer(null)}
      >
        {drawer && drawer.records.length === 0 && <p className="sdw-note">{t("commodityWorkspace.noRecords")}</p>}
        {drawer?.records.map((r) => (
          <div key={r.metric_id} className="sdw-evrow" data-cw-evidence-record={r.metric_id} data-cw-evidence-symbol={r.symbol}>
            <h4>{r.metric_id} — <ProvenanceBadge state={r.status} derivation={r.derivation.kind} /></h4>
            <dl>
              {dimension(t("commodityWorkspace.dimValue"), <>{typeof r.value === "number" ? fmt2(r.value) : (r.value ?? "—")}{r.unit ? ` ${r.unit}` : ""}</>, "value")}
              {dimension(t("commodityWorkspace.dimProvenance"), `${r.source} (${r.provenance})`, "provenance")}
              {dimension(t("commodityWorkspace.dimFreshness"), r.freshness, "freshness")}
              {dimension(t("commodityWorkspace.dimValueType"), `${r.valueType}${r.derivation.kind === "DERIVED" ? " · DERIVED" : ""}`, "valueType")}
              {dimension(t("commodityWorkspace.dimCadence"), r.cadence === "ok" ? t("commodityWorkspace.notApplicable") : r.cadence, "cadence")}
              {dimension(t("commodityWorkspace.dimDerivation"), r.derivation.lineage ?? t("commodityWorkspace.directObservation"), "derivation")}
              {dimension(t("commodityWorkspace.dimObservationAge"), r.observationAge ? `${formatIstDateTime(Date.parse(r.observationAge))} · ${t("commodityWorkspace.ageAtFetch")} ${fmtAge(Date.parse(r.observationAge), bundle?.generated_at ?? null)}` : t("commodityWorkspace.noObservationTime"), "observationAge")}
              {dimension(t("commodityWorkspace.dimExpiry"), r.expiry != null && r.observationAge ? formatIstDateTime(Date.parse(r.observationAge) + r.expiry) : "—", "expiry")}
            </dl>
            {r.limitations.length > 0 && (
              <ul className="sdw-note">
                {r.limitations.map((l) => (<li key={l}>{l}</li>))}
              </ul>
            )}
          </div>
        ))}
      </EvidenceDrawer>
    </section>
  );
}

export { COMMODITY_CHART_INTERVALS };
