// lib/stocksUnified/dossierTabStore.ts — client-safe state for the 9-tab stock
// dossier (spec §4: `/stock/:symbol?tab=…&tf=…` deep links; §5.4: tab 2–9
// bodies mount on first visit). No React here — the store is consumed through
// useSyncExternalStore, so the heavy page tree never re-renders on a tab
// switch; panel visibility is CSS driven by ONE attribute on the dossier root.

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

/** `?tab=` spellings the v8.8 single-scroll page accepted, kept working as deep links. */
const LEGACY_TAB_KEYS: Readonly<Record<string, DossierTabKey>> = {
  overview: "fundamentals", technicals: "chart", technical: "chart", "price-action": "financials", chart: "chart",
  fundamentals: "fundamentals", financials: "financials", shareholding: "shareholding",
  peers: "peers", wisdom: "wisdom", evidence: "evidence", chat: "chat", story: "story",
};

export function isDossierTabKey(v: unknown): v is DossierTabKey {
  return typeof v === "string" && DOSSIER_TABS.some((t) => t.key === v);
}

/** Read `?tab=` (case-insensitive, legacy spellings mapped); anything else is the default tab. */
export function tabFromSearch(search: string): DossierTabKey {
  const raw = new URLSearchParams(search).get("tab");
  if (raw === null) return DEFAULT_DOSSIER_TAB;
  return LEGACY_TAB_KEYS[raw.trim().toLowerCase()] ?? DEFAULT_DOSSIER_TAB;
}

/** The `?tab=` value for a tab (the canonical key). */
export function searchForTab(tab: DossierTabKey): string {
  return `?tab=${tab}`;
}

export interface DossierTabState {
  active: DossierTabKey;
  /** Tabs whose body has been opened at least once — those stay mounted (§5.4). */
  visited: ReadonlySet<DossierTabKey>;
}

export interface DossierTabStore {
  getState(): DossierTabState;
  subscribe(listener: () => void): () => void;
  /** Switch tab and mirror it into the URL (pushState so Back walks the tab history). */
  set(tab: DossierTabKey, opts?: { replace?: boolean }): void;
  /** Mark a tab visited without navigating (used on mount from `?tab=`). */
  visit(tab: DossierTabKey): void;
}

export function createDossierTabStore(initial: DossierTabState = { active: DEFAULT_DOSSIER_TAB, visited: new Set([DEFAULT_DOSSIER_TAB]) }): DossierTabStore {
  let state = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l);
      return () => { listeners.delete(l); };
    },
    set(tab, opts = {}) {
      const visited = new Set(state.visited);
      visited.add(tab);
      state = { active: tab, visited };
      emit();
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", tab);
        if (opts.replace) window.history.replaceState(null, "", url);
        else window.history.pushState(null, "", url);
      }
    },
    visit(tab) {
      if (state.visited.has(tab)) return;
      const visited = new Set(state.visited);
      visited.add(tab);
      state = { ...state, visited };
      emit();
    },
  };
}

// ---------------------------------------------------------------------------
// click preference + per-instrument journal (the four client persistence keys,
// sandbox-safe: strict privacy modes and embedded webviews throw on localStorage)
// ---------------------------------------------------------------------------

export const CLICK_PREF_STORAGE_NAME = "rishi_click_pref_v2";
export type ClickPref = "snippet" | "detail";

const memStore: Record<string, string> = Object.create(null);

export function safeGet(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch { /* storage blocked — fall through to memory */ }
  return key in memStore ? memStore[key] : null;
}

export function safeSet(key: string, value: string): void {
  memStore[key] = value;
  try {
    window.localStorage.setItem(key, value);
  } catch { /* memory copy above is the fallback */ }
}

export function parseClickPref(raw: string | null): ClickPref {
  return raw === "detail" ? "detail" : "snippet";
}

export const JOURNAL_KEY_PREFIX = "rishi_j_";

/** Journal storage is isolated strictly by canonical instrument_id — never by bare symbol. */
export function journalKey(instrumentId: string): string {
  return `${JOURNAL_KEY_PREFIX}${instrumentId}`;
}

export interface JournalRecord {
  hyp: string;
  /** ISO date of the last save. */
  savedAt: string;
}

export function parseJournal(raw: string | null): JournalRecord | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const r = v as Record<string, unknown>;
    if (typeof r.hyp !== "string" || typeof r.savedAt !== "string") return null;
    return { hyp: r.hyp.slice(0, 4000), savedAt: r.savedAt };
  } catch {
    return null;
  }
}

/** `?preview=SYMBOL` on /stocks — set with replaceState so mobile Back closes the drawer (§4). */
export function previewSymbolFromSearch(search: string): string | null {
  const v = new URLSearchParams(search).get("preview");
  return v && /^[A-Za-z0-9&_^=-]{1,20}$/.test(v) ? v.toUpperCase() : null;
}
