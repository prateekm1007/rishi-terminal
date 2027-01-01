"use client";

/**
 * The Evidence tab (token: pulse-macro-deals-evidence, PR 3 of 3) —
 * the locked mockup's TAB 6, rebuilt on the broadsheet theme.
 *
 * The integrity contract, in customer-facing words: the manifesto
 * withholds its statistics (win rate, average forward return,
 * verified instances all render "—" — missing data, never zero,
 * never a fabricated performance number), and the 6-state freshness
 * table explains what LIVE / CACHED / ANNUAL OK / STALE / SIMULATED /
 * UNAVAILABLE mean with a REAL example computed from this snapshot.
 * A state with no instance answers an honest placeholder — never a
 * fabricated example. The old pane's internal bookkeeping vocabulary
 * is gone: this tab speaks to the customer.
 *
 * Deterministic: no clock in render (nowMs arrives as a prop), pure
 * derivations over the observed payloads.
 */
import { useMemo } from "react";
import { ScrollRegion } from "./ScrollRegion";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { evidencePanels } from "@/lib/pulse/storyboardPanels";
import {
  FRESHNESS_STATES,
  WITHHELD_STATISTICS,
  evidenceExamples,
} from "@/lib/pulse/evidenceStates";
import { annualBaselineRows, type MacroIndicatorLike, type WbPanelLike } from "@/lib/pulse/macroBrief";
import { buildYieldCurve, type QuoteLike } from "@/lib/pulse/yieldCurve";

/** The structural slice of the FX matrix the SIMULATED example counts. */
interface FxMatrixCount {
  sector: string;
}

export interface EvidenceTabProps {
  /** The page's /api/prices payload (per-symbol status is the wire's own claim). */
  prices: Record<string, { status?: string | null }> | null;
  /** The World Bank annual payload (the ANNUAL OK examples). */
  wbMacro: WbPanelLike | null;
  /** The yield-tenor quotes — the SAME curve the macro tab plots. */
  yieldQuotes: Record<string, QuoteLike | undefined> | null;
  /** One clock read per mount (never read during render). */
  nowMs: number;
  /** The freshness-filtered monthly indicators (the UNAVAILABLE examples). */
  indicators: readonly MacroIndicatorLike[];
  /** The published sensitivity matrix (the SIMULATED example's sector count). */
  fxMatrix: readonly FxMatrixCount[];
}

const STATE_TAG_CLASS: Record<string, string> = {
  LIVE: "pb-tag-live",
  CACHED: "pb-tag-cached",
  "ANNUAL OK": "pb-tag-cached",
  STALE: "pb-tag-stale",
  SIMULATED: "pb-tag-sim",
  UNAVAILABLE: "pb-tag-muted",
};

export function EvidenceTab({ prices, wbMacro, yieldQuotes, nowMs, indicators, fxMatrix }: EvidenceTabProps) {
  const examples = useMemo(
    () =>
      evidenceExamples({
        prices,
        annual: (() => {
          const rows = annualBaselineRows(wbMacro).filter((r) => r.observed);
          if (rows.length === 0) return null;
          return {
            year: rows.reduce<number | null>(
              (best, r) => (r.year !== null && (best === null || r.year > best) ? r.year : best),
              null,
            ),
            labels: rows.map((r) => r.label),
          };
        })(),
        yieldCurve: buildYieldCurve(yieldQuotes, nowMs),
        withdrawnIndicatorLabels: indicators
          .filter((i) => typeof i.value === "string" && i.value.trim() === "—")
          .map((i) => i.label),
        simulatedSectorCount: fxMatrix.length,
      }),
    [prices, wbMacro, yieldQuotes, nowMs, indicators, fxMatrix],
  );

  // v7 McCloud pass: the 3-panel freshness breakdown — rows per state
  // group counted from the SAME observed examples the freshness table renders
  // (a state with an observed example is one row; nothing is invented).
  const storyboardPanels = evidencePanels({ examples });

  return (
    <section className="pb-evidence" aria-label="Data confidence and evidence policy">
      <div className="pb-dateline">
        <span className="pb-mono">Data Confidence &amp; Evidence Policy</span>
        <span className="pb-tag pb-tag-cached">Per-Metric Provenance</span>
      </div>
      <h1 className="pb-headline">
        Every figure owns its own freshness state — never borrowed from a neighbor.
      </h1>
      <p className="pb-deck">
        Replaces the empty card wall with a clear, customer-friendly contract explaining what is
        live, cached, stale, or withheld on this snapshot.
      </p>

      {/* v7 McCloud pass: the 3-panel freshness breakdown rhythm. */}
      <Storyboard3 label="Evidence freshness breakdown in three visual panels" panels={storyboardPanels} />

      <div className="pb-manifesto">
        <blockquote>
          “Zero fabricated win rates: historical evidence statistics remain withheld until
          verified forward-return outcomes are recorded.”
        </blockquote>
        <p className="pb-mute" style={{ margin: 0 }}>
          Win rate: <strong className="pb-mono">{WITHHELD_STATISTICS.winRate ?? "—"}</strong>
          {" \u00B7 "}
          Average forward return:{" "}
          <strong className="pb-mono">{WITHHELD_STATISTICS.averageForwardReturn ?? "—"}</strong>
          {" \u00B7 "}
          Verified instances:{" "}
          <strong className="pb-mono">{WITHHELD_STATISTICS.verifiedInstances ?? "—"}</strong>
        </p>
      </div>

      <div className="pb-sec-rule-hair">
        <h3 className="pb-h3">Freshness states used across Market Pulse</h3>
        <ScrollRegion label="Freshness states table">
          <table className="pb-table">
            <thead>
              <tr>
                <th>State</th>
                <th>Meaning</th>
                <th>Example on This Snapshot</th>
              </tr>
            </thead>
            <tbody>
              {FRESHNESS_STATES.map((row) => (
                <tr key={row.state}>
                  <td>
                    <span className={`pb-tag ${STATE_TAG_CLASS[row.state] ?? "pb-tag-muted"}`}>
                      {row.state}
                    </span>
                  </td>
                  <td>{row.meaning}</td>
                  <td className="pb-mono">{examples[row.state]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="pb-figcaption">
          Examples are computed from what this page actually observes on the current snapshot; a
          state with no instance shows its honest placeholder, never a fabricated example.
        </p>
      </div>
    </section>
  );
}
