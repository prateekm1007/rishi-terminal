"use client";

// components/commodities/dossier/CommodityDossier.tsx — Commodities unified
// v4, extended in v8 sprint 3 (token: commodities-unified-v8-dossier).
// The dynamic Full Dossier: ONE shell (the Gold v5 layout) for every
// instrument, hydrated from the canonical row + the detail bundles. The hero
// prints the SAME price / % / stamp / status as the screener, the ribbon and
// the drawer (one store); charts draw only served bars; the macro block is
// swapped by group + scope (ContextModules); the Balance-of-Forces map and
// the 9-field Evidence Drawer are populated from verified fields only.
//
// v8 sprint 3 adds, in the blueprint's module order: the 1D horizon (its
// bundle is requested only when the horizon is selected, through the shared
// cache — never on mount); the Spot · Front Month · Futures Curve switch; the
// technicals matrix; the asset-driver storyboard; the India transmission lab;
// the 60-Sec Brief dialog; and the personal falsification notes.
import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLanguage } from "@/lib/language";
import {
  EM_DASH,
  INTRADAY_REPLAY_DISABLED_REASON,
  formatAxisPrice,
  formatPct,
  formatPrice,
  istClock,
  pctClass,
  statusLabel,
  type Horizon,
} from "@/lib/commodities/universeCore";
import { deriveForces, forceShares } from "@/lib/commodities/forces";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import type { CommodityTimeframe } from "@/lib/commodityDetail/constants";
import type { ContractMode } from "@/lib/commodities/dossierModules";
import { useCommodityUniverse } from "../UniverseProvider";
import { useDetailBundle } from "./useDetailBundles";
import { EvidenceDrawer, quoteEvidence, type EvidenceRecord } from "./EvidenceDrawer";
import { ContextModules } from "./ContextModules";
import { ComparativeChart, HorizonBars, MiniCard, PriceChart, TufteBullets, type ChartSeries, type OhlcBar } from "./charts";
import { ContractFrontNote, ContractStructureSwitch, ContractUnavailable } from "./ContractStructureSwitch";
import { TechnicalsMatrix } from "./TechnicalsMatrix";
import { AssetDriverStoryboard } from "./AssetDriverStoryboard";
import { IndiaTransmissionLab } from "./IndiaTransmissionLab";
import { SixtySecBriefModal } from "./SixtySecBriefModal";
import { FalsificationChecklist } from "./FalsificationChecklist";
import "../commoditiesV8Dossier.css";

const GRID_TFS: readonly CommodityTimeframe[] = ["1M", "1Y", "2Y", "MAX"];
/** The class contract's horizons (COMMODITY_TIMEFRAMES), 1D included. */
const CHART_TFS: readonly CommodityTimeframe[] = ["1D", "1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"];

/** The bundle's visible closes + SMA20 series in chart form. */
function toChartSeries(bundle: CommodityDetailBundle | null | undefined): ChartSeries | null {
  const s = bundle?.price_series;
  if (!s || s.status === "UNAVAILABLE" || s.close.length === 0) return null;
  return { timestamps: s.timestamps, close: s.close, volume: s.volume, sma20: bundle?.technicals?.sma20 ?? [], warmUp: s.warm_up };
}

function bundleRecord(bundle: CommodityDetailBundle | null | undefined, metricId: string): EvidenceRecord | null {
  const ev = bundle?.evidence?.find((e) => e.metric_id === metricId);
  if (!ev) return null;
  const d = ev.derivation as { kind?: string; lineage?: string | null } | null;
  return {
    metric_id: ev.metric_id,
    value: ev.value,
    unit: ev.unit,
    source: ev.source,
    provenance: String(ev.provenance ?? ""),
    freshness: String(ev.freshness ?? ""),
    valueType: String(ev.valueType ?? ""),
    cadence: String(ev.cadence ?? ""),
    derivation: { kind: String(d?.kind ?? ""), lineage: d?.lineage ?? null },
    observationAge: String(ev.observationAge ?? ""),
    expiry: typeof ev.expiry === "number" ? ev.expiry : null,
    limitations: Array.isArray(ev.limitations) ? ev.limitations.map(String) : [],
    status: String(ev.status ?? ""),
  };
}

