"use client";

/**
 * components/pulse/desk/useDialogFocus.ts — focus moved in, trapped,
 * restored (token: pulse-v7-desk-chrome).
 *
 * Every desk dialog (the command palette, the 60-Sec Brief modal, the
 * signal inspector) is mounted only while open. On mount this hook records
 * the element that had focus, moves focus to the dialog's initial target
 * (or the dialog itself), and traps Tab inside the container. On unmount
 * it returns focus to the recorded element — or, when that element left the
 * page with the dialog that opened it (the palette handing off to the
 * inspector), to the desk's always-present fallback target.
 *
 * Escape is handled once, by the desk's global keydown handler (it closes
 * the topmost surface); this hook only owns Tab.
 */

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FALLBACK = "[data-desk-focus-fallback]";

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
}

function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || (el as HTMLElement).isContentEditable;
}

export interface DialogFocusOptions {
  /** The element that should receive focus when the dialog opens. */
  initial?: RefObject<HTMLElement | null>;
}

/**
 * Returns the container ref. Call `useDialogFocus()` once per dialog and
 * spread the ref on the dialog's outermost element (it receives focus when
 * no initial target is given, so give it `tabIndex={-1}`).
 */
export function useDialogFocus(options: DialogFocusOptions = {}): RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const initial = options.initial;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = initial?.current ?? container;
    target.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = focusableIn(container);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !container.contains(active);
      if (event.shiftKey && (active === first || active === container || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    container.addEventListener("keydown", onKeyDown);

    return () => {
      container.removeEventListener("keydown", onKeyDown);
      if (returnTo && returnTo.isConnected) {
        returnTo.focus({ preventScroll: true });
        return;
      }
      const fallback = document.querySelector<HTMLElement>(FALLBACK);
      fallback?.focus({ preventScroll: true });
    };
  }, [initial]);

  return containerRef;
}

/** True when a keyboard event's target is a text-entry control. */
export function isTypingEvent(event: Event | React.SyntheticEvent): boolean {
  return isTypingTarget(event.target as Element | null);
}
