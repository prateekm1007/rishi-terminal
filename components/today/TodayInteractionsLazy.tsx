"use client";

// components/today/TodayInteractionsLazy.tsx — today-v7-unified-intelligence.
//
// Loads <TodayInteractions> after first paint. Every piece of the edition is
// server-rendered (the island renders nothing of its own — it only wires
// behaviour onto that markup), so deferring it costs no first-byte content
// (the C9 pairing) while keeping the homepage's first-load JS inside the
// bundle ratchet — the same pattern as TodayLabCardLazy (E6-02). The Skim /
// Deep preference is applied before first paint by the page's own bootstrap
// script, so nothing flashes while the island loads.

import dynamic from "next/dynamic";

const TodayInteractions = dynamic(() => import("./TodayInteractions").then((m) => m.TodayInteractions), { ssr: false });

export function TodayInteractionsLazy() {
  return <TodayInteractions />;
}
