'use client';

// components/commodities/UnifiedTopBar.tsx — Commodities unified v8 (sprint 1).
// The shared shell's top bar, rendered by app/commodities/layout.tsx on every
// /commodities* route above the v4 CommodityRibbon: the brand mark (→ /),
// the active-route breadcrumb, the ← Screener back link, the Jump… Ctrl+K
// trigger (id="btnOpenCmd") and the segmented view switcher (Overview /
// Screener / Full Dossier). It is a <nav> (never a <header>: portalled to
// <body> that would be a second banner landmark beside the shell header's)
// and carries no heading on purpose: the page's one <h1> belongs to the
// routed view.
//
// Fixed layer: same lifecycle as the ribbon — in-flow for the first byte so
// SSR and hydration agree, then portalled to document.body as a fixed layer
// directly below the shell header (its height measured into --cu-header-h by
// the ribbon; main's top padding into --cu-main-pt by this bar) and above the
// ribbon, which offsets itself by --cu-topbar-h. A slot of the measured
// height keeps the page from jumping.
//
// The bar owns the Ctrl+K / ⌘K binding: it is attached to the document only
// while the commodities layout is mounted and removed on unmount, so no
// other desk inherits it. The command palette itself lives in
// ./CommandPalette; this bar only opens and closes it and restores focus to
// the opener on a dismissal.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/language";
import { dossierHref, dossierSwitchRow, OVERVIEW_PATH, parseCommoditiesRoute, SCREENER_PATH } from "@/lib/commodities/shellNav";
import { useCommodityUniverse } from "./UniverseProvider";
import { CommandPalette } from "./CommandPalette";
import { captureFocusKey, restoreFocusKey, type FocusKey } from "./focusPreservingMove";

/** The palette trigger's DOM id — the one fixed id this bar owns. */
export const OPEN_CMD_ID = "btnOpenCmd";

