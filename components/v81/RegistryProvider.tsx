"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { MetricRegistryEntry } from "@/lib/lab/metricRegistry";

/**
 * MetricRegistryContext — lets a page publish the derived metrics it renders
 * so the shell's "9-Field Metric Registry" drawer shows exactly those
 * entries (and an honest empty state when a page publishes none). The
 * contract type is the Phase 0 registry's, so the drawer cannot render a
 * metric that does not satisfy all nine fields.
 */
const Ctx = createContext<readonly MetricRegistryEntry[]>([]);

export function MetricRegistryProvider({ entries, children }: { entries: readonly MetricRegistryEntry[]; children: ReactNode }) {
  return <Ctx.Provider value={entries}>{children}</Ctx.Provider>;
}

export function useMetricRegistry(): readonly MetricRegistryEntry[] {
  return useContext(Ctx);
}
