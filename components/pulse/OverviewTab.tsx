"use client";

/**
 * The Overview tab (token: pulse-shell-6tab, PR 1 of 3) — the owner-locked
 * editorial landing view. Everything renders from the observed snapshot:
 * the headline/deck/figure titles are COMPUTED by lib/pulse/overviewStory
 * (never hardcoded market claims); the 6-item tape is the same
 * single-snapshot set as the top ticker, reading the ONE observed-percent
 * extraction (#745, lib/pulse/overviewChange); the breadth block keeps
 * A/D ratio (adv ÷ dec) and Advance share (adv ÷ total) as separate
 * labeled truths; the sector count excludes the NIFTY 50 benchmark.
 *
 * The three economist reads render inside a collapsible <details> drawer,
 * labelled SIMULATED PERSONA per the existing conventions — an illustrative
 * read of observed values, not a real person's view and not advice.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { EconomistLens } from "@/components/v81/EconomistLens";
import { LensReads } from "@/components/pulse/LensReads";
import { parseLensKey } from "@/lib/economistLens";
import { OverviewSectorChart } from "@/components/pulse/OverviewSectorChart";
import { Storyboard3, splitDiagram, zeroDiagram } from "./Storyboard3";
import { lensReads, type LensContext, type LensKey } from "@/lib/pulse/lens";
import {
  constituentBreadthFace,
  longIstStamp,
  overviewStory,
  quoteChangePct,
  quotePrice,
  sectorBreadthCounts,
  signedPct,
  tapeAsOf,
  tapePct,
  type StoryQuote,
} from "@/lib/pulse/overviewStory";

/** The single-snapshot tape — the same six the top ticker carries. */
const TAPE: ReadonlyArray<{ sym: string; label: string; dp: number; usd?: boolean }> = [
  { sym: "NIFTY50", label: "NIFTY 50", dp: 2 },
  { sym: "SENSEX", label: "SENSEX", dp: 2 },
  { sym: "SPX", label: "S&P 500", dp: 2 },
  { sym: "USD/INR", label: "USD/INR", dp: 4 },
  { sym: "GOLD", label: "GOLD", dp: 2, usd: true },
  { sym: "BTC", label: "BTC", dp: 2, usd: true },
];

