"use client";

// components/stocksUnified/SuDossierInsights.tsx — the dossier's bundle-fed
// islands (stocks-unified-v2 prototype: 52-week range track, the six-panel
// editorial strip, the intraday replay, and the Research Chat history gate).
// Loaded on demand (ssr:false) so none of it is in /stock/[symbol]'s
// first-load bundle; one shared bundle fetch serves every island.
//
// Every sentence here is DERIVED from the bundle's own observations; when an
// input is missing the panel says Unavailable — no panel is ever filled from
// another instrument, a fixture or a plausible phrase (FD-37 rule 1).
import { useEffect, useState, type ReactElement } from "react";
import { formatInr, impliedValuation } from "@/lib/stocksUnified/contract";
import { DecisionJournal } from "./DecisionJournal";
import { bundleGate, loadBundle, loadReplay } from "@/lib/stocksUnified/loaders";
import type { SuDossierBundle, SuReplayResponse } from "@/lib/stocksUnified/types";

type Phase<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "error"; message: string };

function useBundle(instrumentId: string): Phase<SuDossierBundle> {
  const [phase, setPhase] = useState<Phase<SuDossierBundle>>({ state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const ticket = bundleGate.begin(instrumentId);
    loadBundle(instrumentId, controller.signal).then(
      (value) => { if (bundleGate.isLatest(instrumentId, ticket)) setPhase({ state: "ready", value }); },
      (error: unknown) => {
        if (controller.signal.aborted) return; // superseded by a newer request — paint nothing
        if (!bundleGate.isLatest(instrumentId, ticket)) return;
        setPhase({ state: "error", message: error instanceof Error && error.name === "AbortError" ? "Request timed out" : "Dossier insights unavailable" });
      },
    );
    return () => controller.abort();
  }, [instrumentId]);
  return phase;
}

function Unavailable({ what }: { what: string }) {
  return <div className="su-unavail" role="status">{what} unavailable — nothing is shown in its place.</div>;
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

/** Every bundle-fed island behind ONE dynamic import (bundle ratchet): the page picks which by `kind`. */
export type SuInsightKind = "range" | "story" | "replay" | "chat" | "valuation" | "journal";
export function SuInsightIsland({ kind, instrumentId, symbol }: { kind: SuInsightKind; instrumentId: string; symbol?: string }) {
  switch (kind) {
    case "journal": return <DecisionJournal instrumentId={instrumentId} symbol={symbol ?? instrumentId} />;
    case "range": return <SuRangeBox instrumentId={instrumentId} />;
    case "story": return <SuStoryStrip instrumentId={instrumentId} />;
    case "replay": return <SuReplayStrip instrumentId={instrumentId} />;
    case "chat": return <SuChatGate instrumentId={instrumentId} />;
    case "valuation": return <SuValuationExplorer instrumentId={instrumentId} />;
  }
}
