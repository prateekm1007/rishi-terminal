// components/stockDetail/StockDetailWorkspaceLazy.tsx — bundle-budget
// boundary for the v88 workspace (feat/be61079d-…).
//
// CI measured /stock/[symbol] first-load at 177.8 kB vs the 171.2 kB
// ratchet (+6.6 kB > the +2 kB tolerance) with the workspace statically
// imported. The workspace therefore mounts through this client wrapper
// and is `next/dynamic` ssr:false — the same pattern
// components/stock/PriceChart uses for lightweight-charts — so none of
// workspace/view/libs JS enters first-load. The C9 paired guard holds:
// the page's first byte still carries the full existing SSR content
// (hero, storybook, metrics) below this mount; the workspace replaces
// its own shell client-side within a beat, and its loading state is a
// text shell, never numbers.
"use client";

import dynamic from "next/dynamic";
import type { WorkspaceIdentity } from "./StockDetailWorkspaceView";

const StockDetailWorkspace = dynamic(
  () => import("./StockDetailWorkspace").then((m) => m.StockDetailWorkspace),
  {
    ssr: false,
    // Height-matched skeleton (measured ready heights): the fallback ->
    // workspace transition must not shift the page (CLS gates: lhci
    // /stock/RELIANCE floor 0.1, c5-cls-stock spec < 0.01).
    loading: () => (
      <section className="sdw" data-phase="loading" aria-label="Stock detail">
        <nav className="sdw-crumb" aria-hidden="true">
          {"\u00a0"}
        </nav>
        <div className="sdw-head">
          <div className="sdw-skel-headleft" aria-hidden="true">
            <p className="sdw-sub">{"\u00a0"}</p>
            <p className="sdw-sub">{"\u00a0"}</p>
          </div>
          <div className="sdw-quotebox sdw-skel-quote" aria-hidden="true">
            <span>{"\u00a0"}</span>
          </div>
        </div>
        <div className="sdw-skel-controls" aria-hidden="true" />
        <div className="sdw-skel-controls sdw-skel-controls-2" aria-hidden="true" />
        <div className="sdw-main" aria-busy="true">
          <div>
            <div className="sdw-chartbox">
              <p className="sdw-state" role="status">
                Loading stock detail workspace…
              </p>
            </div>
            <div className="sdw-hud sdw-skel-hud" aria-hidden="true">
              <span>Loading bar data…</span>
            </div>
            <div className="sdw-skel-summary" aria-hidden="true">
              Accessible chart data table
            </div>
          </div>
          <aside className="sdw-rail" aria-hidden="true">
            <div className="sdw-card sdw-skel-c1" />
            <div className="sdw-card sdw-skel-c2" />
            <div className="sdw-card sdw-skel-c3" />
            <div className="sdw-card sdw-skel-c4" />
          </aside>
        </div>
      </section>
    ),
  },
);

export function StockDetailWorkspaceLazy(props: {
  symbol: string;
  companyName: string;
  sector: string | null;
  identity: WorkspaceIdentity | null;
}) {
  return <StockDetailWorkspace {...props} />;
}
