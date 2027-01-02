"use client";

// components/commodities/dossier/IndiaTransmissionLab.tsx — Commodities
// unified v8, sprint 3. One calculator per asset group, MCX-aware, each a
// pure function from lib/commodities/transmissionLab.ts:
//   precious — landed INR parity with USD/INR and duty sliders (the duty
//              default is the reference constant's 15% = 10% BCD + 5% AIDC,
//              labelled with its source and editable);
//   energy   — the crude-shock lab (+$10/bbl → 0.4–0.5% of GDP as CAD, an
//              ILLUSTRATIVE coefficient, labelled as such) beside the
//              attributed SPR / Hormuz reference rows;
//   base     — import parity (LME/COMEX USD × USD/INR × unit factor) with a
//              user-entered power-cost sensitivity (no stored coefficient);
//   agri     — MSP / mandi / export-duty lab (all inputs user-entered; no
//              stored numbers).
// Every output row shows the formula and its inputs, so each result is a
// disclosed derivation. Every brief-sourced figure is read from the ONE
// INDIA_REFERENCE constant and rendered with its source and as-of date —
// never as live data, never as a literal here.
import { useState, type ChangeEvent, type ReactNode } from "react";
import { useLanguage } from "@/lib/language";
import { EM_DASH, formatPrice, type CommodityUniverseRow } from "@/lib/commodities/universeCore";
import {
  INDIA_REFERENCE,
  agriRealisation,
  crudeShockCad,
  defaultLabUnit,
  importParityInr,
  landedParityInr,
  quoteUnitForRow,
  type LabUnit,
} from "@/lib/commodities/transmissionLab";
import { fillTemplate } from "@/lib/commodities/dossierModules";

const LAB = "commoditiesV8Dossier.lab";
const inr = (v: number | null): string => (v === null ? EM_DASH : `₹${Math.round(v).toLocaleString("en-IN")}`);

function Slider({ label, value, min, max, step, unit, onChange, hook }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; hook: string }) {
  return (
    <label className="v8d-slider">
      <span className="v8d-lab-k">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} data-v8-lab-input={hook} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="mono v8d-slider-v">{value}{unit}</span>
    </label>
  );
}

interface ResultRow {
  key: string;
  value: ReactNode;
}

/** One disclosed derivation: the formula, its inputs, the result rows — and,
 *  only for a lab that leans on the reference constant, its attribution. */
function LabOutput({ formula, inputs, rows, note, hook, reference }: { formula: string; inputs: string; rows: ResultRow[]; note?: ReactNode; hook: string; reference: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="v8d-lab-out" data-v8-lab-out={hook}>
      <div className="v8d-lab-row"><span className="v8d-lab-k">{t(`${LAB}.formula`)}</span><span className="mono">{formula}</span></div>
      <div className="v8d-lab-row"><span className="v8d-lab-k">{t(`${LAB}.inputs`)}</span><span className="mono">{inputs}</span></div>
      {rows.map((r) => (
        <div className="v8d-lab-row v8d-lab-result" key={r.key}>
          <span className="v8d-lab-k">{r.key}</span>
          <strong data-v8-lab-value>{r.value}</strong>
        </div>
      ))}
      {note ? <div className="chart-note">{note}</div> : null}
      {reference ? <div className="chart-note v8d-ref" data-v8-reference="true">{fillTemplate(t(`${LAB}.reference`), { source: INDIA_REFERENCE.source, asOf: INDIA_REFERENCE.asOf })}</div> : null}
    </div>
  );
}

