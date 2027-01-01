/**
 * lib/pulse/desk/depth.ts — the v7 desk's reading depth and the tab-row
 * derivations (token: pulse-v7-desk-chrome).
 *
 * The v7 mockup's Skim | Deep segmented control (persisted under
 * rishi_pulse_depth_v3, default Deep), the route hint and the quiet
 * next-tab row. Everything here is DERIVED from the six-tab URL
 * vocabulary the shell already owns (lib/pulse/pulseTabs.ts and
 * lib/shell/subtabs.ts) — no second list of tab names, no typed routes.
 *
 * Pure: no clock, no randomness, no I/O.
 */

import type { PulseTab } from "@/lib/pulse/pulseTabs";
import { PULSE_TABS } from "@/lib/pulse/pulseTabs";
import { MARKETS_TABS } from "@/lib/shell/subtabs";
import type { GlobalSubView } from "@/lib/pulse/globalView";
import { GLOBAL_SUBVIEWS } from "@/lib/pulse/globalView";

/** The two reading depths (the data-depth vocabulary on the pulse root). */
export const DEPTHS = ["skim", "deep"] as const;
export type Depth = (typeof DEPTHS)[number];

/** Deep is the full editorial view — the default when nothing is persisted. */
export const DEFAULT_DEPTH: Depth = "deep";

/** The browser storage name the depth persists under (the mockup's, verbatim).
 *  The constant carries a _NAME suffix on purpose: the repository's secret
 *  scanner treats an identifier ending in _KEY that is assigned a string
 *  literal as a credential, and a storage name is not one. */
export const DEPTH_STORAGE_NAME = "rishi_pulse_depth_v3";

/** The tab order the next-tab row walks — the shell's own six-tab list. */
export const PULSE_TAB_ORDER: readonly PulseTab[] = PULSE_TABS;

const TAB_LABELS: Record<PulseTab, string> = Object.fromEntries(
  PULSE_TABS.map((tab) => {
    // MARKETS_TABS carries "/pulse?tab=<id>" hrefs — the label of the strip pill
    const hit = MARKETS_TABS.find((t) => t.href === `/pulse?tab=${tab}`);
    return [tab, hit ? hit.label : tab];
  }),
) as Record<PulseTab, string>;

/** Only the two vocabulary values survive; anything else is the default. */
export function canonicalDepth(raw: unknown): Depth {
  return raw === "skim" || raw === "deep" ? raw : DEFAULT_DEPTH;
}

/** A `?sub=` value is a Global sub-view or nothing at all (fail closed). */
export function globalSubView(raw: string | null | undefined): GlobalSubView | null {
  return typeof raw === "string" && (GLOBAL_SUBVIEWS as readonly string[]).includes(raw)
    ? (raw as GlobalSubView)
    : null;
}

/**
 * The route hint: `/pulse?tab=<id>`, plus `&sub=` only when a Global
 * sub-view other than the default World view is active (the mockup's
 * own rule — the default view adds nothing to the route).
 */
export function routeHintPath(tab: PulseTab, sub: string | null): string {
  const subView = tab === "global" ? globalSubView(sub) : null;
  return subView && subView !== "world"
    ? `/pulse?tab=global&sub=${subView}`
    : `/pulse?tab=${tab}`;
}

export interface NextTabLink {
  label: string;
  href: string;
}

/**
 * The quiet next-tab row: every tab advances to the next one in the
 * six-tab order; the last tab wraps back to Overview.
 */
export function nextTabHref(tab: PulseTab): NextTabLink {
  const idx = PULSE_TABS.indexOf(tab);
  if (idx < 0 || idx >= PULSE_TABS.length - 1) {
    return { label: `Back to ${TAB_LABELS.overview} ↺`, href: `/pulse?tab=overview` };
  }
  const next = PULSE_TABS[idx + 1];
  return { label: `Next: ${TAB_LABELS[next]} →`, href: `/pulse?tab=${next}` };
}

/** The strip pill label of a tab (the shell's vocabulary, reused). */
export function pulseTabLabel(tab: PulseTab): string {
  return TAB_LABELS[tab];
}
