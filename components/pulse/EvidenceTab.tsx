"use client";

/**
 * The Evidence tab (token: pulse-macro-deals-evidence, PR 3 of 3; v7 upgrade
 * token: pulse-v7-tables-explorers) — the locked mockup's TAB 6, rebuilt on
 * the broadsheet theme.
 *
 * The integrity contract, in customer-facing words: the manifesto
 * withholds its statistics (win rate, average forward return,
 * verified instances all render "—" — missing data, never zero,
 * never a fabricated performance number), and the freshness explorer
 * explains what LIVE / CACHED / ANNUAL OK / STALE / SIMULATED /
 * UNAVAILABLE mean with rows computed from this snapshot. The old pane's
 * internal bookkeeping vocabulary is gone: this tab speaks to the customer.
 *
 * v7: the **freshness explorer** — one roster row per series the snapshot
 * actually observes, each under its OWN source's state (lib/pulse/
 * evidenceStates.ts `evidenceRoster`); state pills with live counts (ALL +
 * the six modelled states — a count is the number of rows that pill renders,
 * recomputed under the search); a search box with Clear and an honest
 * empty-state row; the `&ev=` deep link (the state filter lives in the URL,
 * read through next/navigation, null-safe without a router, and is written
 * only in event handlers). The storyboard panels jump to a state filter
 * from this side — the storyboard builder is not this token's file, so the
 * `data-ev-jump` attribute is set on the rendered panels after mount.
 *
 * Deterministic: no clock in render (nowMs arrives as a prop), pure
 * derivations over the observed payloads.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ScrollRegion } from "./ScrollRegion";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { evidencePanels } from "@/lib/pulse/storyboardPanels";
import {
  EVIDENCE_STATE_FILTERS,
  FRESHNESS_STATES,
  WITHHELD_STATISTICS,
  evidenceCounts,
  evidenceExamples,
  evidenceRoster,
  filterEvidenceRows,
  parseEvidenceState,
  type EvidenceStateFilter,
} from "@/lib/pulse/evidenceStates";
import { annualBaselineRows, type MacroIndicatorLike, type WbPanelLike } from "@/lib/pulse/macroBrief";
import { buildYieldCurve, type QuoteLike } from "@/lib/pulse/yieldCurve";
import "../../app/pulse/pulse-v7-tables.css";

/** The structural slice of the FX matrix the SIMULATED example counts. */
interface FxMatrixCount {
  sector: string;
}

