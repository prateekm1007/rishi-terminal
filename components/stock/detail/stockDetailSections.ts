/**
 * The stock detail's single-scroll sections, in order (v8.8 §05 D). Section 1
 * (Chart) is the v88 StockDetailWorkspace fed by the symbol bundle
 * (components/stockDetail, merged in #681); 2–6 and 8 render in
 * StockPageClient or as server-rendered slots (Evidence & Filings, Research
 * Chat); 9 (Story) is the Storybook shell mounted by the page. One source of
 * truth for each section's number, title and the question it answers — read
 * by the anchor navigation and the section headings. Dependency-free on
 * purpose: it costs the first-load bundle nothing.
 */
export const STOCK_DETAIL_SECTIONS = [
  { id: "sd-sec-chart", n: 1, title: "Chart", heading: null }, // the workspace carries its own heading
  { id: "sd-sec-fundamentals", n: 2, title: "Fundamentals", heading: "Profitability, leverage & capital efficiency" },
  { id: "sd-sec-financials", n: 3, title: "Financials", heading: "Quarterly performance" },
  { id: "sd-sec-shareholding", n: 4, title: "Shareholding", heading: "Ownership structure" },
  { id: "sd-sec-peers", n: 5, title: "Peers", heading: "Peer comparison" },
  { id: "sd-sec-wisdom", n: 6, title: "Rishi Wisdom", heading: "Framework assessments & disagreement" },
  { id: "sd-sec-evidence", n: 7, title: "Evidence & Filings", heading: "Where every number comes from" },
  // 8's heading carries the symbol ("Ask Rishi about RELIANCE"); 9's shell carries its own.
  { id: "sd-sec-chat", n: 8, title: "Research Chat", heading: null },
  { id: "sd-sec-story", n: 9, title: "Story", heading: null },
] as const;

export type StockDetailSection = (typeof STOCK_DETAIL_SECTIONS)[number];

export const stockDetailSection = (id: StockDetailSection["id"]): StockDetailSection => STOCK_DETAIL_SECTIONS.find((s) => s.id === id)!;

/** The heading element a section's aria-labelledby points at. */
export const sectionHeadingId = (s: StockDetailSection): string => `sd-h-${s.id.slice("sd-sec-".length)}`;
