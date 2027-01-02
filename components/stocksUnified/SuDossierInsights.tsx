"use client";

// components/stocksUnified/SuDossierInsights.tsx — the dossier's bundle-fed
// islands (stocks-unified v2 prototype: 52-week range track, the six-panel
// editorial strip, the intraday replay, the Research Chat history gate; v9
// blueprint: technical pulse strip, fundamental X-ray, peer quadrant and the
// Rishi Wisdom Council).
// Loaded on demand (ssr:false) so none of it is in /stock/[symbol]'s
// first-load bundle; one shared bundle fetch serves every island.
//
// Every sentence here is DERIVED from the bundle's own observations; when an
// input is missing the panel says Unavailable — no panel is ever filled from
// another instrument, a fixture or a plausible phrase (FD-37 rule 1).
import { useEffect, useState, type ReactElement } from "react";
import { formatInr, impliedValuation, type SuTimeframe } from "@/lib/stocksUnified/contract";
import { buildXray, peerQuadrant, signalGauge, thermo } from "@/lib/stocksUnified/insights";
import type { WisdomAnswer, WisdomGroup } from "@/lib/stocksUnified/v9";
import { DecisionJournal } from "./DecisionJournal";
import { loadBundle, loadReplay } from "@/lib/stocksUnified/loaders";
import type { SuDossierBundle, SuReplayResponse } from "@/lib/stocksUnified/types";

type Phase<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "error"; message: string };

/**
 * One bundle fetch per island instance. The stale-response guard is THIS
 * instance's abort controller: a result that lands after the instance moved
 * to another instrument (or unmounted) is dropped. It must NOT be a gate
 * shared across islands by instrument key — a later island mounting would
 * then invalidate an earlier island's perfectly valid response and leave that
 * panel a skeleton forever (caught by the v2 Playwright run: the valuation
 * panel never left "loading").
 */
function useBundle(instrumentId: string): Phase<SuDossierBundle> {
  const [phase, setPhase] = useState<Phase<SuDossierBundle>>({ state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    loadBundle(instrumentId, controller.signal).then(
      (value) => { if (!controller.signal.aborted) setPhase({ state: "ready", value }); },
      (error: unknown) => {
        if (controller.signal.aborted) return; // superseded — paint nothing
        setPhase({ state: "error", message: error instanceof Error && error.name === "AbortError" ? "Request timed out" : "Dossier insights unavailable" });
      },
    );
    return () => controller.abort();
  }, [instrumentId]);
  return phase;
}

/** `su` names the island's data attribute so a spec can tell "settled as unavailable" from "still loading". */
function Unavailable({ what, su }: { what: string; su?: string }) {
  return <div className="su-unavail" role="status" {...(su ? { [`data-su-${su}`]: "unavailable" } : {})}>{what} unavailable — nothing is shown in its place.</div>;
}

function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="su-error" role="alert">
      <span>{message}</span>
      <button type="button" className="su-btn" onClick={onRetry}>Retry</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 52-week range track under the hero price
// ---------------------------------------------------------------------------
/** Retry remounts the body (a fresh "loading" phase) — no synchronous setState inside an effect. */
function withRetry<P extends object>(Body: (props: P & { onRetry: () => void }) => ReactElement | null) {
  return function Retryable(props: P) {
    const [tick, setTick] = useState(0);
    return <Body key={tick} {...props} onRetry={() => setTick((t) => t + 1)} />;
  };
}

export const SuRangeBox = withRetry(function SuRangeBoxBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-range="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const { quote } = phase.value;
  if (quote.value === null || quote.low52 === null || quote.high52 === null || quote.pos52 === null) {
    return <div className="su-unavail" data-su-range="unavailable">52-week range unavailable</div>;
  }
  return (
    <div className="su-range" data-su-range="ready">
      <div className="su-range-track" role="img" aria-label={`₹${quote.low52} to ₹${quote.high52}, currently ${quote.pos52}% through the range`}>
        <div className="su-range-fill" style={{ width: `${quote.pos52}%` }} />
        <div className="su-range-dot" style={{ left: `${quote.pos52}%` }} />
      </div>
      <div className="su-range-labels">
        <span>52W {formatInr(quote.low52)}</span>
        <span>{quote.pos52}%</span>
        <span>{formatInr(quote.high52)}</span>
      </div>
    </div>
  );
});

