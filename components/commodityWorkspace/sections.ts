/**
 * components/commodityWorkspace/sections.ts — the v8.8.4 Commodity instrument
 * research workspace's single-scroll sections, in order (the class contract:
 * chart, instrument metrics, research, evidence, research chat). One source
 * of truth for each section's number and id — read by the anchor navigation
 * (components/stock/detail/AnchorNav, shared) and the section headings.
 * Titles are translated by the client through the `commodityWorkspace.nav.*`
 * keys (the `key` field); the dependency-free list costs the first-load
 * bundle nothing.
 */
export const COMMODITY_WORKSPACE_SECTIONS = [
  { id: "cw-sec-chart", key: "chart", n: 1, title: "Chart", heading: null },
  { id: "cw-sec-metrics", key: "metrics", n: 2, title: "Metrics", heading: null },
  { id: "cw-sec-research", key: "research", n: 3, title: "Research", heading: null },
  { id: "cw-sec-evidence", key: "evidence", n: 4, title: "Evidence", heading: null },
  { id: "cw-sec-chat", key: "chat", n: 5, title: "Research Chat", heading: null },
] as const;

export type CommoditySectionId = (typeof COMMODITY_WORKSPACE_SECTIONS)[number]["id"];

export function commoditySection(id: CommoditySectionId) {
  return COMMODITY_WORKSPACE_SECTIONS.find((s) => s.id === id)!;
}

/** The heading element a section's aria-labelledby points at. */
export const sectionHeadingId = (id: CommoditySectionId): string => `cw-h-${id.slice("cw-sec-".length)}`;

/** Legacy `?tab=` spellings of the former tabbed commodity page — every one of
 *  its modules now lives in the Research section, so no inbound link breaks. */
export const COMMODITY_LEGACY_TABS: Readonly<Record<string, string>> = {
  overview: "cw-sec-research",
  technical: "cw-sec-research",
  wisdom: "cw-sec-research",
  knowledge: "cw-sec-research",
};

/** The evidence groups a `[data-evidence]` control can name (the blueprint's
 *  `commodities:<symbol>:<metric>` keys) with their human label key. */
export const EVIDENCE_GROUPS = [
  { metric: "quote", label: "quote" },
  { metric: "price_series", label: "priceSeries" },
  { metric: "technicals", label: "technicals" },
  { metric: "range_52w", label: "range52w" },
  { metric: "volume", label: "volume" },
  { metric: "contract_label", label: "contractLabel" },
  { metric: "curve.spot", label: "spot" },
  { metric: "curve.futures_curve", label: "futuresCurve" },
  { metric: "curve.expiry", label: "expiry" },
  { metric: "curve.roll", label: "roll" },
  { metric: "curve.inventory", label: "inventory" },
] as const;
