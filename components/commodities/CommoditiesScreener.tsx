'use client';

// components/commodities/CommoditiesScreener.tsx — Commodities unified v4.
// The All-Commodities Screener (23 rows): preset column views (Overview /
// Performance & Spreads / Technicals), filter pills, `/` search, sortable
// headers, Table ↔ Cards, filtered CSV export and the two-tier click
// contract — a row opens the Snippet Drawer WITHOUT touching scroll,
// filters, sort or search (the drawer is local state; the table is never
// re-mounted), and only "Full →" / Enter routes to /commodities/<id>.
// Keyboard: `/` focuses search · ↑/↓ step rows through the drawer ·
// Esc closes · Enter opens the full dossier.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/language";
import {
  CSV_FILENAME,
  EM_DASH,
  SCREENER_FILTERS,
  formatAxisPrice,
  formatPct,
  formatPrice,
  matchesFilter,
  matchesQuery,
  pctClass,
  readScreenerPrefs,
  rowsToCsv,
  sortRows,
  statusLabel,
  universeSpec,
  writeScreenerPrefs,
  type CommodityUniverseRow,
  type ScreenerFilter,
  type SortDir,
  type SortKey,
} from "@/lib/commodities/universeCore";
import { requestedDrawerId } from "@/lib/commodities/shellNav";
import { useCommodityUniverse } from "./UniverseProvider";
import { SnippetDrawer } from "./SnippetDrawer";

type Preset = "overview" | "performance" | "technicals";
type Layout = "table" | "grid";
const PRESETS: readonly { id: Preset; labelKey: string }[] = [
  { id: "overview", labelKey: "commoditiesUnified.preset.overview" },
  { id: "performance", labelKey: "commoditiesUnified.preset.performance" },
  { id: "technicals", labelKey: "commoditiesUnified.preset.technicals" },
];
const TEXT_KEYS: ReadonlySet<SortKey> = new Set<SortKey>(["name", "group", "status"]);

