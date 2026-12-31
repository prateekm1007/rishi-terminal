"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";

import { EvidenceDrawer } from "@/components/ui/EvidenceDrawer";
import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";
import type { ResolvedStockMetrics } from "@/lib/scoring";
import type { SanitizedConsensus } from "@/lib/consensus/sanitize";
import { verdictsAllowed } from "@/lib/dataQuality";

import {
  VALUE_TYPE_LABEL,
  feedEvidence,
  fieldSummary,
  latestCapture,
  metricGroupEvidence,
  peerFace,
  verdictEvidence,
  type EvidenceFace,
  type FeedStatus,
} from "./evidenceState";
import { fetchFeedStatus, type FeedAnswer } from "./feedStatus";

/**
 * v8.8 §08 — evidence for the metric groups the stock-detail bundle does not
 * cover (fundamentals, quarterly financials, shareholding, peers, the Rishi
 * assessment). Every [data-evidence] control on the page that names one of
 * these groups — the section headings and the Evidence & Filings index — opens
 * the shared Evidence Drawer here. The bundle's own groups (quote, range,
 * technicals, support/resistance) open the chart workspace's drawer through the
 * same convention (components/stockDetail/StockDetailWorkspaceView).
 *
 * Evidence honesty (owner order 2026-12-31): every row's state and value type
 * is DERIVED — from the resolved field provenance (fundamentals), from the
 * record's data quality (the Rishi assessment), from what the feed actually
 * returned (financials, shareholding; fetched when the group opens) and from
 * the provenance the peer table rendered on its cells (peers). Nothing here
 * types a provenance word.
 */
export const PAGE_EVIDENCE_GROUPS = ["fundamentals", "financials", "shareholding", "peers", "verdict", "persona", "filings"] as const;
type PageGroup = (typeof PAGE_EVIDENCE_GROUPS)[number];
type FeedGroup = "financials" | "shareholding";

interface Row {
  metric: string;
  value: string;
  face: EvidenceFace;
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

const FEED_TYPE: Record<FeedGroup, "quarterly" | "shareholding"> = { financials: "quarterly", shareholding: "shareholding" };

/** What the peer table itself rendered on its P/E and ROE cells. */
function peerTally(): { live: number; seed: number; missing: number } {
  const tally = { live: 0, seed: 0, missing: 0 };
  if (typeof document === "undefined") return tally;
  document.querySelectorAll("[data-sd-peer] [data-provenance]").forEach((el) => {
    const key = (el as HTMLElement).dataset.provenance as keyof typeof tally | undefined;
    if (key && key in tally) tally[key] += 1;
  });
  return tally;
}

export function ResearchEvidence({ resolved, consensus }: { resolved: ResolvedStockMetrics | null; consensus: SanitizedConsensus }) {
  const params = useParams<{ symbol: string }>();
  const symbol = String(params?.symbol ?? "").toUpperCase();
  const [group, setGroup] = useState<PageGroup | null>(null);
  const [feeds, setFeeds] = useState<Partial<Record<FeedGroup, FeedAnswer>>>({});
  const requested = useRef<Set<FeedGroup>>(new Set());

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-evidence]")?.dataset.evidence;
      if (key && (PAGE_EVIDENCE_GROUPS as readonly string[]).includes(key)) setGroup(key as PageGroup);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // The two feed groups report what the feed actually returned: fetched once,
  // when the group first opens.
  useEffect(() => {
    if (group !== "financials" && group !== "shareholding") return;
    if (requested.current.has(group) || !symbol) return;
    requested.current.add(group);
    let mounted = true;
    const controller = new AbortController();
    fetchFeedStatus(symbol, FEED_TYPE[group], controller.signal).then(
      (a) => { if (mounted) setFeeds((prev) => ({ ...prev, [group]: a })); },
      () => { if (mounted) setFeeds((prev) => ({ ...prev, [group]: { status: "unavailable", reason: "the feed request failed" } })); },
    );
    return () => { mounted = false; controller.abort(); };
  }, [group, symbol]);

  const rows = (): Record<PageGroup, Row[]> => {
    const m = resolved?.metrics;
    const allowed = verdictsAllowed(consensus.dataQuality);
    const scored = consensus.verdicts.filter((v) => v.score !== null);
    const r = (metric: string, value: string, f: EvidenceFace, observedAt: string, derivation: string, limitations: string): Row => ({ metric, value, face: f, observedAt, derivation, limitations });
    const num = (v: number | null | undefined, d: number, unit: string) => (v == null ? "—" : `${v.toFixed(d)}${unit}`);
    const fund = metricGroupEvidence(resolved);
    const verdict = verdictEvidence(consensus.dataQuality, allowed);
    // What each feed actually returned (unknown until the group has been opened and the feed answered)
    const fq = feeds.financials ?? { status: "unknown" as const, reason: null };
    const fqFace = feedEvidence(fq.status, fq.reason);
    const sh = feeds.shareholding ?? { status: "unknown" as const, reason: null };
    const shFace = feedEvidence(sh.status, sh.reason);
    const feedValue = (a: { status: FeedStatus }, live: string) => (a.status === "live" ? live : a.status === "unknown" ? "Checking the feed…" : "Nothing shown");
    return {
      fundamentals: [r("P/E, P/B, ROE, D/E", `P/E ${num(m?.pe, 1, "×")} · P/B ${num(m?.pb, 2, "×")} · ROE ${num(m?.roe, 1, "%")} · D/E ${num(m?.debtToEquity, 2, "")}`, fund, latestCapture(resolved) ?? "—", `${fieldSummary(resolved)} — P/E = price / EPS; P/B = price / book value per share; ROE and D/E as reported`, `${fund.limitations} Price-based ratios use the page's displayed price; reporting periods are shown per metric in the Fundamentals section.`)],
      financials: [r("Quarterly financials", feedValue(fq, "Quarterly results (section 3)"), fqFace, fq.status === "live" ? "Per the section's status line" : "—", "Reported quarterly figures as served by the live fundamentals feed", `${fqFace.limitations} No generated or seed rows are rendered as numbers.`)],
      shareholding: [r("Shareholding", feedValue(sh, "Ownership structure (section 4)"), shFace, sh.status === "live" ? "Per the section's status line" : "—", "Disclosed shareholding pattern as served by the live fundamentals feed", `${shFace.limitations} No generated or seed rows are rendered as numbers.`)],
      peers: [r("Peer comparison", "Peer table (section 5)", peerFace(peerTally()), "Per price in the table", "Peer set from the stock record; P/E and ROE from the live fundamentals feed or the seed record (labelled); prices and market caps from the live batch price path only", "Seed prices are never shown as current; missing values render as —.")],
      verdict: [r("Rishi assessment", allowed && consensus.consensus !== null ? `${consensus.consensus}/100` : "—", verdict, "—", "Consensus of the displayed per-Rishi scores", `${verdict.limitations} Suppressed on illustrative seed inputs.`)],
      persona: [r("Individual Rishi assessment", allowed ? `${scored.length} displayed scores` : "—", verdict, "—", "Each score is a named framework's rule set applied to this record — methodology per scorer under /methodology", verdict.limitations)],
      filings: [r("Corporate filings", "Not connected", feedEvidence("unavailable", "no filings feed is wired to this page"), "—", "No filings feed is wired to this page", "Nothing is shown in place of filings; this record exists so the gap stays visible.")],
    };
  };

  const current = group ? rows()[group] : [];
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
                <td><ProvenanceBadge state={row.face.state} /></td>
                <td>{row.face.provenance}</td>
                <td>{VALUE_TYPE_LABEL[row.face.valueType]}</td>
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
