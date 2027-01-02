// lib/stocksUnified/loaders.ts — client-safe, keyed loaders for the
// stocks-unified-v2 surfaces (spec §2/§3B/§5). One loader per contract so a
// snippet prefetched on hover is the same request the drawer then reads, and
// two islands asking for one dossier bundle share one fetch.
import { createResourceLoader, fetchJson, createLatestGate } from "./clientLoader";
import type { SuSnippet, SuDossierBundle, SuReplayResponse } from "./types";

const snippetLoader = createResourceLoader<SuSnippet>(
  (id, signal) => fetchJson(`/api/v1/stocks/${encodeURIComponent(id)}/snippet`, { signal }),
  { ttlMs: 60_000, maxEntries: 60 },
);

const bundleLoader = createResourceLoader<SuDossierBundle>(
  (id, signal) => fetchJson(`/api/v1/stocks/${encodeURIComponent(id)}/bundle`, { signal, timeoutMs: 15_000 }),
  { ttlMs: 60_000, maxEntries: 20 },
);

const replayLoader = createResourceLoader<SuReplayResponse>(
  (id, signal) => fetchJson(`/api/v1/stocks/${encodeURIComponent(id)}/replay?interval=10m&date=latest`, { signal }),
  { ttlMs: 60_000, maxEntries: 20 },
);

/** The ONE snippet drawer instance's latest-wins gate (a newer instrument must win over an older in-flight answer). */
export const snippetGate = createLatestGate();

export const loadSnippet = (id: string, signal?: AbortSignal) => snippetLoader.load(id, { signal });
export const loadBundle = (id: string, signal?: AbortSignal) => bundleLoader.load(id, { signal });
export const loadReplay = (id: string, signal?: AbortSignal) => replayLoader.load(id, { signal });

/** Hover-intent prefetch (§3B): warms the snippet cache; errors are swallowed — a failed prefetch is just a cache miss later. */
export function prefetchSnippet(id: string): void {
  void snippetLoader.load(id).catch(() => undefined);
}

export function peekBundle(id: string): SuDossierBundle | undefined {
  return bundleLoader.peek(id);
}

/** `/stocks` deep-link href for the dossier of one instrument's registry symbol. */
export function dossierHref(symbol: string): string {
  return `/stock/${encodeURIComponent(symbol)}`;
}
