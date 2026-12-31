// components/commodityWorkspace/CommodityEvidenceSection.tsx — v8.8.4 §Evidence:
// the commodity workspace's evidence index. One row per metric group with its
// source, its state and a DIRECT entry point into the shared Evidence Drawer
// (the chart workspace opens the drawer for any [data-evidence] control
// naming this instrument's groups, so this section needs no client code of
// its own). Groups without dated observations stay listed with their
// unavailable state — a hidden record is not an evidence interaction.
import Link from "next/link";
import { evidenceKey } from "@/lib/commodityDetail/clientBundle";
import type { CommodityInstrument } from "@/lib/commodityDetail/constants";
import { commoditySection, sectionHeadingId } from "./sections";

const ROWS: Array<{ metric: string; label: string; source: string; state: string }> = [
  { metric: "quote", label: "Quote and previous close", source: "Yahoo Finance chart API — last daily close basis", state: "DELAYED or STALE (never LIVE)" },
  { metric: "price_series", label: "Chart / price series", source: "Selected interval's bars, same unit as the quote", state: "DELAYED or STALE" },
  { metric: "technicals", label: "Technical indicators", source: "SMA(20), Bollinger(20,2), RSI(14), MACD(12,26,9) of the same bars", state: "DERIVED" },
  { metric: "range_52w", label: "52-week range position", source: "Last ≤252 daily bars", state: "DERIVED" },
  { metric: "volume", label: "Volume", source: "Selected interval's bars", state: "DELAYED or STALE" },
  { metric: "contract_label", label: "Contract label", source: "Yahoo chart meta (not exposed by the transport)", state: "Unavailable — nothing invented" },
  { metric: "curve.spot", label: "Spot", source: "No separate spot observation", state: "Unavailable — front-month continuous served" },
  { metric: "curve.futures_curve", label: "Futures curve", source: "Needs dated contract-level observations", state: "Unavailable — nothing estimated" },
  { metric: "curve.expiry", label: "Contract expiry", source: "Needs dated contract-level observations", state: "Unavailable — nothing estimated" },
  { metric: "curve.roll", label: "Roll yield", source: "Needs dated contract-level observations", state: "Unavailable — nothing estimated" },
  { metric: "curve.inventory", label: "Inventory", source: "No exchange stock-report feed connected", state: "Unavailable — nothing estimated" },
];

export function CommodityEvidenceSection({ symbol, instrument }: { symbol: string; instrument: CommodityInstrument }) {
  const s = commoditySection("cw-sec-evidence");
  return (
    <section id={s.id} className="sd-section" aria-labelledby={sectionHeadingId(s.id)}>
      <div className="sd-sec-head">
        <div><span className="lbl">{s.n}. {s.title}</span><h2 id={sectionHeadingId(s.id)}>Where every number comes from</h2></div>
      </div>
      <div className="tbl-wrap"><table className="tbl" data-cw-evidence-index>
        <thead><tr><th>Metric group</th><th>Source</th><th>State</th><th>Inspect</th></tr></thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.metric}>
              <td>{r.label}</td>
              <td>{r.source}</td>
              <td>{r.state}</td>
              <td><button type="button" className="ctrl-btn" data-evidence={evidenceKey("commodities", symbol, r.metric)}>Inspect</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="ks" style={{ marginTop: 10 }}>
        Instrument: {instrument.instrument_id} · {instrument.instrument_kind} · {instrument.unit} · Missing fields render as — and never as a fabricated quote · <Link href="/methodology">Methodology</Link>
      </p>
    </section>
  );
}
