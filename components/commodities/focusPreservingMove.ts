"use client";
/**
 * Focus-preserving move (commodities unified v8 shell).
 *
 * The shared chrome (UnifiedTopBar, CommodityRibbon) renders in-flow for the
 * server response and moves into a viewport-fixed portal layer right after
 * hydration. React cannot move a DOM node between containers — it unmounts
 * the in-flow subtree and mounts a new one — so a control that had keyboard
 * focus at that instant is detached and focus falls to <body>. A keyboard
 * user who reaches the Jump button or a ribbon chip in that window is thrown
 * back to the start of the document (reproduced by
 * test/smoke/commoditiesV8Shell.spec.ts "focus placed on the Jump button
 * before hydration …").
 *
 * The fix is two calls around the state flip that performs the move:
 *   - `captureFocusKey(root)` immediately BEFORE the flip commits;
 *   - `restoreFocusKey(root, key)` in a layout effect keyed on that state,
 *     i.e. after the re-created subtree is in the document.
 * The key is a stable attribute of the focused control (its id, one of the
 * ribbon's data attributes, or a link's href); focus is restored only when it
 * was actually dropped, never over a deliberate later focus.
 */

export interface FocusKey {
  attr: "id" | "data-select-id" | "data-instrument-id" | "href";
  value: string;
}

function keyOf(el: Element, root: HTMLElement): FocusKey | null {
  if (!root.contains(el)) return null;
  if (el.id) return { attr: "id", value: el.id };
  for (const attr of ["data-select-id", "data-instrument-id"] as const) {
    const value = el.getAttribute(attr);
    if (value) return { attr, value };
  }
  if (el instanceof HTMLAnchorElement) {
    const href = el.getAttribute("href");
    if (href) return { attr: "href", value: href };
  }
  return null;
}

/** Read the focused control's key inside `root` — call right before the move. */
export function captureFocusKey(root: HTMLElement | null): FocusKey | null {
  const active = document.activeElement;
  return root && active instanceof HTMLElement ? keyOf(active, root) : null;
}

/** Re-focus the re-created control — call after the move has committed. */
export function restoreFocusKey(root: HTMLElement | null, key: FocusKey | null): void {
  if (!root || !key) return;
  // Focus was not dropped (the user moved on, or nothing was focused here).
  if (document.activeElement && document.activeElement !== document.body) return;
  root.querySelector<HTMLElement>(`[${key.attr}="${CSS.escape(key.value)}"]`)?.focus();
}