function LabCard({ title, hook, children }: { title: string; hook: string; children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="chart-shell v8d-lab" data-v8-lab={hook}>
      <div className="cs-kicker">{t(`${LAB}.kicker`)}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** The USD/INR a lab opens with: the row's own implied rate, else the universe's — both labelled implied. */
function impliedFx(row: CommodityUniverseRow, hint: number | null): { value: number; source: "row" | "universe" | null } {
  const own = row.parity?.usd_inr_implied;
  if (own !== null && own !== undefined && own > 0) return { value: own, source: "row" };
  if (hint !== null && hint > 0) return { value: hint, source: "universe" };
  return { value: 0, source: null };
}

/** A slider value that FOLLOWS its live default (a leg of the canonical row)
 *  until the user moves it. Derived during render — no effect: the row the
 *  server rendered may carry no legs yet, and the lab must adopt them when
 *  the client poll delivers the live row. */
function useLiveDefault(live: number): [number, (v: number) => void] {
  const [edited, setEdited] = useState<number | null>(null);
  return [edited ?? live, setEdited];
}

/** The USD benchmark a lab opens with: the row's own price, or its parity's benchmark leg for an MCX row. */
const defaultUsd = (row: CommodityUniverseRow): number => (row.scope === "mcx" ? row.parity?.benchmark_usd ?? 0 : row.price ?? 0);

// ── Precious: landed INR parity ───────────────────────────────────────────

function PreciousLab({ row, fxHint }: { row: CommodityUniverseRow; fxHint: number | null }) {
  const { t } = useLanguage();
  const ref = INDIA_REFERENCE.precious;
  const fx0 = impliedFx(row, fxHint);
  const [unit, setUnit] = useState<LabUnit>(() => defaultLabUnit(row.unit));
  const [usd, setUsd] = useLiveDefault(defaultUsd(row));
  const [fx, setFx] = useLiveDefault(fx0.value);
  const [duty, setDuty] = useState(ref.dutyTotalPct);
  const r = landedParityInr({ usdPerOunce: usd, usdInr: fx, dutyPct: duty, unit });
  const unitLabel: Record<LabUnit, string> = { g: "1 g", "10g": "10 g", kg: "1 kg" };
  return (
    <LabCard title={t(`${LAB}.precious.title`)} hook="precious">
      <div className="v8d-sliders">
        <Slider label={t(`${LAB}.precious.usd`)} value={usd} min={0} max={Math.max(100, (row.price ?? 100) * 2)} step={0.5} unit="" onChange={setUsd} hook="usd" />
        <Slider label={t(`${LAB}.precious.fx`)} value={fx} min={0} max={150} step={0.05} unit="" onChange={setFx} hook="fx" />
        <Slider label={t(`${LAB}.precious.duty`)} value={duty} min={0} max={30} step={0.5} unit="%" onChange={setDuty} hook="duty" />
        <label className="v8d-slider">
          <span className="v8d-lab-k">{t(`${LAB}.precious.unit`)}</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value as LabUnit)} aria-label={t(`${LAB}.precious.unit`)} data-v8-lab-input="unit">
            {(["g", "10g", "kg"] as const).map((u) => <option key={u} value={u}>{unitLabel[u]}</option>)}
          </select>
        </label>
      </div>
      <div className="chart-note">{fillTemplate(t(`${LAB}.precious.dutyDefault`), { total: ref.dutyTotalPct, bcd: ref.dutyBcdPct, aidc: ref.dutyAidcPct })}</div>
      {fx0.source ? <div className="chart-note">{t(`${LAB}.fxImplied`)}</div> : null}
      <LabOutput
        hook="precious"
        formula={r.formula}
        inputs={`${r.inputs.usdPerOunce} USD/oz · ${r.inputs.usdInr} USD/INR · ${r.inputs.dutyPct}% · ${r.inputs.grams} g`}
        rows={[
          { key: t(`${LAB}.precious.landed`), value: fillTemplate(t(`${LAB}.inrPerUnit`), { v: r.landedInr === null ? EM_DASH : Math.round(r.landedInr).toLocaleString("en-IN"), unit: unitLabel[unit] }) },
          { key: t(`${LAB}.precious.exDuty`), value: inr(r.exDutyInr) },
          { key: t(`${LAB}.precious.dutyPart`), value: inr(r.dutyInr) },
        ]}
        note={fx === 0 ? t(`${LAB}.fxUnset`) : undefined}
        reference
      />
    </LabCard>
  );
}

// ── Energy: crude shock → current account (illustrative) ──────────────────

