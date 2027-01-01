"use client";

/**
 * The Sectors tab (token: pulse-global-sectors, PR 2 of 3) — the merged
 * Breadth + Rotation tab of the locked mockup. The former two panes (a
 * rotation pane with a withdrawn philosopher table, and a breadth pane
 * with its own sector table) become ONE tab:
 *
 *   - the KPI strip: Sector Advancing / Sector Declining (sign counts over
 *     the NSE sector rows with the NIFTY 50 benchmark EXCLUDED, so 9 up /
 *     1 down reconciles to the 10 sector indices — never 10/1), plus
 *     Nifty-50 A/D Ratio (advances ÷ declines) and Advance Share
 *     (advances ÷ total) as separate labeled truths (#742's vocabulary —
 *     the two formulas are never aliased);
 *   - the SIMULATED four-quadrant rotation map — RRGChart, which renders
 *     #745's board builder and its ONE collision-free label layout; this
 *     tab deliberately does not implement a second layout engine;
 *   - ONE sortable sector table with the NIFTY 50 (Benchmark) row
 *     separated from the sector rows.
 *
 * Every value renders from the observed breadth payload; a missing
 * observation renders "—" and propagates (C36).
 */
import { useState } from "react";
import { RRGChart } from "@/components/pulse/RRGChart";
import { ScrollRegion } from "@/components/pulse/ScrollRegion";
import { Storyboard3, splitDiagram, rangeDiagram } from "./Storyboard3";
import {
  constituentBreadthFace,
  sectorBreadthCounts,
  signedPct,
  tapePct,
} from "@/lib/pulse/overviewStory";
import { sectorsStory } from "@/lib/pulse/tabStories";

/** A sector-index row as the breadth wire serves it (numeric fields are
 *  number-or-null — the zod-validated NSE payload; a missing observation
 *  is null, never zero). */
export interface SectorIndexRow {
  sector: string;
  last?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  prevClose?: number | null;
  changePct?: number | null;
}

/** The slice of the breadth payload the Sectors tab reads. */
export interface SectorsBreadth {
  sectors?: SectorIndexRow[] | null;
  equityBreadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  breadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  generatedAt?: string | null;
}

export interface SectorsTabProps {
  breadth: SectorsBreadth | null;
  breadthStatus?: string | null;
}

type SortKey = "name" | "last" | "chg";

