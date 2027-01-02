'use client';

// components/commodities/CommodityRibbon.tsx — Commodities unified v4.
// The persistent top commodity row (`nav.comm-ribbon`): visible on all three
// Commodities routes, carrying ≡ Screener, ⊞ Overview, the Global · 14 /
// MCX · 9 scope toggle and one chip per instrument. Every chip prints the
// SAME price / % / status the canonical row carries (one store, one format).
// Click contract: on the Screener route a chip opens the Snippet Drawer
// (no navigation); anywhere else it routes to /commodities/<id>. The active
// (emerald) chip is synced to the URL — or to the open drawer on the
// screener. Horizontal wheel + chevron scrolling; the track is a list.
import { useEffect, useLayoutEffect, useRef, useState, type WheelEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "@/lib/language";
import { formatPct, formatPrice, readScreenerPrefs, writeScreenerPrefs, type CommodityScope } from "@/lib/commodities/universeCore";
import { useCommodityUniverse } from "./UniverseProvider";
import { captureFocusKey, restoreFocusKey, type FocusKey } from "./focusPreservingMove";

export function CommodityRibbon() {
  const { t } = useLanguage();
  const { rows, drawerId, setDrawerId } = useCommodityUniverse();
  const pathname = usePathname();
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement>(null);
  const [scope, setScope] = useState<CommodityScope>("global");

  // Persisted scope (safe storage; defaults to global) — read after mount so
  // the server render and hydration agree byte-for-byte (Rule 18).
  useEffect(() => {
    // Deferred off the effect body: the server render shows the global scope
    // and a stored MCX preference is applied right after hydration.
    const id = setTimeout(() => setScope(readScreenerPrefs().scope), 0);
    return () => clearTimeout(id);
  }, []);

  const [mounted, setMounted] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  /** The chip focused inside the ribbon just before it moved (see focusPreservingMove). */
  const moveFocusRef = useRef<FocusKey | null>(null);

  // After hydration the ribbon lives in a viewport-fixed layer (see CSS):
  // the first byte stays in-flow so SSR and hydration agree. Header and
  // ribbon heights are MEASURED (a wrapping ticker changes the header), so
  // the fixed layer and its in-flow slot always line up. The move re-creates
  // the ribbon's DOM, so a focused chip's key is captured first and restored
  // once the fixed layer is in the document.
  useEffect(() => {
    const id = setTimeout(() => {
      moveFocusRef.current = captureFocusKey(navRef.current);
      setMounted(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useLayoutEffect(() => {
    if (mounted) restoreFocusKey(navRef.current, moveFocusRef.current);
  }, [mounted]);
  useEffect(() => {
    const measure = () => {
      const header = document.querySelector(".shell-header")?.getBoundingClientRect().height ?? 0;
      const nav = navRef.current?.getBoundingClientRect().height ?? 0;
      document.documentElement.style.setProperty("--cu-header-h", `${Math.round(header)}px`);
      if (nav > 0) document.documentElement.style.setProperty("--cu-ribbon-h", `${Math.round(nav)}px`);
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    const header = document.querySelector(".shell-header");
    if (ro && header) ro.observe(header);
    if (ro && navRef.current) ro.observe(navRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mounted]);

  const isScreener = pathname === "/commodities/screener";
  const isOverview = pathname === "/commodities" || pathname === "/commodities/";
  const activeId = pathname.startsWith("/commodities/") && !isScreener && !isOverview ? decodeURIComponent(pathname.split("/")[2] ?? "").toUpperCase() : null;

  const list = rows.filter((r) => r.scope === scope);
  const globalCount = rows.filter((r) => r.scope === "global").length;
  const mcxCount = rows.filter((r) => r.scope === "mcx").length;

  useEffect(() => {
    const el = trackRef.current?.querySelector<HTMLElement>(".cr-chip.active");
    if (el && trackRef.current) {
      const track = trackRef.current;
      const left = el.offsetLeft - track.clientWidth / 2 + el.clientWidth / 2;
      track.scrollTo({ left, behavior: "smooth" });
    }
  }, [activeId, drawerId, scope, list.length]);

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      // Vertical wheel scrolls the strip horizontally; only claimed when the
      // strip can still scroll that way so a page scroll is never trapped.
      const canScroll = (e.deltaY > 0 && track.scrollLeft + track.clientWidth < track.scrollWidth - 1) || (e.deltaY < 0 && track.scrollLeft > 0);
      if (canScroll) {
        e.preventDefault();
        track.scrollLeft += e.deltaY;
      }
    }
  };

  const nudge = (dx: number) => {
    const track = trackRef.current;
    if (track) track.scrollLeft += dx;
  };

  const selectScope = (next: CommodityScope) => {
    setScope(next);
    writeScreenerPrefs({ ...readScreenerPrefs(), scope: next });
    if (trackRef.current) trackRef.current.scrollLeft = 0;
  };

  const onChip = (id: string) => {
    if (isScreener) setDrawerId(id);
    else router.push(`/commodities/${id}`);
  };

  const nav = (
    <nav ref={navRef} className={`cu-ribbon ${mounted ? "is-fixed" : ""}`} aria-label={t("commoditiesUnified.ribbon.label")}>
      <Link href="/commodities/screener" className={`cr-chip cr-nav ${isScreener ? "active" : ""}`} aria-current={isScreener ? "page" : undefined}>
        <span className="cr-name" aria-hidden="true">≡</span>
        <span className="cr-name">{t("commoditiesUnified.ribbon.screener")}</span>
      </Link>
      <Link href="/commodities" className={`cr-chip cr-nav ${isOverview ? "active" : ""}`} aria-current={isOverview ? "page" : undefined}>
        <span className="cr-name" aria-hidden="true">⊞</span>
        <span className="cr-name">{t("commoditiesUnified.ribbon.overview")}</span>
      </Link>
      <span className="cr-sep" aria-hidden="true" />
      <div className="cr-scope" role="group" aria-label={t("commoditiesUnified.ribbon.scopeLabel")}>
        <button type="button" className={scope === "global" ? "active" : ""} aria-pressed={scope === "global"} onClick={() => selectScope("global")}>
          {t("commoditiesUnified.ribbon.scopeGlobal")} · {globalCount}
        </button>
        <button type="button" className={scope === "mcx" ? "active" : ""} aria-pressed={scope === "mcx"} onClick={() => selectScope("mcx")}>
          {t("commoditiesUnified.ribbon.scopeMcx")} · {mcxCount}
        </button>
      </div>
      <button type="button" className="cr-scroll-btn" onClick={() => nudge(-240)} aria-label={t("commoditiesUnified.ribbon.scrollLeft")}>‹</button>
      <div className="cr-track" role="group" aria-label={t("commoditiesUnified.ribbon.chipsLabel")} ref={trackRef} onWheel={onWheel}>
        {list.map((r) => {
          const isActive = (activeId !== null && activeId === r.id) || (isScreener && drawerId === r.id);
          const unavailable = r.status === "UNAVAILABLE";
          return (
            <button
              key={r.id}
              type="button"
              className={`cr-chip ${unavailable ? "is-unavail" : ""} ${isActive ? "active" : ""}`}
              data-select-id={r.id}
              data-instrument-id={r.instrument_id}
              aria-pressed={isActive}
              aria-current={isActive ? "true" : undefined}
              title={`${r.name} · ${r.instrument_id}`}
              onClick={() => onChip(r.id)}
            >
              <span className="cr-name">{r.name}</span>
              {unavailable ? (
                <span className="cr-na">{t("commoditiesUnified.ribbon.unavailable")}</span>
              ) : (
                <>
                  <span className="cr-price">{formatPrice(r)}</span>
                  <span className={`cr-chg ${r.change_pct_1d !== null && r.change_pct_1d < 0 ? "down" : "up"}`}>{formatPct(r.change_pct_1d)}</span>
                </>
              )}
            </button>
          );
        })}
      </div>
      <button type="button" className="cr-scroll-btn" onClick={() => nudge(240)} aria-label={t("commoditiesUnified.ribbon.scrollRight")}>›</button>
    </nav>
  );
  if (!mounted) return nav;
  return (
    <>
      <div className="cu-ribbon-slot" aria-hidden="true" />
      {createPortal(nav, document.body)}
    </>
  );
}
