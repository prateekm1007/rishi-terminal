/**
 * The 26 audit items the Master Storybook's "Full Audit" drawer enumerates
 * (prototype lines 957–982). Each row carries the production status that
 * the LIVE site has earned — never the prototype's blanket "fixed" claim.
 *
 * Status vocabulary (C1 — state only what is verified):
 *   VERIFIED    — a named, committed probe or evidence file proves it on production.
 *   IN_PROGRESS — work merged or in flight; production proof not yet captured.
 *   PENDING     — not yet addressed or not yet measured.
 * Flipping a row to VERIFIED requires naming the evidence in `evidence`.
 */

export type AuditStatus = "VERIFIED" | "IN_PROGRESS" | "PENDING";

export interface AuditItem {
  n: number;
  route: string;
  /** The defect the live audit found (prototype wording). */
  defect: string;
  /** The Master Storybook's intended fix (prototype wording). */
  fix: string;
  status: AuditStatus;
  /** Evidence pointer required for VERIFIED (probe name or committed evidence path). */
  evidence?: string;
}

export const AUDIT_ITEMS: readonly AuditItem[] = [
  { n: 1, route: "Global Ticker", defect: "‹ › overlaps text", fix: "Separated scroll controls", status: "PENDING" },
  { n: 2, route: "Global Theme", defect: "Serif/sans & / vs › mismatch", fix: "Unified design system & /", status: "IN_PROGRESS", evidence: "Phase 1 shared design system (this PR)" },
  { n: 3, route: "Today Hero", defect: "Nifty/Sensex banner vs cards mismatch", fix: "Single synced ledger", status: "PENDING" },
  { n: 4, route: "Today Lens", defect: "Claims USD/INR unobserved", fix: "Reads live USD/INR with attribution", status: "PENDING" },
  { n: 5, route: "Today vs Crypto", defect: "BTC $48,617 vs $47,969", fix: "Unified observation timestamp", status: "PENDING" },
  { n: 6, route: "Lab Overview", defect: "−₹13 vs −1.26%; TWRR label", fix: "Exact Qty × (LTP − PrevClose) + HPR label", status: "IN_PROGRESS", evidence: "lib/lab/money.ts, lib/lab/returns.ts (Phase 0, PR #663)" },
  { n: 7, route: "Lab Resilience", defect: "Unexplained score / missing formula", fix: "42/100 with 83.33% / 85% wt published", status: "IN_PROGRESS", evidence: "lib/lab/resilience.ts (Phase 0, PR #663)" },
  { n: 8, route: "Lab Philosophy", defect: "Rows wrongly say TCS wins 20", fix: "20 real individual rows", status: "IN_PROGRESS", evidence: "lib/lab/frameworkRows.ts (Phase 0, PR #663)" },
  { n: 9, route: "Lab Heatmap", defect: "Solid black STOCK column in Light mode", fix: "Clean high-contrast Light mode", status: "PENDING" },
  { n: 10, route: "Lab Radar/Hist", defect: "No SVG chart; blank score cells", fix: "SVG Snowflake + gated return bars", status: "PENDING" },
  { n: 11, route: "Lab Compare", defect: "Missing glyph on chips/Matrix", fix: "Clean SVG/text controls", status: "PENDING" },
  { n: 12, route: "Pulse Overview", defect: "KPI strip shows −0.00%", fix: "Exact −0.46 / −0.74 / −0.85%", status: "PENDING" },
  { n: 13, route: "Pulse Rotation", defect: "Wrongly renders Macro Regime", fix: "Dedicated four-quadrant RRG (SIMULATED until real RS series)", status: "PENDING" },
  { n: 14, route: "Pulse Breadth", defect: "Says LIVE vs ticker CACHED", fix: "Consistent CACHED badge", status: "PENDING" },
  { n: 15, route: "Pulse Currency", defect: "Missing emoji space ( 💻IT )", fix: "Clean 5-row matrix + slider", status: "PENDING" },
  { n: 16, route: "Bonds Screener", defect: "Exposes (AUDIT P0) to users", fix: "Clean investor copy", status: "PENDING" },
  { n: 17, route: "Forex Rishis", defect: "Lost tabs, 'dont' typo, orphan 4th card", fix: "Tabs kept, typo fixed, 2×2", status: "PENDING" },
  { n: 18, route: "News", defect: "Cricket + CDC; overlapping pills", fix: "Finance-only, zero overlap", status: "PENDING" },
  { n: 19, route: "Rishis Sidebar", defect: "Plain <div> items (not keyboard accessible)", fix: "Semantic <button> + focus + ARIA", status: "PENDING" },
  { n: 20, route: "Rishis Footer", defect: "Plural bug: 1 messages", fix: "1 message / 2 messages", status: "PENDING" },
  { n: 21, route: "Rishis Composer", defect: "Low-contrast pastel green Send", fix: "WCAG AA high-contrast emerald", status: "PENDING" },
  { n: 22, route: "Rishis Header", defect: "Jim Chanos CHAT-ONLY missing in header", fix: "Shown in both sidebar & header", status: "PENDING" },
  { n: 23, route: "Rishis Search", defect: "'Bharat' yields blank space, no message", fix: "Matches region/tags + empty state", status: "PENDING" },
  { n: 24, route: "Rishis Disclaimer", defect: "Full Disclaimer click is a dead no-op", fix: "Opens accessible Disclaimer modal", status: "PENDING" },
  { n: 25, route: "Rishis Discovery", defect: "No Bharat/Global, Legend/Master or grid view", fix: "Region + tier filters + 21-card grid", status: "PENDING" },
  { n: 26, route: "Rishis Replies", defect: "Unstructured chat; no 5-field contract", fix: "5-field card + provenance + stock context", status: "PENDING" },
] as const;

export const AUDIT_ITEM_COUNT = AUDIT_ITEMS.length;

export function auditCounts(items: readonly AuditItem[] = AUDIT_ITEMS) {
  const verified = items.filter((i) => i.status === "VERIFIED").length;
  const inProgress = items.filter((i) => i.status === "IN_PROGRESS").length;
  return { verified, inProgress, pending: items.length - verified - inProgress, total: items.length };
}