// ---------------------------------------------------------------------------
// six-panel editorial strip — each panel derived from one observation
// ---------------------------------------------------------------------------
interface Panel { n: string; title: string; body: string }

function sixPanels(b: SuDossierBundle): Panel[] {
  const { quote, chart, peers, financials, fundamentals } = b;
  const pct = (v: number | null) => (v === null ? null : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);
  const snapshot: Panel = quote.value !== null && quote.chgPct !== null
    ? { n: "01", title: `${formatInr(quote.value)} · ${pct(quote.chgPct)}`, body: `Against the previous close${quote.prevClose !== null ? ` of ${formatInr(quote.prevClose)}` : ""}. Observed ${quote.observed_at ? new Date(quote.observed_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST" : "at an unrecorded time"}.` }
    : { n: "01", title: "Snapshot unavailable", body: "No price observation for this instrument at this moment." };
  const cycle: Panel = quote.pos52 !== null && quote.low52 !== null && quote.high52 !== null
    ? { n: "02", title: `${quote.pos52}% through the 52-week range`, body: `${quote.pos52 < 34 ? "Lower third" : quote.pos52 < 67 ? "Middle third" : "Upper third"} of ${formatInr(quote.low52)} – ${formatInr(quote.high52)}.` }
    : { n: "02", title: "Cycle unavailable", body: "The 52-week range has not been observed." };
  const five = chart.by_timeframe["5Y"];
  const long: Panel = five?.gap && !five.gap.startsWith("Unavailable")
    ? { n: "03", title: `Five-year anchor: ${five.gap}`, body: `Price against the five-year volume-weighted average${five.vwap !== null ? ` of ${formatInr(five.vwap)}` : ""}.` }
    : { n: "03", title: "Five-year lens unavailable", body: "No five-year bars for this instrument." };
  const withPe = peers.filter((p) => p.pe !== null && p.id !== b.instrument.instrument_id);
  const selfPe = fundamentals.pe;
  const comparable = b.peers_comparable && selfPe !== null && withPe.length > 0;
  const rank = comparable ? withPe.filter((p) => (p.pe as number) < (selfPe as number)).length + 1 : null;
  const peersPanel: Panel = comparable && rank !== null
    ? { n: "04", title: rank === 1 ? "Lowest P/E among its peers" : `P/E rank ${rank} of ${withPe.length + 1}`, body: `${(selfPe as number).toFixed(1)}x against ${withPe.length} peer${withPe.length === 1 ? "" : "s"} (${withPe.map((p) => (p.pe as number).toFixed(1)).join(", ")}x).` }
    : { n: "04", title: "Peer comparison unavailable", body: "Fewer than two peers carry an observed P/E." };
  const latest = financials?.quarters[financials.quarters.length - 1];
  const counter: Panel = financials && financials.status !== "UNAVAILABLE" && latest
    ? { n: "05", title: `Latest quarter ₹${latest[1].toLocaleString("en-IN")} Cr`, body: `Net profit for ${latest[0]}${financials.qoqProfit ? `, ${financials.qoqProfit} quarter on quarter` : ""}.` }
    : { n: "05", title: "Quarterly profit unavailable", body: financials?.note ?? "No quarterly results observed." };
  const next: Panel = financials?.opmLatest != null
    ? { n: "06", title: `Watch the next print against ${financials.opmLatest.toFixed(1)}% OPM`, body: "The latest operating margin is the reference for the next quarterly results." }
    : { n: "06", title: "Next check unavailable", body: "No operating margin has been observed." };
  return [snapshot, cycle, long, peersPanel, counter, next];
}

export const SuStoryStrip = withRetry(function SuStoryStripBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  if (phase.state === "loading") return <div className="su-skeleton su-skeleton-wide" aria-busy="true" data-su-story="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  return (
    <section className="su-story" aria-label="Six-panel summary" data-su-story="ready">
      {sixPanels(phase.value).map((p) => (
        <article key={p.n} className="su-story-panel">
          <div className="su-eyebrow">{p.n}</div>
          <h3 className="su-story-title">{p.title}</h3>
          <p className="su-story-body">{p.body}</p>
        </article>
      ))}
    </section>
  );
});