function EnergyLab({ row, fxHint }: { row: CommodityUniverseRow; fxHint: number | null }) {
  const { t } = useLanguage();
  const ref = INDIA_REFERENCE.energy;
  const fx0 = impliedFx(row, fxHint);
  const [shock, setShock] = useState(ref.crudeShockUsdPerBbl);
  const [fx, setFx] = useLiveDefault(fx0.value);
  const r = crudeShockCad({ shockUsdPerBbl: shock, usdInr: fx });
  const cad = r.cadLowPct === null || r.cadHighPct === null ? EM_DASH : `${r.cadLowPct.toFixed(2)}% – ${r.cadHighPct.toFixed(2)}%`;
  return (
    <LabCard title={t(`${LAB}.energy.title`)} hook="energy">
      <div className="v8d-sliders">
        <Slider label={t(`${LAB}.energy.shock`)} value={shock} min={-30} max={30} step={1} unit="" onChange={setShock} hook="shock" />
        <Slider label={t(`${LAB}.energy.fx`)} value={fx} min={0} max={150} step={0.05} unit="" onChange={setFx} hook="fx" />
      </div>
      <LabOutput
        hook="energy"
        formula={r.formula}
        inputs={`${shock} USD/bbl · USD/INR ${fx || EM_DASH}`}
        rows={[
          { key: t(`${LAB}.energy.cad`), value: cad },
          { key: fillTemplate(t(`${LAB}.energy.inrShock`), { fx: fx > 0 ? fx.toFixed(2) : EM_DASH }), value: r.shockInrPerBbl === null ? EM_DASH : `${r.shockInrPerBbl > 0 ? "+" : r.shockInrPerBbl < 0 ? "\u2212" : ""}₹${Math.abs(r.shockInrPerBbl).toFixed(2)}` },
        ]}
        note={<span data-v8-illustrative="true">{t(`${LAB}.illustrative`)}</span>}
        reference
      />
      <ul className="v8d-ref-rows" data-v8-reference-rows="true">
        <li>{fillTemplate(t(`${LAB}.energy.spr`), { mmt: ref.sprMmt })}</li>
        <li>{fillTemplate(t(`${LAB}.energy.sprDays`), { commercial: ref.sprCommercialDays, total: ref.sprTotalDays, iea: ref.ieaBenchmarkDays })}</li>
        <li>{fillTemplate(t(`${LAB}.energy.hormuz`), { low: ref.hormuzSharePct.low, high: ref.hormuzSharePct.high })}</li>
      </ul>
    </LabCard>
  );
}

// ── Base metals: import parity with a power-cost sensitivity ──────────────

function BaseMetalsLab({ row, fxHint }: { row: CommodityUniverseRow; fxHint: number | null }) {
  const { t } = useLanguage();
  const fx0 = impliedFx(row, fxHint);
  const quoteUnit = quoteUnitForRow(row.unit, row.parity?.unit_conversion ?? null);
  const [usd, setUsd] = useLiveDefault(defaultUsd(row));
  const [fx, setFx] = useLiveDefault(fx0.value);
  const [share, setShare] = useState(0);
  const [change, setChange] = useState(0);
  const unit = quoteUnit === "ton" ? "ton" : quoteUnit === "lb" ? "lb" : EM_DASH;
  const r = quoteUnit === null ? null : importParityInr({ usdPrice: usd, usdInr: fx, quoteUnit, powerSharePct: share, powerChangePct: change });
  if (r === null) {
    return (
      <LabCard title={t(`${LAB}.baseMetals.title`)} hook="baseMetals">
        <div className="unavail-box" data-v8-lab-unavailable="true">{t(`${LAB}.baseMetals.noUnit`)}</div>
      </LabCard>
    );
  }
  return (
    <LabCard title={t(`${LAB}.baseMetals.title`)} hook="baseMetals">
      <div className="v8d-sliders">
        <Slider label={fillTemplate(t(`${LAB}.baseMetals.usd`), { unit })} value={usd} min={0} max={Math.max(100, (row.price ?? 100) * 2)} step={0.5} unit="" onChange={setUsd} hook="usd" />
        <Slider label={t(`${LAB}.baseMetals.fx`)} value={fx} min={0} max={150} step={0.05} unit="" onChange={setFx} hook="fx" />
        <Slider label={t(`${LAB}.baseMetals.powerShare`)} value={share} min={0} max={60} step={1} unit="%" onChange={setShare} hook="powerShare" />
        <Slider label={t(`${LAB}.baseMetals.powerChange`)} value={change} min={-50} max={50} step={1} unit="%" onChange={setChange} hook="powerChange" />
      </div>
      <LabOutput
        hook="baseMetals"
        formula={r.formula}
        inputs={`${r.inputs.usdPrice} USD/${unit} × ${r.inputs.unitFactor} · ${r.inputs.usdInr} USD/INR · ${r.inputs.powerSharePct}% · ${r.inputs.powerChangePct}%`}
        rows={[
          { key: t(`${LAB}.baseMetals.base`), value: inr(r.baseInrPerKg) },
          { key: t(`${LAB}.baseMetals.powerAdj`), value: r.powerAdjustmentPct === 0 ? "0%" : `${r.powerAdjustmentPct > 0 ? "+" : "\u2212"}${Math.abs(r.powerAdjustmentPct).toFixed(2)}%` },
          { key: t(`${LAB}.baseMetals.adjusted`), value: inr(r.adjustedInrPerKg) },
        ]}
        note={<span data-v8-user-entered="true">{t(`${LAB}.userEntered`)}</span>}
        reference={false}
      />
    </LabCard>
  );
}

