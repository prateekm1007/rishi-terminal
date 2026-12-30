"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * <Drawer> — the one accessible overlay primitive for the v8.1 shell
 * (Full Audit, Metric Registry, Disclaimer, Ask Rishi sheet).
 *
 * Accessibility contract (WCAG 2.2): role="dialog" + aria-modal, labelled by
 * its heading, focus moves into the panel on open and is trapped inside,
 * Esc closes, the backdrop click closes, and focus returns to the opener.
 * On narrow viewports the sheet docks to the bottom (the prototype's
 * "sticky mobile bottom sheet"); on desktop it slides in from the right.
 */

export function Drawer({
  open,
  onClose,
  title,
  titleId,
  children,
  variant = "drawer",
  width = 650,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Stable id for the heading so aria-labelledby survives re-renders. */
  titleId?: string;
  children: ReactNode;
  variant?: "drawer" | "sheet";
  width?: number;
}) {
  const autoId = useId();
  const headingId = titleId ?? `drawer-${autoId}`;
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // The parent passes a fresh arrow each render; keep the latest in a ref so
  // the focus effect below runs once per open, not once per parent re-render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    const previouslyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    const focusables = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    // Move focus into the panel synchronously once it is laid out (robust
    // against re-renders; the first Tab then reaches the first control).
    (focusables()[0] ?? panel)?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const list = focusables();
      if (list.length === 0) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previouslyOverflow;
      openerRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={`v81 backdrop open${variant === "sheet" ? " v81-sheet" : ""}`}
      data-drawer-backdrop
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className={variant === "sheet" ? "bottom-sheet" : "drawer"}
        style={variant === "drawer" ? { maxWidth: width } : undefined}
      >
        {variant === "sheet" ? <div className="sheet-handle" aria-hidden="true" /> : null}
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div id={headingId} style={{ minWidth: 0 }}>
            {title}
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Close">
            Close &times;
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
