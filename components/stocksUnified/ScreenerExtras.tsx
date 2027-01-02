"use client";

// components/stocksUnified/ScreenerExtras.tsx — the behaviours of the v9
// screener that need JavaScript (stocks-unified-v9 §3). Loaded on demand
// (ssr:false), so none of this is in /stocks' first-load bundle:
//
//   - the sliders apply on change by navigating to the query URL (the same
//     whole-dataset pipeline reads it server-side); the slider's resting
//     position means "no bound"
//   - saved screens under `rishi_saved_screens_v1` — this browser only, read
//     and written through the sandbox-safe wrapper
//   - the compare tray: 2–3 stocks picked with the row checkboxes, compared
//     side by side with the best value in each row highlighted
//   - ⌘ Jump (Ctrl+K) palette over the whole registry (`/api/v1/stocks/search`)
//   - keyboard: `/` search · J/K move · Enter open · Esc close
// Every viewer-supplied string (screen names, the palette query) renders as a
// React text node — nothing is written to innerHTML.
import { useCallback, useEffect, useRef, useState } from "react";
import { STOCKS_SORT_KEYS, parseStocksParams, stocksHref, SLIDER_MAX_PE } from "@/lib/screener/query";
import { safeGet, safeSet } from "@/lib/stocksUnified/suPrefs";
import { SAVED_SCREENS_KEY, SAVED_SCREENS_MAX, parseSavedScreens, serializeSavedScreens, type SavedScreen } from "@/lib/stocksUnified/savedScreens";
import { SU_SEARCH_DEBOUNCE_MS, createLatestGate, fetchJson, isAbortError } from "@/lib/stocksUnified/clientLoader";

const COMPARE_MAX = 3;

interface CompareRow {
  symbol: string;
  name: string;
  sector: string;
  instrumentId: string;
  pe: number | null;
  roe: number | null;
}

interface SearchHit {
  instrument_id: string;
  symbol: string;
  name: string;
  sector: string;
}