// ---------------------------------------------------------------------------
// intraday replay (latest session, 10-minute bars)
// ---------------------------------------------------------------------------
export const SuReplayStrip = withRetry(function SuReplayStripBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const [phase, setPhase] = useState<Phase<SuReplayResponse>>({ state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    loadReplay(instrumentId, controller.signal).then(
      (value) => { if (!controller.signal.aborted) setPhase({ state: "ready", value }); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setPhase({ state: "error", message: error instanceof Error && error.name === "AbortError" ? "Request timed out" : "Intraday replay unavailable" });
      },
    );
    return () => controller.abort();
  }, [instrumentId]);
  const [idx, setIdx] = useState(0);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-replay="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const rows = phase.value.source === "delayed" ? phase.value.rows : [];
  if (rows.length === 0) return <Unavailable what="Intraday replay" />;
  const r = rows[Math.min(idx, rows.length - 1)];
  const pct = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);
  return (
    <div className="su-replay" data-su-replay="ready">
      <div className="su-replay-head">
        <span className="su-eyebrow">Intraday bar replay · 10 min · latest session</span>
        <span className="su-replay-nav">
          <button type="button" className="su-btn" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label="Previous bar">← Prev</button>
          <strong className="su-num">{r.time} IST</strong>
          <button type="button" className="su-btn" onClick={() => setIdx((i) => Math.min(rows.length - 1, i + 1))} disabled={idx >= rows.length - 1} aria-label="Next bar">Next →</button>
        </span>
      </div>
      <ol className="su-replay-dots" aria-label="Replay steps">
        {rows.map((row, i) => (
          <li key={`${row.time}-${i}`}>
            <button type="button" className={`su-dot${i === idx ? " active" : ""}`} aria-label={`Step ${i + 1}, ${row.time}`} aria-current={i === idx ? "step" : undefined} onClick={() => setIdx(i)} />
          </li>
        ))}
      </ol>
      <div className="su-kpis">
        <div className="su-kpi"><span>{r.prev} → {r.time}</span><b>{formatInr(r.close)}</b><small>{pct(r.dPct)}</small></div>
        <div className="su-kpi"><span>Volume ratio</span><b>{r.volX === null ? "—" : `×${r.volX.toFixed(2)}`}</b></div>
        <div className="su-kpi"><span>vs VWAP</span><b>{pct(r.vwapGap === null ? null : r.vwapGap * 100)}</b></div>
        <div className="su-kpi"><span>Window S/R</span><b>{r.sup === null || r.res === null ? "—" : `${formatInr(r.sup)} / ${formatInr(r.res)}`}</b></div>
      </div>
    </div>
  );
});

// ---------------------------------------------------------------------------
// Research Chat — history gate (§3F, mirrored client-side; the server enforces it)
// ---------------------------------------------------------------------------
export function SuChatGate({ instrumentId }: { instrumentId: string }) {
  const phase = useBundle(instrumentId);
  const disabled = phase.state === "ready" && !phase.value.capabilities.chatEnabled;
  useEffect(() => {
    const section = document.getElementById("sd-sec-chat");
    if (!section) return;
    section.hidden = disabled;
  }, [disabled]);
  if (!disabled) return null;
  return (
    <div className="su-unavail" role="status" data-su-chat="disabled" id="sd-sec-chat-gate">
      Research Chat is disabled for this instrument — no verified market history is available yet.
    </div>
  );
}

