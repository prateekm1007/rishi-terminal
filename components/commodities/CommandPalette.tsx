'use client';

// components/commodities/CommandPalette.tsx — Commodities unified v8
// (sprint 1). The Ctrl+K / ⌘K palette: a modal dialog (role="dialog",
// aria-modal="true") that lists the three views that exist today and the 23
// canonical instruments. Filtering and ranking live in the pure module
// lib/commodities/commandPalette.ts; every instrument result IS the universe
// row the screener reads, so the price printed here is the screener's price.
//
// Keyboard contract (blueprint §2E): ↑/↓ move the active result (DOM focus
// stays on the search field; the list follows aria-activedescendant), Enter
// opens the instrument's Snippet Drawer — in place on the screener, else by
// navigating to /commodities/screener?item=<id> — Shift+Enter opens the Full
// Dossier, Esc closes. A mouse click on a result behaves like Enter.
//
// Focus: moves into the search field on open, is trapped inside the dialog
// (the field is its one tab stop), and the owner restores it to the opener
// when the palette is dismissed.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "@/lib/language";
import { formatPct, formatPrice, pctClass } from "@/lib/commodities/universeCore";
import { buildPaletteResults, stepActive, type PaletteItem, type PaletteViewDef } from "@/lib/commodities/commandPalette";
import { dossierHref, dossierSwitchRow, OVERVIEW_PATH, parseCommoditiesRoute, SCREENER_PATH, screenerItemHref } from "@/lib/commodities/shellNav";
import { useCommodityUniverse } from "./UniverseProvider";

export interface CommandPaletteProps {
  open: boolean;
  /** DOM id of the dialog element — the trigger's `aria-controls` target. */
  id: string;
  /** `restoreFocus` is true for a dismissal (Esc, backdrop) and false when a
   *  result was executed (the page navigates or the drawer takes focus). */
  onClose: (restoreFocus: boolean) => void;
}

