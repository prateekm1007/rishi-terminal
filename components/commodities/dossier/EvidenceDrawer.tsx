"use client";

// components/commodities/dossier/EvidenceDrawer.tsx — Commodities unified v4.
// The 9-field Evidence Drawer: every metric the dossier prints can be
// inspected as (1) instrument_id (2) metric/value (3) provenance (4)
// freshness state (5) value type (6) cadence (7) derivation (8) observed at
// (9) age & expiry. Records come from the detail bundle's own evidence
// array (server-built) or, for the quote-path hero, from the canonical row —
// the UI never composes a provenance claim.
import { useEffect, useId } from "react";
import { istClock, istIso, type CommodityUniverseRow } from "@/lib/commodities/universeCore";

export interface EvidenceRecord {
  metric_id: string;
  value: number | string | null;
  unit: string | null;
  source: string;
  provenance: string;
  freshness: string;
  valueType: string;
  cadence: string;
  derivation: { kind: string; lineage: string | null };
  observationAge: string;
  expiry: number | null;
  limitations?: string[];
  status: string;
}

export function quoteEvidence(row: CommodityUniverseRow, metricId = "quote.path"): EvidenceRecord {
  const derived = row.status === "DERIVED";
  return {
    metric_id: metricId,
    value: row.price,
    unit: row.unit,
    source: row.source === "mcx-derived" ? "MCX parity derivation (two Yahoo legs)" : row.source === "yahoo" ? "Yahoo Finance" : row.source ?? "canonical",
    provenance: row.source ?? "canonical",
    freshness: row.status,
    valueType: derived ? "derived" : "observed",
    cadence: "quote path (60 s)",
    derivation: { kind: derived ? "DERIVED" : "DIRECT", lineage: derived ? row.parity?.formula ?? "landed parity" : null },
    observationAge: row.as_of_label ?? "",
    expiry: null,
    limitations: row.unavailable_reason ? [row.unavailable_reason] : [],
    status: row.status,
  };
}

function fmtExpiry(expiry: number | null, observedIso: string | null): string {
  if (expiry === null) return observedIso ? "tied to the source observation" : "—";
  const hours = expiry / 3_600_000;
  return `expires ${hours.toFixed(1)} h after observation`;
}

export function EvidenceDrawer({ record, instrumentId, onClose }: { record: EvidenceRecord | null; instrumentId: string; onClose: () => void }) {
  const titleId = useId();
  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [record, onClose]);
  if (!record) return null;
  const observedMs = record.observationAge ? Date.parse(record.observationAge) : NaN;
  const stale = record.status === "UNAVAILABLE";
  const fields: Array<{ k: string; v: string; wide?: boolean }> = [
    { k: "instrument_id", v: instrumentId },
    { k: "Metric / Value", v: `${record.metric_id} · ${record.value === null ? "Unavailable" : record.value}${record.unit ? ` ${record.unit}` : ""}` },
    { k: "Provenance", v: record.provenance },
    { k: "Freshness State", v: record.freshness },
    { k: "Value Type", v: record.valueType },
    { k: "Cadence", v: record.cadence },
    { k: "Derivation", v: `${record.derivation.kind}${record.derivation.lineage ? ` — ${record.derivation.lineage}` : ""}` },
    {
      k: "Observed At",
      v: Number.isFinite(observedMs) ? `${record.observationAge} · ${istClock(observedMs)} · ${istIso(observedMs)}` : record.observationAge || "—",
    },
    { k: "Age & Expiry", v: fmtExpiry(record.expiry, Number.isFinite(observedMs) ? istIso(observedMs) : null), wide: true },
  ];
  return (
    <>
      <div className="cu-drawer-backdrop open" onClick={onClose} aria-hidden="true" />
      <aside className="cu-drawer open" role="dialog" aria-modal="false" aria-labelledby={titleId} data-evidence-drawer="true">
        <div className="dr-head">
          <div>
            <span className={`tag ${stale ? "tag-unavail" : "tag-quoted"}`}>{record.status}</span>
            <h2 className="dr-title" id={titleId} style={{ fontSize: 20 }}>{record.metric_id}</h2>
          </div>
          <button type="button" className="dr-close" onClick={onClose} aria-label="Close evidence drawer" autoFocus>×</button>
        </div>
        <div className="dr-body">
          <div className="ev9-grid">
            {fields.map((f) => (
              <div key={f.k} className={`dr-box ${f.wide ? "wide" : ""}`}>
                <div className="dr-box-k">{f.k}</div>
                <div className="dr-box-v mono" style={{ fontSize: 12, fontWeight: 500 }}>{f.v}</div>
              </div>
            ))}
          </div>
          {record.limitations && record.limitations.length > 0 ? (
            <div>
              <div className="dr-sec-lbl">Limitations</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--cu-ink-2)" }}>
                {record.limitations.map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            </div>
          ) : null}
          <p className="dr-note" style={{ fontSize: 12 }}>
            A fresh quote never refreshes any other metric: freshness state and value type stay distinct per field.
          </p>
        </div>
      </aside>
    </>
  );
}