export function CommoditiesScreener() {
  const { t } = useLanguage();
  const router = useRouter();
  const { rows, drawerId, setDrawerId, generatedAt, error } = useCommodityUniverse();
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const searchId = useId();
  const [preset, setPreset] = useState<Preset>("overview");
  const [layout, setLayout] = useState<Layout>("table");
  const [filter, setFilter] = useState<ScreenerFilter>("all");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("chg");
  const [sortDir, setSortDir] = useState<SortDir>(-1);

  // Persisted view preferences (layout/preset) — applied after mount so the
  // server render and hydration agree; a blocked storage falls back to memory.
  useEffect(() => {
    const prefs = readScreenerPrefs();
    setLayout(prefs.layout);
    setPreset(prefs.preset);
  }, []);

  useEffect(() => {
    writeScreenerPrefs({ scope: "global", layout, preset });
  }, [layout, preset]);

  // Commodities unified v8: the command palette deep-links a row's drawer as
  // /commodities/screener?item=<id> (its Enter from any other Commodities
  // route). The parameter is read once per mount; an id the universe does not
  // serve is ignored and the table is shown unfiltered. An UNAVAILABLE row's
  // drawer still opens — it states its reason.
  useEffect(() => {
    const requested = typeof window === "undefined" ? null : requestedDrawerId(window.location.search);
    if (requested === null || universeSpec(requested) === null) return;
    const id = setTimeout(() => {
      setDrawerId(requested);
      document.querySelector<HTMLElement>(`[data-open-snippet="${requested}"]`)?.scrollIntoView({ block: "center" });
    }, 0);
    return () => clearTimeout(id);
  }, [setDrawerId]);

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter)).filter((r) => matchesQuery(r, query)),
    [rows, filter, query],
  );
  // Nulls always sort last, whichever direction (lib/commodities/universeCore).
  const sorted = useMemo(() => sortRows(visible, sortKey, sortDir), [visible, sortKey, sortDir]);

  const drawerRow = drawerId ? rows.find((r) => r.id === drawerId) ?? null : null;

  const setSort = (key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(TEXT_KEYS.has(key) ? 1 : -1);
    }
  };

  const openFull = (id: string) => {
    setDrawerId(null);
    router.push(`/commodities/${id}`);
  };

  const exportCsv = () => {
    const blob = new Blob([rowsToCsv(sorted)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = CSV_FILENAME;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Refs so the document-scoped listener always sees the latest callbacks
  // without re-subscribing on every render.
  const drawerIdRef = useRef(drawerId);
  drawerIdRef.current = drawerId;
  const openFullRef = useRef(openFull);
  openFullRef.current = openFull;
  const stepRef = useRef<(d: 1 | -1) => void>(() => {});
  const step = (delta: 1 | -1) => {
    if (sorted.length === 0) return;
    const cur = sorted.findIndex((r) => r.id === drawerId);
    const next = cur < 0 ? 0 : (cur + delta + sorted.length) % sorted.length;
    setDrawerId(sorted[next].id);
  };
  stepRef.current = step;

  // Keyboard contract is document-scoped (the prototype's rule): after the
  // drawer closes, focus falls to <body>, which is outside this subtree —
  // a subtree-scoped handler would silently stop answering `/` and ↑/↓.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      // A keystroke another control already handled (preventDefault — e.g. the
      // command palette's Enter / Esc / arrows) is never a screener shortcut.
      // The palette's own close removes its focused input from the DOM inside
      // the same event, so an activeElement check alone would not catch it.
      if (e.defaultPrevented) return;
      const target = document.activeElement;
      // The command palette owns its own keystrokes while it is open: its Esc
      // closes the palette alone, never the drawer behind it as well.
      if (target instanceof HTMLElement && target.closest("[data-cu-command-palette]") !== null) return;
      const typing = target === searchRef.current || (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && drawerIdRef.current) {
        setDrawerId(null);
        return;
      }
      if (typing) return;
      if (e.key === "Enter" && drawerIdRef.current) {
        e.preventDefault();
        openFullRef.current(drawerIdRef.current);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        stepRef.current(e.key === "ArrowDown" ? 1 : -1);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [setDrawerId]);

  const th = (label: string, key: SortKey, right = false) => {
    const active = sortKey === key;
    const arrow = active ? (sortDir === 1 ? " ↑" : " ↓") : "";
    return (
      <th
        className={`sortable ${right ? "r" : ""}`}
        data-sort={key}
        aria-sort={active ? (sortDir === 1 ? "ascending" : "descending") : "none"}
        onClick={(ev: MouseEvent<HTMLTableCellElement>) => {
          ev.stopPropagation();
          setSort(key);
        }}
      >
        {label}
        {arrow}
      </th>
    );
  };

  const globalQuoted = rows.filter((r) => r.scope === "global" && r.status !== "UNAVAILABLE");
  const topMover = globalQuoted.reduce<CommodityUniverseRow | null>((best, r) => (r.change_pct_1d !== null && (best === null || (best.change_pct_1d ?? -Infinity) < r.change_pct_1d) ? r : best), null);
  const decliners = globalQuoted.filter((r) => r.change_pct_1d !== null && r.change_pct_1d < 0);
  const quoted = rows.filter((r) => r.status !== "UNAVAILABLE").length;
  const brent = rows.find((r) => r.id === "BRENT") ?? null;
  const proCharts = rows.filter((r) => r.has_full_pro_charts).length;

  const instrumentCell = (r: CommodityUniverseRow, tag: "full" | "pro" | null) => (
    <div className="sym-cell">
      <div className="sym-top">
        <span className="sym-name">{r.emoji} {r.name}</span>
        {tag === "full" && r.has_full_pro_charts ? <span className="tag tag-full">PRO CHARTS</span> : null}
      </div>
      <span className="sym-id">{r.instrument_id}</span>
    </div>
  );
  const statusTag = (r: CommodityUniverseRow) => (
    <span className={`tag ${r.status === "UNAVAILABLE" ? "tag-unavail" : r.status === "DERIVED" ? "tag-derived" : "tag-quoted"}`}>{statusLabel(r.status, r.source)}</span>
  );
  const rangeCell = (r: CommodityUniverseRow) => {
    if (r.range_position_pct === null) return <span className="mute mono" style={{ fontSize: 11 }}>UNAVAIL</span>;
    const cls = r.range_position_pct < 25 ? "warn" : r.change_pct_1d !== null && r.change_pct_1d < 0 ? "down" : "";
    return (
      <span className="rng-wrap" title={`${r.range_52w_low !== null ? formatAxisPrice(r, r.range_52w_low) : EM_DASH} – ${r.range_52w_high !== null ? formatAxisPrice(r, r.range_52w_high) : EM_DASH}`}>
        <span className="mono" style={{ fontSize: 11 }}>{r.range_position_pct}%</span>
        <span className="rng-bar"><span className={`rng-fill ${cls}`} style={{ width: `${Math.min(100, Math.max(2, r.range_position_pct))}%` }} /></span>
      </span>
    );
  };
  const fullButton = (r: CommodityUniverseRow) => (
    <button type="button" className={`cu-btn btn-xs ${r.has_full_pro_charts ? "btn-primary" : ""}`} data-open-full={r.id} onClick={(ev: MouseEvent<HTMLButtonElement>) => { ev.stopPropagation(); openFull(r.id); }}>
      {t("commoditiesUnified.col.openFull")}
    </button>
  );
  const ret = (r: CommodityUniverseRow, h: "1M" | "3M" | "1Y") => (
    <span className={`r num ${r.returns[h] === null ? "mute" : pctClass(r.returns[h])}`}>{r.returns[h] === null ? "UNAVAIL" : formatPct(r.returns[h])}</span>
  );

  let head: ReactNode = null;
  let body: ReactNode = null;
  if (layout === "table") {
    if (preset === "overview") {
      head = <tr>{th(t("commoditiesUnified.col.instrument"), "name")}{th(t("commoditiesUnified.col.group"), "group")}<th>{t("commoditiesUnified.col.unitVenue")}</th>{th(t("commoditiesUnified.col.price"), "price", true)}{th(t("commoditiesUnified.col.change1d"), "chg", true)}{th(t("commoditiesUnified.col.status"), "status")}<th className="r">{t("commoditiesUnified.col.rangePos")}</th><th className="r">{t("commoditiesUnified.col.action")}</th></tr>;
      body = sorted.map((r) => (
        <tr key={r.id} className={drawerId === r.id ? "is-selected" : ""} data-open-snippet={r.id} tabIndex={0} aria-selected={drawerId === r.id}>
          <td>{instrumentCell(r, "full")}</td>
          <td>{r.group}</td>
          <td className="mute">{r.unit} · {r.venue}</td>
          <td className="r num">{formatPrice(r)}</td>
          <td className={`r num ${pctClass(r.change_pct_1d)}`}>{formatPct(r.change_pct_1d)}</td>
          <td>{statusTag(r)}</td>
          <td className="r">{rangeCell(r)}</td>
          <td className="r">{fullButton(r)}</td>
        </tr>
      ));
    } else if (preset === "performance") {
      head = <tr>{th(t("commoditiesUnified.col.instrument"), "name")}{th(t("commoditiesUnified.col.price"), "price", true)}{th(t("commoditiesUnified.col.change1d"), "chg", true)}<th className="r">{t("commoditiesUnified.col.m1")}</th><th className="r">{t("commoditiesUnified.col.m3")}</th><th className="r">{t("commoditiesUnified.col.y1")}</th><th>{t("commoditiesUnified.col.spread")}</th><th className="r">{t("commoditiesUnified.col.action")}</th></tr>;
      body = sorted.map((r) => (
        <tr key={r.id} className={drawerId === r.id ? "is-selected" : ""} data-open-snippet={r.id} tabIndex={0} aria-selected={drawerId === r.id}>
          <td>{instrumentCell(r, null)}</td>
          <td className="r num">{formatPrice(r)}</td>
          <td className={`r num ${pctClass(r.change_pct_1d)}`}>{formatPct(r.change_pct_1d)}</td>
          <td>{ret(r, "1M")}</td>
          <td>{ret(r, "3M")}</td>
          <td>{ret(r, "1Y")}</td>
          <td className="mono" style={{ fontSize: 11.5 }}>{r.spread_anchor.display}</td>
          <td className="r">{fullButton(r)}</td>
        </tr>
      ));
    } else {
      head = <tr>{th(t("commoditiesUnified.col.instrument"), "name")}{th(t("commoditiesUnified.col.price"), "price", true)}<th className="r">{t("commoditiesUnified.col.sma20")}</th><th className="r">{t("commoditiesUnified.col.rsi14")}</th><th className="r">{t("commoditiesUnified.col.macdHist")}</th><th>{t("commoditiesUnified.col.volume")}</th><th>{t("commoditiesUnified.col.range")}</th><th className="r">{t("commoditiesUnified.col.action")}</th></tr>;
      body = sorted.map((r) => {
        const tech = r.technicals;
        const rangeText = r.day_low !== null && r.day_high !== null
          ? `Day ${formatAxisPrice(r, r.day_low)}–${formatAxisPrice(r, r.day_high)}${r.range_position_pct !== null ? ` · 52W ${r.range_position_pct}%` : ""}`
          : r.range_position_pct !== null ? `52W ${r.range_position_pct}%` : EM_DASH;
        return (
          <tr key={r.id} className={drawerId === r.id ? "is-selected" : ""} data-open-snippet={r.id} tabIndex={0} aria-selected={drawerId === r.id}>
            <td>{instrumentCell(r, "pro")}</td>
            <td className="r num">{formatPrice(r)}</td>
            <td className={`r num ${tech.sma20 === null ? "mute" : ""}`}>{tech.sma20 !== null ? formatAxisPrice(r, tech.sma20) : "UNAVAIL"}</td>
            <td className={`r num ${tech.rsi14 === null ? "mute" : ""}`}>{tech.rsi14 !== null ? tech.rsi14.toFixed(2) : "UNAVAIL"}</td>
            <td className={`r num ${tech.macd_hist === null ? "mute" : pctClass(tech.macd_hist)}`}>{tech.macd_hist !== null ? `${tech.macd_hist > 0 ? "+" : "\u2212"}${Math.abs(tech.macd_hist).toFixed(2)}` : "UNAVAIL"}</td>
            <td className="mono mute" style={{ fontSize: 11 }}>
              {tech.volume !== null ? tech.volume.toLocaleString("en-US") : "UNAVAIL"}
              {tech.avg_vol_20d !== null ? ` / ${tech.avg_vol_20d.toLocaleString("en-US")}` : ""}
            </td>
            <td className="mono mute" style={{ fontSize: 11 }}>{rangeText}</td>
            <td className="r">{fullButton(r)}</td>
          </tr>
        );
      });
    }
  }

  const onBodyClick = (ev: MouseEvent<HTMLDivElement>) => {
    const full = (ev.target as HTMLElement).closest<HTMLElement>("[data-open-full]");
    if (full) {
      ev.stopPropagation();
      openFull(full.dataset.openFull!);
      return;
    }
    const row = (ev.target as HTMLElement).closest<HTMLElement>("[data-open-snippet]");
    if (row) setDrawerId(row.dataset.openSnippet!);
  };
  const onBodyKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Enter" || ev.key === " ") {
      const target = ev.target as HTMLElement;
      if (target.closest("[data-open-full]")) return;
      const row = target.closest<HTMLElement>("[data-open-snippet]");
      if (row && row.dataset.openSnippet) {
        ev.preventDefault();
        setDrawerId(row.dataset.openSnippet);
      }
    }
  };

  const filterLabel = (f: ScreenerFilter): string => {
    const map: Record<ScreenerFilter, string> = {
      all: t("commoditiesUnified.filter.all"),
      global: t("commoditiesUnified.filter.global"),
      mcx: t("commoditiesUnified.filter.mcx"),
      "Precious Metals": t("commoditiesUnified.filter.bullion"),
      Energy: t("commoditiesUnified.filter.energy"),
      "Base Metals": t("commoditiesUnified.filter.baseMetals"),
      Agriculture: t("commoditiesUnified.filter.agriculture"),
      quoted: t("commoditiesUnified.filter.quoted"),
      unavail: t("commoditiesUnified.filter.unavail"),
      gainers: t("commoditiesUnified.filter.gainers"),
      decliners: t("commoditiesUnified.filter.decliners"),
      big: t("commoditiesUnified.filter.big"),
    };
    return map[f];
  };

  return (
    <div className="cu-screener" data-cu-screener="true">
      <div className="scr-head">
        <div>
          <div className="scr-kicker">{t("commoditiesUnified.screener.kicker")}</div>
          <h1>{t("commoditiesUnified.screener.title")}</h1>
          <p className="scr-sub">{t("commoditiesUnified.screener.subtitle")}</p>
        </div>
        <div className="scr-head-actions">
          <button type="button" className="cu-btn" onClick={exportCsv} data-export-csv="true">{t("commoditiesUnified.screener.exportCsv")}</button>
        </div>
      </div>

      <div className="kpi-strip" data-kpi-strip="true">
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.universe")}</div>
          <div className="kpi-val">{rows.length}</div>
          <div className="kpi-note">{rows.filter((r) => r.scope === "global").length} Global USD · {rows.filter((r) => r.scope === "mcx").length} MCX INR</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.quoted")}</div>
          <div className="kpi-val">{quoted} / {rows.length - quoted}</div>
          <div className="kpi-note">{t("commoditiesUnified.kpi.quotedNote")}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.topMover")}</div>
          <div className={`kpi-val ${topMover ? "up" : "mute"}`}>{topMover ? formatPct(topMover.change_pct_1d) : EM_DASH}</div>
          <div className="kpi-note">{topMover ? `${topMover.name} (${formatPrice(topMover)} / ${topMover.unit.replace("USD / ", "")})` : EM_DASH}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.decliners")}</div>
          <div className={`kpi-val ${decliners.length > 0 ? "down" : "mute"}`}>{decliners.length}</div>
          <div className="kpi-note">{decliners.map((r) => `${r.name} ${formatPct(r.change_pct_1d)}`).join(" · ") || t("commoditiesUnified.kpi.none")}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.brentWti")}</div>
          <div className="kpi-val">{brent?.spread_anchor.value != null ? `${brent.spread_anchor.value > 0 ? "+" : "\u2212"}$${Math.abs(brent.spread_anchor.value).toFixed(2)}` : EM_DASH}</div>
          <div className="kpi-note">{brent?.spread_anchor.unit ?? "USD / bbl"}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-lbl">{t("commoditiesUnified.kpi.proCharts")}</div>
          <div className="kpi-val">{proCharts}</div>
          <div className="kpi-note">{t("commoditiesUnified.kpi.proChartsNote")}</div>
        </div>
      </div>

      <div className="scr-viewtabs">
        <div className="vt-list" role="tablist" aria-label={t("commoditiesUnified.preset.label")}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" role="tab" className="vt-btn" aria-selected={preset === p.id} data-vt={p.id} onClick={() => setPreset(p.id)}>
              {t(p.labelKey)}
            </button>
          ))}
        </div>
        <div className="vt-right">
          <span className="mono mute" style={{ fontSize: 11 }} data-row-count="true">
            {t("commoditiesUnified.count.showing").replace("{shown}", String(sorted.length)).replace("{total}", String(rows.length))}
          </span>
          <div className="layout-toggle" role="group" aria-label={t("commoditiesUnified.layout.label")}>
            <button type="button" className={layout === "table" ? "active" : ""} data-layout="table" aria-pressed={layout === "table"} onClick={() => setLayout("table")}>{t("commoditiesUnified.layout.table")}</button>
            <button type="button" className={layout === "grid" ? "active" : ""} data-layout="grid" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>{t("commoditiesUnified.layout.cards")}</button>
          </div>
        </div>
      </div>

      <div className="scr-toolbar">
        <div className="pill-group" role="group" aria-label={t("commoditiesUnified.filter.label")}>
          {SCREENER_FILTERS.map((f) => {
            const count = rows.filter((r) => matchesFilter(r, f.id)).length;
            return (
              <button key={f.id} type="button" className={`pill ${filter === f.id ? "active" : ""}`} data-flt={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {filterLabel(f.id)} ({count})
              </button>
            );
          })}
        </div>
        <div className="search-box">
          <input ref={searchRef} id={searchId} type="search" value={query} placeholder={t("commoditiesUnified.search.placeholder")} aria-label={t("commoditiesUnified.search.label")} data-screener-search="true" onChange={(e) => setQuery(e.target.value)} />
          <span className="search-kbd" aria-hidden="true">/</span>
        </div>
      </div>

      <div onClick={onBodyClick} onKeyDown={onBodyKey} data-screener-body="true">
        {layout === "grid" ? (
          <div className="card-grid">
            {sorted.length === 0 ? <div className="unavail-box">{t("commoditiesUnified.empty")}</div> : null}
            {sorted.map((r) => (
              <article key={r.id} className={`m-card ${drawerId === r.id ? "is-selected" : ""}`} data-open-snippet={r.id} tabIndex={0} role="button" aria-pressed={drawerId === r.id}>
                <div className="m-card-top">
                  <div><div className="sym-name">{r.emoji} {r.name}</div><div className="sym-id">{r.instrument_id}</div></div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {r.has_full_pro_charts ? <span className="tag tag-full">PRO CHARTS</span> : null}
                    <span className={`tag ${r.status === "UNAVAILABLE" ? "tag-unavail" : r.status === "DERIVED" ? "tag-derived" : "tag-quoted"}`}>{statusLabel(r.status, r.source)}</span>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                  <span className="m-card-price">{formatPrice(r)}</span>
                  <span className={`m-card-chg ${pctClass(r.change_pct_1d)}`}>{formatPct(r.change_pct_1d)}</span>
                </div>
                <div className="m-card-note">{r.spread_anchor.display}</div>
                <div className="m-card-foot">
                  <span className="mono mute" style={{ fontSize: 10 }}>{r.unit}</span>
                  {fullButton(r)}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="scr-tbl" ref={tableRef} data-screener-table="true">
              <thead>{head}</thead>
              <tbody>
                {body}
                {sorted.length === 0 ? <tr><td colSpan={8} className="mute" style={{ padding: 18, textAlign: "center" }}>{t("commoditiesUnified.empty")}</td></tr> : null}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="scr-foot">
        <strong>{t("commoditiesUnified.provenance.title")}</strong> {t("commoditiesUnified.provenance.body")}
        {generatedAt ? <span className="mono" style={{ display: "block", marginTop: 4 }}>Snapshot {generatedAt}{error ? " · refresh failed — showing last good set" : ""}</span> : null}
      </div>

      <SnippetDrawer row={drawerRow} onClose={() => setDrawerId(null)} />
    </div>
  );
}
