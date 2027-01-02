"use client";

// components/stocksUnified/SuDossierShell.tsx — the 9-tab stock dossier's
// client shell (stocks-unified-v2 §4/§5.4).
//
// One client component owns the tab store for ONE instrument mount (the page
// keys it by symbol, so island state never bleeds across instruments). Panel
// visibility is CSS driven by the single `data-su-active` attribute on this
// root, so a tab switch re-renders nothing below it; the server-rendered
// section bodies stay in the first byte, and only client-only chart islands
// mount on first visit (SuVisitGate).
import { createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createDossierTabStore, tabFromSearch, type DossierTabKey, type DossierTabStore } from "@/lib/stocksUnified/dossierTabStore";

const TabStoreContext = createContext<DossierTabStore | null>(null);

export function SuDossierShell({ children }: { children: ReactNode }) {
  const [store] = useState(createDossierTabStore);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  // Deep link: adopt `?tab=` once on mount, before paint, so a shared
  // /stock/LUPIN?tab=peers link opens on Peers. The server always renders the
  // Chart tab (the page is ISR and never reads searchParams).
  useLayoutEffect(() => {
    const tab = tabFromSearch(window.location.search);
    store.visit(tab);
    store.set(tab, { replace: true });
  }, [store]);

  // Back/Forward walk the tab history the store pushed.
  useEffect(() => {
    const onPop = () => {
      const tab = tabFromSearch(window.location.search);
      store.visit(tab);
      // popstate already moved the URL; mirror it into the store without pushing again.
      store.set(tab, { replace: true });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [store]);

  return (
    <TabStoreContext.Provider value={store}>
      <div className="su-dossier" data-su-active={state.active} data-su-visited={[...state.visited].join(",")}>
        {children}
      </div>
    </TabStoreContext.Provider>
  );
}

export function useDossierTabStore(): DossierTabStore {
  const store = useContext(TabStoreContext);
  if (!store) throw new Error("useDossierTabStore must be used inside <SuDossierShell>");
  return store;
}

/** Renders its children only after the tab has been opened once; keeps them mounted afterwards (§5.4). */
export function SuVisitGate({ tab, children, fallback = null }: { tab: DossierTabKey; children: ReactNode; fallback?: ReactNode }) {
  const store = useDossierTabStore();
  const visited = useSyncExternalStore(
    store.subscribe,
    () => store.getState().visited.has(tab),
    // Server + hydration snapshot: the Chart tab is the first-byte surface.
    () => tab === "chart",
  );
  return <>{visited ? children : fallback}</>;
}
