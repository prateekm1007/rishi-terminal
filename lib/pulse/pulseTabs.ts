/**
 * lib/pulse/pulseTabs.ts — the owner-locked six-tab Market Pulse shell
 * (token: pulse-shell-6tab, 2027-01-01; PR 1 of 3).
 *
 * The locked mockup (upload/db0d3be654e42a61/rishi_market_pulse_complete_
 * wsj_meets_storybook_interactive_mockup.html) replaces the legacy
 * 11-entry strip with exactly six tabs: Overview | Global | Sectors |
 * Macro & Brief | Block Deals | Evidence. `/pulse` with no param — and
 * every Markets nav hit — lands on Overview.
 *
 * Legacy `?tab=` values (the old strip's entries) alias into the six so
 * deep links keep rendering the pane that owns their content (remount,
 * not removal — nothing 404s between PR1 and PR3, which rebuild the
 * Global/Sectors/Macro/Deals panes). An unknown value lands on Overview,
 * the same pane the no-param default renders — never a dead pane.
 *
 * Pure: no clock, no randomness, no I/O.
 */

/** The six owner-locked tab keys (the ?tab= vocabulary). */
export const PULSE_TABS = ["overview", "global", "sectors", "macro", "deals", "evidence"] as const;

export type PulseTab = (typeof PULSE_TABS)[number];

function isPulseTab(t: string): t is PulseTab {
  return (PULSE_TABS as readonly string[]).includes(t);
}

/**
 * Legacy strip entries folded into the six by the locked design:
 *   - world markets      → Global (its route /pulse/markets stays)
 *   - rotation, breadth  → Sectors (breadth + rotation, one tab)
 *   - currency, brief    → Macro & Brief (the FX simulator and the
 *                          archival brief live on the macro tab)
 *   - blocks             → Block Deals (Deals)
 */
const LEGACY_TAB_ALIAS: Record<string, PulseTab> = {
  markets: "global",
  rotation: "sectors",
  breadth: "sectors",
  currency: "macro",
  brief: "macro",
  blocks: "deals",
};

/**
 * The tab a `?tab=` value renders: one of the six, or Overview when the
 * value is absent/unknown. This is the ONE mapping both the page and the
 * shell strip read, so the active pill and the rendered pane can never
 * disagree (the sticky-Evidence defect class).
 */
export function canonicalPulseTab(raw: string | null | undefined): PulseTab {
  if (!raw) return "overview";
  if (isPulseTab(raw)) return raw;
  return LEGACY_TAB_ALIAS[raw] ?? "overview";
}