export function UnifiedTopBar() {
  const { t } = useLanguage();
  const pathname = usePathname();
  const { rows } = useCommodityUniverse();
  const barRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  /** The control focused inside the bar just before it moved (see focusPreservingMove). */
  const moveFocusRef = useRef<FocusKey | null>(null);
  const dialogId = useId();
  const [mounted, setMounted] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** Bumped on every open — the palette's remount key (fresh query each time). */
  const [openSeq, setOpenSeq] = useState(0);

  // In-flow → fixed after hydration (deferred off the effect body so no
  // state is set synchronously inside an effect). The move re-creates the
  // bar's DOM, so the focused control's key is captured first and restored
  // once the fixed layer is in the document.
  useEffect(() => {
    const id = setTimeout(() => {
      moveFocusRef.current = captureFocusKey(barRef.current);
      setMounted(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useLayoutEffect(() => {
    if (mounted) restoreFocusKey(barRef.current, moveFocusRef.current);
  }, [mounted]);

  // The bar's height is MEASURED (it wraps on narrow viewports and its text
  // is translated), so the fixed layer and its slot always line up and the
  // ribbon below offsets by the real value. The in-flow slot starts at the
  // content edge of main.shell-main, whose top padding differs by breakpoint
  // (12px desktop, 10px mobile), so that padding is measured too and both
  // fixed layers (this bar, then the ribbon) hang from it.
  useEffect(() => {
    const measure = () => {
      const h = barRef.current?.getBoundingClientRect().height ?? 0;
      if (h > 0) document.documentElement.style.setProperty("--cu-topbar-h", `${Math.round(h)}px`);
      const main = document.querySelector("main.shell-main");
      const pt = main ? Number.parseFloat(getComputedStyle(main).paddingTop) : Number.NaN;
      document.documentElement.style.setProperty("--cu-main-pt", `${Number.isFinite(pt) ? pt : 12}px`);
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && barRef.current) ro.observe(barRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      document.documentElement.style.removeProperty("--cu-topbar-h");
      document.documentElement.style.removeProperty("--cu-main-pt");
    };
  }, [mounted]);

  // Both only touch a ref and state setters, so they are stable for the
  // keyboard subscription below (no re-subscribe on every render).
  const openPalette = useCallback((trigger: HTMLElement | null) => {
    openerRef.current = trigger;
    // Every open starts from an empty query: the palette is remounted per
    // open, so a stale search never survives a close.
    setOpenSeq((n) => n + 1);
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback((restoreFocus: boolean) => {
    setPaletteOpen(false);
    if (!restoreFocus) return;
    // Back to the element that opened the palette; a keyboard open with
    // nothing focused falls back to the trigger so focus is never dropped.
    const target = openerRef.current?.isConnected ? openerRef.current : document.getElementById(OPEN_CMD_ID);
    target?.focus();
  }, []);

  // Ctrl+K / ⌘K toggles the palette while the commodities layout is mounted.
  // The subscription is keyed on the open state so the handler always sees
  // the current value without a ref.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (paletteOpen) {
        closePalette(true);
        return;
      }
      const focused = document.activeElement;
      openPalette(focused instanceof HTMLElement && focused !== document.body ? focused : null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, openPalette, closePalette]);

  const route = parseCommoditiesRoute(pathname);
  const dossierRow = dossierSwitchRow(route, rows);
  const activeRow = route.view === "dossier" ? rows.find((r) => r.id === route.symbol) ?? null : null;

  const crumbLeaf = (() => {
    switch (route.view) {
      case "overview":
        return t("commoditiesUnified.topBar.viewOverview");
      case "screener":
        return t("commoditiesUnified.topBar.viewScreener");
      case "dossier":
        return activeRow ? t("commoditiesUnified.topBar.viewDossier").replace("{name}", activeRow.name) : null;
      default:
        return null;
    }
  })();

  const dossierLabel = dossierRow
    ? t("commoditiesUnified.topBar.switcherDossier").replace("{name}", dossierRow.name)
    : t("commoditiesUnified.commandPalette.viewDossier");

  // A <nav>, not a <header>: once portalled to <body> a <header> would be a
  // second "banner" landmark beside the shell header's own.
  const bar = (
    <nav ref={barRef} className={`cu-topbar ${mounted ? "is-fixed" : ""}`} aria-label={t("commoditiesUnified.topBar.label")} data-cu-topbar="true">
      <div className="ut-left">
        <Link href="/" className="ut-brand" aria-label={t("commoditiesUnified.topBar.brandHome")}>
          <span className="ut-brand-mark" aria-hidden="true">
            R
          </span>
          <span>
            Rishi <em>{t("commoditiesUnified.topBar.brand")}</em>
          </span>
        </Link>
        <nav className="ut-crumb" aria-label={t("commoditiesUnified.topBar.crumbLabel")}>
          <ol>
            <li>{t("commoditiesUnified.topBar.crumbRoot")}</li>
            {crumbLeaf ? (
              <li>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{crumbLeaf}</span>
              </li>
            ) : null}
          </ol>
        </nav>
        {route.view === "screener" ? null : (
          <Link href={SCREENER_PATH} className="ut-back">
            {t("commoditiesUnified.topBar.backToScreener")}
          </Link>
        )}
      </div>
      <div className="ut-right">
        <button
          type="button"
          id={OPEN_CMD_ID}
          className="ut-jump"
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          aria-controls={paletteOpen ? dialogId : undefined}
          aria-label={t("commoditiesUnified.topBar.jumpLabel")}
          onClick={(e) => openPalette(e.currentTarget)}
        >
          {t("commoditiesUnified.topBar.jump")}
          <span className="ut-kbd" aria-hidden="true">
            {t("commoditiesUnified.topBar.jumpKbd")}
          </span>
        </button>
        <nav className="ut-seg" aria-label={t("commoditiesUnified.topBar.switcherLabel")}>
          <Link href={OVERVIEW_PATH} aria-current={route.view === "overview" ? "page" : undefined}>
            {t("commoditiesUnified.topBar.switcherOverview")}
          </Link>
          <Link href={SCREENER_PATH} aria-current={route.view === "screener" ? "page" : undefined}>
            {t("commoditiesUnified.topBar.switcherScreener").replace("{count}", String(rows.length))}
          </Link>
          {dossierRow ? (
            <Link href={dossierHref(dossierRow.id)} aria-current={route.view === "dossier" ? "page" : undefined}>
              {dossierLabel}
            </Link>
          ) : (
            <span>{dossierLabel}</span>
          )}
        </nav>
      </div>
    </nav>
  );

  return (
    <>
      {mounted ? <div className="cu-topbar-slot" aria-hidden="true" /> : null}
      {mounted ? createPortal(bar, document.body) : bar}
      <CommandPalette key={openSeq} open={paletteOpen} id={dialogId} onClose={closePalette} />
    </>
  );
}
