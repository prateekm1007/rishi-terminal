"use client";

/**
 * Metric registry store — the page → shell channel for the nine-field
 * registry (locked PDF p.5). A page publishes the derived metrics it
 * renders with `useMetricRegistryPublisher`; the shell's drawer reads them
 * with `useMetricRegistry` and shows an honest empty state when a page
 * publishes none. React context cannot carry this (the shell sits above the
 * page in the tree), so a tiny external store does — same subscription
 * semantics via useSyncExternalStore, server render returns [].
 */
import { useEffect, useSyncExternalStore } from "react";
import type { MetricRegistryEntry } from "@/lib/lab/metricRegistry";

/** The one empty instance: the server snapshot and the initial client state
 *  must be Object.is-equal, or useSyncExternalStore re-renders the shell
 *  once on every page where nothing publishes (a wasted hydration-time
 *  render of the whole AppShell). */
const EMPTY: readonly MetricRegistryEntry[] = [];
let entries: readonly MetricRegistryEntry[] = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Replace the published entries (called by the publisher hook; safe to call every render). */
export function publishMetricRegistry(next: readonly MetricRegistryEntry[]) {
  if (Object.is(next, entries)) return;
  entries = next;
  emit();
}

function clear(owner: readonly MetricRegistryEntry[]) {
  // Only the publisher that owns the current entries clears them, so an
  // unmounting page never wipes a successor page's publication.
  if (entries === owner) {
    entries = EMPTY;
    emit();
  }
}

/** The entries the current page published (shell consumer). */
export function useMetricRegistry(): readonly MetricRegistryEntry[] {
  return useSyncExternalStore(subscribe, () => entries, () => EMPTY);
}

/**
 * Page-side publisher. Pass a memoised array (the entries the page
 * renders); it is published on change and cleared on unmount.
 */
export function useMetricRegistryPublisher(pageEntries: readonly MetricRegistryEntry[]) {
  useEffect(() => {
    publishMetricRegistry(pageEntries);
    return () => clear(pageEntries);
  }, [pageEntries]);
}