// ── Agriculture: MSP / mandi / export duty (all user-entered) ─────────────

function AgricultureLab({ row }: { row: CommodityUniverseRow }) {
  const { t } = useLanguage();
  const [msp, setMsp] = useState(0);
  const [mandi, setMandi] = useState(0);
  const [duty, setDuty] = useState(0);
  const r = agriRealisation({ mspInrPerQuintal: msp, mandiInrPerQuintal: mandi, exportDutyPct: duty });
  const num = (setter: (v: number) => void) => (e: ChangeEvent<HTMLInputElement>) => setter(Number(e.target.value));
  return (
    <LabCard title={t(`${LAB}.agriculture.title`)} hook="agriculture">
      <div className="v8d-sliders">
        <label className="v8d-slider">
          <span className="v8d-lab-k">{t(`${LAB}.agriculture.msp`)}</span>
          <input type="number" min={0} step={10} value={msp} aria-label={t(`${LAB}.agriculture.msp`)} data-v8-lab-input="msp" onChange={num(setMsp)} />
        </label>
        <label className="v8d-slider">
          <span className="v8d-lab-k">{t(`${LAB}.agriculture.mandi`)}</span>
          <input type="number" min={0} step={10} value={mandi} aria-label={t(`${LAB}.agriculture.mandi`)} data-v8-lab-input="mandi" onChange={num(setMandi)} />
        </label>
        <label className="v8d-slider">
          <span className="v8d-lab-k">{t(`${LAB}.agriculture.duty`)}</span>
          <input type="number" min={0} max={100} step={1} value={duty} aria-label={t(`${LAB}.agriculture.duty`)} data-v8-lab-input="duty" onChange={num(setDuty)} />
        </label>
      </div>
      <LabOutput
        hook="agriculture"
        formula={r.formula}
        // Units only — the labelled inputs above name each number.
        inputs={`MSP ₹${r.inputs.mspInrPerQuintal} · ₹${r.inputs.mandiInrPerQuintal} · ${r.inputs.exportDutyPct}%`}
        rows={[
          { key: t(`${LAB}.agriculture.gap`), value: r.mandiVsMspPct === null ? EM_DASH : `${r.mandiVsMspPct > 0 ? "+" : r.mandiVsMspPct < 0 ? "\u2212" : ""}${Math.abs(r.mandiVsMspPct).toFixed(2)}%` },
          { key: t(`${LAB}.agriculture.realised`), value: r.exportRealisedInrPerQuintal === null ? EM_DASH : `₹${Math.round(r.exportRealisedInrPerQuintal).toLocaleString("en-IN")}` },
        ]}
        note={<span data-v8-user-entered="true">{t(`${LAB}.userEntered`)}</span>}
        reference={false}
      />
      <div className="chart-note">{fillTemplate(t(`${LAB}.agriculture.livePrice`), { price: formatPrice(row) })}</div>
    </LabCard>
  );
}

export function IndiaTransmissionLab({ row, fxHint }: { row: CommodityUniverseRow; fxHint: number | null }) {
  switch (row.group) {
    case "Precious Metals":
      return <PreciousLab row={row} fxHint={fxHint} />;
    case "Energy":
      return <EnergyLab row={row} fxHint={fxHint} />;
    case "Base Metals":
      return <BaseMetalsLab row={row} fxHint={fxHint} />;
    case "Agriculture":
      return <AgricultureLab row={row} />;
  }
}
