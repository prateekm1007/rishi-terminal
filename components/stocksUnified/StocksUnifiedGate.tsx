"use client";

// components/stocksUnified/StocksUnifiedGate.tsx — the /stocks interaction
// layer (stocks-unified-v2 prototype; spec §3B/§4/§5.2). Kept deliberately
// small: it is the ONLY part of the feature in /stocks' first-load bundle.
//
//   - row / scatter-dot click → Quick Snippet drawer (default) or the full
//     dossier, by the viewer's "On click" preference (`rishi_click_pref_v2`)
//   - `?preview=SYMBOL` is written with replaceState when the drawer opens, so
//     mobile Back closes the drawer instead of leaving the page (§4)
//   - hover intent (~120 ms) prefetches the snippet — the same keyed request
//     the drawer then reads (§3B)
//   - My Brief: pins + desk note on the SHARED keys (rishi_pulse_pins_v3,
//     rishi_pulse_note_v3) that Today and Pulse already own
// The drawers themselves load on demand and never enter the first-load bundle.
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { CLICK_PREF_STORAGE_NAME, parseClickPref, previewSymbolFromSearch, type ClickPref } from "@/lib/stocksUnified/dossierTabStore";
import { setStorageValue, useStorageValue } from "@/lib/stocksUnified/useStorageValue";
import { NOTE_STORAGE_NAME, PINS_STORAGE_NAME, readNote, readPins, togglePin, writeNote, writePins } from "@/lib/today/briefStore";
import { prefetchSnippet } from "@/lib/stocksUnified/loaders";
import { SU_PREFETCH_INTENT_MS } from "@/lib/stocksUnified/clientLoader";

const SnippetDrawer = dynamic(() => import("./SnippetDrawer").then((m) => m.SnippetDrawer), { ssr: false });
const MyBriefDrawer = dynamic(() => import("./MyBriefDrawer").then((m) => m.MyBriefDrawer), { ssr: false });

/** What the gate needs to know about every row or dot the page renders. */
export interface SuStockRef {
  id: string;
  name: string;
  sector: string;
}

export interface StocksUnifiedGateProps {
  /** registry symbol → canonical identity, for every row/dot this page renders */
  stocks: Readonly<Record<string, SuStockRef>>;
  children: ReactNode;
}

function symbolFromHref(href: string): string | null {
  const m = /^\/stock\/([^/?#]+)/.exec(href);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).toUpperCase();
  } catch {
    return null;
  }
}

function linkFrom(target: EventTarget | null): HTMLAnchorElement | null {
  return (target as Element | null | undefined)?.closest?.('a[href^="/stock/"]') as HTMLAnchorElement | null;
}

export function StocksUnifiedGate({ stocks, children }: StocksUnifiedGateProps) {
  // Storage-backed values (the four shared keys) through one subscription — no
  // setState inside effects. The server renders the defaults; the few
  // storage-dependent attributes carry suppressHydrationWarning for that reason.
  const pref = useStorageValue(CLICK_PREF_STORAGE_NAME, parseClickPref, "snippet" as ClickPref);
  const pins = useStorageValue(PINS_STORAGE_NAME, readPins, [] as string[]);
  const note = useStorageValue(NOTE_STORAGE_NAME, readNote, "");
  // `?preview=SYMBOL` deep link: adopted on the first client render (storage and
  // URL are browser-only; the server renders no drawer).
  const [subject, setSubject] = useState<{ symbol: string } & SuStockRef | null>(() => {
    if (typeof window === "undefined") return null;
    const preview = previewSymbolFromSearch(window.location.search);
    const ref = preview ? stocks[preview] : undefined;
    return preview && ref ? { symbol: preview, ...ref } : null;
  });
  const [briefOpen, setBriefOpen] = useState(false);
  const hover = useRef<{ symbol: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const writePreview = useCallback((symbol: string | null, replace: boolean) => {
    const url = new URL(window.location.href);
    if (symbol) url.searchParams.set("preview", symbol);
    else url.searchParams.delete("preview");
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, []);

  const openFor = useCallback((symbol: string, replace: boolean): boolean => {
    const ref = stocks[symbol];
    if (!ref) return false;
    setSubject({ symbol, ...ref });
    writePreview(symbol, replace);
    return true;
  }, [stocks, writePreview]);

  const close = useCallback(() => {
    setSubject(null);
    writePreview(null, true);
  }, [writePreview]);


  // Back/Forward: the drawer follows `?preview=`.
  useEffect(() => {
    const onPop = () => {
      const preview = previewSymbolFromSearch(window.location.search);
      if (!preview) setSubject(null);
      else openFor(preview, true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openFor]);

  const setPref = (next: ClickPref) => setStorageValue(CLICK_PREF_STORAGE_NAME, next);

  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (pref !== "snippet") return; // "Full Dossier": the stock link navigates as before
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const a = linkFrom(e.target);
    const symbol = a ? symbolFromHref(a.getAttribute("href") ?? "") : null;
    if (!symbol) return;
    // No canonical id for this row → let the plain navigation happen.
    if (openFor(symbol, false)) { e.preventDefault(); e.stopPropagation(); }
  };

  const onPointerOver = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = linkFrom(e.target);
    const symbol = a ? symbolFromHref(a.getAttribute("href") ?? "") : null;
    const ref = symbol ? stocks[symbol] : undefined;
    if (!ref) return;
    if (hover.current?.symbol === symbol) return;
    if (hover.current) clearTimeout(hover.current.timer);
    hover.current = { symbol: symbol as string, timer: setTimeout(() => prefetchSnippet(ref.id), SU_PREFETCH_INTENT_MS) };
  };
  const onPointerOut = () => {
    if (hover.current) clearTimeout(hover.current.timer);
    hover.current = null;
  };

  const toggle = (symbol: string) => setStorageValue(PINS_STORAGE_NAME, writePins(togglePin(pins, symbol)));
  const saveNote = (value: string) => setStorageValue(NOTE_STORAGE_NAME, writeNote(value));

  return (
    <div className="su-gate" onClickCapture={onClickCapture} onPointerOver={onPointerOver} onPointerOut={onPointerOut} data-su-click-pref={pref} suppressHydrationWarning>
      <div className="su-chrome" role="group" aria-label="Stocks tools">
        <div className="seg su-seg" role="group" aria-label="Click behaviour on the screener">
          <button type="button" suppressHydrationWarning aria-pressed={pref === "snippet"} className={pref === "snippet" ? "active" : ""} onClick={() => setPref("snippet")}>On click: Snippet</button>
          <button type="button" suppressHydrationWarning aria-pressed={pref === "detail"} className={pref === "detail" ? "active" : ""} onClick={() => setPref("detail")}>Full Dossier</button>
        </div>
        <button type="button" className="su-btn" onClick={() => setBriefOpen(true)} aria-haspopup="dialog" data-su-brief-open>
          My Brief (<span data-su-pin-count suppressHydrationWarning>{pins.length}</span>)
        </button>
      </div>
      {children}
      {subject && (
        <SnippetDrawer
          subject={{ instrumentId: subject.id, symbol: subject.symbol, name: subject.name, sector: subject.sector }}
          onClose={close}
          onOpenDossier={(symbol) => { close(); window.location.assign(`/stock/${encodeURIComponent(symbol)}`); }}
          pinned={pins.includes(subject.symbol)}
          onTogglePin={() => toggle(subject.symbol)}
        />
      )}
      {briefOpen && <MyBriefDrawer pins={pins} note={note} onUnpin={toggle} onNote={saveNote} onClose={() => setBriefOpen(false)} />}
    </div>
  );
}
