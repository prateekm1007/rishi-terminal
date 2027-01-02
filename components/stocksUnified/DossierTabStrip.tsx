// components/stocksUnified/DossierTabStrip.tsx — the 9-tab bar of the stock
// dossier (stocks-unified-v2 §4), SERVER-rendered with zero client JS: the
// strip is static content, so it rides the first byte and the SuDossierShell
// only handles clicks. Founder order 2027-01-02 (spec + prototype "Full 9-Tab
// Dossier"): the v8.8 single-scroll anchor strip becomes a tab bar whose state
// lives in the URL (`?tab=`). The tab keys and section ids are the ones v8.8
// already pinned; the server always marks the Chart tab active (the page is
// ISR) and the shell corrects it on mount for a deep link. Every tab stays in
// the Tab order (no roving tabindex) — the simplest keyboard-accessible form.
import { DOSSIER_TABS, searchForTab } from "@/lib/stocksUnified/dossierTabStore";

export function DossierTabStrip() {
  return (
    <nav className="sd-anchor-wrap su-tabs" role="tablist" aria-label="Stock dossier tabs" data-sd-anchor-nav data-su-tabs>
      {DOSSIER_TABS.map((t) => {
        const on = t.key === "chart";
        return (
          <a
            key={t.key}
            href={searchForTab(t.key)}
            role="tab"
            aria-selected={on ? "true" : "false"}
            aria-controls={t.id}
            className={`sd-anchor su-tab${on ? " active" : ""}`}
            data-sd-anchor={t.id}
            data-su-tab={t.key}
          >
            {t.n}. {t.title}
          </a>
        );
      })}
    </nav>
  );
}
