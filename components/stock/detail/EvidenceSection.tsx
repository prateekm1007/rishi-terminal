import Link from "next/link";
import type { ReactNode } from "react";

import { sectionHeadingId, stockDetailSection } from "./stockDetailSections";
import { SectionHead } from "./SectionHead";
import { FeedStateLazy } from "./FeedStateLazy";
import { evidenceStateText, metricFaceFromQuality, verdictEvidence } from "./evidenceState";

/**
 * v8.8 §05 D / §08 — Evidence & Filings: one row per metric group with its
 * source, its state and a DIRECT entry point into the shared Evidence Drawer
 * (the chart workspace opens the drawer for any [data-evidence] control on
 * the page, so this section needs no client code of its own). Groups without
 * a feed stay listed with their unavailable state — a hidden record is not an
 * evidence interaction. Static content: the page renders it on the server
 * and passes it to the client component as a slot.
 *
 * Evidence honesty (owner order 2026-12-31): the State cell is no longer a
 * word typed here. Fundamentals and the Rishi assessment come from the
 * record's data quality through evidenceState (seed shows as seed); the two
 * fundamentals feeds report what they actually returned (FeedState).
 */
interface Props {
  dataQuality: string;
  allowed: boolean;
  quoteSource: string | null;
  quoteStatus: string | null;
}

export function EvidenceSection({ dataQuality, allowed, quoteSource, quoteStatus }: Props) {
  const verdict = verdictEvidence(dataQuality, allowed);
  const rows: Array<{ group: string; source: string; state: ReactNode; evidence: string; mono?: boolean }> = [
    { group: "Quote and market context", source: quoteSource ?? "—", state: quoteStatus ?? "Not disclosed", evidence: "quote", mono: true },
    { group: "Chart / technical indicators", source: "Selected timeframe's bars", state: "Derived from the timeframe's bars", evidence: "technicals" },
    { group: "52-week range position", source: "Chart snapshot", state: "Derived from the chart's own high and low", evidence: "range" },
    { group: "Support and resistance levels", source: "Not computed on this page", state: "Unavailable — nothing estimated", evidence: "levels" },
    { group: "Fundamentals (P/E, P/B, ROE, D/E)", source: "Per-metric provenance in section 2", state: evidenceStateText(metricFaceFromQuality(dataQuality)), evidence: "fundamentals" },
    { group: "Quarterly financials", source: "Live fundamentals feed (section 3)", state: <FeedStateLazy type="quarterly" />, evidence: "financials" },
    { group: "Shareholding", source: "Live fundamentals feed (section 4)", state: <FeedStateLazy type="shareholding" />, evidence: "shareholding" },
    { group: "Peer comparison", source: "Peer record + live fundamentals and batch prices (section 5)", state: "Seed P/E and ROE are labelled seed in the table", evidence: "peers" },
    { group: "Rishi assessment (consensus)", source: "Framework scores computed on this page (simulated interpretations — not the investors' views)", state: evidenceStateText(verdict), evidence: "verdict" },
    { group: "Individual Rishi assessment", source: "Framework scores computed on this page (simulated interpretations — not the investors' views)", state: evidenceStateText(verdict), evidence: "persona" },
    { group: "Corporate filings", source: "Filings feed", state: "Not connected on this page", evidence: "filings" },
  ];
  return (
    <section id="sd-sec-evidence" className="sd-section" aria-labelledby={sectionHeadingId(stockDetailSection("sd-sec-evidence"))}>
      <SectionHead s={stockDetailSection("sd-sec-evidence")} />
      <div className="tbl-wrap"><table className="tbl" data-sd-evidence-index>
        <thead><tr><th>Metric group</th><th>Source</th><th>State</th><th>Inspect</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group}>
              <td>{r.group}</td>
              <td className={r.mono ? "mono" : undefined}>{r.source}</td>
              <td>{r.state}</td>
              <td><button type="button" className="ctrl-btn" data-evidence={r.evidence}>Inspect</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="ks" style={{ marginTop: 10 }}>Source ID: {dataQuality} · Methodology: <Link href="/methodology">/methodology</Link> · Missing fields render as — and never as a fabricated quote.</p>
    </section>
  );
}