// ---------------------------------------------------------------------------
// explorable valuation arithmetic (prototype "Bret Victor" sliders; §8)
// ---------------------------------------------------------------------------
export const SuValuationExplorer = withRetry(function SuValuationExplorerBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  const [growthPct, setGrowthPct] = useState(12);
  const [exitPe, setExitPe] = useState(22);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-valuation="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const { price } = { price: phase.value.quote.value };
  const pe = phase.value.fundamentals.pe;
  const seed = phase.value.fundamentals.freshness === "SIMULATED";
  const outcome = impliedValuation({ price, pe, growthPct, exitPe, years: 5 });
  return (
    <div className="su-valuation" data-su-valuation={outcome.ok ? "ready" : "disabled"} data-su-valuation-basis={seed ? "seed" : "observed"}>
      <div className="su-eyebrow">Explorable valuation arithmetic</div>
      <p className="su-rail-note">
        {seed && price !== null ? "P/E is illustrative seed data — the result is an illustration, not an observation. " : ""}
        Price × (1 + growth)⁵ × (exit P/E ÷ current P/E). Assumptions are yours; nothing here is a forecast.
      </p>
      <div className="su-kpis">
        <label className="su-kpi">
          <span>EPS growth / yr</span>
          <b>{growthPct}%</b>
          <input type="range" min={0} max={30} step={1} value={growthPct} onChange={(e) => setGrowthPct(Number(e.target.value))} aria-label="Assumed annual EPS growth, percent" />
        </label>
        <label className="su-kpi">
          <span>Exit P/E</span>
          <b>{exitPe}x</b>
          <input type="range" min={8} max={45} step={1} value={exitPe} onChange={(e) => setExitPe(Number(e.target.value))} aria-label="Assumed exit P/E" />
        </label>
      </div>
      {outcome.ok ? (
        <p className="su-valuation-out" data-su-valuation-out="finite">
          5-year implied price <strong className="su-num">{formatInr(outcome.impliedPrice)}</strong> · annualised{" "}
          <strong className="su-num">{outcome.annualizedPct >= 0 ? "+" : ""}{outcome.annualizedPct.toFixed(1)}% / yr</strong>
        </p>
      ) : (
        <p className="su-unavail" role="status" data-su-valuation-out="unavailable">{outcome.reason}</p>
      )}
    </div>
  );
});

// ---------------------------------------------------------------------------
// v9 · technical pulse strip (tab 1): one card per verified timeframe, the
// 52-week drawdown/rebound thermometer and the rule-based signal gauge
// ---------------------------------------------------------------------------
const signed = (v: number, digits = 1) => `${v >= 0 ? "+" : ""}${v.toFixed(digits)}`;

export const SuPulseStrip = withRetry(function SuPulseStripBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-pulse="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const b = phase.value;
  const tfs = (Object.keys(b.chart.by_timeframe) as SuTimeframe[]).filter((tf) => b.chart.by_timeframe[tf] !== undefined);
  const heat = thermo(b.quote.low52, b.quote.high52, b.quote.value, b.quote.pos52);
  const lead = b.chart.default_timeframe ? b.chart.by_timeframe[b.chart.default_timeframe] : undefined;
  const gauge = lead
    ? signalGauge({
        rsi: lead.rsi,
        adx: lead.adx,
        macd: lead.macd,
        aboveVwap: lead.vwap !== null && b.quote.value !== null ? b.quote.value >= lead.vwap : null,
        price: b.quote.value,
        sma20: b.sma20,
      })
    : null;
  if (tfs.length === 0 && !heat) return <Unavailable what="Technical pulse" su="pulse" />;
  return (
    <section className="su-pulse" aria-label="Technical pulse" data-su-pulse="ready">
      {tfs.length > 0 ? (
        <div className="su-horizon" aria-label="Timeframe lenses">
          {tfs.map((tf) => {
            const d = b.chart.by_timeframe[tf];
            if (!d) return null;
            return (
              <div className="su-hz-card" key={tf} data-su-tf={tf}>
                <div className="su-hz-top"><span>{tf}</span><span className={d.macd === null ? "" : d.macd >= 0 ? "su-up" : "su-down"}>MACD {d.macd === null ? "—" : signed(d.macd, 2)}</span></div>
                <div className="su-hz-sub">RSI {d.rsi === null ? "—" : d.rsi.toFixed(1)} · {d.gap} VWAP</div>
              </div>
            );
          })}
        </div>
      ) : null}
      {heat ? (
        <div className="su-thermo" data-su-thermo="ready">
          <div className="su-thermo-row"><span>52W low <strong>{formatInr(heat.low52)}</strong></span><span>Position <strong>{heat.positionPct.toFixed(1)}%</strong></span><span>52W high <strong>{formatInr(heat.high52)}</strong></span></div>
          <div className="su-thermo-track" role="img" aria-label={`${heat.positionPct.toFixed(1)}% of the 52-week range`}><div className="su-thermo-pin" style={{ left: `${Math.min(98, Math.max(2, heat.positionPct))}%` }} /></div>
          <div className="su-thermo-row"><span className="su-up">{signed(heat.fromLowPct)}% above the low</span><span className="su-down">{heat.fromHighPct.toFixed(1)}% from the high</span></div>
        </div>
      ) : null}
      {gauge ? (
        <div className="su-gauge" data-su-gauge={gauge.verdict}>
          <div className="su-gauge-head"><span className="su-eyebrow">Technical signal summary · rule-based{lead ? ` · ${b.chart.default_timeframe}` : ""}</span><strong>{gauge.verdict} · {gauge.bull} positive · {gauge.neut} neutral · {gauge.bear} negative</strong></div>
          <div className="su-sig-bar" aria-hidden="true">
            <div className="su-sig-bull" style={{ width: `${(gauge.bull / gauge.signals.length) * 100}%` }} />
            <div className="su-sig-neut" style={{ width: `${(gauge.neut / gauge.signals.length) * 100}%` }} />
            <div className="su-sig-bear" style={{ width: `${(gauge.bear / gauge.signals.length) * 100}%` }} />
          </div>
          <div className="su-sig-pills">{gauge.signals.map((s) => <span key={s.name} className={`su-sig-pill ${s.state}`}>{s.name}: {s.label}</span>)}</div>
        </div>
      ) : null}
    </section>
  );
});

