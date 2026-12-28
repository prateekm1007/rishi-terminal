"use client";

import { useMemo } from "react";
import { useLivePrices } from "@/hooks/useLivePrices";
import { TICKER_SYMS } from "@/lib/dashboardSymbols";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import { aggregateMarketLabel, aggregatePresentationState } from "@/lib/pricePresentation";
import { StatusBadge } from "@/components/StatusBadge";
import type { ObservationStatus } from "@/lib/statusBadge";

const USD = new Set(["BTC", "ETH", "SOL", "BNB", "GOLD", "SILVER", "WTI"]);

function observationFromAggregate(state: string, hasAny: boolean): ObservationStatus {
  if (!hasAny) return "UNAVAILABLE";
  if (state === "live") return "LIVE";
  if (state === "cached") return "CACHED";
  if (state === "delayed") return "DELAYED";
  if (state === "stale") return "STALE";
  return "DELAYED";
}

export function TickerStrip() {
  const symbols = useMemo(() => [...TICKER_SYMS], []);
  const { prices } = useLivePrices(symbols, 60000);
  const entries = Object.values(prices);
  const hasAny = entries.some((e) => typeof e?.price === "number" && e.price > 0);
  const state = aggregatePresentationState(entries);
  const label = hasAny ? aggregateMarketLabel(entries) : "MARKET DATA";
  const observation = observationFromAggregate(state, hasAny);

  return (
    <div className="shell-row2 shell-ticker" data-ticker-strip>
      <div className="shell-ticker-badge flex-shrink-0 whitespace-nowrap" data-ticker-status>
        <StatusBadge axis="observation" status={observation} />
        <span className="shell-ticker-label whitespace-nowrap" data-ticker-label>{label}</span>
      </div>
      <div
        className="shell-ticker-track min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
        data-ticker-track
        tabIndex={0}
        role="region"
        aria-label="Market ticker"
      >
        <div className="shell-ticker-marquee">
          {TICKER_SYMS.map((sym) => {
            const face = tickerRowFace(prices[sym], { usd: USD.has(sym) });
            return (
              <span key={sym} className="shell-ticker-item" data-ticker-symbol={sym}>
                <span className="shell-ticker-sym">{sym === "NIFTY50" ? "NIFTY 50" : sym === "BANK_NIFTY" ? "BANK NIFTY" : sym}</span>
                <span className="shell-ticker-val">{face.value}</span>
                <span className="shell-ticker-chg">{face.change}</span>
                <span className="shell-ticker-attr">{face.attribution}</span>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