export interface EvidenceTabProps {
  /** The page's /api/prices payload (per-symbol status is the wire's own claim; stamps are the entry's own). */
  prices: Record<string, { status?: string | null; observedAt?: string | null; lastUpdated?: string | null } | null> | null;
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

/** The storyboard panels' state filters, in panel order (the mockup's data-ev-jump). */
const STORYBOARD_EV_JUMPS: readonly EvidenceStateFilter[] = ["CACHED", "STALE", "UNAVAILABLE"];

export function EvidenceTab({ prices, wbMacro, yieldQuotes, nowMs, indicators, fxMatrix }: EvidenceTabProps) {
  // The URL is the one source of truth for the state filter (the &ev= deep
  // link, the desk palette and the storyboard panels all write it).
  const params = useSearchParams();
  const stateFilter = parseEvidenceState(params?.get("ev"));
  const [query, setQuery] = useState("");
  const storyboardRef = useRef<HTMLDivElement>(null);

  // The URL is written only from event handlers (hydration-safe).
  function setUrlParam(key: string, value: string | null) {
    try {
      const next = new URLSearchParams(window.location.search);
      if (value === null) next.delete(key);
      else next.set(key, value);
      const qs = next.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    } catch {}
  }

  // The storyboard's panels jump to a state filter (the mockup's
  // data-ev-jump, in panel order); the attribute is set on the rendered
  // panels after mount — the builder is not this token's file.
  useEffect(() => {
    storyboardRef.current?.querySelectorAll<HTMLElement>(".sb-panel").forEach((el, i) => {
      const jump = STORYBOARD_EV_JUMPS[i];
      if (jump) el.setAttribute("data-ev-jump", jump);
    });
  }, []);

  const curve = useMemo(() => buildYieldCurve(yieldQuotes, nowMs), [yieldQuotes, nowMs]);
  const annual = useMemo(() => {
    const rows = annualBaselineRows(wbMacro).filter((r) => r.observed);
    if (rows.length === 0) return null;
    return {
      year: rows.reduce<number | null>(
        (best, r) => (r.year !== null && (best === null || r.year > best) ? r.year : best),
        null,
      ),
      labels: rows.map((r) => r.label),
    };
  }, [wbMacro]);
  const withdrawnIndicatorLabels = useMemo(
    () =>
      indicators
        .filter((i) => typeof i.value === "string" && i.value.trim() === "—")
        .map((i) => i.label),
    [indicators],
  );

  const examples = useMemo(
    () =>
      evidenceExamples({
        prices,
        annual,
        yieldCurve: curve,
        withdrawnIndicatorLabels,
        simulatedSectorCount: fxMatrix.length,
      }),
    [prices, annual, curve, withdrawnIndicatorLabels, fxMatrix],
  );

  // v7: the explorer's roster — one row per observed series under its own state.
  const roster = useMemo(
    () =>
      evidenceRoster({
        prices,
        annual,
        yieldCurve: curve,
        withdrawnIndicatorLabels,
        simulatedSectorCount: fxMatrix.length,
      }),
    [prices, annual, curve, withdrawnIndicatorLabels, fxMatrix],
  );
  // The pill counts follow the search (faceted); ALL is the roster the search leaves.
  const counts = evidenceCounts(filterEvidenceRows(roster, "ALL", query));
  const visible = filterEvidenceRows(roster, stateFilter, query);

  // v7 McCloud pass: the 3-panel freshness breakdown — rows per state
  // group counted from the SAME observed examples the explorer renders
  // (a state with an observed example is one row; nothing is invented).
  const storyboardPanels = evidencePanels({ examples });

  const emptyLine =
    query.trim() === ""
      ? `No evidence row matches state "${stateFilter}" on this snapshot — nothing is invented.`
      : `No evidence row matches "${query.trim()}" in state "${stateFilter}".`;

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

      {/* v7 McCloud pass: the 3-panel freshness breakdown rhythm. Each panel
          also filters the explorer below to its state group. */}
      <div
        ref={storyboardRef}
        data-ev-storyboard=""
        onClick={(e) => {
          const jump = (e.target as HTMLElement).closest("[data-ev-jump]")?.getAttribute("data-ev-jump") ?? null;
          if (jump === null) return;
          setUrlParam("ev", parseEvidenceState(jump) === "ALL" ? null : jump);
          document.getElementById("evidencePills")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      >
        <Storyboard3 label="Evidence freshness breakdown in three visual panels" panels={storyboardPanels} />
      </div>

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
        <div className="pb-toolbar-row" style={{ marginTop: 0 }}>
          <h2>Snapshot freshness explorer</h2>
          <div className="pb-search-wrap">
            <input
              type="text"
              className="pb-search-input"
              id="evidenceSearch"
              placeholder="Search metric, source, or rule…"
              aria-label="Search the freshness explorer"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className="pb-btn-clear"
              id="clearEvidenceSearch"
              onClick={() => {
                setQuery("");
                document.getElementById("evidenceSearch")?.focus();
              }}
            >
              Clear
            </button>
          </div>
        </div>
        <div className="pb-pill-row" id="evidencePills">
          {EVIDENCE_STATE_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              className={`pb-pill ${stateFilter === st ? "active" : ""}`}
              data-state={st}
              aria-pressed={stateFilter === st}
              onClick={() => setUrlParam("ev", st === "ALL" ? null : st)}
            >
              {st === "ALL" ? `All (${counts.ALL})` : `${st} (${counts[st]})`}
            </button>
          ))}
        </div>
        <ScrollRegion label="Freshness explorer table">
          <table className="pb-table">
            <thead>
              <tr>
                <th>State</th>
                <th>Metric / Series</th>
                <th>Observed</th>
                <th>Policy Rule</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={4} className="pb-mute pb-empty-row">
                    {emptyLine}
                  </td>
                </tr>
              ) : (
                visible.map((r, i) => (
                  <tr key={`${r.state}-${r.item}-${i}`}>
                    <td>
                      <span className={`pb-tag ${STATE_TAG_CLASS[r.state] ?? "pb-tag-muted"}`}>{r.state}</span>
                    </td>
                    <td>
                      <strong>{r.item}</strong>
                    </td>
                    <td className="pb-mono pb-mute" style={{ fontSize: 12.5 }}>
                      {r.observed}
                    </td>
                    <td>{r.rule}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="pb-figcaption">
          Each row is a series this page actually observes on the current snapshot, filed under the
          freshness state its own source carries; a pill&rsquo;s count is the number of rows it shows.
          A state with no instance shows a count of 0 — never a fabricated example. The six states:{" "}
          {FRESHNESS_STATES.map((s) => s.state).join(" · ")}.
        </p>
      </div>
    </section>
  );
}
