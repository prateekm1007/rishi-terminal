"use client";

// P0-PARITY (founder order, 29 Dec 2026): horizontally scrolling rows — the
// shell ticker track and the /news region + category pills — get a
// right-edge fade mask and subtle arrow controls. Live audit at main @
// 818502d8: both rows clipped their last item at the right edge ("BANK NIFTY
// 62,849.7…" cut mid-number) with no hint that more content lay off-screen.
//
// Contract:
//   - the mask sits in the row's own right padding, so the last item is never
//     dimmed at scroll end, and it is REMOVED when the content fits (nothing
//     overflows ⇒ nothing to hint at);
//   - arrows are real buttons with accessible names; each is disabled at its
//     scroll edge and the pair is not rendered when nothing overflows;
//   - the native scroll is untouched — keyboard, touch and wheel behave
//     exactly as before (the track stays the focusable scroll region).
// No data, no clock: pure presentation.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

interface ScrollEdges {
  /** content extends past the left edge */
  left: boolean;
  /** content extends past the right edge */
  right: boolean;
  /** the content is wider than the viewport */
  scrollable: boolean;
}

function readEdges(el: HTMLElement): ScrollEdges {
  const max = el.scrollWidth - el.clientWidth;
  return {
    left: el.scrollLeft > 1,
    right: el.scrollLeft < max - 1,
    scrollable: max > 1,
  };
}

function sameEdges(a: ScrollEdges, b: ScrollEdges): boolean {
  return a.left === b.left && a.right === b.right && a.scrollable === b.scrollable;
}

/** Scroll-edge state of a horizontally scrolling element, kept current on
 *  scroll, on window resize, when the element or its content resizes, and
 *  when the children are replaced (a late data load). */
function useScrollEdges(track: RefObject<HTMLElement | null>): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false, scrollable: false });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let observedChild: Element | null = null;

    const update = () => setEdges((prev) => {
      const next = readEdges(el);
      return sameEdges(prev, next) ? prev : next;
    });
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const sync = () => {
      // The first child carries the row's content width — observe whichever
      // element currently holds it.
      const child = el.firstElementChild;
      if (resizeObserver && child !== observedChild) {
        if (observedChild) resizeObserver.unobserve(observedChild);
        if (child) resizeObserver.observe(child);
        observedChild = child;
      }
      update();
    };

    sync();
    el.addEventListener("scroll", update, { passive: true });
    if (resizeObserver) resizeObserver.observe(el);
    const mutationObserver =
      typeof MutationObserver === "undefined" ? null : new MutationObserver(sync);
    mutationObserver?.observe(el, { childList: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [track]);
  return edges;
}

export function ScrollFadeRow({
  children,
  label,
  className = "",
  style,
  trackStyle,
  arrows = true,
  ...rest
}: {
  children: ReactNode;
  /** accessible name of the row ("ticker", "news categories") — used in the arrow labels */
  label: string;
  className?: string;
  style?: CSSProperties;
  /** styles for the scrolling track itself (e.g. gap between items) */
  trackStyle?: CSSProperties;
  arrows?: boolean;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "style | children">) {
  const trackRef = useRef<HTMLDivElement>(null);
  const { left, right, scrollable } = useScrollEdges(trackRef);
  const nudge = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(120, Math.round(el.clientWidth * 0.6)), behavior: "smooth" });
  };
  return (
    <div className={`scroll-fade-wrap ${className}`.trim()} style={style} data-scroll-fade={label}>
      <div
        ref={trackRef}
        className={`scroll-fade-track${scrollable ? " has-overflow" : ""}`}
        style={trackStyle}
        {...rest}
      >
        {children}
      </div>
      {arrows && scrollable ? (
        <div className="scroll-fade-arrows">
          <button
            type="button"
            className="scroll-fade-btn"
            aria-label={`Scroll ${label} left`}
            disabled={!left}
            onClick={() => nudge(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="scroll-fade-btn"
            aria-label={`Scroll ${label} right`}
            disabled={!right}
            onClick={() => nudge(1)}
          >
            ›
          </button>
        </div>
      ) : null}
    </div>
  );
}
