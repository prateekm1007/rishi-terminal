// components/commodityWorkspace/CommodityWorkspaceLazy.tsx — bundle-budget
// and prerender boundary for the commodity workspace (v8.8.4): the container
// is next/dynamic ssr:false (the pattern of components/stockDetail/
// StockDetailWorkspaceLazy), so the chart workspace's JS — and its
// useSearchParams read of `?tf=` — never runs during the page's static
// prerender and never enters first-load. The page's first byte keeps the
// identity header, the anchor links and every research module; this text
// shell (never numbers) holds the chart and metrics sections' place and
// their anchor targets until the workspace lands.
"use client";

import dynamic from "next/dynamic";
import type { CommodityInstrument } from "@/lib/commodityDetail/constants";

const CommodityWorkspace = dynamic(
  () => import("./CommodityWorkspace").then((m) => m.CommodityWorkspace),
  {
    ssr: false,
    loading: () => (
      <>
        <section className="sdw cw-workspace" data-phase="loading" aria-busy="true" aria-label="Commodity chart">
          <div className="sdw-head">
            <div className="sdw-skel-headleft" aria-hidden="true">
              <p className="sdw-sub">&nbsp;</p>
            </div>
            <div className="sdw-quotebox sdw-skel-quote" aria-hidden="true">
              <span>&nbsp;</span>
            </div>
          </div>
          <div className="sdw-skel-controls" aria-hidden="true" />
          <div className="sdw-skel-controls sdw-skel-controls-2" aria-hidden="true" />
          <div className="sdw-main" aria-hidden="true">
            <div>
              <div className="sdw-chartbox">
                <p className="sdw-state" role="status">
                  Loading commodity chart…
                </p>
              </div>
              <div className="sdw-hud sdw-skel-hud">
                <span />
              </div>
              <div className="sdw-skel-summary">Accessible chart data table</div>
            </div>
            <aside className="sdw-rail">
              <div className="sdw-card sdw-skel-c1" />
              <div className="sdw-card sdw-skel-c2" />
            </aside>
          </div>
        </section>
        <section id="cw-sec-metrics" className="sd-section cw-metrics" aria-label="Instrument metrics">
          <p className="sdw-note" role="status">
            Loading instrument metrics…
          </p>
        </section>
      </>
    ),
  },
);

export function CommodityWorkspaceLazy({ symbol, instrument }: { symbol: string; instrument: CommodityInstrument }) {
  // key={symbol}: a symbol change remounts the workspace — the previous
  // instrument's bundle can never render under the new name.
  return <CommodityWorkspace key={symbol} symbol={symbol} instrument={instrument} />;
}
