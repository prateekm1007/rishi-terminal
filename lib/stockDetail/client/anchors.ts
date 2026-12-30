// lib/stockDetail/client/anchors.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// The workspace is ONE page with a single-scroll research area. Its anchor
// bar (seven numbered sections) and the legacy `?tab=` links the pre-v8.8
// shell strip handed out both resolve here, so an old link
// (/stock/TCS?tab=technicals) keeps working: it scrolls to the zone that now
// owns that content instead of rendering a second identical pill page.
//
// Spec §05 "Navigation and state model": "Keep the screener as the entry
// point and preserve all existing global navigation." — the legacy tab ids
// are exactly the eight the old lib/shell/subtabs.ts strip produced.

/** The research area's sections, in their numbered display order (§05 zone D). */
export const WORKSPACE_ANCHORS = [
  "fundamentals",
  "financials",
  "shareholding",
  "peers",
  "wisdom",
  "evidence",
  "chat",
] as const;
export type WorkspaceAnchor = (typeof WORKSPACE_ANCHORS)[number];

/** Zone B (the chart workspace) — the legacy Technicals / Price Action tabs land here. */
export const CHART_ANCHOR_ID = "chart";

/** The page top — the legacy Overview tab was the whole page; no scroll target. */
export const TOP_ANCHOR_ID = "top";

/** Where a legacy `?tab=` value lands: a research anchor, the chart, or the top. */
export type AnchorTarget = WorkspaceAnchor | typeof CHART_ANCHOR_ID | typeof TOP_ANCHOR_ID;

/** The explicit legacy → anchor table. Every id the old strip emitted is listed. */
export const LEGACY_TAB_TO_ANCHOR: Readonly<Record<string, AnchorTarget>> = {
  overview: TOP_ANCHOR_ID,
  fundamentals: "fundamentals",
  // the pre-v8.8 internal id (StockPageClient.normalizeStockTab) and the public one
  technical: CHART_ANCHOR_ID,
  technicals: CHART_ANCHOR_ID,
  "price-action": CHART_ANCHOR_ID,
  wisdom: "wisdom",
  chat: "chat",
  evidence: "evidence",
  peers: "peers",
};

export interface ResolvedAnchor {
  anchor: AnchorTarget;
}

/** Resolve a raw `?tab=` value (case-insensitive, trimmed); null when unknown. */
export function resolveLegacyTab(raw: string | null | undefined): ResolvedAnchor | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().toLowerCase();
  if (key === "") return null;
  const anchor = Object.prototype.hasOwnProperty.call(LEGACY_TAB_TO_ANCHOR, key)
    ? LEGACY_TAB_TO_ANCHOR[key]
    : undefined;
  return anchor === undefined ? null : { anchor };
}

/** The element id of an anchor's section (used by the bar's hrefs and the scroll). */
export function anchorElementId(anchor: AnchorTarget): string {
  return anchor === CHART_ANCHOR_ID ? "stock-chart" : anchor === TOP_ANCHOR_ID ? "stock-top" : `section-${anchor}`;
}