export function CommandPalette({ open, id, onClose }: CommandPaletteProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const { rows, setDrawerId } = useCommodityUniverse();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const hintId = useId();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const route = useMemo(() => parseCommoditiesRoute(pathname), [pathname]);
  // The Full Dossier view targets the same instrument the top bar's switcher does.
  const dossierTarget = useMemo(() => dossierSwitchRow(route, rows), [route, rows]);
  const views = useMemo<PaletteViewDef[]>(
    () => [
      { id: "overview", label: t("commoditiesUnified.commandPalette.viewOverview"), href: OVERVIEW_PATH },
      { id: "screener", label: t("commoditiesUnified.commandPalette.viewScreener"), href: SCREENER_PATH },
      { id: "dossier", label: t("commoditiesUnified.commandPalette.viewDossier"), href: dossierTarget ? dossierHref(dossierTarget.id) : OVERVIEW_PATH },
    ],
    [t, dossierTarget],
  );
  const items = useMemo(() => buildPaletteResults(rows, query, views), [rows, query, views]);
  const indexed = useMemo(() => items.map((item, index) => ({ item, index })), [items]);
  const viewItems = indexed.filter((x) => x.item.kind === "view");
  const instrumentItems = indexed.filter((x) => x.item.kind === "instrument");
  const activeItem = items[active] ?? null;

  const optionId = (index: number) => `${listId}-${index}`;

  // Focus enters with the dialog: the field is mounted in the same commit.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Keep the active option inside the list's scrollport (↑/↓, hover, and a
  // query change that resets the active index to the top).
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    if (!list || !el) return;
    const box = list.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < box.top) list.scrollTop += r.top - box.top - 6;
    else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom + 6;
  }, [active, items]);

  if (!open) return null;

  const execute = (item: PaletteItem, full: boolean) => {
    onClose(false);
    if (item.kind === "view") {
      router.push(item.href);
      return;
    }
    if (full) {
      router.push(dossierHref(item.id));
      return;
    }
    if (route.view === "screener") setDrawerId(item.id);
    else router.push(screenerItemHref(item.id));
  };

  const onInputChange = (value: string) => {
    setQuery(value);
    setActive(0);
  };

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      // The palette owns Escape while it is open: nothing behind it (an open
      // snippet drawer) may read the same key press.
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive(stepActive(active, e.key === "ArrowDown" ? 1 : -1, items.length));
      return;
    }
    if (e.key === "Enter") {
      if (!activeItem) return;
      e.preventDefault();
      execute(activeItem, e.shiftKey);
    }
  };

  // Focus trap: the search field is the dialog's single tab stop, so Tab and
  // Shift+Tab both stay on it — focus can never reach the page behind.
  const onDialogKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      inputRef.current?.focus();
    }
  };

  const onBackdropMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose(true);
  };

  const renderOption = ({ item, index }: { item: PaletteItem; index: number }) => {
    const body =
      item.kind === "view" ? (
        <>
          <span className="cp-item-name">{item.label}</span>
          <span className="cp-item-sub">{item.href}</span>
        </>
      ) : (
        <>
          <span className="cp-item-main">
            <span className="cp-item-name">
              {item.row.emoji} {item.row.name}
            </span>
            <span className={`num ${item.row.price === null ? "mute" : ""}`}>{formatPrice(item.row)}</span>
            <span className={`num ${pctClass(item.row.change_pct_1d)}`}>{formatPct(item.row.change_pct_1d)}</span>
          </span>
          <span className="cp-item-sub">{item.row.instrument_id}</span>
        </>
      );
    return (
      <div
        key={`${item.kind}:${item.id}`}
        id={optionId(index)}
        role="option"
        aria-selected={index === active}
        className="cp-item"
        data-cmd-index={index}
        data-cmd-id={item.id}
        onClick={(ev: ReactMouseEvent<HTMLDivElement>) => execute(item, ev.shiftKey)}
        onMouseMove={() => setActive(index)}
      >
        {body}
      </div>
    );
  };

  const viewsLabel = t("commoditiesUnified.commandPalette.viewsGroup");
  const instrumentsLabel = t("commoditiesUnified.commandPalette.instrumentsGroup").replace("{count}", String(instrumentItems.length));

  return createPortal(
    <div className="cp-backdrop" onMouseDown={onBackdropMouseDown}>
      <div
        className="cp-dialog"
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        data-cu-command-palette="true"
        onKeyDown={onDialogKeyDown}
      >
        <h2 className="cp-title" id={titleId}>
          {t("commoditiesUnified.commandPalette.title")}
        </h2>
        <div className="cp-input-row">
          <span className="mono mute" aria-hidden="true">
            ›
          </span>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={items.length > 0 ? listId : undefined}
            aria-activedescendant={activeItem ? optionId(active) : undefined}
            aria-autocomplete="list"
            aria-label={t("commoditiesUnified.commandPalette.searchLabel")}
            placeholder={t("commoditiesUnified.commandPalette.placeholder")}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <span className="cp-kbd" aria-hidden="true">
            Esc
          </span>
        </div>
        {items.length === 0 ? (
          <div className="cp-empty" role="status">
            {t("commoditiesUnified.commandPalette.noMatches")}
          </div>
        ) : (
          <div className="cp-list" id={listId} role="listbox" aria-label={t("commoditiesUnified.commandPalette.searchLabel")} ref={listRef}>
            {viewItems.length > 0 ? (
              <div role="group" aria-label={viewsLabel}>
                <div className="cp-grp" aria-hidden="true">
                  {viewsLabel}
                </div>
                {viewItems.map(renderOption)}
              </div>
            ) : null}
            {instrumentItems.length > 0 ? (
              <div role="group" aria-label={instrumentsLabel}>
                <div className="cp-grp" aria-hidden="true">
                  {instrumentsLabel}
                </div>
                {instrumentItems.map(renderOption)}
              </div>
            ) : null}
          </div>
        )}
        <div className="cp-foot" id={hintId}>
          <span>{t("commoditiesUnified.commandPalette.footNav")}</span>
          <span>{t("commoditiesUnified.commandPalette.footEnter")}</span>
          <span>{t("commoditiesUnified.commandPalette.footShiftEnter")}</span>
          <span>{t("commoditiesUnified.commandPalette.footEsc")}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