// ---------------------------------------------------------------------------
// v9 · rule-based fundamental X-ray (tab 2) — only on OBSERVED ratios (C29)
// ---------------------------------------------------------------------------
export const SuXray = withRetry(function SuXrayBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-xray="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const f = phase.value.fundamentals;
  const x = f.value_type === "Observed" ? buildXray({ roe: f.roe, pe: f.pe, de: f.de, pos52: phase.value.quote.pos52 }) : null;
  if (!x) {
    return <div className="su-unavail" role="status" data-su-xray="seed">Automated X-ray withheld — this record&apos;s ratios are illustrative seed data, so no strength or watchout is derived from them.</div>;
  }
  return (
    <section className="su-xray" aria-label="Automated fundamental X-ray" data-su-xray="ready">
      <div className="su-eyebrow">Automated fundamental X-ray · fixed thresholds, quoted values</div>
      <div className="su-xray-grid">
        <div className="su-xray-box pros"><h4>Strengths ({x.pros.length})</h4><ul>{x.pros.map((p) => <li key={p}>{p}</li>)}</ul></div>
        <div className="su-xray-box cons"><h4>Watchouts ({x.cons.length})</h4><ul>{x.cons.map((c) => <li key={c}>{c}</li>)}</ul></div>
      </div>
    </section>
  );
});