function numAttr(v: string | null): number | null {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rowFromCheckbox(cb: HTMLInputElement): CompareRow {
  return {
    symbol: cb.dataset.cmpSymbol ?? "",
    name: cb.dataset.cmpName ?? "",
    sector: cb.dataset.cmpSector ?? "",
    instrumentId: cb.dataset.cmpId ?? "",
    pe: numAttr(cb.dataset.cmpPe ?? null),
    roe: numAttr(cb.dataset.cmpRoe ?? null),
  };
}

function sliderLabel(name: string, v: number): string {
  if (name === "maxPe") return v >= SLIDER_MAX_PE ? "Any" : `≤ ${v}x`;
  return v <= 0 ? "0%" : `≥ ${v}%`;
}

function readScreens(): SavedScreen[] {
  try {
    return parseSavedScreens(JSON.parse(safeGet(SAVED_SCREENS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

/** The viewer's own search words lead the name (they are what makes a screen theirs), then the bounds; capped at 40 characters. */
function screenName(s: SavedScreen): string {
  const sector = s.sector === "All" ? "All sectors" : s.sector;
  const bounds = `P/E ${s.maxPe !== null ? `≤ ${s.maxPe}x` : "any"} · ROE ≥ ${s.minRoe ?? 0}%`;
  return `${s.search ? `“${s.search}” · ` : ""}${sector} · ${bounds}`.slice(0, 40);
}

function screenHref(s: SavedScreen): string {
  const sort = STOCKS_SORT_KEYS.includes(s.sortCol as (typeof STOCKS_SORT_KEYS)[number]) ? (s.sortCol as (typeof STOCKS_SORT_KEYS)[number]) : "symbol";
  return stocksHref({ q: s.search, sector: s.sector, maxPe: s.maxPe, minRoe: s.minRoe, sort, dir: s.sortDir });
}

/** The price cell the table shows for a symbol on this page (live when the feed answered), else null. */
function shownPrice(symbol: string): string | null {
  const cb = document.querySelector<HTMLInputElement>(`input[data-cmp-symbol="${symbol}"]`);
  const cell = cb?.closest("tr")?.querySelector<HTMLTableCellElement>('td[data-label="Price"]');
  const text = cell?.textContent?.replace("…", "").trim() ?? "";
  return text && text !== "—" ? text : null;
}

export function ScreenerExtras() {
  const [selected, setSelected] = useState<CompareRow[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  // Saved screens live on this browser; the island is client-only, so the first render can read them.
  const [screens, setScreens] = useState<SavedScreen[]>(readScreens);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const latest = useRef(createLatestGate());
  const paletteInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const kbdIndex = useRef(-1);

  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    opener.current?.focus();
  }, []);

  // Sliders: the label follows the thumb; releasing the thumb navigates to the query URL.
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>("[data-su-sliders]");
    if (!bar) return;
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      const out = bar.querySelector<HTMLOutputElement>(`[data-su-out="${t.name}"]`);
      if (out) out.textContent = sliderLabel(t.name, Number(t.value));
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      const { query: current } = parseStocksParams(Object.fromEntries(new URLSearchParams(window.location.search)));
      const v = Number(t.value);
      if (t.name === "maxPe") current.maxPe = v >= SLIDER_MAX_PE ? null : v;
      if (t.name === "minRoe") current.minRoe = v <= 0 ? null : v;
      window.location.assign(stocksHref(current));
    };
    bar.addEventListener("input", onInput);
    bar.addEventListener("change", onChange);
    return () => {
      bar.removeEventListener("input", onInput);
      bar.removeEventListener("change", onChange);
    };
  }, []);

  // Deleting a saved screen writes through the sandbox-safe wrapper (blocked storage → memory only).

  // Compare tray: the row checkboxes drive it; checking never opens a drawer (the cell stops propagation).
  useEffect(() => {
    const onChange = (e: Event) => {
      const cb = e.target as HTMLInputElement;
      if (!cb.matches("input[data-cmp-symbol]")) return;
      const row = rowFromCheckbox(cb);
      setSelected((prev) => {
        if (cb.checked) return prev.some((r) => r.symbol === row.symbol) || prev.length >= COMPARE_MAX ? prev : [...prev, row];
        return prev.filter((r) => r.symbol !== row.symbol);
      });
      if (cb.checked) {
        const boxes = document.querySelectorAll<HTMLInputElement>('input[data-cmp-symbol]:checked');
        if (boxes.length > COMPARE_MAX) cb.checked = false;
      }
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);
  const clearCompare = () => {
    setSelected([]);
    document.querySelectorAll<HTMLInputElement>('input[data-cmp-symbol]:checked').forEach((cb) => (cb.checked = false));
  };

  // Palette search: debounced, aborted when a newer query replaces it, stale answers dropped.
  useEffect(() => {
    if (!paletteOpen) return;
    const q = query.trim();
    const controller = new AbortController();
    const ticket = latest.current.begin("palette");
    const timer = setTimeout(async () => {
      if (!q) {
        setHits([]);
        return;
      }
      try {
        const found = await fetchJson<SearchHit[]>(`/api/v1/stocks/search?q=${encodeURIComponent(q)}&limit=8`, { signal: controller.signal, timeoutMs: 8_000 });
        if (!latest.current.isLatest("palette", ticket)) return;
        setHits(Array.isArray(found) ? found : []);
        setActive(0);
      } catch (error) {
        if (isAbortError(error) || !latest.current.isLatest("palette", ticket)) return;
        setHits([]);
      }
    }, SU_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, paletteOpen]);

  // Announce the island as live and enable the bar's JS-dependent controls (disabled server-side).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>("[data-su-v9]");
    if (!bar) return;
    bar.setAttribute("data-su-v9", "live");
    bar.querySelectorAll<HTMLButtonElement>("button[disabled][data-su-saved-add], button[disabled][data-su-palette-open]").forEach((b) => { b.disabled = false; });
  }, []);

  // The bar's server-rendered buttons: save the current screen, open the palette.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-su-saved-add], [data-su-palette-open]") : null;
      if (!target) return;
      if (target.hasAttribute("data-su-palette-open")) {
        opener.current = target;
        setPaletteOpen(true);
      } else {
        setScreens((current) => {
          const { query: q } = parseStocksParams(Object.fromEntries(new URLSearchParams(window.location.search)));
          const screen: SavedScreen = { name: "", sector: q.sector, search: q.q, maxPe: q.maxPe, minRoe: q.minRoe, max52: null, sortCol: q.sort, sortDir: q.dir };
          const next = [...current, { ...screen, name: screenName(screen) }].slice(-SAVED_SCREENS_MAX);
          safeSet(SAVED_SCREENS_KEY, serializeSavedScreens(next));
          return next;
        });
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    if (paletteOpen) paletteInput.current?.focus();
  }, [paletteOpen]);

  // Keyboard: ⌘K palette, Esc, `/` search, J/K row stepping, Enter opens.
  useEffect(() => {
    const rows = (): HTMLTableRowElement[] => Array.from(document.querySelectorAll<HTMLTableRowElement>(".stocks-screener-table tbody tr"));
    const focusRow = (next: number) => {
      const list = rows();
      if (list.length === 0) return;
      kbdIndex.current = Math.max(0, Math.min(list.length - 1, next));
      const row = list[kbdIndex.current];
      row.setAttribute("tabindex", "-1");
      row.classList.add("su-kbd-focus");
      list.filter((r) => r !== row).forEach((r) => r.classList.remove("su-kbd-focus"));
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopImmediatePropagation();
        opener.current = document.activeElement as HTMLElement | null;
        setPaletteOpen((open) => !open);
        return;
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setCompareOpen(false);
        return;
      }
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);
      if (typing) return;
      if (e.key === "/") {
        const search = document.querySelector<HTMLInputElement>('input[aria-label="Search symbols or company names"]');
        if (!search) return;
        e.preventDefault();
        e.stopImmediatePropagation(); // the shell's global `/` must not pull focus elsewhere
        search.focus();
        return;
      }
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        focusRow(kbdIndex.current + 1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        focusRow(kbdIndex.current - 1);
      } else if (e.key === "Enter") {
        const row = el?.closest?.("tr");
        const link = row?.querySelector<HTMLAnchorElement>('a[href^="/stock/"]');
        if (link) {
          e.preventDefault();
          link.click();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  const best = (key: "pe" | "roe"): number | null => {
    const values = selected.map((r) => r[key]).filter((v): v is number => v !== null);
    if (values.length === 0) return null;
    return key === "pe" ? Math.min(...values) : Math.max(...values);
  };
  const bestPe = best("pe");
  const bestRoe = best("roe");
  const show = (v: number | null, unit: string) => (v === null ? "—" : `${v.toFixed(1)}${unit}`);

  return (
    <>
      {screens.map((s, i) => (
        <span className="su-saved-chip" key={`${s.name}-${i}`}>
          <button type="button" className="su-btn" data-su-saved-load={i} onClick={() => window.location.assign(screenHref(s))}>{s.name}</button>
          <button type="button" className="su-saved-del" data-su-saved-del={i} aria-label={`Delete saved screen ${s.name}`} onClick={() => {
            const next = screens.filter((_, j) => j !== i);
            setScreens(next);
            safeSet(SAVED_SCREENS_KEY, serializeSavedScreens(next));
          }}>×</button>
        </span>
      ))}

      {selected.length > 0 && (
        <div className="su-cmp-tray" role="region" aria-label="Stock comparison tray" data-su-cmp-tray>
          <span className="su-eyebrow">Compare</span>
          {selected.map((r) => <span className="su-cmp-chip" key={r.symbol}>{r.symbol}</span>)}
          <button type="button" className="su-btn su-btn-accent" disabled={selected.length < 2} onClick={() => setCompareOpen(true)}>Compare side-by-side →</button>
          <button type="button" className="su-btn" onClick={clearCompare}>Clear</button>
        </div>
      )}

      {compareOpen && (
        <div className="su-modal-bg" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setCompareOpen(false); }}>
          <div className="su-modal su-cmp" role="dialog" aria-modal="true" aria-label="Side-by-side stock comparison" data-su-cmp-modal>
            <div className="su-modal-head">
              <strong>Side-by-side · {selected.length} stocks</strong>
              <button type="button" className="su-btn" onClick={() => setCompareOpen(false)} autoFocus>Close</button>
            </div>
            <div className="su-table-wrap">
              <table className="su-cmp-table">
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    {selected.map((r) => <th scope="col" key={r.symbol}>{r.symbol}<small>{r.name}</small></th>)}
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">Sector</th>{selected.map((r) => <td key={r.symbol}>{r.sector}</td>)}</tr>
                  <tr><th scope="row">Price (as shown)</th>{selected.map((r) => <td key={r.symbol} className="su-num">{shownPrice(r.symbol) ?? "—"}</td>)}</tr>
                  <tr><th scope="row">P/E (lower is cheaper)</th>{selected.map((r) => <td key={r.symbol} className={`su-num${r.pe !== null && r.pe === bestPe ? " su-cmp-best" : ""}`}>{show(r.pe, "x")}</td>)}</tr>
                  <tr><th scope="row">ROE (higher is better)</th>{selected.map((r) => <td key={r.symbol} className={`su-num${r.roe !== null && r.roe === bestRoe ? " su-cmp-best" : ""}`}>{show(r.roe, "%")}</td>)}</tr>
                  <tr><th scope="row">52-week position</th>{selected.map((r) => <td key={r.symbol}>Unavailable</td>)}</tr>
                  <tr><th scope="row">instrument_id</th>{selected.map((r) => <td key={r.symbol}><code>{r.instrumentId}</code></td>)}</tr>
                </tbody>
              </table>
            </div>
            <p className="su-rail-note">Ratios are the same labelled values the table shows; a seed value is never an observation.</p>
          </div>
        </div>
      )}

      {paletteOpen && (
        <div className="su-modal-bg" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) closePalette(); }}>
          <div className="su-modal su-palette" role="dialog" aria-modal="true" aria-label="Jump to a stock" data-su-palette>
            <input
              ref={paletteInput}
              type="text"
              className="su-palette-input"
              placeholder="Type a symbol or company — e.g. LUPIN, Tata"
              aria-label="Jump to a stock"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(hits.length - 1, i + 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
                if (e.key === "Enter" && hits[active]) {
                  e.preventDefault();
                  window.location.assign(`/stock/${encodeURIComponent(hits[active].symbol)}`);
                }
              }}
            />
            <ul className="su-palette-list" role="listbox" aria-label="Matching stocks">
              {hits.length === 0 ? <li className="su-rail-note">{query.trim() ? "No matching stock." : "Start typing to search every listed equity."}</li> : null}
              {hits.map((h, i) => (
                <li key={h.instrument_id} role="option" aria-selected={i === active} className={i === active ? "active" : ""}>
                  <a href={`/stock/${encodeURIComponent(h.symbol)}`} onMouseEnter={() => setActive(i)}>
                    <strong>{h.symbol}</strong> <span>{h.name}</span> <small>{h.sector}</small>
                  </a>
                  <a className="su-palette-wisdom" href={`/stocks/wisdom/${encodeURIComponent(h.symbol)}`}>✦ Rishi Wisdom</a>
                </li>
              ))}
            </ul>
            <p className="su-rail-note">Enter opens the dossier · Esc closes</p>
          </div>
        </div>
      )}
    </>
  );
}
