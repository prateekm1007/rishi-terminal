"use client";

// components/commodities/dossier/ContextModules.tsx — Commodities unified v4.
// The fundamental/macro block, swapped by `group` + `scope` (brief §4).
// Every number is either computed from the canonical rows (ratios, spreads,
// parity) or carried as an ATTRIBUTED reference block (the founder brief's
// India SPR figures); everything else is an explicit UNAVAILABLE slot that
// names the missing feed. No Gold copy reaches a non-bullion route.
import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/lib/language";
import {
  EM_DASH,
  formatPct,
  formatPrice,
  formatRatio,
  type CommodityUniverseRow,
} from "@/lib/commodities/universeCore";
import { INDIA_REFERENCE } from "@/lib/commodities/transmissionLab";
import { fillTemplate } from "@/lib/commodities/dossierModules";

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="ctx-card">
      <h3>{title}</h3>
      {children}
      {note ? <div className="chart-note">{note}</div> : null}
    </div>
  );
}

function Slot({ label, reason }: { label: string; reason: string }) {
  return (
    <div className="dr-unavail" style={{ marginTop: 8 }}>
      <strong>{label}</strong> — UNAVAILABLE · {reason}
    </div>
  );
}

/** USD → INR landed parity with the live legs prefilled (sliders are local state). */
export function LandedParityTranslator({ row }: { row: CommodityUniverseRow }) {
  const { t } = useLanguage();
  const parity = row.parity;
  const bench = parity?.benchmark_usd ?? null;
  const [usd, setUsd] = useState(bench ?? 0);
  const [fx, setFx] = useState(parity?.usd_inr_implied ?? 0);
  const [duty, setDuty] = useState(parity?.duty_pct ?? 0);
  if (!parity) {
    return (
      <Card title={t("commoditiesUnified.dossier.parityTitle")}>
        <Slot label="USD → INR parity" reason={row.unavailable_reason ?? "no benchmark leg"} />
      </Card>
    );
  }
  const unitPerUsd = parity.unit_conversion.includes("31.1034768")
    ? Number(parity.unit_conversion.match(/× (\d[\d,.]*) g$/)?.[1]?.replace(/,/g, "") ?? 1) / 31.1034768
    : parity.unit_conversion.includes("2.2046226218")
      ? 2.2046226218
      : parity.unit_conversion.includes("0.001")
        ? 0.001
        : 1;
  const parityInr = usd > 0 && fx > 0 ? usd * unitPerUsd * fx * (1 + duty / 100) : null;
  const live = row.price;
  const gap = parityInr !== null && live !== null && live > 0 ? ((live - parityInr) / parityInr) * 100 : null;
  return (
    <Card title={t("commoditiesUnified.dossier.parityTitle")} note={t("commoditiesUnified.drawer.parityNote")}>
      <div className="mono" style={{ fontSize: 12 }}>{parity.formula}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 10, fontSize: 12 }}>
        <label>
          <div className="dr-box-k">{parity.benchmark_id} (USD)</div>
          <input type="range" min={1} max={(bench ?? 100) * 1.5} step={(bench ?? 100) / 200} value={usd} onChange={(e) => setUsd(Number(e.target.value))} aria-label="Benchmark in USD" />
          <div className="mono">{usd.toFixed(2)}</div>
        </label>
        <label>
          <div className="dr-box-k">USD/INR</div>
          <input type="range" min={40} max={120} step={0.05} value={fx} onChange={(e) => setFx(Number(e.target.value))} aria-label="USD INR rate" />
          <div className="mono">{fx.toFixed(2)}</div>
        </label>
        <label>
          <div className="dr-box-k">{t("commoditiesUnified.dossier.duty")}</div>
          <input type="range" min={0} max={30} step={0.5} value={duty} onChange={(e) => setDuty(Number(e.target.value))} aria-label="Customs duty percent" />
          <div className="mono">{duty.toFixed(1)}%</div>
        </label>
      </div>
      <div className="kpi-val" style={{ marginTop: 10 }}>{parityInr !== null ? `₹${parityInr.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` : EM_DASH}</div>
      <div className="mono" style={{ fontSize: 11.5 }}>
        {t("commoditiesUnified.dossier.parityLive")} {live !== null ? formatPrice(row) : EM_DASH}
        {gap !== null ? ` · ${t("commoditiesUnified.dossier.parityGap")} ${formatPct(gap)}` : ""}
      </div>
    </Card>
  );
}