function fmtLevel(v: number | null, dp: number, usd?: boolean): string {
  if (v === null) return "—";
  return `${usd ? "$" : ""}${v.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

/** The slice of the breadth payload the Overview reads (structural — the
 * page passes its live-fetched payload; nothing is invented here). */
interface BreadthLike {
  sectors?: Array<{ sector: string; changePct?: number | string | null }> | null;
  equityBreadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  breadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  generatedAt?: string | null;
}

interface BlocksLike {
  count?: number | null;
  timestamp?: string | null;
}

export interface OverviewTabProps {
  prices: Readonly<Record<string, StoryQuote>> | null;
  breadth: BreadthLike | null;
  blocks: BlocksLike | null;
  mood: { label: string; score: number | null };
  breadthStatus?: string | null;
  /** Optional controlled lens (the createElement test form). Unset: the tab
   *  owns the choice and persists it under economyPlus.activeLens — the
   *  chooser lives inside the lenses drawer (pulse-remove-legacy-board). */
  activeLens?: LensKey;
  lensContext: LensContext;
}

export function OverviewTab({
  prices,
  breadth,
  blocks,
  mood,
  breadthStatus,
  activeLens: activeLensProp,
  lensContext,
}: OverviewTabProps) {
  const [lensChoice, setLensChoice] = useState<LensKey>("none");
  // The saved lens is read once after mount (never during SSR, so the first
  // byte matches the hydrated tree) and written back on every change.
  useEffect(() => {
    try {
      setLensChoice(parseLensKey(window.localStorage.getItem("economyPlus.activeLens")));
    } catch {}
  }, []);
  useEffect(() => {
    try { window.localStorage.setItem("economyPlus.activeLens", lensChoice); } catch {}
  }, [lensChoice]);
  const activeLens = activeLensProp ?? lensChoice;
  const quote = (sym: string): StoryQuote | null => (prices?.[sym] as StoryQuote | undefined) ?? null;
  const sectors: Array<{ sector: string; changePct?: number | string | null }> = Array.isArray(breadth?.sectors)
    ? breadth.sectors
    : [];
  const story = overviewStory({
    sectors,
    niftyChangePct: quoteChangePct(quote("NIFTY50")),
    spxChangePct: quoteChangePct(quote("SPX")),
  });
  const sectorCounts = sectorBreadthCounts(sectors);
  // The constituent breadth face prefers the NIFTY-50 constituent counts;
  // the sector-index classification is the named fallback basis.
  const breadthFace =
    constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth);
  const breadthBasis = constituentBreadthFace(breadth?.equityBreadth)
    ? "NIFTY-50 constituents"
    : constituentBreadthFace(breadth?.breadth)
      ? "sector indices"
      : null;
  const goldPct = quoteChangePct(quote("GOLD"));
  const wtiPct = quoteChangePct(quote("WTI"));
  const spxPct = quoteChangePct(quote("SPX"));
  const dealCount = typeof blocks?.count === "number" ? blocks.count : null;
  const reads = lensReads(lensContext);
  // ── v7 storyboard (token: pulse-v7-storyboard): the three-panel opening
  // strip, derived from the SAME observed snapshot this tab renders — the
  // mockup's exemplar figures are never typed here. A missing observation
  // renders "—" and drops the decorative diagram (C36).
  const chgTone = (p: number | null) => (p === null ? "pb-mute" : p >= 0 ? "pb-up" : "pb-down");
  const niftyPctSb = quoteChangePct(quote("NIFTY50"));
  const advSharePctSb =
    breadthFace && breadthFace.total > 0 ? (breadthFace.advances / breadthFace.total) * 100 : null;
  // The dateline stamp is the NEWEST observation time on the tape — never the
  // wall clock (rule 18) and never "now" dressed as an observation (C35).
  // No timestamped observation -> null -> "—".
  const snapshotStamp: string | null = TAPE.reduce<string | null>((best, t) => {
    const q = quote(t.sym);
    const iso: string | null | undefined = q?.observedAt ?? q?.lastUpdated;
    const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
    if (typeof iso !== "string" || !Number.isFinite(ms)) return best;
    const bestMs = best === null ? -Infinity : Date.parse(best);
    return ms > bestMs ? iso : best;
  }, null);

  return (
    <section className="pb-overview" aria-label="Market Pulse overview">
      <div className="pb-dateline">
        <span className="pb-mono">Market Pulse · Overview</span>
        <span className="pb-tag pb-tag-cached">Single Snapshot</span>
        <span className="pb-mute">{longIstStamp(snapshotStamp) ?? "—"}</span>
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* v7 Scott McCloud opening strip — three hairline panels, one observed
          stat each; panels 02/03 deep-link to the Global desk. */}
      <Storyboard3
        label="Morning session in three visual panels"
        panels={[
          {
            kicker: "India Equities",
            stat: tapePct(niftyPctSb),
            statClass: chgTone(niftyPctSb),
            copy: breadthFace
              ? `${breadthFace.advances} advancing vs ${breadthFace.declines} declining (${breadthBasis ?? "observed universe"}).`
              : "Constituent advance/decline counts are not observed yet — nothing is estimated.",
            diagram: advSharePctSb === null ? null : splitDiagram(advSharePctSb, "up"),
          },
          {
            kicker: "US Repricing",
            stat: tapePct(spxPct),
            statClass: chgTone(spxPct),
            copy:
              spxPct === null
                ? "The S&P 500 day change is not observed right now."
                : "The overnight US session's headline move on this snapshot — the full roster sits on the Global desk.",
            diagram: zeroDiagram(spxPct),
            href: "/pulse?tab=global",
          },
          {
            kicker: "Real Assets",
            stat: tapePct(wtiPct),
            statClass: chgTone(wtiPct),
            copy:
              wtiPct === null
                ? "WTI day change not observed on this snapshot."
                : goldPct === null
                  ? "WTI crude is the commodity desk's headline mover on this snapshot."
                  : `WTI crude and gold (${signedPct(goldPct)}) pace the commodity desk.`,
            diagram: zeroDiagram(wtiPct),
            href: "/pulse?tab=global",
          },
        ]}
      />

      {/* 6-item single-snapshot tape — matches the top ticker's change channel */}
      <div className="pb-tape">
        {TAPE.map((t) => {
          const q = quote(t.sym);
          const level = quotePrice(q);
          const pct = quoteChangePct(q);
          const toneCls = pct === null ? "pb-mute" : pct > 0 ? "pb-up" : pct < 0 ? "pb-down" : "pb-mute";
          return (
            <div className="pb-tape-item" key={t.sym}>
              <p className="pb-tape-name">{t.label}</p>
              <p className="pb-tape-price">{fmtLevel(level, t.dp, t.usd)}</p>
              <p className={`pb-tape-chg ${toneCls}`}>{tapePct(pct)}</p>
              <p className="pb-tape-asof">{tapeAsOf(q?.observedAt ?? q?.lastUpdated) ?? "—"}</p>
            </div>
          );
        })}
      </div>

      <div className="pb-split">
        <div className="pb-rule-top">
          <h3 className="pb-h3">What moved the tape, and what stays withheld</h3>
          <p className="pb-p">
            {story.leader && story.laggard
              ? `${story.leader.name} (${signedPct(story.leader.changePct)}) and${
                  story.runnerUp ? ` ${story.runnerUp.name} (${signedPct(story.runnerUp.changePct)})` : ""
                } led the observed sector rows while ${story.laggard.name} (${signedPct(
                  story.laggard.changePct,
                )}) lagged.`
              : "No sector move is observed in the current payload — nothing is estimated."}{" "}
            Figures render as observations land; monthly macro regime and forward-return statistics stay
            honestly withheld until datable sources land.
          </p>

          <div className="pb-cols-3" style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--pb-hair)" }}>
            <div>
              <h3 className="pb-h3">Global divergence</h3>
              <p className="pb-p">
                {spxPct === null
                  ? "The S&P 500 day change is not observed right now."
                  : `S&P 500 ${signedPct(spxPct)} on the observed snapshot.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=global">Open Global →</Link>
              </p>
            </div>
            <div>
              <h3 className="pb-h3">Commodities &amp; crypto</h3>
              <p className="pb-p">
                {goldPct === null ? "Gold day change not observed." : `Gold ${signedPct(goldPct)}.`}{" "}
                {wtiPct === null ? "WTI day change not observed." : `WTI ${signedPct(wtiPct)}.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=global">World markets →</Link>
              </p>
            </div>
            <div>
              <h3 className="pb-h3">Big money moves</h3>
              <p className="pb-p">
                {dealCount === null
                  ? "Block-deal count not observed yet."
                  : `${dealCount} NSE block deal${dealCount === 1 ? "" : "s"} in the latest provider observation.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=deals">Block Deals →</Link>
              </p>
            </div>
          </div>
        </div>

        <aside className="pb-side">
          <h3 className="pb-h3">Nifty 50 breadth &amp; mood</h3>
          {breadthFace === null ? (
            <p className="pb-p">
              No advance/decline observation in the current payload — nothing is estimated. The A/D ratio and
              advance share render when constituent counts land.
            </p>
          ) : (
            <>
              <p className="pb-mute" style={{ fontSize: 13 }}>
                {breadthFace.advances} advancing · {breadthFace.declines} declining · {breadthFace.unchanged} unchanged
              </p>
              {/* C36: the counts above come from ONE named universe. When NSE disclosed no
                  NIFTY-50 constituent counts the face falls back to the sector-index
                  classification — that substitution is stated here, never implied. */}
              {breadthBasis !== null && (
                <p className="pb-kpi-sub" style={{ marginTop: 4 }}>
                  Basis:{" "}
                  {breadthBasis === "sector indices"
                    ? "sector indices (NIFTY-50 constituent counts not disclosed)"
                    : "NIFTY-50 constituents"}
                </p>
              )}
              <div className="pb-breadth-grid">
                <div>
                  <p className="pb-kpi-val">{breadthFace.adRatio === null ? "—" : breadthFace.adRatio.toFixed(2)}</p>
                  <p className="pb-kpi-sub">A/D ratio ({breadthFace.advances} ÷ {breadthFace.declines})</p>
                </div>
                <div>
                  <p className="pb-kpi-val">
                    {breadthFace.advanceShare === null ? "—" : `${Math.round(breadthFace.advanceShare * 100)}%`}
                  </p>
                  <p className="pb-kpi-sub">Advance share ({breadthFace.advances} ÷ {breadthFace.total})</p>
                </div>
              </div>
              <div className="pb-breadth-bar" aria-hidden="true">
                <div className="pb-seg-adv" style={{ width: `${(breadthFace.advances / breadthFace.total) * 100}%` }} />
                <div className="pb-seg-dec" style={{ width: `${(breadthFace.declines / breadthFace.total) * 100}%` }} />
              </div>
              <div className="pb-mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span className="pb-up">Advancing {breadthFace.advances}</span>
                <span className="pb-down">Declining {breadthFace.declines}</span>
              </div>
            </>
          )}
          <p className="pb-p" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--pb-hair)" }}>
            <strong>
              Market Mood: {mood.score === null ? "—" : `${mood.score} / 100 · ${mood.label}`}
            </strong>
            <br />
            Sectors:{" "}
            {breadth === null ? (
              // No payload is not a zero session (rule 16): the count is withheld, not 0/0.
              "— (no sector observation in the current payload)"
            ) : (
              <>
                <span className="pb-up pb-mono">{sectorCounts.advancing} up</span> ·{" "}
                <span className="pb-down pb-mono">{sectorCounts.declining} down</span>
                {sectorCounts.unobserved > 0 ? (
                  <>
                    {" "}
                    · <span className="pb-mono">{sectorCounts.unobserved} unobserved</span>
                  </>
                ) : null}{" "}
                (NIFTY 50 excluded as benchmark, never counted as a sector).
              </>
            )}
            <br />
            <Link className="pb-jump" href="/pulse?tab=sectors" style={{ marginTop: 6 }}>See sector rotation →</Link>
          </p>
        </aside>
      </div>

      <OverviewSectorChart
        sectors={sectors}
        title={story.chartTitle}
        status={breadthStatus}
        generatedAt={typeof breadth?.generatedAt === "string" ? breadth.generatedAt : null}
      />

      <details className="pb-lenses">
        <summary>
          <span>How 3 economic lenses read this tape</span>
          <span className="pb-mono" style={{ fontSize: 12, color: "var(--pb-accent-text)" }}>
            Expand · Simulated personas
          </span>
        </summary>
        <div className="pb-lenses-grid">
          {/* Simulated personas: an illustrative read of observed values —
              not a real person's view and not advice. The chooser lives here,
              beside the reads it reframes (the page-level strip is gone). */}
          <div className="pb-lens-picker">
            <EconomistLens value={activeLens} onChange={setLensChoice} simulated={false} />
          </div>
          <LensReads reads={reads} lens={activeLens} />
        </div>
      </details>
    </section>
  );
}
