// lib/stocksUnified/dossierTabStore.ts — client-safe tab state for the 9-tab
// stock dossier (spec §4 `?tab=` deep links; §5.4 tab bodies mount on first
// visit). It ships in /stock/[symbol]'s first-load bundle, so it is deliberately
// tiny: a module-level store (one dossier is mounted per page; the shell resets
// it on mount) consumed through useSyncExternalStore — no React, no context.
// Storage/journal helpers live in ./suPrefs and are loaded only where used.

export const DOSSIER_TABS = [
  { key: "chart", id: "sd-sec-chart", n: 1, title: "Chart" },
  { key: "fundamentals", id: "sd-sec-fundamentals", n: 2, title: "Fundamentals" },
  { key: "financials", id: "sd-sec-financials", n: 3, title: "Financials" },
  { key: "shareholding", id: "sd-sec-shareholding", n: 4, title: "Shareholding" },
  { key: "peers", id: "sd-sec-peers", n: 5, title: "Peers" },
  { key: "wisdom", id: "sd-sec-wisdom", n: 6, title: "Rishi Wisdom" },
  { key: "evidence", id: "sd-sec-evidence", n: 7, title: "Evidence" },
  { key: "chat", id: "sd-sec-chat", n: 8, title: "Research Chat" },
  { key: "story", id: "sd-sec-story", n: 9, title: "Story & Journal" },
] as const;

export type DossierTabKey = (typeof DOSSIER_TABS)[number]["key"];
export const DEFAULT_DOSSIER_TAB: DossierTabKey = "chart";

/** v8.8 anchor spellings that differ from a tab key; every other v8.8 anchor already spelled its tab's key. */
const LEGACY_TAB_KEYS: Readonly<Record<string, DossierTabKey>> = {
  overview: "fundamentals", technicals: "chart", technical: "chart", "price-action": "financials",
};

/** Read `?tab=` (case-insensitive, legacy spellings mapped); anything else is the default tab. */
export function tabFromSearch(search: string): DossierTabKey {
  const raw = new URLSearchParams(search).get("tab");
  if (raw === null) return DEFAULT_DOSSIER_TAB;
  const key = raw.trim().toLowerCase();
  const legacy = LEGACY_TAB_KEYS[key];
  if (legacy) return legacy;
  return DOSSIER_TABS.find((t) => t.key === key)?.key ?? DEFAULT_DOSSIER_TAB;
}

/** The `?tab=` href for a tab (the canonical key — a shareable deep link). */
export function searchForTab(tab: DossierTabKey): string {
  return `?tab=${tab}`;
}

export interface DossierTabState {
  active: DossierTabKey;
  /** Tabs whose body has been opened at least once — those stay mounted (§5.4). */
  visited: ReadonlySet<DossierTabKey>;
}

const listeners = new Set<() => void>();
let state: DossierTabState = { active: DEFAULT_DOSSIER_TAB, visited: new Set([DEFAULT_DOSSIER_TAB]) };

export const dossierTabs = {
  getState: (): DossierTabState => state,
  isVisited: (tab: DossierTabKey): boolean => state.visited.has(tab),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  /** Switch the active tab and, unless the URL already names it, push it so Back walks the tab history. */
  activate(tab: DossierTabKey, opts: { push: boolean }): void {
    state = { active: tab, visited: new Set(state.visited).add(tab) };
    listeners.forEach((l) => l());
    if (opts.push && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.pushState(null, "", url);
    }
  },
  /** The shell calls this on mount so a new instrument never inherits the previous one's tabs. */
  reset(tab: DossierTabKey = DEFAULT_DOSSIER_TAB): void {
    state = { active: tab, visited: new Set([tab]) };
    listeners.forEach((l) => l());
  },
};
