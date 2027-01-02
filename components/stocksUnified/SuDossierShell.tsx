"use client";

// components/stocksUnified/SuDossierShell.tsx — the 9-tab stock dossier's
// client controller (stocks-unified-v2 §4/§5.4). It ships in
// /stock/[symbol]'s first-load bundle, so it holds NO React state and no
// context: the tab strip is server-rendered (DossierTabStrip, zero JS), the
// section bodies are server-rendered, and this shell only
//   - adopts `?tab=` on mount and follows Back/Forward,
//   - handles clicks on the strip (every tab is a plain focusable link, so
//     the keyboard reaches all nine through Tab),
//   - mirrors the active tab onto the root's `data-su-active` attribute (CSS
//     shows that one panel) and onto the strip's anchors.
// SuVisitGate mounts a client-only island the first time its tab is opened.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { dossierTabs, tabFromSearch, type DossierTabKey } from "@/lib/stocksUnified/dossierTabStore";

function syncDom(root: HTMLElement, active: DossierTabKey): void {
  root.dataset.suActive = active;
  root.dataset.suVisited = [...dossierTabs.getState().visited].join(",");
  // aria-selected is valid on role=tab only — the rail's "Ask a Rishi" link also carries
  // data-su-tab (so one click switches tabs) and must not receive it (axe aria-allowed-attr).
  root.querySelectorAll<HTMLElement>("[data-su-tab]").forEach((a) => {
    const on = a.dataset.suTab === active;
    if (a.getAttribute("role") === "tab") a.setAttribute("aria-selected", on ? "true" : "false");
    a.classList.toggle("active", on);
  });
}

export function SuDossierShell({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  // Adopt `?tab=` once per mount, before paint (the server always renders the
  // Chart tab because the page is ISR and never reads searchParams).
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    dossierTabs.reset(tabFromSearch(window.location.search));
    syncDom(root, dossierTabs.getState().active);
  }, []);

  // Back/Forward walk the tab history this shell pushed.
  useEffect(() => {
    const onPop = () => {
      const root = rootRef.current;
      if (!root) return;
      const tab = tabFromSearch(window.location.search);
      dossierTabs.activate(tab, { push: false }); // popstate already moved the URL
      syncDom(root, tab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    // A modified click keeps its default: the href is a shareable deep link.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const a = (e.target as Element | null)?.closest?.("[data-su-tab]") as HTMLElement | null;
    const tab = a?.dataset.suTab as DossierTabKey | undefined;
    if (!tab || !rootRef.current) return;
    e.preventDefault();
    dossierTabs.activate(tab, { push: true });
    syncDom(rootRef.current, tab);
  };

  // The server renders data-su-active="chart"; the attributes below are kept in
  // step imperatively, so this element never re-renders on a tab switch.
  return (
    <div ref={rootRef} className="su-dossier" data-su-active="chart" data-su-visited="chart" onClick={onClick} suppressHydrationWarning>
      {children}
    </div>
  );
}

/** Renders its children only after the tab has been opened once; keeps them mounted afterwards (§5.4). */
export function SuVisitGate({ tab, children, fallback = null }: { tab: DossierTabKey; children: ReactNode; fallback?: ReactNode }) {
  const visited = useSyncExternalStore(
    dossierTabs.subscribe,
    () => dossierTabs.isVisited(tab),
    // Server + hydration snapshot: the Chart tab is the first-byte surface.
    () => tab === "chart",
  );
  return <>{visited ? children : fallback}</>;
}
