// lib/stockDetail/client/anchorHold.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// A legacy `?tab=` link scrolls to its zone as soon as the URL is read — while
// the page above it is still growing (lazy chunks landing). A scroll computes its
// destination ONCE, so when content is later inserted above the target the
// target drifts down. Measured on /stock/TCS?tab=technicals: the pre-existing
// Storybook shell above the page grows ~470px around the 1s mark, and the chart
// landed ~600px below where the link had put it.
//
// holdAnchor keeps the target where the link put it: every frame, whatever the
// target's document position moved by is added to the scroll position (the same
// thing browsers do for content above the viewport, applied to a scroll
// destination). The hold is BOUNDED (default 1.5s) and stops at the first user
// input (wheel, touch, key, pointer) — it never fights the user.
//
// Budget note: tiny and on the page's first load (it is the legacy-link landing).

export interface HoldWindow {
  /** The target's current document Y (`getBoundingClientRect().top + scrollY`). */
  absoluteTop(): number;
  scrollBy(x: number, y: number): void;
  requestAnimationFrame(callback: () => void): number;
  cancelAnimationFrame(id: number): void;
  now(): number;
  addEventListener(type: string, listener: () => void, options?: unknown): void;
  removeEventListener(type: string, listener: () => void, options?: unknown): void;
}

/** Any of these means the user has taken over the scroll. */
const INPUT_EVENTS = ["wheel", "touchstart", "keydown", "mousedown"] as const;

/** Sub-pixel layout noise is not drift. */
const DRIFT_TOLERANCE_PX = 1;

/** Hold `absoluteTop()`'s owner in place; returns the stop function (idempotent). */
export function holdAnchor(win: HoldWindow, maxMs = 1_500): () => void {
  const start = win.now();
  let lastTop = win.absoluteTop();
  let raf = 0;
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    win.cancelAnimationFrame(raf);
    for (const type of INPUT_EVENTS) win.removeEventListener(type, stop);
  };
  for (const type of INPUT_EVENTS) win.addEventListener(type, stop, { passive: true });
  const tick = () => {
    if (done) return;
    if (win.now() - start >= maxMs) return stop();
    const top = win.absoluteTop();
    const drift = top - lastTop;
    lastTop = top;
    if (Math.abs(drift) >= DRIFT_TOLERANCE_PX) win.scrollBy(0, drift);
    raf = win.requestAnimationFrame(tick);
  };
  raf = win.requestAnimationFrame(tick);
  return stop;
}

/** The browser's surface for a target element (client only — call inside effects). */
export function browserHoldWindow(el: Element): HoldWindow {
  return {
    absoluteTop: () => el.getBoundingClientRect().top + window.scrollY,
    scrollBy: (x, y) => window.scrollBy(x, y),
    requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
    now: () => performance.now(),
    addEventListener: (type, listener, options) => window.addEventListener(type, listener as EventListener, options as AddEventListenerOptions),
    removeEventListener: (type, listener) => window.removeEventListener(type, listener as EventListener),
  };
}
