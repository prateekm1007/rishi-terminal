"use client";

/**
 * The Sectors tab (token: pulse-global-sectors, PR 2 of 3; v7 upgrade token:
 * pulse-v7-tables-explorers) — the merged Breadth + Rotation tab of the
 * locked mockup. The former two panes (a rotation pane with a withdrawn
 * philosopher table, and a breadth pane with its own sector table) become
 * ONE tab:
 *
 *   - the 4-cell KPI strip: Sector Advancing / Sector Declining (sign counts
 *     over the NSE sector rows with the NIFTY 50 benchmark EXCLUDED, so 9 up /
 *     1 down reconciles to the 10 sector indices — never 10/1), the v7
 *     **Near Session Highs** count (sectors whose close sits at ≥ 85% of
 *     their own day range, `n / roster size`), and the Nifty-50 A/D Ratio
 *     (advances ÷ declines) with the Advance Share (advances ÷ total) as its
 *     own labelled sub-line (#742's vocabulary — the two formulas are never
 *     aliased);
 *   - the SIMULATED four-quadrant rotation map — RRGChart, which renders
 *     #745's board builder and its ONE collision-free label layout; the v7
 *     pass makes every point inspectable (`data-inspect="<sector>"`);
 *   - ONE sortable sector table with the NIFTY 50 (Benchmark) row pinned
 *     above the sector rows. v7 adds: a search box with Clear, the
 *     `% Chg` / `vs. Nifty (pp)` return-mode toggle (`&sec=`), the
 *     Open → Last intraday column, the Close in Range column (the Tufte range
 *     bullet with its 50% tick), a Low / High column, a Pin column and
 *     keyboard-sortable headers (`aria-sort`; the sort key travels in
 *     `&sort=`).
 *
 * Every value renders from the observed breadth payload; a missing
 * observation renders "—" and propagates (C36) — the range math lives in
 * lib/pulse/sectorRange.ts and never substitutes a default for a missing
 * OHLC leg. The URL is the one source of truth for the mode and the sort key
 * (read through next/navigation, null-safe without a router; written only in
 * event handlers), so a deep link renders its view on the first response.
 */
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { RRGChart } from "@/components/pulse/RRGChart";
import { ScrollRegion } from "@/components/pulse/ScrollRegion";
import {
  constituentBreadthFace,
  sectorBreadthCounts,
  signedPct,
} from "@/lib/pulse/overviewStory";
import {
  defaultSortDir,
  finiteNumber,
  intradayFromOpen,
  lowHighLabel,
  nearHighLabel,
  nearHighTally,
  parseSectorMode,
  parseSectorSort,
  rangePosition,
  rangePosLabel,
  relativeChangePct,
  sectorMatchesQuery,
  signedPp,
  sortSectorRows,
  type SectorOhlcLike,
  type SectorReturnMode,
  type SectorSortKey,
} from "@/lib/pulse/sectorRange";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { sectorsPanels, type SectorPanelRow } from "@/lib/pulse/storyboardPanels";
import { sectorsStory } from "@/lib/pulse/tabStories";
import "../../app/pulse/pulse-v7-tables.css";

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