export function ContextModules({ row, rows }: { row: CommodityUniverseRow; rows: CommodityUniverseRow[] }) {
  const { t } = useLanguage();
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const modules: React.ReactNode[] = [];

  if (row.scope === "mcx") {
    modules.push(<LandedParityTranslator key="parity" row={row} />);
    modules.push(
      <Card key="mcx-session" title={t("commoditiesUnified.dossier.mcxSessionTitle")} note={t("commoditiesUnified.dossier.mcxSessionNote")}>
        <ul>
          <li>{t("commoditiesUnified.dossier.mcxClose")}: <strong>16:59 IST</strong></li>
          <li>{t("commoditiesUnified.dossier.mcxRange")}</li>
        </ul>
        <Slot label={t("commoditiesUnified.dossier.dayRange")} reason={t("commoditiesUnified.dossier.noMcxFeed")} />
        <Slot label={t("commoditiesUnified.dossier.contractMeta")} reason={t("commoditiesUnified.dossier.noDatedContracts")} />
      </Card>,
    );
  }

  if (row.group === "Precious Metals" && row.scope === "global") {
    const gold = byId.get("GOLD");
    const ratio = gold?.spread_anchor.label === "Gold/Silver" ? gold.spread_anchor : null;
    modules.push(
      <Card key="gs-ratio" title={t("commoditiesUnified.dossier.goldSilverTitle")}>
        <div className="kpi-val">{ratio?.display ?? EM_DASH}</div>
        <ul>
          <li>{t("commoditiesUnified.dossier.goldSilverNote")}</li>
          <li>{t("commoditiesUnified.dossier.demandGold")}</li>
          <li>{t("commoditiesUnified.dossier.demandSilver")}</li>
        </ul>
      </Card>,
      <Card key="real-yield" title={t("commoditiesUnified.dossier.realYieldTitle")}>
        <p className="dr-note">{t("commoditiesUnified.dossier.realYieldNote")}</p>
        <Link href="/bonds" className="mono" style={{ fontSize: 12 }}>{t("commoditiesUnified.dossier.realYieldLink")} →</Link>
      </Card>,
    );
  }

  if (row.group === "Energy" && row.scope === "global") {
    const brent = byId.get("BRENT");
    const wti = byId.get("WTI");
    const spread = brent?.spread_anchor.value ?? null;
    modules.push(
      <Card key="brent-wti" title={t("commoditiesUnified.dossier.spreadTitle")}>
        <div className="kpi-val">{spread !== null ? `${spread >= 0 ? "+" : "\u2212"}$${Math.abs(spread).toFixed(2)} / bbl` : EM_DASH}</div>
        <div className="mono" style={{ fontSize: 12 }}>
          {t("commoditiesUnified.dossier.brent")} {brent?.price != null ? formatPrice(brent) : EM_DASH} · {t("commoditiesUnified.dossier.wti")} {wti?.price != null ? formatPrice(wti) : EM_DASH}
        </div>
      </Card>,
      <Card key="india-oil" title={t("commoditiesUnified.dossier.indiaOilTitle")}>
        <ul>
          {/* The SPR figures come from the ONE reference constant (commodities
              unified v8) — the sentence is a template, never a second copy. */}
          <li>
            {fillTemplate(t("commoditiesUnified.dossier.sprLine"), {
              sprMmt: INDIA_REFERENCE.energy.sprMmt,
              days: INDIA_REFERENCE.energy.sprCommercialDays,
              total: INDIA_REFERENCE.energy.sprTotalDays,
              iea: INDIA_REFERENCE.energy.ieaBenchmarkDays,
            })}
          </li>
          <li>{t("commoditiesUnified.dossier.sprIeaLine")}</li>
        </ul>
        <div className="chart-note">{t("commoditiesUnified.dossier.sprSource")}</div>
        <Slot label={t("commoditiesUnified.dossier.hormuz")} reason={t("commoditiesUnified.dossier.noEventDate")} />
        <Slot label={t("commoditiesUnified.dossier.inventory")} reason={t("commoditiesUnified.dossier.noInventoryFeed")} />
      </Card>,
    );
  }

  if (row.group === "Base Metals" && row.scope === "global") {
    const copper = byId.get("COPPER");
    const cuAu = copper?.spread_anchor.label === "Copper/Gold" ? copper.spread_anchor : null;
    const twin = row.spread_anchor.label === "MCX twin" ? row.spread_anchor.display : null;
    modules.push(
      <Card key="cu-au" title={t("commoditiesUnified.dossier.copperGoldTitle")}>
        <div className="kpi-val">{cuAu ? formatRatio(cuAu.value, "lb/oz") : EM_DASH}</div>
        <div className="chart-note">{t("commoditiesUnified.dossier.copperGoldNote")}</div>
      </Card>,
      <Card key="electrification" title={t("commoditiesUnified.dossier.electrificationTitle")}>
        <p className="dr-note">{t("commoditiesUnified.dossier.electrificationNote")}</p>
        {twin ? <div className="mono" style={{ fontSize: 12 }}>{twin}</div> : null}
        <Slot label={t("commoditiesUnified.dossier.warehouse")} reason={t("commoditiesUnified.dossier.noInventoryFeed")} />
      </Card>,
    );
  }

  if (row.group === "Agriculture") {
    modules.push(
      <Card key="crop-cycle" title={t("commoditiesUnified.dossier.cropCycleTitle")}>
        <p className="dr-note">{t("commoditiesUnified.dossier.cropCycleNote")}</p>
        <Slot label={t("commoditiesUnified.dossier.wasde")} reason={t("commoditiesUnified.dossier.noUsdaFeed")} />
      </Card>,
      <Card key="india-agri" title={t("commoditiesUnified.dossier.indiaAgriTitle")}>
        <p className="dr-note">{t("commoditiesUnified.dossier.indiaAgriNote")}</p>
      </Card>,
    );
  }

  if (modules.length === 0) {
    modules.push(<Card key="none" title={t("commoditiesUnified.dossier.noContextTitle")}><p className="dr-note">{t("commoditiesUnified.dossier.noContextNote")}</p></Card>);
  }
  return <div className="cols-2">{modules}</div>;
}
