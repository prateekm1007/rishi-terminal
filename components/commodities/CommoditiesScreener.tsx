'use client';

// components/commodities/CommoditiesScreener.tsx — Commodities unified v4,
// extended in v8 (sprint 2).
// The All-Commodities Screener (23 rows): four preset views (Overview /
// Performance / Technicals / Spreads & Ratios), a breadth bar and a heat
// strip over the FILTERED rows, filter pills with counts, `/` search,
// sortable headers, active filter chips + Reset all, a Columns chooser,
// saved screens, a density toggle, Table ↔ Cards, a sticky header row with
// a frozen anchor column, filtered CSV export and the two-tier click
// contract — a row opens the Snippet Drawer WITHOUT touching scroll,
// filters, sort or search (the drawer is local state; the table is never
// re-mounted), and only "Full →" / Enter routes to /commodities/<id>.
// The drawer gains a stepper, Copy ID and Add to Compare; the compare tray
// (2–3 instruments) opens a side-by-side modal.
// Keyboard: `/` focuses search · ↑/↓ step rows through the drawer (the
// stepper buttons follow the visible order without wrapping) · Esc closes ·
// Enter opens the full dossier. Keystrokes inside the command palette or the
// compare modal are never screener shortcuts.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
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
  type ScreenerPreset,
  type SortDir,
  type SortKey,
} from "@/lib/commodities/universeCore";
import {
  COMPARE_MAX,
  COMPARE_MIN,
  SAVED_SCREENS_MAX,
  SCREENER_COLUMNS,
  addSavedScreen,
  breadthCounts,
  breadthShares,
  buildSpreadDesk,
  defaultColumnPrefs,
  groupHeatTiles,
  heatBucket,
  isColumnVisible,
  readColumnPrefs,
  readDensity,
  readSavedScreens,
  removeSavedScreen,
  toggleCompare,
  writeColumnPrefs,
  writeDensity,
  writeSavedScreens,
  type ColumnPrefs,
  type HeatBucket,
  type SavedScreen,
  type ScreenerColumnId,
  type ScreenerDensity,
  type TablePreset,
} from "@/lib/commodities/screenerV8";
import { requestedDrawerId } from "@/lib/commodities/shellNav";
import { useCommodityUniverse } from "./UniverseProvider";
import { SnippetDrawer } from "./SnippetDrawer";
import { CompareModal } from "./CompareModal";

type Layout = "table" | "grid";
const PRESETS: readonly { id: ScreenerPreset; label: string }[] = [
  { id: "overview", label: "commoditiesV8Screener.preset.overview" },
  { id: "performance", label: "commoditiesV8Screener.preset.performance" },
  { id: "technicals", label: "commoditiesV8Screener.preset.technicals" },
  { id: "spreads", label: "commoditiesV8Screener.preset.spreads" },
];
const TEXT_KEYS: ReadonlySet<SortKey> = new Set<SortKey>(["name", "group", "status"]);
/** The sort the table opens with; a sort chip shows only once the user leaves it. */
const DEFAULT_SORT_KEY: SortKey = "chg";
const DEFAULT_SORT_DIR: SortDir = -1;
const SORT_LABEL_KEY: Record<SortKey, string> = {
  name: "commoditiesUnified.col.instrument",
  group: "commoditiesUnified.col.group",
  price: "commoditiesUnified.col.price",
  chg: "commoditiesUnified.col.change1d",
  status: "commoditiesUnified.col.status",
  range: "commoditiesUnified.col.rangePos",
};
const HEAT_LEGEND: readonly { bucket: HeatBucket; key: string }[] = [
  { bucket: "surge", key: "legendSurge" },
  { bucket: "rally", key: "legendRally" },
  { bucket: "mild-up", key: "legendMildUp" },
  { bucket: "flat", key: "legendFlat" },
  { bucket: "mild-down", key: "legendMildDown" },
  { bucket: "selloff", key: "legendSelloff" },
];

interface ColumnDef {
  id: ScreenerColumnId | "instrument";
  sort: SortKey | null;
  right?: boolean;
  label: string;
  cell: (r: CommodityUniverseRow) => ReactNode;
  className?: string;
}

type ScreenStatus = { kind: "ok" | "error"; text: string } | null;

