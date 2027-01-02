"use client";

// components/stocksUnified/ScreenerExtrasLazy.tsx — the ONE dynamic() doorway
// for the v9 screener's JavaScript behaviours. `ssr: false` keeps the island
// out of /stocks' first-load bundle (the bar itself is server-rendered).
import dynamic from "next/dynamic";

export const ScreenerExtrasLazy = dynamic(() => import("./ScreenerExtras").then((m) => m.ScreenerExtras), { ssr: false, loading: () => null });
