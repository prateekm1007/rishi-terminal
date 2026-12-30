"use client";

// components/stock/detail/StockWorkspace.tsx — the v8.8 chart-first stock
// detail workspace (Master Implementation Specification §05–§10).
//
// Information hierarchy, in order:
//   A · identity & quote facts (prev close, day range, 52-week range
//       position, latest bar volume — all from the provider's own snapshot)
//   B · chart workspace (nine timeframes, candles only when the bars are
//       genuine OHLC, overlays, volume, bar HUD, accessible data table)
//   C · compact right rail (technical pulse, valuation snapshot, 52-week
//       position, screening verdict)
//   D · anchor navigation for the single-scroll research sections rendered
//       by the parent (no look-alike tabs).
//
// Every technical value on screen derives from the active series; every
// missing value renders as "—" with its reason, never as 0 or a guess.
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";
import { Drawer } from "@/components/v81/Drawer";
import type { Stock } from "@/lib/types";
import type { OhlcPoint } from "@/lib/history/yahooSeries";
import { rangePositionPct } from "@/lib/history/yahooSeries";
import { groupFixed } from "@/lib/priceChartContract";
import { STOCK_TIMEFRAMES, useStockSeries } from "./useStockSeries";
import type { Timeframe } from "@/hooks/usePriceHistory";

const LwcWorkspaceChart = dynamic(() => import("./LwcWorkspaceChart").then((m) => m.LwcWorkspaceChart), { ssr: false });

/* ───────────────────────── public contract ───────────────────────── */

export const STOCK_DETAIL_SECTIONS = [
  { id: "sd-sec-fundamentals", n: 1, title: "Fundamentals" },
  { id: "sd-sec-financials", n: 2, title: "Financials" },
  { id: "sd-sec-shareholding", n: 3, title: "Shareholding" },
  { id: "sd-sec-peers", n: 4, title: "Peers" },
  { id: "sd-sec-wisdom", n: 5, title: "Rishi Wisdom" },
  { id: "sd-sec-evidence", n: 6, title: "Evidence & Filings" },
  { id: "sd-sec-chat", n: 7, title: "Research Chat" },
  { id: "sd-sec-story", n: 8, title: "Story" },
] as const;

export interface WorkspaceQuote {
  price: number | null;
  changeAbs: number | null;
  changePct: number | null;
  source: string | null;
  status: string | null;
  observedAt: string | null;
}

export interface WorkspaceValuation {
  pe: number | null;
  pb: number | null;
  roe: number | null;
  de: number | null;
}

export interface WorkspaceVerdict {
  allowed: boolean;
  /** Consensus 0–100 or null. */
  consensus: number | null;
  /** Mean of the displayed per-Rishi scores, or null. */
  personaMean: number | null;
  personaCount: number;
  hasLedgerVerdict: boolean;
}

export interface StockChartAreaProps {
  stock: Stock;
  quote: WorkspaceQuote;
  valuation: WorkspaceValuation;
  verdict: WorkspaceVerdict;
}

/* ───────────────────────── formatting ───────────────────────── */

