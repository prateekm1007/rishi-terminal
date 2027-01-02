"use client";

// components/stocksUnified/SuDossierLazy.tsx — every on-demand island of the
// dossier behind ONE next/dynamic loadable (ssr:false), so /stock/[symbol]'s
// first-load bundle carries none of them (the E6-02 bundle ratchet) and pays
// for a single dynamic() call. The page is a server component and cannot
// declare dynamic imports itself.
import dynamic from "next/dynamic";

const noop = () => null;

export const SuIslandLazy = dynamic(() => import("./SuDossierInsights").then((m) => m.SuInsightIsland), { ssr: false, loading: noop });
