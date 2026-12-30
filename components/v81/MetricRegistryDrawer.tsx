"use client";

import type { MetricRegistryEntry } from "@/lib/lab/metricRegistry";
import { Drawer } from "./Drawer";
import { ProvenanceBadge } from "./ProvenanceBadge";

/** The six locked normalisation rules (PDF p.5), shown under the registry. */
export const RESILIENCE_RULES: readonly { component: string; weight: string; formula: string }[] = [
  { component: "Liquidity", weight: "25.5%", formula: "100 − clamp(illiquid_pct, 0, 100)" },
  { component: "Drawdown (2008)", weight: "21.25%", formula: "clamp(100 + worst_dd_pct, 0, 100)" },
  { component: "Sector concentration", weight: "12.75%", formula: "clamp(100 − max_sector_pct, 0, 100)" },
  { component: "Single-stock", weight: "12.75%", formula: "clamp(100 − max_holding_pct, 0, 100)" },
  { component: "Diversification", weight: "12.75%", formula: "clamp((1 − HHI) / 0.90 × 100, 0, 100) · HHI = Σwᵢ²" },
  { component: "Historical volatility", weight: "15.0%", formula: "clamp(100 − (ann_vol / 60) × 100, 0, 100) · missing → excluded" },
] as const;

const FIELDS: readonly { key: keyof MetricRegistryEntry; label: string }[] = [
  { key: "metric_id", label: "metric_id" },
  { key: "formula", label: "formula" },
  { key: "inputs", label: "inputs" },
  { key: "source", label: "source" },
  { key: "as_of", label: "as_of" },
  { key: "version", label: "version" },
  { key: "confidence", label: "confidence" },
  { key: "status", label: "status" },
  { key: "limitations", label: "limitations" },
] as const;

function renderField(entry: MetricRegistryEntry, key: keyof MetricRegistryEntry): string {
  const v = entry[key];
  if (key === "status") return `${entry.status.state}${entry.status.derived ? " + DERIVED" : ""}`;
  if (key === "inputs") return entry.inputs.join(", ");
  if (key === "confidence") {
    return Object.entries(entry.confidence)
      .map(([k, n]) => `${k}: ${n}`)
      .join(" · ");
  }
  return String(v);
}

/**
 * <MetricRegistryDrawer> — the shell's "9-Field Metric Registry" viewer.
 * Every derived metric on the site is published through this nine-field
 * contract (locked PDF p.5); the drawer renders whichever entries the page
 * registers, and the empty state says so rather than inventing one.
 */
export function MetricRegistryDrawer({
  open,
  onClose,
  entries,
}: {
  open: boolean;
  onClose: () => void;
  entries: readonly MetricRegistryEntry[];
}) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      titleId="metric-registry-title"
      title={
        <div>
          <div className="lbl sky">Shared engineering contract</div>
          <h2 id="metric-registry-title" style={{ margin: "2px 0 0", fontSize: 18 }}>9-Field Metric Registry</h2>
          <p className="ks" style={{ marginTop: 4 }}>Every derived metric publishes all nine fields. The oldest input governs as_of.</p>
        </div>
      }
    >
      {entries.length === 0 ? (
        <div className="hint-box" data-registry-empty>
          <p>No derived metrics are registered on this page yet. Metrics appear here as each surface adopts the contract.</p>
        </div>
      ) : (
        entries.map((e) => (
          <section key={e.metric_id} className="card alt" data-metric-id={e.metric_id}>
            <div className="card-head">
              <h3 className="mono" style={{ margin: 0 }}>{e.metric_id}</h3>
              <ProvenanceBadge state={e.status.state} derivation={e.status.derived ? "DERIVED" : "DIRECT"} />
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <tbody>
                  {FIELDS.map((f) => (
                    <tr key={f.key}>
                      <th scope="row" style={{ width: 118 }}>{f.label}</th>
                      <td className={f.key === "formula" || f.key === "as_of" || f.key === "version" ? "r" : undefined}>
                        {renderField(e, f.key)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
      <section className="card" data-registry-rules>
        <h3>Explicit resilience normalisation rules (0–100)</h3>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Component</th><th>Base weight</th><th>Formula</th></tr>
            </thead>
            <tbody>
              {RESILIENCE_RULES.map((r) => (
                <tr key={r.component}>
                  <td>{r.component}</td>
                  <td className="r">{r.weight}</td>
                  <td className="mono" style={{ fontSize: 11 }}>{r.formula}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="ks" style={{ marginTop: 8 }}>
          Missing component → excluded and weights re-normalised over the available set. Score is suppressed
          (Insufficient Data) when base-weight coverage falls below 60%.
        </p>
      </section>
    </Drawer>
  );
}