function bundleValue(bundle: CommodityDetailBundle | null | undefined, metricId: string): number | null {
  const v = bundle?.evidence?.find((e) => e.metric_id === metricId)?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** The newest `count` bars of the served series as Tufte bullets. `kind` names
 *  the bar in the label ("bar", or "intraday bar" for a 1D series); every bar
 *  is stamped in IST through istClock. */
function lastBars(bundle: CommodityDetailBundle | null | undefined, tf: string, count: number, kind: string): OhlcBar[] {
  const s = bundle?.price_series;
  if (!s || s.status === "UNAVAILABLE" || s.close.length === 0) return [];
  const out: OhlcBar[] = [];
  for (let i = s.close.length - 1; i >= Math.max(0, s.close.length - count); i--) {
    const ts = s.timestamps[i];
    out.push({ label: `${tf} ${kind} ${i + 1} of ${s.close.length}`, dateLabel: ts !== undefined ? istClock(ts) : EM_DASH, open: s.open[i], high: s.high[i], low: s.low[i], close: s.close[i] });
  }
  return out;
}

export function CommodityDossier({ symbol }: { symbol: string }) {
  const { t } = useLanguage();
  const { rows, byId } = useCommodityUniverse();
  const row = byId.get(symbol) ?? null;
  const [mode, setMode] = useState<ContractMode>("front");
  // The page's ?tf= (the v8.8.4 workspace's interval) is the dossier's
  // default horizon, so both modules ask for the SAME bundle URL and the
  // client boundary shares one request (request economy pinned by the
  // v88 workspace smoke). 1D is a class-contract horizon: it is requested
  // only when it is the selected horizon, never on mount.
  const urlTf = useSearchParams().get("tf");
  const [tf, setTf] = useState<CommodityTimeframe>(() =>
    urlTf && (CHART_TFS as readonly string[]).includes(urlTf.toUpperCase()) ? (urlTf.toUpperCase() as CommodityTimeframe) : "1M",
  );
  const [grid, setGrid] = useState(false);
  const [layers, setLayers] = useState({ sma: true, rsi: true, volume: true });
  const [evidence, setEvidence] = useState<EvidenceRecord | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const briefOpenerRef = useRef<HTMLButtonElement>(null);

  const bundle = useDetailBundle(row && row.has_full_pro_charts ? row.id : null, tf);
  const gridBundles = [
    useDetailBundle(row && grid && row.has_full_pro_charts ? row.id : null, GRID_TFS[0]),
    useDetailBundle(row && grid && row.has_full_pro_charts ? row.id : null, GRID_TFS[1]),
    useDetailBundle(row && grid && row.has_full_pro_charts ? row.id : null, GRID_TFS[2]),
    useDetailBundle(row && grid && row.has_full_pro_charts ? row.id : null, GRID_TFS[3]),
  ];

  const forces = useMemo(() => (row ? deriveForces(row, byId) : null), [row, byId]);
  const shares = forces ? forceShares(forces) : null;
  // The USD/INR the India labs open with: the first implied rate any served
  // MCX parity leg carries (labelled implied — never an observed FX quote).
  const fxHint = useMemo(() => rows.find((r) => r.parity?.usd_inr_implied != null && r.parity.usd_inr_implied > 0)?.parity?.usd_inr_implied ?? null, [rows]);

  if (!row) {
    return (
      <section className="cu-dossier" data-dossier-symbol={symbol}>
        <div className="unavail-box">This instrument is not in the commodity registry.</div>
      </section>
    );
  }

  const quoted = row.status !== "UNAVAILABLE";
  const series = mode === "front" ? toChartSeries(bundle) : null;
  const tech = row.technicals;
  const avgVol = bundleValue(bundle, "volume.avg_20d");
  // v8: a served intraday series (the 1D horizon once a transport carries it)
  // is labelled as such and stamped in IST. A bundle whose series is
  // UNAVAILABLE — the transport's declared state for 1D today — renders the
  // honest box with the API's own reason, never an empty or synthetic chart.
  const intraday = bundle != null && bundle.price_series?.status !== "UNAVAILABLE" && bundle.price_series?.cadence === "intraday";
  const seriesUnavailable = bundle != null && bundle.price_series?.status === "UNAVAILABLE";
  const seriesReason = seriesUnavailable ? bundle.price_series?.unavailable_reason ?? "" : "";
  // Tufte bullets: the latest TWO bars of the selected horizon (no extra
  // bundle request — the page asks for one URL per horizon).
  const bullets = lastBars(bundle, tf, 2, intraday ? t("commoditiesV8Dossier.intraday.bullet") : "bar");
  const closeBrief = () => {
    setBriefOpen(false);
    briefOpenerRef.current?.focus();
  };

  // ── Comparative rows (labelled, from the same snapshot) ──
  const related = rows.filter((r) => r.scope === row.scope && r.group === row.group && r.id !== row.id && r.change_pct_1d !== null);
  const comparative = related.slice(0, 4).map((r) => ({ label: `${r.name} (${r.instrument_id})`, value: r.change_pct_1d!, display: `${formatPct(r.change_pct_1d)} · ${formatPrice(r)}` }));

  const inspect = (rec: EvidenceRecord | null) => setEvidence(rec);

  const metricRow = (metricId: string, label: string, render: ReactNode, rec: EvidenceRecord | null) => (
    <tr>
      <td>{label}</td>
      <td className="num">{render}</td>
      <td><span className={`tag ${rec ? (rec.status === "UNAVAILABLE" ? "tag-unavail" : "tag-quoted") : "tag-unavail"}`}>{rec ? rec.freshness : "—"}</span></td>
      <td>
        <button type="button" className="cu-btn btn-xs" data-ev9={metricId} onClick={() => inspect(rec)} disabled={!rec}>
          {t("commoditiesUnified.dossier.inspect")}
        </button>
      </td>
    </tr>
  );

  const missingBars = tf === "5Y" ? row.missing_bar_warning["5Y"] : tf === "MAX" ? row.missing_bar_warning["MAX"] : undefined;
  const unavailableReason = row.parity
    ? t("commoditiesUnified.dossier.noMcxHistory")
    : row.unavailable_reason ?? bundle?.price_series?.unavailable_reason ?? t("commoditiesUnified.dossier.noBars");

  return (
    <section className="cu-dossier" data-dossier-symbol={row.id} data-instrument-id={row.instrument_id}>
      <div className="dz-crumb">
        <Link href="/">Rishi Terminal</Link> / <Link href="/commodities">Commodities</Link> / <Link href="/commodities/screener">Screener</Link> / <span>{row.group}</span> / <span>{row.instrument_id}</span>
        <span className={`tag ${quoted ? (row.status === "DERIVED" ? "tag-derived" : "tag-quoted") : "tag-unavail"}`}>{statusLabel(row.status, row.source)}</span>
        {row.as_of_label ? <span>{row.as_of_label}</span> : null}
      </div>

      <header className="dz-hero">
        <div>
          <div className="dz-kicker">{row.instrument_id} · {row.venue} · {row.unit}</div>
          <h2 className="dz-title">{row.emoji} {row.name}</h2>
          <p className="dz-sub">
            {quoted
              ? `${row.name} ${row.scope === "mcx" ? "is served as a landed INR parity at" : "last traded at"} ${formatPrice(row)} (${formatPct(row.change_pct_1d)} on the day)${row.range_position_pct !== null ? `, at ${row.range_position_pct}% of its 52-week band` : ""}.`
              : `${row.name} has no observation on the configured transport at this snapshot — every metric below is UNAVAILABLE and nothing is estimated.`}
          </p>
          <div className="dz-tags">
            {row.has_full_pro_charts ? <span className="tag tag-full">{t("commoditiesUnified.dossier.proChartsTag")}</span> : null}
            {row.scope === "mcx" ? <span className="tag tag-derived">{t("commoditiesUnified.dossier.mcxTag")}</span> : null}
            <span className="tag">{row.group}</span>
            <span className="tag">{row.scope === "global" ? "Global · USD" : "MCX India · INR"}</span>
          </div>
          <button ref={briefOpenerRef} type="button" className="cu-btn btn-xs" style={{ marginTop: 8 }} data-v8-brief-open onClick={() => setBriefOpen(true)}>
            {t("commoditiesV8Dossier.brief.open")}
          </button>
        </div>
        <div className="dz-price-card">
          <div className="dz-price">{formatPrice(row)}</div>
          <div className={`dz-chg ${pctClass(row.change_pct_1d)}`}>{formatPct(row.change_pct_1d)}</div>
          <div className="dz-asof">{row.as_of_label ?? EM_DASH}{row.as_of_ist ? ` · ${row.as_of_ist}` : ""}</div>
          <div className="dz-asof">{row.source === "mcx-derived" ? t("commoditiesUnified.drawer.parityNote") : row.source ? `${row.source === "yahoo" ? "Yahoo Finance" : row.source} · ${t("commoditiesUnified.dossier.quotePath")}` : EM_DASH}</div>
          <button type="button" className="cu-btn btn-xs" style={{ marginTop: 8 }} data-ev9="quote.path" onClick={() => inspect(quoteEvidence(row))}>
            {t("commoditiesUnified.dossier.inspect")}
          </button>
        </div>
      </header>

      <div className="dz-grid">
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.dossier.kpiRange")}</div>
          <div className="kpi-val">{row.range_position_pct !== null ? `${row.range_position_pct}%` : EM_DASH}</div>
          <div className="kpi-note">{row.range_52w_low !== null && row.range_52w_high !== null ? `${formatAxisPrice(row, row.range_52w_low)} – ${formatAxisPrice(row, row.range_52w_high)}` : t("commoditiesUnified.dossier.unavailable")}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.dossier.kpiDay")}</div>
          <div className="kpi-val" style={{ fontSize: 16 }}>{row.day_low !== null && row.day_high !== null ? `${formatAxisPrice(row, row.day_low)} – ${formatAxisPrice(row, row.day_high)}` : EM_DASH}</div>
          <div className="kpi-note">{t("commoditiesUnified.dossier.kpiDayNote")}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.dossier.kpiSma")}</div>
          <div className="kpi-val" style={{ fontSize: 16 }}>{tech.sma20 !== null ? formatAxisPrice(row, tech.sma20) : EM_DASH}</div>
          <div className="kpi-note">{tech.sma20 !== null && row.price !== null ? `${formatPct(Number((((row.price - tech.sma20) / tech.sma20) * 100).toFixed(2)))} ${t("commoditiesUnified.dossier.vsPrice")}` : t("commoditiesUnified.dossier.unavailable")}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.dossier.kpiAnchor")}</div>
          <div className="kpi-val" style={{ fontSize: 15 }}>{row.spread_anchor.display}</div>
          <div className="kpi-note">{row.spread_anchor.label}</div>
        </div>
      </div>

      <div className="chart-shell">
        <div className="cs-head">
          <div>
            <div className="cs-kicker">{t("commoditiesUnified.dossier.chartKicker")}</div>
            <h2>{row.instrument_id} — {t(`commoditiesV8Dossier.contract.${mode}`)}</h2>
            {intraday ? <span className="tag" data-v8-bar-kind="intraday">{t("commoditiesV8Dossier.intraday.tag")}</span> : null}
          </div>
          <ContractStructureSwitch mode={mode} onChange={setMode} />
        </div>
        <div className="seg-toggle" role="group" aria-label={t("commoditiesUnified.dossier.horizons")} data-v8-horizons="true">
          {CHART_TFS.map((h) => (
            <button key={h} type="button" className={tf === h ? "active" : ""} aria-pressed={tf === h} data-tf={h} onClick={() => setTf(h)}>{h}</button>
          ))}
        </div>
        <div className="layer-row">
          <span className="cs-kicker">{t("commoditiesUnified.dossier.layers")}</span>
          <label><input type="checkbox" checked={layers.sma} onChange={(e) => setLayers({ ...layers, sma: e.target.checked })} data-layer="sma" /> {t("commoditiesUnified.dossier.layerSma")}</label>
          <label><input type="checkbox" checked={layers.rsi} onChange={(e) => setLayers({ ...layers, rsi: e.target.checked })} data-layer="rsi" /> {t("commoditiesUnified.dossier.layerRsi")}</label>
          <label><input type="checkbox" checked={layers.volume} onChange={(e) => setLayers({ ...layers, volume: e.target.checked })} data-layer="volume" /> {t("commoditiesUnified.dossier.layerVolume")}</label>
          <span className="seg-toggle" role="group" aria-label={t("commoditiesUnified.dossier.layout")}>
            <button type="button" className={!grid ? "active" : ""} aria-pressed={!grid} data-layout="single" onClick={() => setGrid(false)}>{t("commoditiesUnified.dossier.layoutSingle")}</button>
            <button type="button" className={grid ? "active" : ""} aria-pressed={grid} data-layout="grid" onClick={() => setGrid(true)}>{t("commoditiesUnified.dossier.layoutGrid")}</button>
          </span>
        </div>

        {mode !== "front" ? (
          <ContractUnavailable row={row} mode={mode} />
        ) : !row.has_full_pro_charts ? (
          <div className="unavail-box">{unavailableReason}</div>
        ) : bundle === undefined ? (
          <div className="unavail-box">{t("commoditiesUnified.dossier.loading")}</div>
        ) : seriesUnavailable ? (
          // v8 suppression rule: an UNAVAILABLE series (the declared state of
          // 1D on today's transport) shows the API's reason — no chart, no
          // indicator cards borrowed from another horizon.
          <div className="unavail-box" data-v8-series-unavailable={tf}>
            {t("commoditiesV8Dossier.seriesUnavailable")} {seriesReason}
          </div>
        ) : (
          <>
            {grid ? (
              <div className="grid-2x2" data-grid="2x2">
                {GRID_TFS.map((g, i) => (
                  <MiniCard key={g} row={row} tf={g} series={toChartSeries(gridBundles[i])} ret={row.returns[g as Horizon]} label={gridBundles[i]?.price_series?.close.length ? `${gridBundles[i]!.price_series.close.length} bars` : ""} />
                ))}
              </div>
            ) : (
              <PriceChart row={row} series={series} layers={{ sma: layers.sma, volume: layers.volume }} avgVolume={avgVol} ariaLabel={`${row.name} ${tf} closes`} />
            )}
            {tf === "5Y" || tf === "MAX" ? (
              missingBars ? <span className="prov-note">{t("commoditiesUnified.dossier.missingBars").replace("{n}", String(missingBars)).replace("{tf}", tf)}</span> : null
            ) : null}
            <div className="ind-stack">
              {layers.rsi ? (
                <div className="ind-card" data-ind="rsi">
                  <div className="ind-k">{t("commoditiesUnified.dossier.rsi14")} · {tf}</div>
                  <div className="ind-v">{tech.rsi14 !== null ? tech.rsi14.toFixed(2) : EM_DASH}</div>
                  <svg viewBox="0 0 180 16" width="180" height="16" role="img" aria-label="RSI gauge">
                    <rect x="54" y="6" width="72" height="4" fill="var(--cu-muted-bg)" />
                    {tech.rsi14 !== null ? <circle className="dot" cx={Math.min(180, Math.max(0, tech.rsi14 * 1.8))} cy="8" r="4" /> : null}
                  </svg>
                  <div className="ind-sub">{t("commoditiesUnified.dossier.rsiNote")}</div>
                </div>
              ) : null}
              {layers.sma ? (
                <div className="ind-card" data-ind="sma">
                  <div className="ind-k">{t("commoditiesUnified.dossier.vsSma")} · {tf}</div>
                  <div className={`ind-v ${pctClass(tech.sma20 !== null && row.price !== null ? row.price - tech.sma20 : null)}`}>
                    {tech.sma20 !== null && row.price !== null ? `${row.price - tech.sma20 >= 0 ? "+" : "\u2212"}${Math.abs(row.price - tech.sma20).toFixed(2)}` : EM_DASH}
                  </div>
                  <div className="ind-sub">{t("commoditiesUnified.dossier.closeVsSma")} {row.price !== null ? formatPrice(row) : EM_DASH} vs {tech.sma20 !== null ? formatAxisPrice(row, tech.sma20) : EM_DASH}</div>
                </div>
              ) : null}
              {layers.volume ? (
                <div className="ind-card" data-ind="volume">
                  <div className="ind-k">{t("commoditiesUnified.dossier.volume")} · {tf}</div>
                  <div className="ind-v">{tech.volume !== null ? tech.volume.toLocaleString("en-US") : EM_DASH}</div>
                  <div className="ind-sub">{t("commoditiesUnified.dossier.avgVol20")} {avgVol ?? EM_DASH}{avgVol !== null && tech.volume !== null ? ` · ${t("commoditiesUnified.dossier.ratio")} ${(tech.volume / avgVol).toFixed(2)}×` : ""}</div>
                </div>
              ) : null}
              <div className="ind-card" data-ind="macd">
                <div className="ind-k">{t("commoditiesUnified.dossier.macdHist")} · {tf}</div>
                <div className={`ind-v ${pctClass(tech.macd_hist)}`}>{tech.macd_hist !== null ? `${tech.macd_hist > 0 ? "+" : "\u2212"}${Math.abs(tech.macd_hist).toFixed(2)}` : EM_DASH}</div>
                <div className="ind-sub">{t("commoditiesUnified.dossier.macdNote")}</div>
              </div>
            </div>
            <div className="chart-note">{INTRADAY_REPLAY_DISABLED_REASON}</div>
            <ContractFrontNote />
          </>
        )}
      </div>

      <TechnicalsMatrix row={row} bundle={bundle} tf={tf} onInspect={(metricId) => inspect(bundleRecord(bundle, metricId))} />

      {row.has_full_pro_charts ? (
        <div className="dual-chart-grid">
          <div className="chart-shell" style={{ marginBottom: 0 }}>
            <div className="cs-kicker">{t("commoditiesUnified.dossier.horizonKicker")}</div>
            <HorizonBars row={row} />
          </div>
          <div className="chart-shell" style={{ marginBottom: 0 }}>
            <div className="cs-kicker">{t("commoditiesUnified.dossier.comparativeKicker")} · {row.group}</div>
            <ComparativeChart rows={comparative} title={`${row.group} · 1D move`} unit="% change on the day (same snapshot)" />
          </div>
        </div>
      ) : null}

      <div className="act-gutter"><strong>{t("commoditiesUnified.dossier.act2")}</strong> · {t("commoditiesUnified.dossier.act2Title")}</div>
      <div className="chart-shell">
        <h3>{t("commoditiesUnified.dossier.ohlcTitle")}</h3>
        {bullets.length > 0 ? <TufteBullets row={row} bars={bullets} /> : <div className="unavail-box">{t("commoditiesUnified.dossier.ohlcUnavailable")}{seriesUnavailable ? ` ${seriesReason}` : ""}</div>}
      </div>

      <ContextModules row={row} rows={rows} />
      <IndiaTransmissionLab row={row} fxHint={fxHint} />
      <AssetDriverStoryboard row={row} />

      <div className="chart-shell">
        <div className="cs-kicker">{t("commoditiesUnified.dossier.forcesKicker")}</div>
        <h2>{t("commoditiesUnified.dossier.forcesTitle")}</h2>
        {forces && shares ? (
          <div className="force-grid" data-forces="true">
            <div className="force-col">
              <h4 className="up">{t("commoditiesUnified.dossier.tailwinds")} ({forces.bullish.length})</h4>
              <div className="force-bar" style={{ width: `${shares.bullish}%`, background: "var(--cu-up)" }} />
              {forces.bullish.length ? <ul>{forces.bullish.map((f, i) => <li key={i}>{f.text} <span className="mono mute" style={{ fontSize: 10.5 }}>· {f.field}</span></li>)}</ul> : <p className="dr-note">{t("commoditiesUnified.dossier.noForces")}</p>}
            </div>
            <div className="force-col">
              <h4 className="down">{t("commoditiesUnified.dossier.headwinds")} ({forces.bearish.length})</h4>
              <div className="force-bar" style={{ width: `${shares.bearish}%`, background: "var(--cu-down)" }} />
              {forces.bearish.length ? <ul>{forces.bearish.map((f, i) => <li key={i}>{f.text} <span className="mono mute" style={{ fontSize: 10.5 }}>· {f.field}</span></li>)}</ul> : <p className="dr-note">{t("commoditiesUnified.dossier.noForces")}</p>}
            </div>
            <div className="force-col">
              <h4 style={{ color: "var(--cu-warn)" }}>{t("commoditiesUnified.dossier.indiaColumn")} ({forces.india.length})</h4>
              <div className="force-bar" style={{ width: `${shares.india}%`, background: "var(--cu-warn)" }} />
              {forces.india.length ? <ul>{forces.india.map((f, i) => <li key={i}>{f.text} <span className="mono mute" style={{ fontSize: 10.5 }}>· {f.field}</span></li>)}</ul> : <p className="dr-note">{t("commoditiesUnified.dossier.noForces")}</p>}
            </div>
          </div>
        ) : null}
      </div>

      <div className="chart-shell">
        <div className="cs-kicker">{t("commoditiesUnified.dossier.evidenceKicker")}</div>
        <h3>{t("commoditiesUnified.dossier.evidenceTitle")}</h3>
        <table className="data-table" data-evidence-table="true">
          <thead>
            <tr><th>{t("commoditiesUnified.dossier.metric")}</th><th>{t("commoditiesUnified.dossier.value")}</th><th>{t("commoditiesUnified.col.status")}</th><th>{t("commoditiesUnified.dossier.evidence")}</th></tr>
          </thead>
          <tbody>
            {metricRow("quote.path", t("commoditiesUnified.dossier.quoteRow"), `${formatPrice(row)} · ${formatPct(row.change_pct_1d)}`, quoteEvidence(row))}
            {metricRow("technicals.sma20", "SMA(20)", tech.sma20 !== null ? formatAxisPrice(row, tech.sma20) : EM_DASH, bundleRecord(bundle, "technicals.sma20"))}
            {metricRow("technicals.rsi14", "RSI(14)", tech.rsi14 !== null ? tech.rsi14.toFixed(2) : EM_DASH, bundleRecord(bundle, "technicals.rsi14"))}
            {metricRow("technicals.macd_histogram", "MACD histogram", tech.macd_hist !== null ? tech.macd_hist.toFixed(2) : EM_DASH, bundleRecord(bundle, "technicals.macd_histogram"))}
            {metricRow("volume.latest", t("commoditiesUnified.dossier.latestVolume"), tech.volume !== null ? tech.volume.toLocaleString("en-US") : EM_DASH, bundleRecord(bundle, "volume.latest"))}
            {metricRow("range.position_pct", t("commoditiesUnified.dossier.rangePosition"), row.range_position_pct !== null ? `${row.range_position_pct}%` : EM_DASH, bundleRecord(bundle, "range.position_pct"))}
          </tbody>
        </table>
        <div className="chart-note">{t("commoditiesUnified.dossier.evidenceNote")}</div>
      </div>

      <FalsificationChecklist instrumentId={row.instrument_id} />
      {briefOpen ? <SixtySecBriefModal row={row} bundle={bundle} onClose={closeBrief} /> : null}
      <EvidenceDrawer record={evidence} instrumentId={row.instrument_id} onClose={() => setEvidence(null)} />
    </section>
  );
}
