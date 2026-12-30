"use client";

import type { ReactNode } from "react";
import type { MetricRegistryEntry } from "@/lib/lab/metricRegistry";
import { useMetricRegistryPublisher } from "./registryStore";

export { useMetricRegistry } from "./registryStore";

/**
 * <MetricRegistryProvider> — publishes the derived metrics a page renders so
 * the shell's "9-Field Metric Registry" drawer shows exactly those entries
 * (and an honest empty state when a page publishes none). The channel is the
 * registry store (components/v81/registryStore), because the shell sits above
 * the page in the tree and context cannot flow upwards. The contract type is
 * the Phase 0 registry's, so the drawer cannot render a metric that does not
 * satisfy all nine fields.
 */
export function MetricRegistryProvider({ entries, children }: { entries: readonly MetricRegistryEntry[]; children: ReactNode }) {
  // Publish in an effect, never during render: the shell subscribes to the
  // store and must not be updated by another component's render phase.
  useMetricRegistryPublisher(entries);
  return <>{children}</>;
}