const inr = (n: number | null, digits = 2) => (n === null ? "—" : `₹${groupFixed(n, digits, "en-IN")}`);
const signedPct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(2)}%`);
const num = (n: number | null, digits = 1) => (n === null ? "—" : n.toFixed(digits));
const lakh = (v: number | null) => (v === null ? "—" : v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : `${(v / 1e5).toFixed(2)} L`);

/** The one evidence-record shape every metric group on this page uses. */
export interface EvidenceRecord {
  metric: string;
  value: string;
  state: "LIVE" | "DELAYED" | "CACHED" | "UNAVAILABLE" | null;
  valueType: string;
  source: string;
  observedAt: string;
  derivation: string;
  limitations: string;
}

/* ───────────────────────── A · quote facts ───────────────────────── */

function QuoteFacts({ stock, quote, meta, latestVolume }: { stock: Stock; quote: WorkspaceQuote; meta: ReturnType<typeof useStockSeries>["meta"]; latestVolume: number | null }) {
  return (
    <div className="sd-quote-facts" data-sd-quote-facts>
      <span className="mono badge b-nt" data-sd-identity>
        {stock.symbol} · {stock.exchange} · {stock.sector}
        {meta.currency ? ` · ${meta.currency}` : ""}
      </span>
      {quote.observedAt ? <span className="ks">As of {quote.observedAt}{quote.source ? ` · ${quote.source}` : ""}</span> : <span className="ks">Observation time unavailable</span>}
      <span>
        Prev close: <strong className="mono" data-sd-prev-close>{inr(meta.previousClose)}</strong>
      </span>
      <span>
        Day range:{" "}
        <strong className="mono" data-sd-day-range>
          {meta.regularMarketDayLow !== null && meta.regularMarketDayHigh !== null ? `${inr(meta.regularMarketDayLow, 1)} – ${inr(meta.regularMarketDayHigh, 1)}` : "—"}
        </strong>
      </span>
      <span>
        52W range:{" "}
        <strong className="mono" data-sd-52w-range>
          {meta.fiftyTwoWeekLow !== null && meta.fiftyTwoWeekHigh !== null ? `${inr(meta.fiftyTwoWeekLow, 1)} – ${inr(meta.fiftyTwoWeekHigh, 1)}` : "—"}
        </strong>
      </span>
      <span>
        Latest bar volume: <strong className="mono" data-sd-latest-volume>{lakh(latestVolume)}</strong>
      </span>
      <button type="button" className="ctrl-btn" data-evidence="quote">Evidence</button>
    </div>
  );
}

/* ───────────────────────── B · chart workspace ───────────────────────── */

type Mode = "candles" | "area";

function ChartWorkspace({ series, tf, onTf, positive, theme }: { series: ReturnType<typeof useStockSeries>; tf: Timeframe; onTf: (t: Timeframe) => void; positive: boolean; theme: string }) {
  const [mode, setMode] = useState<Mode>("area");
  const [overlays, setOverlays] = useState({ sma: true, bollinger: false, vwap: false });
  const [hover, setHover] = useState<number | null>(null);

  const candlesAvailable = series.candleBasis === "ohlc";
  const effectiveMode: Mode = candlesAvailable && mode === "candles" ? "candles" : "area";
  const n = series.points.length;
  const idx = hover !== null && hover < n ? hover : n > 0 ? n - 1 : -1;
  const bar: OhlcPoint | null = idx >= 0 ? series.points[idx] : null;
  const at = (key: keyof typeof series.indicators) => (idx >= 0 ? series.indicators[key][idx] : null);
  const fmtT = (t: number) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", ...(tf === "1D" ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(t);

  return (
    <div className="sd-chart" data-sd-chart data-sd-mode={effectiveMode} data-sd-basis={series.candleBasis} data-sd-tf={tf}>
      <div className="sd-controls" role="group" aria-label="Chart timeframe">
        {STOCK_TIMEFRAMES.map((t) => (
          <button key={t} type="button" className="sd-seg-btn" aria-pressed={tf === t} data-sd-tf-btn={t} onClick={() => onTf(t)}>
            {t}
          </button>
        ))}
        <span className="sd-controls-gap" />
        <button type="button" className="sd-seg-btn" aria-pressed={effectiveMode === "candles"} disabled={!candlesAvailable} data-sd-mode-btn="candles" onClick={() => setMode("candles")} title={candlesAvailable ? "Candlestick" : "Candles need every bar to carry open/high/low — this series does not"}>
          Candles
        </button>
        <button type="button" className="sd-seg-btn" aria-pressed={effectiveMode === "area"} data-sd-mode-btn="area" onClick={() => setMode("area")}>
          Area
        </button>
        <span className="sd-controls-gap" />
        {(["sma", "bollinger", "vwap"] as const).map((k) => (
          <button key={k} type="button" className="sd-seg-btn" aria-pressed={overlays[k]} data-sd-overlay={k} onClick={() => setOverlays((o) => ({ ...o, [k]: !o[k] }))}>
            {k === "sma" ? "SMA 20" : k === "bollinger" ? "Bollinger (20,2)" : "VWAP"}
          </button>
        ))}
      </div>

      {series.error ? (
        <div className="hint-box" role="status" data-sd-unavailable="error">Chart unavailable — {series.error}. Nothing is estimated.</div>
      ) : series.loading ? (
        <div className="sd-chart-canvas sd-chart-loading" aria-busy="true" />
      ) : n === 0 ? (
        <div className="hint-box" role="status" data-sd-unavailable="empty">No price series for this timeframe — the provider returned no observations. Nothing is estimated.</div>
      ) : (
        <>
          <div className="sd-hud" data-sd-hud>
            <span><b>Bar</b><span data-hud="t">{bar ? fmtT(bar.t) : "—"}</span></span>
            {effectiveMode === "candles" && bar?.o !== undefined ? (
              <>
                <span><b>O</b><span data-hud="o">{inr(bar.o ?? null)}</span></span>
                <span><b>H</b><span data-hud="h">{inr(bar.h ?? null)}</span></span>
                <span><b>L</b><span data-hud="l">{inr(bar.l ?? null)}</span></span>
              </>
            ) : null}
            <span><b>C</b><span data-hud="c">{bar ? inr(bar.v) : "—"}</span></span>
            <span><b>Vol</b><span data-hud="v">{lakh(bar?.vol ?? null)}</span></span>
            <span><b>RSI</b><span data-hud="rsi">{num(at("rsi14"))}</span></span>
            <span><b>MACD</b><span data-hud="macd">{num(at("macd"), 2)}</span></span>
            <span className="sd-hud-nav">
              <button type="button" className="sd-mini-btn" aria-label="Inspect previous chart bar" disabled={idx <= 0} onClick={() => setHover(Math.max(0, idx - 1))}>◀</button>
              <button type="button" className="sd-mini-btn" aria-label="Inspect next chart bar" disabled={idx >= n - 1} onClick={() => setHover(Math.min(n - 1, idx + 1))}>▶</button>
            </span>
          </div>
          <div className="sd-chart-frame">
            <LwcWorkspaceChart points={series.points} indicators={series.indicators} candles={effectiveMode === "candles"} positive={positive} theme={theme} overlays={overlays} onHover={setHover} />
          </div>
          <div className="sd-chart-note">
            <span>
              {series.source ? `${series.source}` : "Source unavailable"} · {n} bars · {series.candleBasis === "ohlc" ? "genuine OHLCV — candles available" : series.candleBasis === "partial" ? "some bars lack open/high/low — shown as a line, never as candles" : "close-only series — shown as a line, never as candles"}
            </span>
            <span className="ks">Hover or use ◀ ▶ to inspect a bar · warm-up values are withheld, not pinned</span>
          </div>
          <details className="sd-a11y-tbl">
            <summary>Accessible chart data table ({n} bars)</summary>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Bar</th><th className="r">Open</th><th className="r">High</th><th className="r">Low</th><th className="r">Close</th><th className="r">Volume</th><th className="r">RSI(14)</th></tr></thead>
                <tbody>
                  {series.points.map((p, i) => (
                    <tr key={p.t}><td>{fmtT(p.t)}</td><td className="r">{inr(p.o ?? null)}</td><td className="r">{inr(p.h ?? null)}</td><td className="r">{inr(p.l ?? null)}</td><td className="r">{inr(p.v)}</td><td className="r">{p.vol === undefined ? "—" : lakh(p.vol)}</td><td className="r">{num(series.indicators.rsi14[i])}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

/* ───────────────────────── C · right rail ───────────────────────── */

function RightRail({ quote, series, valuation, verdict }: { quote: WorkspaceQuote; series: ReturnType<typeof useStockSeries>; valuation: WorkspaceValuation; verdict: WorkspaceVerdict }) {
  const lastIdx = series.points.length - 1;
  const at = (key: keyof typeof series.indicators) => (lastIdx >= 0 ? series.indicators[key][lastIdx] : null);
  const rsi = at("rsi14");
  const adx = at("adx14");
  const macd = at("macd");
  const macdSignal = at("macdSignal");
  const vwap = at("vwap");
  const lastClose = lastIdx >= 0 ? series.points[lastIdx].v : null;
  const vwapPos = vwap !== null && lastClose !== null ? ((lastClose - vwap) / vwap) * 100 : null;
  const pos = rangePositionPct(quote.price, series.meta.fiftyTwoWeekLow, series.meta.fiftyTwoWeekHigh);
  const pin = pos === null ? null : Math.max(0, Math.min(100, pos));
  const tech = rsi === null ? "unavailable" : rsi >= 60 ? "bullish" : rsi <= 40 ? "bearish" : "neutral";
  const adxState = adx === null ? "—" : adx >= 25 ? "Strong trend" : adx >= 20 ? "Trend forming" : "Weak trend";

  return (
    <aside className="sd-rail" aria-label="Technical pulse, valuation and verdict">
      <div className="sd-tile">
        <div className="row"><span className="lbl">Technical pulse</span><span className={`badge ${tech === "bullish" ? "b-em" : tech === "bearish" ? "b-rd" : "b-nt"}`} data-sd-tech={tech}>{tech === "unavailable" ? "Unavailable" : tech === "neutral" ? "Neutral" : tech}</span></div>
        <div className="sd-mkpi-grid">
          <div className="sd-mkpi"><div className="k">RSI (14)</div><div className="v mono" data-sd-rsi>{num(rsi)}</div><div className="s">{rsi === null ? "Insufficient history" : rsi >= 60 ? "Overbought" : rsi <= 40 ? "Oversold" : "Neutral"}</div></div>
          <div className="sd-mkpi"><div className="k">ADX (14)</div><div className="v mono" data-sd-adx>{num(adx)}</div><div className="s">{adx === null ? "Needs OHLC bars" : adxState}</div></div>
          <div className="sd-mkpi"><div className="k">MACD hist</div><div className="v mono" data-sd-macd-hist>{macd !== null && macdSignal !== null ? num(macd - macdSignal, 2) : "—"}</div><div className="s">{macd === null ? "Insufficient history" : macdSignal !== null && macd >= macdSignal ? "Above signal" : "Below signal"}</div></div>
        </div>
        <div className="ks" style={{ marginTop: 6 }}>
          VWAP {vwap === null ? "—" : inr(vwap)} · {vwapPos === null ? "—" : `${vwapPos >= 0 ? "Above" : "Below"} (${signedPct(vwapPos)})`} · anchored at first visible bar
        </div>
        <button type="button" className="ctrl-btn" data-evidence="technicals">Evidence</button>
      </div>

      <div className="sd-tile">
        <div className="row"><span className="lbl">Quick valuation</span><Link className="sd-rail-link" href="#sd-sec-fundamentals">Full →</Link></div>
        <div className="sd-kv-grid">
          <div className="sd-kv-pair"><span>P/E</span><strong className="mono" data-sd-pe>{valuation.pe === null ? "—" : `${valuation.pe.toFixed(1)}×`}</strong></div>
          <div className="sd-kv-pair"><span>P/B</span><strong className="mono" data-sd-pb>{valuation.pb === null ? "—" : `${valuation.pb.toFixed(2)}×`}</strong></div>
          <div className="sd-kv-pair"><span>ROE</span><strong className="mono" data-sd-roe>{valuation.roe === null ? "—" : `${valuation.roe.toFixed(1)}%`}</strong></div>
          <div className="sd-kv-pair"><span>D/E</span><strong className="mono" data-sd-de>{valuation.de === null ? "—" : `${valuation.de.toFixed(2)}×`}</strong></div>
        </div>
        <button type="button" className="ctrl-btn" data-evidence="fundamentals">Evidence</button>
      </div>

      <div className="sd-tile">
        <div className="row"><span className="lbl">52-week range position</span><span className="badge b-nt mono" data-sd-range-pos>{pos === null ? "—" : `${pos.toFixed(1)}%`}</span></div>
        <div className="sd-range" data-sd-range role="img" aria-label={pos === null ? "52-week range unavailable" : `Price at ${pos.toFixed(1)} percent of the 52-week range`}>
          <div className="sd-range-track" />
          {pin !== null ? <div className="sd-range-pin" style={{ left: `${pin}%` }} /> : null}
        </div>
        <div className="ks" style={{ marginTop: 4 }}>
          {series.meta.fiftyTwoWeekLow !== null && series.meta.fiftyTwoWeekHigh !== null
            ? `${inr(series.meta.fiftyTwoWeekLow, 1)} – ${inr(series.meta.fiftyTwoWeekHigh, 1)}`
            : "52-week range not disclosed by the provider"}
          {pos !== null && (pos < 0 || pos > 100) ? " · price lies outside the disclosed range (raw value shown; pin clamped)" : ""}
        </div>
        <button type="button" className="ctrl-btn" data-evidence="range">Evidence</button>
      </div>

      <div className="sd-tile">
        <div className="row"><span className="lbl">Rishi assessment</span></div>
        {verdict.allowed && verdict.consensus !== null ? (
          <div className="sd-verdict"><strong className="mono" data-sd-verdict={verdict.consensus}>{verdict.consensus}</strong><span className="ks">/ 100 consensus</span></div>
        ) : (
          <div className="ks" data-sd-verdict="none">{verdict.hasLedgerVerdict ? "No verdict on this page — the ledger's record is shown below" : "No verdict — this page's inputs are illustrative seed data"}</div>
        )}
        <div className="ks" style={{ marginTop: 4 }} data-sd-persona-mean>
          {verdict.personaCount > 0 && verdict.personaMean !== null ? `Persona mean ${verdict.personaMean.toFixed(1)} over ${verdict.personaCount} displayed scores` : "No persona scores displayed"}
        </div>
        <div className="sd-rail-links">
          <Link className="sd-rail-link" href="#sd-sec-wisdom">All Rishis</Link>
          <Link className="sd-rail-link" href="#sd-sec-chat">Ask Rishi</Link>
        </div>
        <button type="button" className="ctrl-btn" data-evidence="verdict">Evidence</button>
      </div>
    </aside>
  );
}

/* ───────────────────────── D · anchor navigation ───────────────────────── */

export function AnchorNav() {
  const [active, setActive] = useState<string>(STOCK_DETAIL_SECTIONS[0].id);
  useEffect(() => {
    const els = STOCK_DETAIL_SECTIONS.map((s) => document.getElementById(s.id)).filter((x): x is HTMLElement => x !== null);
    if (els.length === 0) return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.set(e.target.id, e.intersectionRatio);
          else visible.delete(e.target.id);
        }
        const first = STOCK_DETAIL_SECTIONS.find((s) => visible.has(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-96px 0px -55% 0px", threshold: [0, 0.1, 0.5] },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <nav className="sd-anchor-wrap" aria-label="Stock detail sections" data-sd-anchor-nav>
      {STOCK_DETAIL_SECTIONS.map((s) => (
        <a key={s.id} href={`#${s.id}`} className={`sd-anchor${active === s.id ? " active" : ""}`} aria-current={active === s.id ? "true" : undefined} data-sd-anchor={s.id}>
          {s.n}. {s.title}
        </a>
      ))}
    </nav>
  );
}

