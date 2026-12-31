"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

import { STOCK_DETAIL_SECTIONS, type StockDetailSection } from "./stockDetailSections";

/** v8.8 §05: the stock page has no tab workflow any more — legacy `?tab=` links
 *  (overview, fundamentals, technicals, price-action, wisdom, chat, evidence,
 *  peers) scroll to the matching section instead, so no inbound link breaks. */
const LEGACY_TAB_TO_SECTION: Record<string, string> = {
  overview: "sd-sec-fundamentals",
  fundamentals: "sd-sec-fundamentals",
  technicals: "sd-sec-chart",
  technical: "sd-sec-chart",
  "price-action": "sd-sec-financials",
  wisdom: "sd-sec-wisdom",
  chat: "sd-sec-chat",
  evidence: "sd-sec-evidence",
  peers: "sd-sec-peers",
};

/** How far below the viewport top a section top must sit to count as "reached"
 *  (the sticky anchor strip's height, matching the sections' scroll-margin-top). */
const HEADER_OFFSET_PX = 56;

/** Scroll-spy for the anchor navigation (v8.8 §09): the current section is the
 *  LAST one whose top has passed the sticky strip — deterministic for any scroll
 *  position, where "first intersecting section" lagged one section behind.
 *  Plus the legacy-tab scroll. Loaded on demand so the page's first-load bundle
 *  carries the anchor links and nothing else from this feature. */
export function AnchorSpy({ onActive }: { onActive: (id: string) => void }) {
  const tab = useSearchParams().get("tab");

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: StockDetailSection["id"] = STOCK_DETAIL_SECTIONS[0].id;
      for (const s of STOCK_DETAIL_SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top - HEADER_OFFSET_PX <= 8) current = s.id;
      }
      onActive(current);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [onActive]);

  useEffect(() => {
    const id = tab ? LEGACY_TAB_TO_SECTION[tab.toLowerCase()] : undefined;
    const el = id ? document.getElementById(id) : null;
    if (el) el.scrollIntoView({ block: "start" });
  }, [tab]);

  return null;
}
