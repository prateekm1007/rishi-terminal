"use client";

import { useMemo } from "react";
import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { TICKER_SYMS } from "@/lib/dashboardSymbols";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import { aggregateMarketLabel, aggregatePresentationState } from "@/lib/pricePresentation";
import { StatusBadge } from "@/components/StatusBadge";
import { ScrollFadeRow } from "@/components/shared/ScrollFade";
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

export function TickerStrip({ initialPrices }: { initialPrices?: Record<string, PriceData> | null }) {
  const symbols = useMemo(() => [...TICKER_SYMS], []);
  const { prices, settled } = useLivePrices(symbols, 60000, initialPrices);
  const entries = Object.values(prices);
  const hasAny = entries.some((e) => typeof e?.price === "number" && e.price > 0);
  const state = aggregatePresentationState(entries);
  const label = hasAny ? aggregateMarketLabel(entries) : "MARKET DATA";
  const observation = observationFromAggregate(state, hasAny);
  // P0 (live audit 2026-12-28): BEFORE the first fetch settles, "no source
  // yet" is a premature claim (nothing has been checked); the row shows a
  // neutral dash and the header says connecting. After the first fetch the
  // founder's FD-15 wording applies verbatim (pinned by
  // test/fd15.tickerSource.test.ts). With the layout's SSR snapshot the
  // first paint already carries sourced values on every route, so the
  // connecting state only appears when the shared cache is genuinely cold.
  const connecting = !settled && !hasAny;

  return (
    <div className="shell-row2 shell-ticker" data-ticker-strip>
      <div className="shell-ticker-badge flex-shrink-0 whitespace-nowrap" data-ticker-status>
        <StatusBadge axis="observation" status={connecting ? "DELAYED" : observation} />
        <span className="shell-ticker-label whitespace-nowrap" data-ticker-label>{connecting ? "CONNECTING…" : label}</span>
      </div>
      {/* P0-PARITY: the same track element (focusable region, data-ticker-track)
          now carries a right-edge fade mask and subtle arrow controls through
          ScrollFadeRow — the native scroll, its attributes and the marquee
          are unchanged. */}
      <ScrollFadeRow
        className="shell-ticker-track"
        label="ticker"
        data-ticker-track
        tabIndex={0}
        role="region"
        aria-label="Market ticker"
      >
        <div className="shell-ticker-marquee">
          {TICKER_SYMS.map((sym) => {
            // P0 (live audit 2026-12-28): before the first fetch settles,
            // "no source yet" is a premature claim — the connecting face is
            // a TickerStrip-local placeholder; once settled, EVERY row's
            // face comes from the ONE builder (tickerRowFace, FD-15), whose
            // attribution renders verbatim below.
            const face = connecting
              ? { value: "—", change: "—", attribution: "connecting to sources…", positive: null as boolean | null }
              : tickerRowFace(prices[sym], { usd: USD.has(sym) });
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
      </ScrollFadeRow>
    </div>
  );
}
