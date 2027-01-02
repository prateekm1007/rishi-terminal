"use client";

// components/stocksUnified/DossierTabs.tsx — the 9-tab bar of the stock
// dossier (stocks-unified-v2 §4). Founder order 2027-01-02 (spec + prototype
// "Full 9-Tab Dossier"): the v8.8 single-scroll anchor strip becomes a tab
// bar whose state lives in the URL (`?tab=`), so links are shareable and
// Back/Forward walk the tabs. The links render in the first byte; the tab
// keys and section ids are the ones v8.8 already pinned.
import { useSyncExternalStore, type KeyboardEvent } from "react";
import { DOSSIER_TABS, searchForTab } from "@/lib/stocksUnified/dossierTabStore";
import { useDossierTabStore } from "./SuDossierShell";

export function DossierTabs() {
  const store = useDossierTabStore();
  const { active } = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  const onKeyDown = (e: KeyboardEvent<HTMLAnchorElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = DOSSIER_TABS.findIndex((x) => x.key === active);
    const step = e.key === "ArrowRight" ? 1 : DOSSIER_TABS.length - 1;
    const next = DOSSIER_TABS[(i + step) % DOSSIER_TABS.length];
    store.set(next.key);
    (e.currentTarget.parentElement?.querySelector(`[data-su-tab="${next.key}"]`) as HTMLElement | null)?.focus();
  };

  return (
    <nav className="sd-anchor-wrap su-tabs" role="tablist" aria-label="Stock dossier tabs" data-sd-anchor-nav data-su-tabs>
      {DOSSIER_TABS.map((t) => {
        const on = t.key === active;
        return (
          <a
            key={t.key}
            href={searchForTab(t.key)}
            role="tab"
            aria-selected={on ? "true" : "false"}
            aria-controls={t.id}
            tabIndex={on ? 0 : -1}
            className={`sd-anchor su-tab${on ? " active" : ""}`}
            data-sd-anchor={t.id}
            data-su-tab={t.key}
            onClick={(e) => {
              // A modified click keeps its default: the href is a shareable deep link.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              store.set(t.key);
            }}
            onKeyDown={onKeyDown}
          >
            {t.n}. {t.title}
          </a>
        );
      })}
    </nav>
  );
}