// ---------------------------------------------------------------------------
// v9 · peer quadrant + median (tab 5; P0 singleton gate)
// ---------------------------------------------------------------------------
export const SuPeerQuadrant = withRetry(function SuPeerQuadrantBody({ instrumentId, onRetry }: { instrumentId: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  if (phase.state === "loading") return <div className="su-skeleton" aria-busy="true" data-su-peers="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const q = peerQuadrant(phase.value.peers);
  if (!q) return <div className="su-unavail" role="status" data-su-peers="suppressed">Peer quadrant unavailable — fewer than two peers carry both an observed P/E and ROE.</div>;
  const self = phase.value.instrument.instrument_id;
  const maxPe = Math.max(...q.points.map((p) => p.pe)) * 1.1;
  const maxRoe = Math.max(...q.points.map((p) => p.roe)) * 1.1;
  const x = (pe: number) => 52 + (pe / maxPe) * 540;
  const y = (roe: number) => 168 - (roe / maxRoe) * 140;
  return (
    <section className="su-quadrant" aria-label="Peer P/E versus ROE quadrant" data-su-peers="ready">
      <div className="su-eyebrow">Peer quadrant · quality value is high ROE at low P/E</div>
      <svg viewBox="0 0 640 198" role="img" aria-label={`Peer map of ${q.points.length} securities; median P/E ${q.medianPe.toFixed(1)}x, median ROE ${q.medianRoe.toFixed(1)}%`}>
        <rect x={52} y={28} width={Math.max(0, x(q.medianPe) - 52)} height={Math.max(0, y(q.medianRoe) - 28)} className="su-q-quality" />
        <line x1={x(q.medianPe)} y1={28} x2={x(q.medianPe)} y2={168} className="su-q-split" />
        <line x1={52} y1={y(q.medianRoe)} x2={592} y2={y(q.medianRoe)} className="su-q-split" />
        {q.points.map((p) => (
          <g key={p.id}>
            <circle cx={x(p.pe)} cy={y(p.roe)} r={p.id === self ? 7.5 : 5} className={p.id === self ? "su-q-self" : "su-q-peer"} />
            <text x={x(p.pe) + 9} y={y(p.roe) + 3} className={p.id === self ? "su-q-label self" : "su-q-label"}>{p.symbol}</text>
          </g>
        ))}
      </svg>
      <p className="su-rail-note" data-su-peer-median>Peer median over {q.points.length} securities with both ratios: P/E {q.medianPe.toFixed(1)}x · ROE {q.medianRoe.toFixed(1)}%</p>
    </section>
  );
});

// ---------------------------------------------------------------------------
// v9 · Rishi Wisdom Council (tab 6 and /stocks/wisdom/[symbol] share this
// renderer). P0-1: with no evaluated framework for THIS instrument the pane
// stays unavailable under every filter and the composer is disabled; nothing
// from another stock is ever shown. Threads are keyed by canonical
// instrument_id, so switching stocks never leaks a Q&A.
// ---------------------------------------------------------------------------
type Exchange = { q: string; a: WisdomAnswer };
const wisdomThreads = new Map<string, Exchange[]>();
const WISDOM_GROUPS: readonly WisdomGroup[] = ["All", "India", "Global"];
const PROMPTS = [
  "How does current valuation shape conviction right now?",
  "What fundamentals and margin factors matter most?",
  "How does ROE and peer positioning alter downside risk?",
  "What key filing or catalyst is missing before sizing a position?",
];
type FiveField = "framework" | "methodology" | "inputs_used" | "evidence_cited" | "clear_limitations";
const FIELDS: readonly (readonly [FiveField, string])[] = [
  ["framework", "1 · Framework"],
  ["methodology", "2 · Methodology"],
  ["inputs_used", "3 · Inputs Used"],
  ["evidence_cited", "4 · Evidence Cited"],
  ["clear_limitations", "5 · Clear Limitations"],
];

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null)) as { message?: string } | null;
    const error = new Error(detail?.message ?? `Request failed (${res.status})`) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return (await res.json()) as T;
}

function mean(values: readonly (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return nums.length === 0 ? null : nums.reduce((a, b) => a + b, 0) / nums.length;
}

function FiveFields({ a }: { a: Pick<WisdomAnswer, FiveField> }) {
  return (
    <dl className="rw-fields">
      {FIELDS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{a[key]}</dd></div>)}
    </dl>
  );
}

