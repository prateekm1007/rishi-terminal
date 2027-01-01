"use client";

/**
 * The Block Deals tab (token: pulse-macro-deals-evidence, PR 3 of 3) —
 * the locked mockup's TAB 5, rebuilt on the broadsheet theme.
 *
 * One AS-OF stamp (the provider's own disclosure, never a clock guess),
 * summary KPIs whose figures match the Overview's block-deals mention
 * EXACTLY — both surfaces read the same single-snapshot payload (the
 * page's one /api/pulse/blocks fetch; lib/pulse/dealsFace is the one
 * derivation) — and the 7-column deals table with honest null
 * semantics: a missing quantity, price, value, day change or side
 * renders "—", never 0 and never a manufactured flow tag.
 *
 * Deterministic: no clock in render, no randomness.
 */
import { ScrollRegion } from "./ScrollRegion";
import { Storyboard3, splitDiagram } from "./Storyboard3";
import { dealsFace, dealsStory, formatCrore, type BlocksPayload, type DealRow } from "@/lib/pulse/dealsFace";

function finite(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** "−3.86%" with a true minus; null answers "—". */
function signedPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}%`;
}

export function DealsTab({ blocks }: { blocks: BlocksPayload | null }) {
  const face = dealsFace(blocks);
  const story = dealsStory(face);
  const deals: DealRow[] = Array.isArray(blocks?.deals) ? blocks!.deals : [];
  const asOf = typeof blocks?.timestamp === "string" && blocks.timestamp ? blocks.timestamp : null;

  // ── v7 storyboard (token: pulse-v7-storyboard): largest print / flow skew /
  // window parity — derived from the SAME single-snapshot payload the KPI
  // strip and Overview's block-deals mention read; unobserved stays "—".
  const valuedDeals = deals.filter((d) => finite(d.value) !== null);
  const largest = valuedDeals.length > 0
    ? valuedDeals.reduce((a, b) => ((finite(b.value) as number) > (finite(a.value) as number) ? b : a))
    : null;
  const largestShare =
    largest && face.totalValueCr !== null && face.totalValueCr > 0
      ? ((finite(largest.value) as number) / face.totalValueCr) * 100
      : null;

  // The total's sub-line: the decomposition when every deal is valued and
  // the list is short, the honest partial denominator otherwise (C36).
  let valueSub: string;
  if (face.totalValueCr === null) {
    valueSub = "no deal carried a computable value";
  } else if (face.valuedDeals === face.totalDeals && face.totalDeals > 0 && face.totalDeals <= 4) {
    valueSub = deals.map((d) => (finite(d.value) !== null ? formatCrore(finite(d.value) as number) : "—")).join(" + ");
  } else {
    valueSub = `${face.valuedDeals} of ${face.totalDeals} deals valued`;
  }

  return (
    <section className="pb-deals" aria-label="NSE block deals">
      <div className="pb-dateline">
        <span className="pb-mono">As of {asOf ?? "—"}</span>
        <span className="pb-tag pb-tag-cached">NSE Block Window</span>
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* v7 Scott McCloud opening strip — largest print / flow skew / window,
          one observed stat per panel over the single-snapshot deals payload. */}
      <Storyboard3
        label="Block deals in three visual panels"
        panels={[
          {
            kicker: "Largest Print",
            stat: largest && finite(largest.value) !== null ? formatCrore(finite(largest.value) as number) : "—",
            statClass: "pb-mute",
            copy:
              largest && finite(largest.value) !== null
                ? `${largest.symbol} carries the window's largest valued print${
                    largestShare !== null ? ` — ${Math.round(largestShare)}% of the window's value` : ""
                  }.`
                : "No valued deal in the latest provider observation — nothing is estimated.",
            diagram: largestShare !== null ? splitDiagram(largestShare, "stale") : null,
          },
          {
            kicker: "Flow Skew",
            stat: face.distributionSharePct !== null ? `${face.distributionSharePct}% Dist.` : "—",
            statClass: face.distributionSharePct !== null ? "pb-down" : "pb-mute",
            copy:
              face.totalDeals !== null && face.totalDeals > 0
                ? `${face.distributionCount} of ${face.totalDeals} deals closed lower — the provider's own flow tag.`
                : "No deal observation in the current payload — nothing is estimated.",
            diagram:
              face.distributionSharePct !== null
                ? splitDiagram(face.distributionSharePct, "down")
                : null,
          },
          {
            kicker: "Window & Parity",
            stat: face.totalDeals !== null ? `${face.totalDeals} / ${face.totalDeals}` : "—",
            statClass: face.totalDeals !== null ? "pb-up" : "pb-mute",
            copy:
              face.totalValueCr !== null
                ? `The window's ₹${face.totalValueCr.toFixed(2)} Cr total reconciles 1:1 with the Overview's block-deals mention (same snapshot).`
                : "The window total renders when deals carry computable values.",
            diagram:
              face.totalDeals !== null && face.totalDeals > 0
                ? { kind: "range", fillPct: 100, tone: "accent" }
                : null,
          },
        ]}
      />

      <div className="pb-kpi-strip">
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Total Deals</p>
          <p className="pb-kpi-val">{face.totalDeals ?? "—"}</p>
          <p className="pb-kpi-sub">Same snapshot the Overview reads</p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Total Value</p>
          <p className="pb-kpi-val">{face.totalValueCr !== null ? formatCrore(face.totalValueCr) : "—"}</p>
          <p className="pb-kpi-sub">{valueSub}</p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Distribution Share</p>
          <p className={`pb-kpi-val${face.distributionSharePct === 100 ? " pb-down" : ""}`}>
            {face.distributionSharePct !== null ? `${face.distributionSharePct}%` : "—"}
          </p>
          <p className="pb-kpi-sub">
            {face.totalDeals !== null && face.totalDeals > 0
              ? `${face.distributionCount} of ${face.totalDeals} deals closed lower`
              : "—"}
          </p>
        </div>
        <div className="pb-kpi-cell">
          <p className="pb-kpi-label">Series</p>
          <p className="pb-kpi-val">{face.series ?? "—"}</p>
          <p className="pb-kpi-sub">NSE block deal window</p>
        </div>
      </div>

      <ScrollRegion label="Block and bulk deals table">
        <table className="pb-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th className="r">Quantity</th>
              <th className="r">Execution Price</th>
              <th className="r">Deal Value</th>
              <th className="r">Day Chg</th>
              <th>Flow Tag</th>
              <th>Series</th>
            </tr>
          </thead>
          <tbody>
            {blocks === null ? (
              <tr>
                <td colSpan={7} className="pb-mute" style={{ padding: "16px 12px" }}>
                  Block-deal observation not resolved yet — the table renders when the provider
                  payload lands; nothing is estimated.
                </td>
              </tr>
            ) : deals.length === 0 ? (
              <tr>
                <td colSpan={7} className="pb-mute" style={{ padding: "16px 12px" }}>
                  No block deals in the latest provider observation — the table is empty rather
                  than padded with stale rows.
                </td>
              </tr>
            ) : (
              deals.map((d, i) => {
                const pct = finite(d.changePct);
                const col = pct === null ? "pb-mute" : pct >= 0 ? "pb-up" : "pb-down";
                return (
                  <tr key={`${d.symbol}-${i}`}>
                    <td>
                      <strong>{d.symbol}</strong>
                    </td>
                    <td className="r pb-mono">
                      {finite(d.quantity) !== null ? (finite(d.quantity) as number).toLocaleString("en-IN") : "—"}
                    </td>
                    <td className="r pb-mono">
                      {finite(d.price) !== null
                        ? `₹${(finite(d.price) as number).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : "—"}
                    </td>
                    <td className="r pb-mono" style={{ fontWeight: 700 }}>
                      {finite(d.value) !== null ? formatCrore(finite(d.value) as number) : "—"}
                    </td>
                    <td className={`r pb-mono ${col}`} style={{ fontWeight: 800 }}>
                      {signedPct(pct)}
                    </td>
                    <td>
                      {d.side === "DISTRIBUTION" ? (
                        <span className="pb-tag pb-tag-stale">DISTRIBUTION</span>
                      ) : d.side === "ACCUMULATION" ? (
                        <span className="pb-tag pb-tag-cached">ACCUMULATION</span>
                      ) : (
                        <span className="pb-mute">—</span>
                      )}
                    </td>
                    <td className="pb-mono">{typeof d.series === "string" && d.series ? d.series : "—"}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </ScrollRegion>

      <p className="pb-mute pb-mono" style={{ fontSize: 11, marginTop: 10 }}>
        {asOf
          ? `As of ${asOf}`
          : "As of: unavailable — no fresh provider observation; nothing is estimated."}
      </p>
    </section>
  );
}
