"use client";

import { useEffect, useMemo, useState } from "react";

import { EvidenceDrawer } from "@/components/ui/EvidenceDrawer";
import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";
import type { ResolvedStockMetrics } from "@/lib/scoring";
import type { SanitizedConsensus } from "@/lib/consensus/sanitize";
import { verdictsAllowed } from "@/lib/dataQuality";

/**
 * v8.8 §08 — evidence for the metric groups the stock-detail bundle does not
 * cover (fundamentals, quarterly financials, shareholding, peers, the Rishi
 * assessment). Every [data-evidence] control on the page that names one of
 * these groups — the section headings and the Evidence & Filings index — opens
 * the shared Evidence Drawer here. The bundle's own groups (quote, range,
 * technicals, support/resistance) open the chart workspace's drawer through the
 * same convention (components/stockDetail/StockDetailWorkspaceView).
 */
export const PAGE_EVIDENCE_GROUPS = ["fundamentals", "financials", "shareholding", "peers", "verdict", "persona", "filings"] as const;
type PageGroup = (typeof PAGE_EVIDENCE_GROUPS)[number];

interface Row {
  metric: string;
  value: string;
  state: "LIVE" | "DELAYED" | "CACHED" | "UNAVAILABLE" | null;
  provenance: string;
  valueType: string;
  observedAt: string;
  derivation: string;
  limitations: string;
}

const GROUP_LABEL: Record<PageGroup, string> = {
  fundamentals: "Fundamentals",
  financials: "Quarterly financials",
  shareholding: "Shareholding",
  peers: "Peer comparison",
  verdict: "Rishi assessment",
  persona: "Individual Rishi assessment",
  filings: "Corporate filings",
};

export function ResearchEvidence({ resolved, consensus }: { resolved: ResolvedStockMetrics | null; consensus: SanitizedConsensus }) {
  const [group, setGroup] = useState<PageGroup | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-evidence]")?.dataset.evidence;
      if (key && (PAGE_EVIDENCE_GROUPS as readonly string[]).includes(key)) setGroup(key as PageGroup);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const rows = useMemo(() => {
    const m = resolved?.metrics;
    const allowed = verdictsAllowed(consensus.dataQuality);
    const scored = consensus.verdicts.filter((v) => v.score !== null);
    const r = (metric: string, value: string, state: Row["state"], provenance: string, valueType: string, observedAt: string, derivation: string, limitations: string): Row => ({ metric, value, state, provenance, valueType, observedAt, derivation, limitations });
    return {
      fundamentals: [r("P/E, P/B, ROE, D/E", `P/E ${m?.pe == null ? "—" : `${m.pe.toFixed(1)}×`} · P/B ${m?.pb == null ? "—" : `${m.pb.toFixed(2)}×`} · ROE ${m?.roe == null ? "—" : `${m.roe.toFixed(1)}%`} · D/E ${m?.debtToEquity == null ? "—" : m.debtToEquity.toFixed(2)}`, "CACHED", "See the Fundamentals section", "Derived", "Per metric in the Fundamentals section", "P/E = price / EPS; P/B = price / book value per share; ROE and D/E as reported", "Price-based ratios use the page's displayed price; reporting periods are shown per metric in the Fundamentals section.")],
      financials: [r("Quarterly financials", "Quarterly results (section 3)", "DELAYED", "/api/fundamentals?type=quarterly — Screener", "Observed", "Per the section's status line", "Reported quarterly figures as served by the live fundamentals feed", "When the feed does not answer, the section shows an explicit unavailable notice — no generated or seed rows are rendered as numbers.")],
      shareholding: [r("Shareholding", "Ownership structure (section 4)", "DELAYED", "/api/fundamentals?type=shareholding — Screener", "Observed", "Per the section's status line", "Disclosed shareholding pattern as served by the live fundamentals feed", "When the feed does not answer, the section shows an explicit unavailable notice — no generated or seed rows are rendered as numbers.")],
      peers: [r("Peer comparison", "Peer table (section 5)", "CACHED", "Peer record + the live batch price path", "Derived", "Per price in the table", "Peer set and static fundamentals from the stock record; prices and market caps from the live batch price path", "Seed prices are never shown as current; missing values render as —.")],
      verdict: [r("Rishi assessment", allowed && consensus.consensus !== null ? `${consensus.consensus}/100` : "—", allowed ? "CACHED" : "UNAVAILABLE", "Framework scores on this page", allowed ? "Derived" : "unavailable", "—", "Consensus of the displayed per-Rishi scores", "Simulated framework interpretations — not the investors' views, not advice. Suppressed on illustrative seed inputs.")],
      persona: [r("Individual Rishi assessment", `${scored.length} displayed scores`, allowed ? "CACHED" : "UNAVAILABLE", "Framework scores on this page", allowed ? "Derived" : "unavailable", "—", "Each score is a named framework's rule set applied to this record — methodology per scorer under /methodology", "Simulated framework interpretations — not the investors' views, not advice.")],
      filings: [r("Corporate filings", "Not connected", "UNAVAILABLE", "—", "unavailable", "—", "No filings feed is wired to this page", "Nothing is shown in place of filings; this record exists so the gap stays visible.")],
    } satisfies Record<PageGroup, Row[]>;
  }, [resolved, consensus]);

  const current = group ? rows[group] : [];
  return (
    <EvidenceDrawer open={group !== null} title={group ? `Metric evidence · ${GROUP_LABEL[group]}` : "Evidence"} onClose={() => setGroup(null)}>
      <div className="tbl-wrap">
        <table className="tbl sd-evidence-table" data-sd-evidence-table={group ?? undefined}>
          <thead><tr><th>Metric</th><th>Value</th><th>State</th><th>Provenance</th><th>Value type</th><th>Observation</th><th>Calculation</th></tr></thead>
          <tbody>
            {current.map((row) => (
              <tr key={row.metric}>
                <td>{row.metric}</td>
                <td className="mono">{row.value}</td>
                <td>{row.state ? <ProvenanceBadge state={row.state} /> : <span className="ks">Not asserted on this page</span>}</td>
                <td>{row.provenance}</td>
                <td>{row.valueType}</td>
                <td>{row.observedAt}</td>
                <td>{row.derivation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="lbl" style={{ marginTop: 12 }}>Known limitations</h3>
      <ul className="ks" style={{ margin: 0, paddingLeft: 18 }}>
        {current.map((row) => (<li key={row.metric}>{row.metric} — {row.limitations}</li>))}
      </ul>
    </EvidenceDrawer>
  );
}