/** en-IN grouping at 2dp — the table's level face; null renders "—". */
function fmtLevel(v: number | string | null | undefined): string {
  const n = finiteNumber(v);
  return n === null ? "—" : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** The v7 return-mode toggle (labels are structural; the values are the rows'). */
const SECTOR_MODES: ReadonlyArray<{ value: SectorReturnMode; label: string }> = [
  { value: "abs", label: "% Chg" },
  { value: "rel", label: "vs. Nifty" },
];

/** The pin button every row carries — the plain `+`; the desk shell owns the pressed face. */
function PinButton({ pinKey }: { pinKey: string }) {
  return (
    <button type="button" className="pin-btn" data-pin={pinKey} aria-label={`Pin ${pinKey} to My Brief`}>
      +
    </button>
  );
}

/** The row's keyboard/pointer target: a native button in the name cell. The
 *  row itself carries `data-inspect` (the shell's delegated click resolves it
 *  from any cell); the button keeps the row free of nested interactive
 *  controls (axe `nested-interactive`) while Enter/Space still open it. */
function RowOpen({ label, name }: { label: string; name: string }) {
  return (
    <button type="button" className="pb-row-open" aria-label={label}>
      <strong>{name}</strong>
    </button>
  );
}

export function SectorsTab({ breadth, breadthStatus }: SectorsTabProps) {
  // The URL is the one source of truth for the return mode and the sort key
  // (the Overview's hand-off links write them); the direction and the search
  // query are this tab's own state.
  const params = useSearchParams();
  const mode = parseSectorMode(params?.get("sec"));
  const sortKey: SectorSortKey = parseSectorSort(params?.get("sort")) ?? "chg";
  const [sortDir, setSortDir] = useState<1 | -1>(defaultSortDir(sortKey));
  const [query, setQuery] = useState("");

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

  const rows: SectorIndexRow[] = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
  // The benchmark is not a sector: excluded from every count and from the
  // sortable body, rendered as its own pinned row (the mockup's "bench-row"
  // — the (Benchmark) suffix is structural, not a value).
  const benchRow = rows.find((s) => s.sector === "NIFTY 50") ?? null;
  const sectorRows = rows.filter((s) => s.sector !== "NIFTY 50");
  const benchChange = finiteNumber(benchRow?.changePct);

  const sectorCounts = sectorBreadthCounts(rows);
  // The headline and deck (pulse-remove-legacy-board) — from the SECTOR rows
  // only (the benchmark is already excluded above); nothing observed withholds.
  const story = sectorsStory(sectorRows.map((s) => ({ name: s.sector, changePct: finiteNumber(s.changePct) })));
  // v7 McCloud pass: the sector 3-panel storyboard — leader, the ≥85%-of-
  // day-range count, and the laggard, each with the Tufte OHLC range
  // bullet computed from the row's own Low–High print (the ONE range math).
  const storyboardPanels = sectorsPanels({
    rows: sectorRows.map((r) => ({
      name: r.sector,
      changePct: finiteNumber(r.changePct),
      rangePos: rangePosition(r),
    })) as ReadonlyArray<SectorPanelRow>,
  });
  // v7: Near Session Highs — rangePos ≥ 85 over the roster actually handed
  // in (the benchmark excluded); the denominator is the roster size.
  const nearHigh = nearHighTally(sectorRows);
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
    .map((s) => ({ name: s.sector, changePct: finiteNumber(s.changePct) }))
    .filter((s): s is { name: string; changePct: number } => s.changePct !== null)
    .sort((a, b) => a.changePct - b.changePct);
  const laggard = observedSorted[0] ?? null;

  const onSort = (key: SectorSortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 1 ? -1 : 1));
    } else {
      setUrlParam("sort", key === "chg" ? null : key);
      setSortDir(defaultSortDir(key));
    }
  };

  // The search narrows the roster; the sort keeps unobserved rows last.
  const filtered = sectorRows.filter((s) => sectorMatchesQuery(s.sector, query));
  const sorted = sortSectorRows(filtered, sortKey, sortDir);

  const ariaSortFor = (key: SectorSortKey): "ascending" | "descending" | undefined =>
    sortKey === key ? (sortDir === 1 ? "ascending" : "descending") : undefined;

  // The header cell is the column header (aria-sort lives on it); the native
  // button inside it is the keyboard/pointer control — Enter and Space sort.
  const headerCell = (key: SectorSortKey, label: string, right = false, id?: string) => (
    <th
      className={`pb-sortable${right ? " r" : ""}`}
      scope="col"
      id={id}
      aria-sort={ariaSortFor(key)}
    >
      <button type="button" className="pb-sort-btn" data-sort={key} onClick={() => onSort(key)}>
        {label} ↕
      </button>
    </th>
  );

  /** The Tufte range bullet: the fill is the close's position in the band, the tick the 50% midpoint. */
  const rangeCell = (r: SectorOhlcLike) => {
    const pos = rangePosition(r);
    if (pos === null) {
      return (
        <span className="pb-range-cell">
          <span className="pb-mono" style={{ fontSize: 12 }}>—</span>
        </span>
      );
    }
    const down = (finiteNumber(r.changePct) ?? 0) < 0;
    return (
      <span className="pb-range-cell">
        <span className="pb-mono" style={{ fontSize: 12 }}>{rangePosLabel(pos)}</span>
        <span className="pb-range-bar" title={`Close at ${pos.toFixed(1)}% of Low–High range`}>
          <span className={`pb-range-fill${down ? " is-down" : ""}`} style={{ width: `${pos.toFixed(1)}%` }} />
          <span className="pb-range-tick" style={{ left: "50%" }} />
        </span>
      </span>
    );
  };

  const rowCells = (s: SectorIndexRow, displayName?: string) => {
    const isBench = displayName !== undefined;
    const pinKey = isBench ? "NIFTY 50" : s.sector;
    const pct = finiteNumber(s.changePct);
    const rel = isBench ? 0 : relativeChangePct(pct, benchChange);
    const shown = mode === "rel" ? rel : pct;
    const tone = shown === null ? "pb-mute" : shown > 0 ? "pb-up" : shown < 0 ? "pb-down" : "pb-mute";
    const chgText =
      mode === "abs"
        ? signedPct(pct)
        : isBench
          ? benchChange === null
            ? "—"
            : "0.00 pp base"
          : signedPp(rel);
    const intraday = intradayFromOpen(s);
    const intradayTone = intraday === null ? "pb-mute" : intraday > 0 ? "pb-up" : intraday < 0 ? "pb-down" : "pb-mute";
    return (
      <tr className={isBench ? "pb-bench-row" : undefined} data-inspect={pinKey}>
        <td>
          <RowOpen label={`Inspect ${displayName ?? s.sector}`} name={displayName ?? s.sector} />
        </td>
        <td className="r pb-mono">{fmtLevel(s.last)}</td>
        <td className={`r pb-mono ${tone}`} style={{ fontWeight: 700 }}>
          {chgText}
        </td>
        <td className={`r pb-mono ${intradayTone}`}>{signedPct(intraday)}</td>
        <td className="r">{rangeCell(s)}</td>
        <td className="r pb-mono pb-mute" style={{ fontSize: 12 }}>
          {lowHighLabel(s.low, s.high)}
        </td>
        <td className="r pb-pin-cell">
          <PinButton pinKey={pinKey} />
        </td>
      </tr>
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

      {/* v7 McCloud pass: the 3-panel sector conviction rhythm. */}
      <Storyboard3 label="Sector conviction in three visual panels" panels={storyboardPanels} />

      {/* The KPI strip — the two breadth truths as separate labeled metrics
          (#742: A/D ratio is advances ÷ declines; advance share is advances
          ÷ total; the sector counts exclude the benchmark), plus the v7 Near
          Session Highs count over the roster actually observed. */}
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
          <p className="pb-kpi-label">Near Session Highs</p>
          <p className={`pb-kpi-val${!noPayload && nearHigh.nearHigh > 0 ? " pb-up" : ""}`}>{noPayload ? "—" : nearHighLabel(nearHigh)}</p>
          <p className="pb-kpi-sub">
            {noPayload
              ? "No sector observation in the current payload — nothing is estimated."
              : `Closed ≥ 85% of day range · ${nearHigh.observed} of ${nearHigh.total} with an observed band`}
          </p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Nifty-50 A/D Ratio</p>
          <p className="pb-kpi-val">{face === null || face.adRatio === null ? "—" : face.adRatio.toFixed(2)}</p>
          <p className="pb-kpi-sub">
            {face === null ? "No advance/decline observation in the current payload — nothing is estimated." : `${face.advances} advancing ÷ ${face.declines} declining`}
          </p>
          {face !== null && (
            <p className="pb-kpi-sub">
              Advance Share {face.advanceShare === null ? "—" : `${Math.round(face.advanceShare * 100)}%`} · {face.advances} ÷ {face.total}{" "}
              {breadthBasis === "sector indices" ? "sector indices" : "constituents"}
            </p>
          )}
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
          and limitation line; every point is inspectable (v7). */}
      <div className="pb-sec-rule-hair">
        <RRGChart input={{ sectors: sectorRows, benchmark: benchRow }} generatedAt={breadth?.generatedAt ?? null} />
      </div>

      {/* The one sortable sector table — the benchmark row pinned above the
          sector rows; search, return mode and sort in the toolbar. */}
      <div className="pb-sec-rule-hair">
        <div className="pb-toolbar-row">
          <h2>Sector index moves &amp; day-range conviction</h2>
          <div className="pb-search-wrap">
            <input
              type="text"
              className="pb-search-input"
              id="sectorSearch"
              placeholder="Filter sector (e.g. Metal, IT)…"
              aria-label="Filter sectors"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className="pb-btn-clear"
              id="clearSectorSearch"
              onClick={() => {
                setQuery("");
                document.getElementById("sectorSearch")?.focus();
              }}
            >
              Clear
            </button>
            <span className="pb-seg-toggle" role="group" aria-label="Sector return view">
              {SECTOR_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={mode === m.value ? "active" : ""}
                  data-sec-mode={m.value}
                  aria-pressed={mode === m.value}
                  onClick={() => setUrlParam("sec", m.value === "abs" ? null : m.value)}
                >
                  {m.label}
                </button>
              ))}
            </span>
          </div>
        </div>
        <ScrollRegion label="Sector index moves table">
          <table className="pb-table">
            <thead>
              <tr>
                {headerCell("name", "Index")}
                {headerCell("last", "Last", true)}
                {headerCell("chg", mode === "rel" ? "vs. Nifty (pp)" : "% Chg", true, "sectorChgHeader")}
                {headerCell("intraday", "Open → Last", true)}
                {headerCell("rangePos", "Close in Range", true)}
                <th className="r" scope="col">Low / High</th>
                <th className="r" scope="col">Pin</th>
              </tr>
            </thead>
            <tbody>
              {benchRow ? (
                rowCells(benchRow, "NIFTY 50 (Benchmark)")
              ) : (
                <tr>
                  <td colSpan={7} className="pb-mute">
                    NIFTY 50 benchmark row unavailable — no benchmark observation in the current payload.
                  </td>
                </tr>
              )}
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="pb-mute pb-empty-row">
                    {query.trim() === ""
                      ? "No sector observation in the current payload — nothing is estimated."
                      : `No sector matches "${query.trim()}".`}
                  </td>
                </tr>
              ) : (
                sorted.map((s) => rowCells(s))
              )}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="pb-p pb-mute" style={{ fontSize: 12, marginTop: 10 }}>
          Close in range formula: <code className="pb-mono">(Last − Low) ÷ (High − Low)</code>, derived directly from each
          index&rsquo;s own OHLC print; the tick marks the 50% midpoint and a row without a usable band reads —. Open → Last is
          (Last − Open) ÷ Open. Click any row for full context.
        </p>
        <p className="pb-p pb-mute" style={{ fontSize: 12.5, marginTop: 6 }}>
          The NIFTY 50 (Benchmark) row is separated from the sector rows and excluded from the advancing/declining
          counts above — breadth reads over the {sectorCounts.total} sector indices, never 10 up / 1 down from an
          11-row universe.
        </p>
      </div>
    </section>
  );
}