export const RishiWisdomCouncil = withRetry(function RishiWisdomCouncilBody({ instrumentId, symbol, onRetry }: { instrumentId: string; symbol: string } & { onRetry: () => void }) {
  const phase = useBundle(instrumentId);
  const [group, setGroup] = useState<WisdomGroup>("All");
  const [active, setActive] = useState<string>("council");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The viewer's question travels beside the answer on the client only — a reply object itself
  // carries this instrument's data and nothing else.
  const [thread, setThread] = useState<{ q: string; a: WisdomAnswer }[]>(() => wisdomThreads.get(instrumentId) ?? []);
  if (phase.state === "loading") return <div className="su-skeleton su-skeleton-wide" aria-busy="true" data-su-wisdom="loading" />;
  if (phase.state === "error") return <ErrorCard message={phase.message} onRetry={onRetry} />;
  const b = phase.value;
  const rows = b.rishi.persona_rows;
  const count = (g: WisdomGroup) => (g === "All" ? rows.length : rows.filter((r) => r.group === g).length);

  if (rows.length === 0) {
    return (
      <section className="rw" aria-label="Rishi Wisdom Council" data-su-wisdom="unavailable" data-su-wisdom-instrument={instrumentId}>
        <div className="rw-head"><div><div className="su-eyebrow">✦ Rishi Wisdom Council · Equities</div><h3 className="su-h2">Framework evaluations unavailable for {symbol}</h3></div></div>
        <div className="rw-filters" role="group" aria-label="Council group">
          {WISDOM_GROUPS.map((g) => <button key={g} type="button" className="rw-pill" aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
        <div className="su-unavail" role="status">No framework has been evaluated on {symbol}&apos;s observed data, so the council stays unavailable for it under every filter. Nothing from another stock is shown here.</div>
        <div className="rw-composer">
          <div className="rw-ask-bar"><input type="text" className="rw-ask-input" disabled aria-label="Ask a Rishi question" placeholder={`Ask a Rishi — unavailable for ${symbol}`} /><button type="button" className="rw-btn-council" disabled>Ask Full Council</button></div>
        </div>
      </section>
    );
  }

  const visible = group === "All" ? rows : rows.filter((r) => r.group === group);
  const primary = active !== "council" ? rows.find((r) => r.id === active) ?? visible[0] : visible[0];
  const pillarMean = mean(b.rishi.wisdom.scores.map(([, v]) => v));
  const personaMean = mean(rows.map((r) => r.score));
  const scored = rows.map((r) => r.score).filter((v): v is number => v !== null);

  const ask = async (mode: "single" | "council", q: string) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await postJson<WisdomAnswer>(`/api/v1/stocks/${encodeURIComponent(instrumentId)}/rishi-wisdom/ask`, {
        mode,
        persona_id: mode === "single" ? (primary?.id ?? null) : null,
        group,
        question: q,
      });
      if (answer.instrument_id !== instrumentId) return; // a reply for any other instrument is dropped, never rendered
      const next = [...(wisdomThreads.get(instrumentId) ?? []), { q, a: answer }];
      wisdomThreads.set(instrumentId, next);
      setThread(next);
      setQuestion("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The council could not answer right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rw" aria-label="Rishi Wisdom Council" data-su-wisdom="ready" data-su-wisdom-instrument={instrumentId} data-su-wisdom-count={rows.length}>
      <div className="rw-head">
        <div><div className="su-eyebrow">✦ Rishi Wisdom Council · {rows.length} evaluated framework{rows.length === 1 ? "" : "s"}</div><h3 className="su-h2">Ask the frameworks on {symbol}</h3></div>
        <span className="rw-tag">Educational lens · rule-based</span>
      </div>
      <div className="rw-tiles">
        <div className="rw-tile"><div className="rw-tile-label">5-pillar mean</div><div className="rw-tile-value">{pillarMean === null ? "—" : pillarMean.toFixed(1)}</div></div>
        <div className="rw-tile"><div className="rw-tile-label">Framework mean</div><div className="rw-tile-value">{personaMean === null ? "—" : personaMean.toFixed(1)}</div></div>
        <div className="rw-tile"><div className="rw-tile-label">Framework spread</div><div className="rw-tile-value">{scored.length ? (Math.max(...scored) - Math.min(...scored)).toFixed(1) : "—"}</div></div>
        <div className="rw-tile"><div className="rw-tile-label">Thread keyed by</div><div className="rw-tile-value rw-tile-id">{instrumentId}</div></div>
      </div>
      <p className="su-rail-note">Pillar and framework means are two different measures and are never blended into one score.</p>
      <div className="rw-contract" aria-label="Every answer carries five fields">
        <span>Every answer carries five fields:</span>
        {FIELDS.map(([, label]) => <span className="rw-chip" key={label}>{label}</span>)}
      </div>
      <div className="rw-filters" role="group" aria-label="Council group">
        {WISDOM_GROUPS.map((g) => <button key={g} type="button" className="rw-pill" aria-pressed={group === g} onClick={() => { setGroup(g); setActive("council"); }}>{g}{count(g) === 0 ? "" : ` (${count(g)})`}</button>)}
      </div>
      {visible.length === 0 ? <div className="su-unavail" role="status">No evaluated framework in the {group} group for {symbol}.</div> : null}
      <div className="rw-grid">
        {visible.map((r) => {
          const on = active === r.id;
          return (
            <button type="button" key={r.id} className={`rw-card${on ? " active" : ""}`} aria-pressed={on} data-su-persona={r.id} onClick={() => setActive(r.id)}>
              <span className="rw-card-head"><span className="rw-avatar">{r.initials}</span><span><span className="rw-name">{r.name}</span><span className="rw-sub">{r.group} · {r.title}</span></span></span>
              <span className="rw-title">{r.title}</span>
              <span className="rw-lens">{r.lens}</span>
              <span className="rw-foot"><span>Framework score</span><span className="rw-score">{r.score === null ? "—" : `${r.score}/100`}</span></span>
            </button>
          );
        })}
      </div>
      <div className="rw-composer">
        <div className="rw-chip-row">{PROMPTS.map((p) => <button type="button" key={p} className="rw-prompt" disabled={busy} onClick={() => void ask(active === "council" ? "council" : "single", p)}>{p}</button>)}</div>
        <div className="rw-ask-bar">
          <input type="text" className="rw-ask-input" aria-label="Ask a Rishi question" placeholder={`Ask ${primary?.name ?? "the council"} or the full council about ${symbol}…`} value={question} disabled={busy || visible.length === 0} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && question.trim()) void ask(active === "council" ? "council" : "single", question.trim()); }} />
          <button type="button" className="rw-btn-one" disabled={busy || visible.length === 0} onClick={() => void ask("single", question.trim())}>Ask {primary?.name ?? "a framework"}</button>
          <button type="button" className="rw-btn-council" disabled={busy || visible.length === 0} onClick={() => void ask("council", question.trim())}>Ask Full Council ({visible.length})</button>
        </div>
      </div>
      {notice ? <div className="su-unavail" role="status" data-su-wisdom-notice>{notice}</div> : null}
      {thread.length === 0 ? (
        <div className="rw-empty" data-su-wisdom-empty>No questions asked yet for {symbol} ({instrumentId})</div>
      ) : (
        <div className="rw-thread" data-su-wisdom-thread={thread.length}>
          {thread.map(({ q, a }, i) => (
            <div key={i} className="rw-exchange">
              <div className="rw-q">{q}</div>
              <div className="rw-reply">
                <div className="rw-reply-head"><strong>{a.speaker}</strong><span className="rw-tag">Rule-based lens</span></div>
                <p>{a.answer}</p>
                <FiveFields a={a} />
                {a.council_cards ? (
                  <div className="rw-council-grid">
                    {a.council_cards.map((c) => (
                      <div className="rw-council-card" key={c.name}>
                        <div className="rw-council-head"><div><strong>{c.name}</strong><div className="rw-sub">{c.group} · {c.title}</div></div><span className="rw-score">{c.score === null ? "—" : `${c.score}/100`}</span></div>
                        <p>{c.answer}</p>
                        <FiveFields a={c} />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="rw-disclaimer"><strong>Framework disclaimer:</strong> Responses apply published analytical frameworks to this stock&apos;s own data snapshot. They are not investment advice, and are not authored, reviewed or endorsed by any named individual.</div>
    </section>
  );
});

/** Every bundle-fed island behind ONE dynamic import (bundle ratchet): the page picks which by `kind`. */
export type SuInsightKind = "range" | "story" | "replay" | "chat" | "valuation" | "journal" | "pulse" | "xray" | "peers" | "wisdom";
export function SuInsightIsland({ kind, instrumentId, symbol }: { kind: SuInsightKind; instrumentId: string; symbol?: string }) {
  switch (kind) {
    case "journal": return <DecisionJournal instrumentId={instrumentId} symbol={symbol ?? instrumentId} />;
    case "range": return <SuRangeBox instrumentId={instrumentId} />;
    case "story": return <SuStoryStrip instrumentId={instrumentId} />;
    case "replay": return <SuReplayStrip instrumentId={instrumentId} />;
    case "chat": return <SuChatGate instrumentId={instrumentId} />;
    case "valuation": return <SuValuationExplorer instrumentId={instrumentId} />;
    case "pulse": return <SuPulseStrip instrumentId={instrumentId} />;
    case "xray": return <SuXray instrumentId={instrumentId} />;
    case "peers": return <SuPeerQuadrant instrumentId={instrumentId} />;
    case "wisdom": return <RishiWisdomCouncil instrumentId={instrumentId} symbol={symbol ?? instrumentId} />;
  }
}
