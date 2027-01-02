"use client";

// components/stocksUnified/SnippetDrawer.tsx — the Quick Snippet slide-over on
// /stocks (stocks-unified-v2 prototype; spec §3B/§4). Loaded on demand, so it
// is never in /stocks' first-load bundle. One keyed snippet fetch through the
// shared loader (a hover prefetch is the same request); a superseded request
// paints nothing; failure shows Retry, never an infinite skeleton.
import { useEffect, useState } from "react";
import { Drawer } from "@/components/v81/Drawer";
import { formatInr } from "@/lib/stocksUnified/contract";
import { dossierHref, loadSnippet, snippetGate } from "@/lib/stocksUnified/loaders";
import type { SuSnippet } from "@/lib/stocksUnified/types";

export interface SnippetSubject {
  instrumentId: string;
  symbol: string;
  name: string;
  sector: string;
}

type Phase = { state: "loading" } | { state: "ready"; value: SuSnippet } | { state: "error"; message: string };

const pct = (v: number | null) => (v === null ? "Unavailable" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);

export function SnippetDrawer(props: SnippetDrawerProps) {
  // Retry remounts the body with a fresh "loading" phase (no setState inside an effect).
  const [tick, setTick] = useState(0);
  return <SnippetDrawerBody key={`${props.subject.instrumentId}:${tick}`} {...props} onRetry={() => setTick((t) => t + 1)} />;
}

interface SnippetDrawerProps {
  subject: SnippetSubject;
  onClose: () => void;
  onOpenDossier: (symbol: string) => void;
  pinned: boolean;
  onTogglePin: () => void;
}

function SnippetDrawerBody({ subject, onClose, onOpenDossier, pinned, onTogglePin, onRetry }: SnippetDrawerProps & { onRetry: () => void }) {
  const [phase, setPhase] = useState<Phase>({ state: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const ticket = snippetGate.begin(subject.instrumentId);
    loadSnippet(subject.instrumentId, controller.signal).then(
      (value) => { if (snippetGate.isLatest(subject.instrumentId, ticket)) setPhase({ state: "ready", value }); },
      (error: unknown) => {
        if (controller.signal.aborted) return; // superseded — paint nothing
        if (!snippetGate.isLatest(subject.instrumentId, ticket)) return;
        setPhase({ state: "error", message: error instanceof Error && error.name === "AbortError" ? "Request timed out" : "Snippet unavailable" });
      },
    );
    return () => controller.abort();
  }, [subject.instrumentId]);

  const title = (
    <div>
      <div className="su-eyebrow">{subject.sector} · {subject.symbol}</div>
      <h2 className="su-h2" id="su-snippet-title">{subject.name}</h2>
    </div>
  );

  return (
    <Drawer open onClose={onClose} title={title} titleId="su-snippet-title" width={440}>
      <div className="su-snippet" data-su-snippet={phase.state} data-su-subject={subject.symbol}>
        {phase.state === "loading" ? (
          <div className="su-skeleton" aria-busy="true" />
        ) : phase.state === "error" ? (
          <div className="su-error" role="alert">
            <span>{phase.message}</span>
            <button type="button" className="su-btn" onClick={onRetry}>Retry</button>
          </div>
        ) : (
          <>
            <p className="su-deck">{phase.value.deck}</p>
            <div className="su-kpis">
              <div className="su-kpi"><span>Price</span><b>{formatInr(phase.value.quote.value)}</b><small>{phase.value.quote.value !== null ? `${pct(phase.value.quote.chgPct)} · ${phase.value.quote.freshness.toLowerCase()}` : phase.value.quote.freshness}</small></div>
              <div className="su-kpi"><span>Trailing P/E</span><b>{phase.value.metrics.pe !== null ? `${phase.value.metrics.pe.toFixed(1)}x` : "—"}</b></div>
              <div className="su-kpi"><span>ROE</span><b>{phase.value.metrics.roe !== null ? `${phase.value.metrics.roe.toFixed(1)}%` : "—"}</b></div>
              <div className="su-kpi"><span>Market cap</span><b>{phase.value.metrics.mktCapCr !== null ? `₹${phase.value.metrics.mktCapCr.toLocaleString("en-IN")} Cr` : "—"}</b></div>
            </div>
            <div className="su-rail-note" data-su-metrics-state={phase.value.metrics.state}>
              {phase.value.metrics.state === "live" ? "Fundamentals: observed (delayed)." : phase.value.metrics.state === "seed" ? "Fundamentals: illustrative seed data — not an observation." : "Fundamentals unavailable."}
            </div>
            <div className="su-snippet-actions">
              <button type="button" className="su-btn su-btn-accent su-btn-wide" onClick={() => onOpenDossier(subject.symbol)} disabled={!phase.value.capabilities.hasChart && phase.value.metrics.state !== "live"}>
                Open full 9-section dossier →
              </button>
              <a className="su-btn" href={dossierHref(subject.symbol)}>Open in new tab</a>
              <button type="button" className="su-btn" onClick={onTogglePin} aria-pressed={pinned} data-su-pin={pinned ? "pinned" : "unpinned"}>
                {pinned ? `Pinned in My Brief ✓` : `Pin ${subject.symbol} to My Brief`}
              </button>
            </div>
            <ul className="su-caps" aria-label="What the dossier carries">
              <li>{phase.value.capabilities.hasChart ? "Price chart" : "No price chart mapping"}</li>
              <li>{phase.value.capabilities.hasReplay ? "Intraday replay" : "No intraday replay"}</li>
              <li>{phase.value.capabilities.hasPeers ? `${phase.value.capabilities.peerCount} peers listed` : "Fewer than 2 peers"}</li>
            </ul>
          </>
        )}
      </div>
    </Drawer>
  );
}