/* ───────────────────────── evidence drawer ───────────────────────── */

export function StockChartArea({ stock, quote, valuation, verdict }: StockChartAreaProps) {
  const [tf, setTf] = useState<Timeframe>("3M");
  const series = useStockSeries(stock.symbol, tf);
  const [openEvidence, setOpenEvidence] = useState<string | null>(null);
  const [theme, setTheme] = useState("emerald-light");

  // Follow the active theme so the chart re-reads its colour tokens.
  useEffect(() => {
    const read = () => setTheme(document.documentElement.getAttribute("data-theme") ?? "emerald-light");
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  // Metric-level evidence entry points (v8.8 §08): every [data-evidence]
  // control inside the workspace opens the shared drawer for that metric.
  // Delegated on the document: the server-rendered research sections carry
  // [data-evidence] buttons too (v8.8 §08 — every key metric links to the drawer).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-evidence]");
      if (btn && btn.dataset.evidence) setOpenEvidence(btn.dataset.evidence);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const lastIdx = series.points.length ? series.points.length - 1 : -1;
  const last = lastIdx >= 0 ? series.points[lastIdx] : null;
  const records: Record<string, EvidenceRecord> = useMemo(() => {
    const v = (k: keyof typeof series.indicators) => (lastIdx >= 0 ? series.indicators[k][lastIdx] : null);
    return {
      quote: { metric: "Quote and market context", value: `${inr(quote.price)} (${signedPct(quote.changePct)})`, state: null, valueType: "Observed", source: quote.source ?? "—", observedAt: quote.observedAt ?? "—", derivation: "Direct observation from the provider snapshot", limitations: "Delayed market data; previous close, day range and 52-week range come from the chart snapshot and may be from a different provider print." },
      range: { metric: "52-week range position", value: series && rangePositionPct(quote.price, series.meta.fiftyTwoWeekLow, series.meta.fiftyTwoWeekHigh) !== null ? `${(rangePositionPct(quote.price, series.meta.fiftyTwoWeekLow, series.meta.fiftyTwoWeekHigh) as number).toFixed(1)}%` : "—", state: "CACHED", valueType: "Derived", source: series.source ?? "—", observedAt: quote.observedAt ?? "—", derivation: "(LTP − 52W low) / (52W high − 52W low) × 100", limitations: "Uses the chart snapshot's 52-week high/low; the pin is clamped to the track, the number is not." },
      technicals: { metric: "Chart / technical indicators", value: `RSI(14) ${num(v("rsi14"))} · ADX(14) ${num(v("adx14"))} · MACD ${num(v("macd"), 2)}`, state: "DELAYED", valueType: "Derived", source: series.source ?? "—", observedAt: last ? new Date(last.t).toISOString() : "—", derivation: "Wilder RSI(14); Wilder ADX(14); MACD(12,26,9) with a 9-EMA signal; VWAP anchored at the first visible bar", limitations: "Computed from the selected timeframe's bars; warm-up bars are withheld." },
      fundamentals: { metric: "Fundamentals (P/E, P/B, ROE, D/E)", value: `P/E ${valuation.pe === null ? "—" : valuation.pe.toFixed(1)} · P/B ${valuation.pb === null ? "—" : valuation.pb.toFixed(2)} · ROE ${valuation.roe === null ? "—" : `${valuation.roe.toFixed(1)}%`} · D/E ${valuation.de === null ? "—" : valuation.de.toFixed(2)}`, state: "CACHED", valueType: "Derived", source: "See Fundamentals section", observedAt: "Per metric in the Fundamentals section", derivation: "P/E = price / EPS; P/B = price / book value per share; ROE and D/E as reported", limitations: "Price-based ratios use the page's displayed price; reporting periods are shown per metric in the Fundamentals section." },
      verdict: { metric: "Rishi assessment", value: verdict.allowed && verdict.consensus !== null ? `${verdict.consensus}/100` : "—", state: verdict.allowed ? "CACHED" : "UNAVAILABLE", valueType: verdict.allowed ? "Derived" : "unavailable", source: "Framework scores on this page", observedAt: "—", derivation: "Consensus of the displayed per-Rishi scores", limitations: "Simulated framework interpretations — not the investors' views, not advice. Suppressed on illustrative seed inputs." },
    };
  }, [series, quote, valuation, verdict, lastIdx, last]);

  const current = openEvidence ? records[openEvidence] : null;
  const positive = quote.changePct !== null ? quote.changePct >= 0 : quote.changeAbs !== null ? quote.changeAbs >= 0 : true;

  return (
    <div className="sd-workspace v81" data-stock-workspace id="sd-sec-chart">
      <QuoteFacts stock={stock} quote={quote} meta={series.meta} latestVolume={last?.vol ?? null} />
      <div className="sd-grid">
        <div className="sd-main">
          <ChartWorkspace series={series} tf={tf} onTf={setTf} positive={positive} theme={theme} />
        </div>
        <RightRail quote={quote} series={series} valuation={valuation} verdict={verdict} />
      </div>
      {current ? (
        <Drawer open onClose={() => setOpenEvidence(null)} titleId="sd-evidence-title" width={620}
          title={<div><div className="lbl sky">Metric evidence · {openEvidence}</div><h2 id="sd-evidence-title" style={{ margin: "2px 0 0", fontSize: 18 }}>{current.metric}</h2></div>}>
          <table className="tbl" data-sd-evidence-table>
            <tbody>
              <tr><td>Value</td><td className="mono">{current.value}</td></tr>
              <tr><td>Provenance</td><td>{current.source}</td></tr>
              <tr><td>Freshness</td><td>{current.state ? <ProvenanceBadge state={current.state} /> : <span className="ks">Not asserted — the quote did not disclose its state</span>}</td></tr>
              <tr><td>Value type</td><td>{current.valueType}</td></tr>
              <tr><td>Observation (UTC)</td><td className="mono">{current.observedAt}</td></tr>
              <tr><td>Calculation</td><td>{current.derivation}</td></tr>
              <tr><td>Known limitations</td><td>{current.limitations}</td></tr>
            </tbody>
          </table>
        </Drawer>
      ) : null}
    </div>
  );
}