function finite(v: number | string | null | undefined): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** en-IN grouping at 2dp — the table's level face; null renders "—". */
function fmtLevel(v: number | string | null | undefined): string {
  const n = finite(v);
  return n === null ? "—" : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function SectorsTab({ breadth, breadthStatus }: SectorsTabProps) {
  const [sortKey, setSortKey] = useState<SortKey>("chg");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);

  const rows: SectorIndexRow[] = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
  // The benchmark is not a sector: excluded from every count and from the
  // sortable body, rendered as its own separated row (the mockup's
  // "bench-row" — the (Benchmark) suffix is structural, not a value).
  const benchRow = rows.find((s) => s.sector === "NIFTY 50") ?? null;
  const sectorRows = rows.filter((s) => s.sector !== "NIFTY 50");

  const sectorCounts = sectorBreadthCounts(rows);
  // The headline and deck (pulse-remove-legacy-board) — from the SECTOR rows
  // only (the benchmark is already excluded above); nothing observed withholds.
  const story = sectorsStory(sectorRows.map((s) => ({ name: s.sector, changePct: finite(s.changePct) })));
  // No payload is not an empty session (rule 16): every count is withheld, not 0.
  const noPayload = breadth === null;
  // The constituent face prefers the NIFTY-50 constituent counts; the
  // sector-index classification is the named fallback basis (the Overview
  // tab reads the same face — one formula per label across the page).
  const face = constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth);
  const breadthBasis = constituentBreadthFace(breadth?.equityBreadth)
    ? "NIFTY-50 constituents"
    : constituentBreadthFace(breadth?.breadth)
      ? "sector indices"
      : null;

  // The observed laggard names the declining cell's sub line (only when it
  // actually declined — a positive laggard is not a decline).
  const observedSorted = sectorRows
    .map((s) => ({ name: s.sector, changePct: finite(s.changePct) }))
    .filter((s): s is { name: string; changePct: number } => s.changePct !== null)
    .sort((a, b) => a.changePct - b.changePct);
  const laggard = observedSorted[0] ?? null;

  // ── v7 storyboard (token: pulse-v7-storyboard): leaders / breadth / laggard
  // panels over the observed sector rows — the range position reads each
  // row's OWN OHLC print, never a typed number (C36 withholds when the
  // payload lacks the band).
  const rangePosOf = (s: SectorIndexRow): number | null => {
    const last = finite(s.last);
    const high = finite(s.high);
    const low = finite(s.low);
    if (last === null || high === null || low === null || high - low <= 0) return null;
    return Math.max(0, Math.min(100, ((last - low) / (high - low)) * 100));
  };
  const sbLeader = observedSorted[observedSorted.length - 1] ?? null;
  const sbLaggard = laggard;
  const leaderRange = sbLeader ? rangePosOf(sectorRows.find((s) => s.sector === sbLeader.name)!) : null;
  const laggardRow = sbLaggard ? sectorRows.find((s) => s.sector === sbLaggard.name) ?? null : null;
  const laggardRange = laggardRow ? rangePosOf(laggardRow) : null;
  const rangeRows = sectorRows.filter((s) => rangePosOf(s) !== null);
  const nearHigh = rangeRows.filter((s) => (rangePosOf(s) as number) >= 85).length;
  const advSharePctSb =
    !noPayload && sectorCounts.total > 0 ? (sectorCounts.advancing / sectorCounts.total) * 100 : null;
  const chgToneSb = (p: number | null) => (p === null ? "pb-mute" : p >= 0 ? "pb-up" : "pb-down");

  const onSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 1 ? -1 : 1));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? 1 : -1);
    }
  };

  // Deterministic sort: observed values only; a row without the sort's
  // input sorts last regardless of direction (unobserved is not zero).
  const sorted = [...sectorRows].sort((a, b) => {
    if (sortKey === "name") return a.sector.localeCompare(b.sector) * sortDir;
    const av = sortKey === "chg" ? finite(a.changePct) : finite(a.last);
    const bv = sortKey === "chg" ? finite(b.changePct) : finite(b.last);
    if (av === null && bv === null) return a.sector.localeCompare(b.sector);
    if (av === null) return 1;
    if (bv === null) return -1;
    return (av - bv) * sortDir;
  });

  const ariaSortFor = (key: SortKey): "ascending" | "descending" | undefined =>
    sortKey === key ? (sortDir === 1 ? "ascending" : "descending") : undefined;

  const headerCell = (key: SortKey, label: string, right = false) => (
    <th
      className={`pb-sortable${right ? " r" : ""}`}
      scope="col"
      aria-sort={ariaSortFor(key)}
      onClick={() => onSort(key)}
    >
      {label} ↕
    </th>
  );

  const rowCells = (s: SectorIndexRow, displayName?: string) => {
    const pct = finite(s.changePct);
    const tone = pct === null ? "pb-mute" : pct > 0 ? "pb-up" : pct < 0 ? "pb-down" : "pb-mute";
    return (
      <>
        <td>
          <strong>{displayName ?? s.sector}</strong>
        </td>
        <td className="r pb-mono">{fmtLevel(s.last)}</td>
        <td className={`r pb-mono ${tone}`} style={{ fontWeight: 700 }}>
          {signedPct(pct)}
        </td>
        <td className="r pb-mono">{fmtLevel(s.open)}</td>
        <td className="r pb-mono">{fmtLevel(s.high)}</td>
        <td className="r pb-mono">{fmtLevel(s.low)}</td>
        <td className="r pb-mono">{fmtLevel(s.prevClose)}</td>
      </>
    );
  };

  return (
    <section className="pb-sectors" aria-label="NSE sector breadth and relative positioning">
      <div className="pb-dateline">
        <span className="pb-mono">NSE Sector Breadth &amp; Relative Positioning</span>
        <span className={`pb-tag ${noPayload ? "pb-tag-muted" : "pb-tag-cached"}`}>
          {noPayload ? "UNAVAILABLE" : `${sectorCounts.total} Sectors + Benchmark`}
        </span>
        {breadthStatus ? <span className={`pb-tag ${breadthStatus === "LIVE" ? "pb-tag-live" : "pb-tag-cached"}`}>{breadthStatus}</span> : null}
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* v7 Scott McCloud opening strip — leaders / breadth-range / laggard,
          each panel one observed stat over this tab's own breadth payload. */}
      <Storyboard3
        label="Sector conviction in three visual panels"
        panels={[
          {
            kicker: "Leaders",
            stat: sbLeader ? tapePct(sbLeader.changePct) : "—",
            statClass: sbLeader ? chgToneSb(sbLeader.changePct) : "pb-mute",
            copy: sbLeader
              ? `${sbLeader.name} leads the observed sector rows${
                  leaderRange !== null ? `, closing at ${Math.round(leaderRange)}% of its day range` : ""
                }.`
              : "No sector change is observed in the current payload — nothing is estimated.",
            diagram: rangeDiagram(leaderRange, false),
          },
          {
            kicker: "Breadth / Range",
            stat: noPayload ? "—" : `${sectorCounts.advancing} / ${sectorCounts.total}`,
            statClass: noPayload ? "pb-mute" : "pb-up",
            copy:
              noPayload
                ? "No sector observation in the current payload — nothing is estimated."
                : rangeRows.length > 0
                  ? `${nearHigh} of ${rangeRows.length} observed sectors closed at ≥ 85% of their day range.`
                  : "Sector OHLC bands are not disclosed in this payload — the advancing count stands alone.",
            diagram: advSharePctSb === null ? null : splitDiagram(advSharePctSb, "up"),
          },
          {
            kicker: "Lone Laggard",
            stat: sbLaggard ? tapePct(sbLaggard.changePct) : "—",
            statClass: sbLaggard ? chgToneSb(sbLaggard.changePct) : "pb-mute",
            copy: sbLaggard
              ? sbLaggard.changePct < 0
                ? `${sbLaggard.name} stands alone below zero${
                    laggardRange !== null ? `, closing at ${Math.round(laggardRange)}% of its day band` : ""
                  }.`
                : `No sector declined in the observed set — ${sbLaggard.name} sits at the bottom of a green board.`
              : "No sector change is observed in the current payload — nothing is estimated.",
            diagram: laggardRow && laggardRange !== null ? rangeDiagram(laggardRange, sbLaggard!.changePct < 0) : null,
          },
        ]}
      />

      {/* The KPI strip — the two breadth truths as separate labeled metrics
          (#742: A/D ratio is advances ÷ declines; advance share is advances
          ÷ total; the sector counts exclude the benchmark). */}
      <div className="pb-kpi-strip">
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Sector Advancing</p>
          <p className={`pb-kpi-val${noPayload ? "" : " pb-up"}`}>{noPayload ? "—" : sectorCounts.advancing}</p>
          <p className="pb-kpi-sub">
            {noPayload
              ? "No sector observation in the current payload — nothing is estimated."
              : `Of ${sectorCounts.total} NSE sector indices · NIFTY 50 benchmark excluded`}
          </p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Sector Declining</p>
          <p className={`pb-kpi-val${noPayload ? "" : " pb-down"}`}>{noPayload ? "—" : sectorCounts.declining}</p>
          <p className="pb-kpi-sub">
            {noPayload
              ? "No sector observation in the current payload — nothing is estimated."
              : laggard && laggard.changePct < 0
                ? `${laggard.name} (${signedPct(laggard.changePct)})`
                : sectorCounts.declining === 0
                  ? "No sector declining in the observed set"
                  : "—"}
          </p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Nifty-50 A/D Ratio</p>
          <p className="pb-kpi-val">{face === null || face.adRatio === null ? "—" : face.adRatio.toFixed(2)}</p>
          <p className="pb-kpi-sub">
            {face === null ? "No advance/decline observation in the current payload — nothing is estimated." : `${face.advances} advancing ÷ ${face.declines} declining`}
          </p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Advance Share</p>
          <p className="pb-kpi-val">
            {face === null || face.advanceShare === null ? "—" : `${Math.round(face.advanceShare * 100)}%`}
          </p>
          <p className="pb-kpi-sub">
            {face === null ? "—" : `${face.advances} ÷ ${face.total} ${breadthBasis === "sector indices" ? "sector indices" : "constituents"}`}
          </p>
        </div>
      </div>
      {breadthBasis && (
        <p className="pb-p pb-mute" style={{ fontSize: 12, marginTop: -8 }}>
          Constituent metrics basis: {breadthBasis}
          {typeof breadth?.generatedAt === "string" ? ` · ${breadth.generatedAt}` : ""} — unobserved sectors stay
          uncounted, never flat.
          {sectorCounts.unobserved > 0 ? ` ${sectorCounts.unobserved} sector(s) without an observed change.` : ""}
        </p>
      )}

      {/* The rotation map — RRGChart renders #745's board builder and its
          ONE collision-free label layout, with the honest SIMULATED badge
          and limitation line. */}
      <div className="pb-sec-rule-hair">
        <RRGChart input={{ sectors: sectorRows, benchmark: benchRow }} generatedAt={breadth?.generatedAt ?? null} />
      </div>

      {/* The one sortable sector table — the benchmark row separated. */}
      <div className="pb-sec-rule-hair">
        <h2 className="pb-h3" style={{ fontSize: 20 }}>
          Sector index moves (click column headers to sort)
        </h2>
        <ScrollRegion label="Sector index moves table">
          <table className="pb-table">
            <thead>
              <tr>
                {headerCell("name", "Index")}
                {headerCell("last", "Last", true)}
                {headerCell("chg", "% Chg", true)}
                <th className="r" scope="col">Open</th>
                <th className="r" scope="col">High</th>
                <th className="r" scope="col">Low</th>
                <th className="r" scope="col">Prev Close</th>
              </tr>
            </thead>
            <tbody>
              {benchRow ? (
                <tr className="pb-bench-row">{rowCells(benchRow, "NIFTY 50 (Benchmark)")}</tr>
              ) : (
                <tr>
                  <td colSpan={7} className="pb-mute">
                    NIFTY 50 benchmark row unavailable — no benchmark observation in the current payload.
                  </td>
                </tr>
              )}
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="pb-mute" style={{ padding: 16 }}>
                    No sector observation in the current payload — nothing is estimated.
                  </td>
                </tr>
              ) : (
                sorted.map((s) => <tr key={s.sector}>{rowCells(s)}</tr>)
              )}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="pb-p pb-mute" style={{ fontSize: 12.5, marginTop: 10 }}>
          The NIFTY 50 (Benchmark) row is separated from the sector rows and excluded from the advancing/declining
          counts above — breadth reads over the {sectorCounts.total} sector indices, never 10 up / 1 down from an
          11-row universe.
        </p>
      </div>
    </section>
  );
}