export function CommoditiesScreener() {
  const { t } = useLanguage();
  const router = useRouter();
  const { rows, drawerId, setDrawerId, generatedAt, error } = useCommodityUniverse();
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const searchId = useId();
  const colPopId = useId();
  const compareOpenerRef = useRef<HTMLButtonElement | null>(null);
  const v8 = (key: string) => t(`commoditiesV8Screener.${key}`);
  const [preset, setPreset] = useState<ScreenerPreset>("overview");
  const [layout, setLayout] = useState<Layout>("table");
  const [filter, setFilter] = useState<ScreenerFilter>("all");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT_KEY);
  const [sortDir, setSortDir] = useState<SortDir>(DEFAULT_SORT_DIR);
  // v8 state. Persisted values (density, columns, saved screens) are applied
  // after mount so the server render and hydration agree; storage is written
  // only by the user's own actions, never on mount.
  const [density, setDensity] = useState<ScreenerDensity>("comfortable");
  const [columnPrefs, setColumnPrefs] = useState<ColumnPrefs>(() => defaultColumnPrefs());
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [savedScreens, setSavedScreens] = useState<SavedScreen[]>([]);
  const [screenName, setScreenName] = useState("");
  const [screenStatus, setScreenStatus] = useState<ScreenStatus>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Persisted preferences (layout/preset from v4; density, column visibility
  // and saved screens from v8) are applied after mount so the server render
  // and hydration agree; a blocked storage falls back to memory.
  //   - The read is deferred off the effect body (no synchronous setState in
  //     an effect — the rule UniverseProvider follows for its first refresh).
  //   - The v4 write effect below must not run before the stored values have
  //     been applied: a write on mount would overwrite them with the defaults.
  //     `prefsApplied` gates it; the v8 keys are only written by user actions.
  const prefsApplied = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => {
      const prefs = readScreenerPrefs();
      setLayout(prefs.layout);
      setPreset(prefs.preset);
      setDensity(readDensity());
      setColumnPrefs(readColumnPrefs());
      setSavedScreens(readSavedScreens());
      prefsApplied.current = true;
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!prefsApplied.current) return;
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

  // The Columns chooser closes on a press outside it (document-level, removed
  // when it closes or the component unmounts).
  useEffect(() => {
    if (!columnsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (target instanceof Node && !(target instanceof Element && target.closest("[data-cu-columns]"))) setColumnsOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [columnsOpen]);

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter)).filter((r) => matchesQuery(r, query)),
    [rows, filter, query],
  );
  // Nulls always sort last, whichever direction (lib/commodities/universeCore).
  const sorted = useMemo(() => sortRows(visible, sortKey, sortDir), [visible, sortKey, sortDir]);
  const breadth = useMemo(() => breadthCounts(sorted), [sorted]);
  const shares = useMemo(() => breadthShares(breadth), [breadth]);
  const heatGroups = useMemo(() => groupHeatTiles(sorted), [sorted]);
  const desk = useMemo(() => buildSpreadDesk(rows), [rows]);
  const compareRows = useMemo(
    () => compare.map((id) => rows.find((r) => r.id === id) ?? null).filter((r): r is CommodityUniverseRow => r !== null),
    [compare, rows],
  );

  const drawerRow = drawerId ? rows.find((r) => r.id === drawerId) ?? null : null;
  const drawerIndex = drawerRow ? sorted.findIndex((r) => r.id === drawerRow.id) : -1;
  const compareFull = compare.length >= COMPARE_MAX;
  const isSpreads = preset === "spreads";
  const tablePreset: TablePreset = isSpreads ? "overview" : preset;
  const sortIsActive = sortKey !== DEFAULT_SORT_KEY || sortDir !== DEFAULT_SORT_DIR;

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

  // The CSV ALWAYS carries the full contract: hidden columns never reach it.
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

  // ── v8 actions (each writes its own storage key — never on mount) ──────
  const changeDensity = (d: ScreenerDensity) => {
    setDensity(d);
    writeDensity(d);
  };
  const toggleColumn = (id: ScreenerColumnId, on: boolean) => {
    const next: ColumnPrefs = { ...columnPrefs, [tablePreset]: { ...columnPrefs[tablePreset], [id]: on } };
    setColumnPrefs(next);
    writeColumnPrefs(next);
  };
  const resetColumns = () => {
    const next = defaultColumnPrefs();
    setColumnPrefs(next);
    writeColumnPrefs(next);
  };
  const saveScreen = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const result = addSavedScreen(savedScreens, { name: screenName, filter, query, sortKey, sortDir });
    if (!result.added) {
      setScreenStatus({
        kind: "error",
        text: screenName.trim() ? v8("savedScreens.limitReached").replace("{max}", String(SAVED_SCREENS_MAX)) : v8("savedScreens.nameRequired"),
      });
      return;
    }
    const saved = result.list[result.list.length - 1];
    setSavedScreens(result.list);
    writeSavedScreens(result.list);
    setScreenName("");
    setScreenStatus({ kind: "ok", text: v8("savedScreens.saved").replace("{name}", saved.name) });
  };
  const applyScreen = (s: SavedScreen) => {
    setFilter(s.filter);
    setQuery(s.query);
    setSortKey(s.sortKey);
    setSortDir(s.sortDir);
  };
  const deleteScreen = (index: number) => {
    const target = savedScreens[index];
    if (!target) return;
    const next = removeSavedScreen(savedScreens, index);
    setSavedScreens(next);
    writeSavedScreens(next);
    setScreenStatus({ kind: "ok", text: v8("savedScreens.deleted").replace("{name}", target.name) });
  };
  const resetAll = () => {
    setFilter("all");
    setQuery("");
    setSortKey(DEFAULT_SORT_KEY);
    setSortDir(DEFAULT_SORT_DIR);
  };
  const toggleCompareId = (id: string) => setCompare((prev) => toggleCompare(prev, id));
  const openCompare = () => {
    compareOpenerRef.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setCompareOpen(true);
  };
  const closeCompare = () => {
    setCompareOpen(false);
    compareOpenerRef.current?.focus();
  };

  // The keyboard stepper wraps around; the drawer's ‹ / › buttons do not.
  const step = (delta: 1 | -1) => {
    if (sorted.length === 0) return;
    const cur = sorted.findIndex((r) => r.id === drawerId);
    const next = cur < 0 ? 0 : (cur + delta + sorted.length) % sorted.length;
    setDrawerId(sorted[next].id);
  };

  // Keyboard contract is document-scoped (the prototype's rule): after the
  // drawer closes, focus falls to <body>, which is outside this subtree —
  // a subtree-scoped handler would silently stop answering `/` and ↑/↓.
  // The listener closes over the current drawer id and row order and is
  // re-bound only when either changes (never per render; no ref is touched
  // during render — React 19's react-hooks/refs rule).
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      // A keystroke another control already handled (preventDefault — e.g. the
      // command palette's Enter / Esc / arrows, the compare modal's Esc, the
      // Columns chooser's Esc) is never a screener shortcut. The palette's own
      // close removes its focused input from the DOM inside the same event, so
      // an activeElement check alone would not catch it.
      if (e.defaultPrevented) return;
      const target = document.activeElement;
      // The command palette and the compare modal own their keystrokes while
      // they are open: their Esc closes them alone, never the drawer behind.
      if (target instanceof HTMLElement && (target.closest("[data-cu-command-palette]") !== null || target.closest("[data-cu-compare-modal]") !== null)) return;
      const typing = target === searchRef.current || (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && drawerId) {
        setDrawerId(null);
        return;
      }
      if (typing) return;
      if (e.key === "Enter" && drawerId) {
        e.preventDefault();
        setDrawerId(null);
        router.push(`/commodities/${drawerId}`);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        step(e.key === "ArrowDown" ? 1 : -1);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // `step` reads `sorted` and `drawerId`; both are listed, so the bound
    // listener always sees the current row order and drawer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setDrawerId, drawerId, sorted, router]);

  const globalQuoted = rows.filter((r) => r.scope === "global" && r.status !== "UNAVAILABLE");
  const topMover = globalQuoted.reduce<CommodityUniverseRow | null>((best, r) => (r.change_pct_1d !== null && (best === null || (best.change_pct_1d ?? -Infinity) < r.change_pct_1d) ? r : best), null);
  const decliners = globalQuoted.filter((r) => r.change_pct_1d !== null && r.change_pct_1d < 0);
  const quoted = rows.filter((r) => r.status !== "UNAVAILABLE").length;
  const brent = rows.find((r) => r.id === "BRENT") ?? null;
  const proCharts = rows.filter((r) => r.has_full_pro_charts).length;

  // ── Cells ──────────────────────────────────────────────────────────────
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
  const compareButton = (r: CommodityUniverseRow) => {
    const inCompare = compare.includes(r.id);
    const blocked = !inCompare && compareFull;
    return (
      <button
        type="button"
        className="sv8-cmp-row"
        aria-pressed={inCompare}
        aria-label={`${inCompare ? v8("compare.remove") : blocked ? v8("compare.full").replace("{max}", String(COMPARE_MAX)) : v8("drawer.addToCompare")}: ${r.name}`}
        disabled={blocked}
        title={inCompare ? v8("compare.remove").replace("{name}", r.name) : blocked ? v8("compare.full").replace("{max}", String(COMPARE_MAX)) : v8("drawer.addToCompare")}
        data-compare-id={r.id}
        onClick={(ev: MouseEvent<HTMLButtonElement>) => { ev.stopPropagation(); toggleCompareId(r.id); }}
      >
        {inCompare ? "✓" : "⇄"}
      </button>
    );
  };
  const actionCell = (r: CommodityUniverseRow) => (
    <span className="sv8-actions">
      {compareButton(r)}
      {fullButton(r)}
    </span>
  );
  const ret = (r: CommodityUniverseRow, h: "1M" | "3M" | "1Y") => (
    <span className={`num ${r.returns[h] === null ? "mute" : pctClass(r.returns[h])}`}>{r.returns[h] === null ? "UNAVAIL" : formatPct(r.returns[h])}</span>
  );

  const COLUMNS: Record<TablePreset, ColumnDef[]> = {
    overview: [
      { id: "instrument", sort: "name", label: "commoditiesUnified.col.instrument", cell: (r) => instrumentCell(r, "full"), className: "anchor" },
      { id: "group", sort: "group", label: "commoditiesUnified.col.group", cell: (r) => r.group },
      { id: "unitVenue", sort: null, label: "commoditiesUnified.col.unitVenue", cell: (r) => `${r.unit} · ${r.venue}`, className: "mute" },
      { id: "price", sort: "price", right: true, label: "commoditiesUnified.col.price", cell: (r) => formatPrice(r), className: "r num" },
      { id: "chg", sort: "chg", right: true, label: "commoditiesUnified.col.change1d", cell: (r) => <span className={pctClass(r.change_pct_1d)}>{formatPct(r.change_pct_1d)}</span>, className: "r num" },
      { id: "status", sort: "status", label: "commoditiesUnified.col.status", cell: statusTag },
      { id: "range", sort: null, right: true, label: "commoditiesUnified.col.rangePos", cell: rangeCell, className: "r" },
      { id: "action", sort: null, right: true, label: "commoditiesUnified.col.action", cell: actionCell, className: "r" },
    ],
    performance: [
      { id: "instrument", sort: "name", label: "commoditiesUnified.col.instrument", cell: (r) => instrumentCell(r, null), className: "anchor" },
      { id: "price", sort: "price", right: true, label: "commoditiesUnified.col.price", cell: (r) => formatPrice(r), className: "r num" },
      { id: "chg", sort: "chg", right: true, label: "commoditiesUnified.col.change1d", cell: (r) => <span className={pctClass(r.change_pct_1d)}>{formatPct(r.change_pct_1d)}</span>, className: "r num" },
      { id: "m1", sort: null, right: true, label: "commoditiesUnified.col.m1", cell: (r) => ret(r, "1M"), className: "r" },
      { id: "m3", sort: null, right: true, label: "commoditiesUnified.col.m3", cell: (r) => ret(r, "3M"), className: "r" },
      { id: "y1", sort: null, right: true, label: "commoditiesUnified.col.y1", cell: (r) => ret(r, "1Y"), className: "r" },
      { id: "action", sort: null, right: true, label: "commoditiesUnified.col.action", cell: actionCell, className: "r" },
    ],
    technicals: [
      { id: "instrument", sort: "name", label: "commoditiesUnified.col.instrument", cell: (r) => instrumentCell(r, "pro"), className: "anchor" },
      { id: "price", sort: "price", right: true, label: "commoditiesUnified.col.price", cell: (r) => formatPrice(r), className: "r num" },
      { id: "sma20", sort: null, right: true, label: "commoditiesUnified.col.sma20", cell: (r) => <span className={r.technicals.sma20 === null ? "mute" : ""}>{r.technicals.sma20 !== null ? formatAxisPrice(r, r.technicals.sma20) : "UNAVAIL"}</span>, className: "r num" },
      { id: "rsi14", sort: null, right: true, label: "commoditiesUnified.col.rsi14", cell: (r) => <span className={r.technicals.rsi14 === null ? "mute" : ""}>{r.technicals.rsi14 !== null ? r.technicals.rsi14.toFixed(2) : "UNAVAIL"}</span>, className: "r num" },
      { id: "macdHist", sort: null, right: true, label: "commoditiesUnified.col.macdHist", cell: (r) => <span className={r.technicals.macd_hist === null ? "mute" : pctClass(r.technicals.macd_hist)}>{r.technicals.macd_hist !== null ? `${r.technicals.macd_hist > 0 ? "+" : "\u2212"}${Math.abs(r.technicals.macd_hist).toFixed(2)}` : "UNAVAIL"}</span>, className: "r num" },
      { id: "volume", sort: null, label: "commoditiesUnified.col.volume", cell: (r) => `${r.technicals.volume !== null ? r.technicals.volume.toLocaleString("en-US") : "UNAVAIL"}${r.technicals.avg_vol_20d !== null ? ` / ${r.technicals.avg_vol_20d.toLocaleString("en-US")}` : ""}`, className: "mono mute", },
      { id: "range", sort: null, label: "commoditiesUnified.col.range", cell: (r) => (r.day_low !== null && r.day_high !== null
        ? `Day ${formatAxisPrice(r, r.day_low)}–${formatAxisPrice(r, r.day_high)}${r.range_position_pct !== null ? ` · 52W ${r.range_position_pct}%` : ""}`
        : r.range_position_pct !== null ? `52W ${r.range_position_pct}%` : EM_DASH), className: "mono mute" },
      { id: "action", sort: null, right: true, label: "commoditiesUnified.col.action", cell: actionCell, className: "r" },
    ],
  };
  const cols = COLUMNS[tablePreset].filter((d) => d.id === "instrument" || isColumnVisible(columnPrefs, tablePreset, d.id));

  const onBodyClick = (ev: MouseEvent<HTMLDivElement>) => {
    const target = ev.target as HTMLElement;
    if (target.closest("[data-compare-id]")) return; // handled by its own button
    const full = target.closest<HTMLElement>("[data-open-full]");
    if (full) {
      ev.stopPropagation();
      openFull(full.dataset.openFull!);
      return;
    }
    const row = target.closest<HTMLElement>("[data-open-snippet]");
    if (row) setDrawerId(row.dataset.openSnippet!);
  };
  const onBodyKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Enter" || ev.key === " ") {
      const target = ev.target as HTMLElement;
      if (target.closest("[data-open-full]") || target.closest("[data-compare-id]")) return;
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

  const chips: { kind: "filter" | "search" | "sort"; label: string; removeLabel: string; onRemove: () => void }[] = [];
  if (filter !== "all") chips.push({ kind: "filter", label: v8("chips.filter").replace("{name}", filterLabel(filter)), removeLabel: v8("chips.removeFilter"), onRemove: () => setFilter("all") });
  if (query.trim() !== "") chips.push({ kind: "search", label: v8("chips.search").replace("{query}", query.trim()), removeLabel: v8("chips.removeSearch"), onRemove: () => setQuery("") });
  if (sortIsActive) {
    chips.push({
      kind: "sort",
      label: v8("chips.sort").replace("{column}", t(SORT_LABEL_KEY[sortKey])).replace("{direction}", v8(sortDir === 1 ? "chips.ascending" : "chips.descending")),
      removeLabel: v8("chips.removeSort"),
      onRemove: () => { setSortKey(DEFAULT_SORT_KEY); setSortDir(DEFAULT_SORT_DIR); },
    });
  }

  const breadthAria = v8("breadth.label")
    .replace("{advancing}", String(breadth.advancing))
    .replace("{declining}", String(breadth.declining))
    .replace("{flat}", String(breadth.flat))
    .replace("{unavailable}", String(breadth.unavailable))
    .replace("{total}", String(breadth.total));
  const segments: { key: keyof typeof shares; cls: string }[] = [
    { key: "advancing", cls: "sv8-br-adv" },
    { key: "declining", cls: "sv8-br-dec" },
    { key: "flat", cls: "sv8-br-flat" },
    { key: "unavailable", cls: "sv8-br-na" },
  ];

  const headCell = (d: ColumnDef) => {
    const active = d.sort !== null && sortKey === d.sort;
    const arrow = active ? (sortDir === 1 ? " ↑" : " ↓") : "";
    const classes = [d.sort ? "sortable" : "", d.right ? "r" : "", d.id === "instrument" ? "anchor" : ""].filter(Boolean).join(" ");
    return (
      <th
        key={d.id}
        className={classes}
        data-sort={d.sort ?? undefined}
        aria-sort={d.sort && active ? (sortDir === 1 ? "ascending" : "descending") : d.sort ? "none" : undefined}
        onClick={d.sort ? (ev: MouseEvent<HTMLTableCellElement>) => { ev.stopPropagation(); setSort(d.sort!); } : undefined}
      >
        {t(d.label)}
        {arrow}
      </th>
    );
  };

  const deskQuoted = desk.filter((d) => d.value !== null).length;

  return (
    <div className={`cu-screener${compareRows.length > 0 ? " has-tray" : ""}`} data-cu-screener="true">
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
        <div className="vt-list" role="tablist" aria-label={v8("preset.label")}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" role="tab" className="vt-btn" aria-selected={preset === p.id} data-vt={p.id} onClick={() => setPreset(p.id)}>
              {t(p.label)}
            </button>
          ))}
        </div>
        <div className="vt-right">
          <span className="mono mute" style={{ fontSize: 11 }} data-row-count="true">
            {isSpreads
              ? v8("spreads.count").replace("{total}", String(desk.length)).replace("{quoted}", String(deskQuoted))
              : t("commoditiesUnified.count.showing").replace("{shown}", String(sorted.length)).replace("{total}", String(rows.length))}
          </span>
          {isSpreads ? null : (
            <div className="sv8-tools">
              <div className="sv8-seg" role="group" aria-label={v8("density.label")}>
                <button type="button" aria-pressed={density === "comfortable"} data-density-btn="comfortable" onClick={() => changeDensity("comfortable")}>{v8("density.comfortable")}</button>
                <button type="button" aria-pressed={density === "compact"} data-density-btn="compact" onClick={() => changeDensity("compact")}>{v8("density.compact")}</button>
              </div>
              <div
                className="sv8-colwrap"
                data-cu-columns="true"
                onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                  if (e.key === "Escape" && columnsOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    setColumnsOpen(false);
                  }
                }}
              >
                <button type="button" className="cu-btn btn-xs" aria-expanded={columnsOpen} aria-haspopup="true" aria-controls={columnsOpen ? colPopId : undefined} onClick={() => setColumnsOpen((o) => !o)} data-columns-toggle="true">
                  {v8("columns.toggle")}
                </button>
                {columnsOpen ? (
                  <div className="sv8-colpop" id={colPopId} role="group" aria-label={v8("columns.chooser").replace("{preset}", t(`commoditiesV8Screener.preset.${tablePreset}`))}>
                    {SCREENER_COLUMNS[tablePreset].map((c) => (
                      <label key={c.id}>
                        <input type="checkbox" checked={isColumnVisible(columnPrefs, tablePreset, c.id)} onChange={(e) => toggleColumn(c.id, e.target.checked)} data-col-key={c.id} />
                        {t(c.label)}
                      </label>
                    ))}
                    <div className="sv8-colpop-foot">
                      <span className="sv8-colpop-note">{v8("columns.note")}</span>
                      <button type="button" className="cu-btn btn-xs" onClick={resetColumns} data-columns-reset="true">{v8("columns.reset")}</button>
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="layout-toggle" role="group" aria-label={t("commoditiesUnified.layout.label")}>
                <button type="button" className={layout === "table" ? "active" : ""} data-layout="table" aria-pressed={layout === "table"} onClick={() => setLayout("table")}>{t("commoditiesUnified.layout.table")}</button>
                <button type="button" className={layout === "grid" ? "active" : ""} data-layout="grid" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>{t("commoditiesUnified.layout.cards")}</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isSpreads ? null : (
        <>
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

          <div className="sv8-screens" data-saved-screens="true">
            <span className="sv8-screens-lbl">{v8("savedScreens.label")}</span>
            {savedScreens.length === 0 ? null : savedScreens.map((s, i) => (
              <span key={`${s.name}-${i}`} className="sv8-screen" data-saved-screen={s.name}>
                <button type="button" className="sv8-screen-name" onClick={() => applyScreen(s)} data-saved-screen-apply="true" aria-label={v8("savedScreens.apply").replace("{name}", s.name)} title={v8("savedScreens.summary").replace("{filter}", filterLabel(s.filter)).replace("{sort}", t(SORT_LABEL_KEY[s.sortKey]))}>{s.name}</button>
                <button type="button" className="sv8-screen-del" onClick={() => deleteScreen(i)} aria-label={v8("savedScreens.delete").replace("{name}", s.name)}>×</button>
              </span>
            ))}
            <form className="sv8-screen-form" onSubmit={saveScreen}>
              <input value={screenName} onChange={(e) => setScreenName(e.target.value)} maxLength={40} placeholder={v8("savedScreens.namePlaceholder")} aria-label={v8("savedScreens.nameLabel")} data-saved-screen-name="true" />
              <button type="submit" className="cu-btn btn-xs" data-saved-screen-save="true">{v8("savedScreens.save")}</button>
            </form>
            <span className={`sv8-status${screenStatus?.kind === "error" ? " is-error" : ""}`} role="status" aria-live="polite" data-saved-screen-status="true">{screenStatus?.text ?? ""}</span>
          </div>

          <section className="sv8-heat" aria-label={v8("heat.label")} data-heat-panel="true">
            <div className="sv8-heat-head">
              <span className="sv8-heat-title">{v8("heat.label")}</span>
              <span className="sv8-legend" aria-hidden="true">
                {HEAT_LEGEND.map((l) => (
                  <span key={l.bucket}><span className={`sv8-swatch ${l.bucket}`} />{v8(`heat.${l.key}`)}</span>
                ))}
              </span>
            </div>
            <div className="sv8-breadth" data-breadth="true">
              <div className="sv8-breadth-bar" role="img" aria-label={breadthAria}>
                {segments.map((s) => (
                  <span key={s.key} className={s.cls} style={{ width: `${shares[s.key]}%` }} data-breadth-seg={s.key} />
                ))}
              </div>
              <span className="sv8-breadth-stats" data-breadth-text="true">
                <span><strong className="up">{breadth.advancing}</strong> {v8("breadth.advancing")}</span>
                <span><strong className="down">{breadth.declining}</strong> {v8("breadth.declining")}</span>
                {breadth.flat > 0 ? <span><strong>{breadth.flat}</strong> {v8("breadth.flat")}</span> : null}
                <span><strong className="mute">{breadth.unavailable}</strong> {v8("breadth.unavailable")}</span>
                <span className="mute">{v8("breadth.ofFiltered").replace("{total}", String(breadth.total))}</span>
              </span>
            </div>
            {heatGroups.map((g) => (
              <div key={g.group} className="sv8-heat-group" data-heat-group={g.group}>
                <div className="sv8-heat-grplbl">{g.group} · {g.tiles.length}</div>
                <div className="sv8-heat-grid">
                  {g.tiles.map((r) => {
                    const na = heatBucket(r) === "unavailable";
                    const label = na
                      ? v8("heat.tileUnavailable").replace("{name}", r.name)
                      : v8("heat.tile").replace("{name}", r.name).replace("{change}", formatPct(r.change_pct_1d));
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`sv8-tile ${heatBucket(r)}${drawerId === r.id ? " is-sel" : ""}`}
                        onClick={() => setDrawerId(r.id)}
                        aria-label={label}
                        title={`${r.name}: ${formatPrice(r)} (${formatPct(r.change_pct_1d)})`}
                        data-heat-id={r.id}
                        aria-pressed={drawerId === r.id}
                      >
                        <span className="h-sym">{r.emoji} {r.short_name}</span>
                        <span className="h-pct">{na ? v8("heat.unavailable") : formatPct(r.change_pct_1d)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          {chips.length > 0 ? (
            <div className="sv8-chips" role="group" aria-label={v8("chips.label")} data-active-chips="true">
              <span className="sv8-chips-lbl">{v8("chips.label")}</span>
              {chips.map((c) => (
                <span key={c.kind} className={`sv8-chip`} data-chip={c.kind}>
                  <span className="sv8-chip-lbl">{c.label}</span>
                  <button type="button" onClick={c.onRemove} aria-label={`${c.removeLabel}: ${c.label}`}>×</button>
                </span>
              ))}
              <button type="button" className="sv8-reset" onClick={resetAll} data-reset-all="true">{v8("chips.resetAll")}</button>
            </div>
          ) : null}
        </>
      )}

      {isSpreads ? (
        <div className="sv8-desk-wrap" role="region" aria-label={v8("spreads.title")} tabIndex={0} data-spreads-desk="true">
          <div className="sv8-desk-head">
            <h2 className="sv8-desk-title">{v8("spreads.title")}</h2>
            <p className="sv8-desk-sub">{v8("spreads.subtitle")}</p>
          </div>
          <table className="sv8-desk">
            <thead>
              <tr>
                <th>{v8("spreads.instrument")}</th>
                <th colSpan={2}>{v8("spreads.legs")}</th>
                <th>{v8("spreads.formula")}</th>
                <th>{v8("spreads.value")}</th>
                <th>{v8("spreads.freshness")}</th>
              </tr>
            </thead>
            <tbody>
              {desk.map((d) => (
                <tr key={d.key} data-spread-key={d.key} data-spread-kind={d.kind} data-spread-state={d.value === null ? "unavailable" : "quoted"}>
                  <td><span className="sv8-desk-name">{d.label}</span><span className="sv8-desk-kind">{d.group}</span></td>
                  {d.legs.map((leg) => (
                    <td key={leg.id}>
                      <div className="sv8-leg" data-spread-leg={leg.id}>
                        <span className="sv8-leg-name">{leg.short_name}</span>
                        <span className="sv8-leg-id">{leg.instrument_id}</span>
                        {leg.price !== null ? (
                          <span className="sv8-leg-price">{v8("spreads.legPrice").replace("{price}", formatPrice(leg)).replace("{unit}", leg.unit).replace("{currency}", leg.currency)}</span>
                        ) : (
                          <span className="sv8-leg-price na">{v8("spreads.notQuoted")}</span>
                        )}
                        <span className="sv8-leg-id">{statusLabel(leg.status, leg.source)}</span>
                      </div>
                    </td>
                  ))}
                  <td className="sv8-desk-formula">{d.formula}</td>
                  <td>
                    <span className={`sv8-desk-value${d.value === null ? " na" : ""}`}>{d.value === null ? v8("spreads.unavailable") : d.display}</span>
                    {d.unavailableReason ? <span className="sv8-reason">{d.unavailableReason}</span> : null}
                  </td>
                  <td className="sv8-fresh">{d.freshness}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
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
                    <span className="sv8-actions">
                      {compareButton(r)}
                      {fullButton(r)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div
              className="tbl-wrap"
              role="region"
              aria-label={`${t("commoditiesV8Screener.preset.label")}: ${t(`commoditiesV8Screener.preset.${tablePreset}`)} — scrolls`}
              tabIndex={0}
              data-density={density}
              data-screener-scroll="true"
            >
              <table className="scr-tbl" ref={tableRef} data-screener-table="true" data-visible-columns={cols.length}>
                <thead><tr>{cols.map(headCell)}</tr></thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.id} className={drawerId === r.id ? "is-selected" : ""} data-open-snippet={r.id} tabIndex={0} aria-selected={drawerId === r.id}>
                      {cols.map((d) => (
                        <td key={d.id} className={d.className}>{d.cell(r)}</td>
                      ))}
                    </tr>
                  ))}
                  {sorted.length === 0 ? <tr><td colSpan={cols.length} className="mute" style={{ padding: 18, textAlign: "center" }}>{t("commoditiesUnified.empty")}</td></tr> : null}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="scr-foot">
        <strong>{t("commoditiesUnified.provenance.title")}</strong> {t("commoditiesUnified.provenance.body")}
        {generatedAt ? <span className="mono" style={{ display: "block", marginTop: 4 }}>Snapshot {generatedAt}{error ? " · refresh failed — showing last good set" : ""}</span> : null}
      </div>

      <SnippetDrawer
        key={drawerRow?.id ?? "none"}
        row={drawerRow}
        onClose={() => setDrawerId(null)}
        position={{ index: drawerIndex, total: sorted.length }}
        onStep={drawerRow ? (delta) => { const target = drawerIndex >= 0 ? sorted[drawerIndex + delta] : undefined; if (target) setDrawerId(target.id); } : null}
        inCompare={drawerRow ? compare.includes(drawerRow.id) : false}
        compareFull={compareFull}
        onToggleCompare={drawerRow ? () => toggleCompareId(drawerRow.id) : null}
      />

      {compareRows.length > 0 ? (
        <div className="cmp-tray" role="region" aria-label={v8("compare.trayLabel")} data-compare-tray="true">
          <span className="cmp-count">{v8("compare.count").replace("{count}", String(compareRows.length)).replace("{max}", String(COMPARE_MAX))}</span>
          <div className="cmp-chips">
            {compareRows.map((r) => (
              <span key={r.id} className="cmp-pill" data-compare-pill={r.id}>
                <span>{r.emoji} {r.short_name}</span>
                <button type="button" onClick={() => toggleCompareId(r.id)} aria-label={v8("compare.remove").replace("{name}", r.name)}>×</button>
              </span>
            ))}
          </div>
          {compareFull ? <span className="cmp-count">{v8("compare.full").replace("{max}", String(COMPARE_MAX))}</span> : null}
          <span className="cmp-tray-btns">
            <button type="button" className="cu-btn btn-xs btn-primary" disabled={compareRows.length < COMPARE_MIN} onClick={openCompare} data-compare-open="true">{v8("compare.open")}</button>
            <button type="button" className="cu-btn btn-xs" onClick={() => setCompare([])} data-compare-clear="true">{v8("compare.clearAll")}</button>
          </span>
        </div>
      ) : null}

      {compareOpen && compareRows.length >= COMPARE_MIN ? <CompareModal rows={compareRows} onClose={closeCompare} /> : null}
    </div>
  );
}
