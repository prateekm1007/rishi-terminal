/**
 * lib/pulse/desk/palette.ts — the command palette's model (token:
 * pulse-v7-desk-chrome).
 *
 * Items, in the mockup's order: the six tabs, the three Global sub-views,
 * the brief, the depth toggle, every observable signal (opening the
 * inspector by its display key) and the six evidence state filters. Counts
 * come from the rosters the tabs already read; signal labels carry each
 * signal's computed print and change. Tab jumps ride the URL mechanism the
 * strip uses (`/pulse?tab=<id>`, `&sub=<world|crypto|forex>`); the evidence
 * filter hands off through `&ev=<state>` (ignored harmlessly until the
 * Evidence tab reads it).
 *
 * Pure: no clock, no randomness, no I/O.
 */

import { PULSE_TABS, type PulseTab } from "@/lib/pulse/pulseTabs";
import { pulseTabLabel } from "./depth";
import { CRYPTO_ASSETS } from "@/data/crypto";
import { FOREX_PAIRS } from "@/data/forex";
import { WORLD_ROSTER, type GlobalSubView } from "@/lib/pulse/globalView";
import { FRESHNESS_STATES } from "@/lib/pulse/evidenceStates";
import { signedPct } from "@/lib/pulse/overviewStory";
import type { SignalIndex } from "./signalIndex";

export type PaletteAction =
  | { type: "tab"; tab: PulseTab }
  | { type: "sub"; sub: GlobalSubView }
  | { type: "brief" }
  | { type: "depth" }
  | { type: "inspect"; key: string }
  | { type: "evidence"; state: string };

export interface PaletteItem {
  id: string;
  label: string;
  /** The right-hand "kind · sub" column: the kind (Tab, Ticker, Sector…). */
  kind: string;
  /** The right-hand column's second half (the route, the group, the policy). */
  sub: string;
  /** The URL a navigation item jumps to; empty for modal / inspector actions. */
  href: string;
  action: PaletteAction;
}

/** Results shown before the user types (the mockup's short list). */
export const PALETTE_EMPTY_COUNT = 14;
/** The cap on a filtered list. */
export const PALETTE_MAX_RESULTS = 18;

const SUB_VIEWS: ReadonlyArray<{ key: GlobalSubView; label: string; count: number }> = [
  { key: "world", label: `World Markets (${WORLD_ROSTER.length} indices)`, count: WORLD_ROSTER.length },
  { key: "crypto", label: `Crypto Desk (${CRYPTO_ASSETS.length} assets)`, count: CRYPTO_ASSETS.length },
  { key: "forex", label: `Forex Desk (${FOREX_PAIRS.length} pairs)`, count: FOREX_PAIRS.length },
];

/** The palette's kind column for a signal. */
const SIGNAL_KIND: Record<string, string> = {
  ticker: "Ticker",
  sector: "Sector",
  crypto: "Crypto",
  forex: "Forex",
  deal: "Deal",
};

/** "ANNUAL OK" → "annual-ok" — the `&ev=` hand-off value. */
export function evidenceStateSlug(state: string): string {
  return state.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Every item, computed from the index and the tabs' own rosters. */
export function buildPaletteItems(index: SignalIndex): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const tab of PULSE_TABS) {
    const href = `/pulse?tab=${tab}`;
    items.push({ id: `tab:${tab}`, label: `Go to ${pulseTabLabel(tab)}`, kind: "Tab", sub: href, href, action: { type: "tab", tab } });
  }
  for (const s of SUB_VIEWS) {
    const href = `/pulse?tab=global&sub=${s.key}`;
    items.push({ id: `sub:${s.key}`, label: s.label, kind: "Sub-view", sub: "Global", href, action: { type: "sub", sub: s.key } });
  }
  items.push({ id: "brief", label: "60-Second Brief", kind: "Brief", sub: "Modal", href: "", action: { type: "brief" } });
  items.push({ id: "depth", label: "Toggle Skim / Deep Reading Mode", kind: "Mode", sub: "Layout", href: "", action: { type: "depth" } });
  for (const s of index.signals) {
    if (!s.observable) continue;
    items.push({
      id: s.id,
      label: `${s.title} — ${s.priceText} (${signedPct(s.changePct)})`,
      kind: SIGNAL_KIND[s.kind] ?? "Ticker",
      sub: s.sub,
      href: "",
      action: { type: "inspect", key: s.id },
    });
  }
  for (const row of FRESHNESS_STATES) {
    const href = `/pulse?tab=evidence&ev=${evidenceStateSlug(row.state)}`;
    items.push({
      id: `ev:${row.state}`,
      label: `Filter Evidence: ${row.state}`,
      kind: "Evidence",
      sub: "Policy",
      href,
      action: { type: "evidence", state: row.state },
    });
  }
  return items;
}

/** Substring match over label + kind + sub; an empty query shows the short list; capped at 18. */
export function filterPaletteItems(items: readonly PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (q === "") return items.slice(0, PALETTE_EMPTY_COUNT);
  return items
    .filter((it) => `${it.label} ${it.kind} ${it.sub}`.toLowerCase().includes(q))
    .slice(0, PALETTE_MAX_RESULTS);
}

/** Move the cursor by one step inside a list of `count` items (clamped). */
export function stepPaletteCursor(idx: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, idx + delta));
}
