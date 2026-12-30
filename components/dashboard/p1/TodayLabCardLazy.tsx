"use client";

import dynamic from "next/dynamic";
import type { PriceData } from "@/hooks/useLivePrices";

/**
 * Loads <TodayLabCard> on demand. The card needs localStorage and live
 * prices, so it can only do its job after hydration — shipping it in the
 * Today page's first-load JS (bundle ratchet E6-02: +3.3 kB on `/`) bought
 * nothing. The placeholder reserves the card's height so the swap causes
 * no layout shift.
 */
const TodayLabCard = dynamic(
  () => import("./TodayLabCard").then((m) => m.TodayLabCard),
  { ssr: false, loading: () => <div className="card v81" data-today-lab-card data-lab-state="loading" aria-label="Your Portfolio Lab" style={{ minHeight: 96 }} /> },
);

export function TodayLabCardLazy({ initialPrices = null }: { initialPrices?: Record<string, PriceData> | null }) {
  return <TodayLabCard initialPrices={initialPrices} />;
}
