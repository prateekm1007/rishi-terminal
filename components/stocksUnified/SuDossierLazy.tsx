"use client";

// components/stocksUnified/SuDossierLazy.tsx — the dossier's on-demand
// islands, each behind next/dynamic (ssr:false) so /stock/[symbol]'s
// first-load bundle carries none of them (the E6-02 bundle ratchet). The
// page (a server component) cannot declare dynamic imports itself.
import dynamic from "next/dynamic";

const noop = () => null;

export const SuRangeBoxLazy = dynamic(() => import("./SuDossierInsights").then((m) => m.SuRangeBox), { ssr: false, loading: noop });
export const SuStoryStripLazy = dynamic(() => import("./SuDossierInsights").then((m) => m.SuStoryStrip), { ssr: false, loading: noop });
export const SuReplayStripLazy = dynamic(() => import("./SuDossierInsights").then((m) => m.SuReplayStrip), { ssr: false, loading: noop });
export const SuChatGateLazy = dynamic(() => import("./SuDossierInsights").then((m) => m.SuChatGate), { ssr: false, loading: noop });
export const DecisionJournalLazy = dynamic(() => import("./DecisionJournal").then((m) => m.DecisionJournal), { ssr: false, loading: noop });
