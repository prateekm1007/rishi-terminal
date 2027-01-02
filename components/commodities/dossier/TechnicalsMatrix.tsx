"use client";

// components/commodities/dossier/TechnicalsMatrix.tsx — Commodities unified
// v8, sprint 3. SMA20, RSI14, MACD (line, signal, histogram) and volume vs
// its 20-day average, every value READ from the bundle's own technicals for
// the selected horizon (one backend calculation source). Nothing is
// recomputed in the page; a value the bundle does not serve — including
// anything inside an indicator's warm-up — renders as — with the bar count
// and the warm-up it needs shown beside it.
import { useLanguage } from "@/lib/language";
import type { CommodityUniverseRow } from "@/lib/commodities/universeCore";
import { EM_DASH, formatAxisPrice, pctClass } from "@/lib/commodities/universeCore";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import type { CommodityTimeframe } from "@/lib/commodityDetail/constants";
import { fillTemplate, technicalsRows, type TechnicalsRow } from "@/lib/commodities/dossierModules";

const LABEL_KEY: Record<TechnicalsRow["id"], string> = {
  sma20: "sma20",
  rsi14: "rsi14",
  macd: "macdLine",
  macd_signal: "macdSignal",
  macd_histogram: "macdHist",
  volume_vs_avg: "volume",
};

/** The bundle's evidence metric behind each row (the 9-field drawer's record). */
const EVIDENCE_METRIC: Record<TechnicalsRow["id"], string> = {
  sma20: "technicals.sma20",
  rsi14: "technicals.rsi14",
  macd: "technicals.macd",
  macd_signal: "technicals.macd_signal",
  macd_histogram: "technicals.macd_histogram",
  volume_vs_avg: "volume.avg_20d",
};

const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v).toFixed(2)}`;

interface CellValue {
  text: string;
  tone: "up" | "down" | "mute";
}

function rowValue(row: CommodityUniverseRow, r: TechnicalsRow, vs: string): CellValue | null {
  if (r.id === "volume_vs_avg") {
    if (r.latest === null) return null;
    const avg = r.avg === null ? EM_DASH : r.avg.toLocaleString("en-US");
    const ratio = r.ratio === null ? "" : ` · ${r.ratio.toFixed(2)}×`;
    return { text: `${r.latest.toLocaleString("en-US")} ${vs} ${avg}${ratio}`, tone: "mute" };
  }
  if (r.value === null) return null;
  if (r.id === "sma20") return { text: formatAxisPrice(row, r.value), tone: "mute" };
  if (r.id === "rsi14") return { text: r.value.toFixed(2), tone: "mute" };
  return { text: signed(r.value), tone: pctClass(r.value) };
}

export function TechnicalsMatrix({ row, bundle, tf, onInspect }: {
  row: CommodityUniverseRow;
  bundle: CommodityDetailBundle | null | undefined;
  tf: CommodityTimeframe;
  onInspect: (metricId: string) => void;
}) {
  const { t } = useLanguage();
  const rows = technicalsRows(bundle);
  const servedTf = bundle?.technicals?.timeframe ?? tf;
  const hasRecord = (metricId: string): boolean => Boolean(bundle?.evidence?.some((e) => e.metric_id === metricId));
  return (
    <div className="chart-shell" data-v8-technicals="true">
      <div className="cs-kicker">{t("commoditiesV8Dossier.technicals.title")}</div>
      <h3>{t("commoditiesV8Dossier.technicals.title")} · {servedTf}</h3>
      <div className="chart-note">{fillTemplate(t("commoditiesV8Dossier.technicals.caption"), { tf: servedTf })}</div>
      {bundle === undefined ? <div className="unavail-box">{t("commoditiesV8Dossier.technicals.loading")}</div> : null}
      {bundle === null ? <div className="unavail-box">{t("commoditiesV8Dossier.technicals.noBundle")}</div> : null}
      <table className="data-table v8d-matrix">
        <thead>
          <tr>
            <th>{t("commoditiesV8Dossier.technicals.metric")}</th>
            <th>{t("commoditiesV8Dossier.technicals.value")}</th>
            <th>{t("commoditiesV8Dossier.technicals.basisCol")}</th>
            <th>{t("commoditiesV8Dossier.technicals.evidence")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const v = rowValue(row, r, t("commoditiesV8Dossier.technicals.vs"));
            const metric = EVIDENCE_METRIC[r.id];
            const basis = r.bars === null
              ? EM_DASH
              : `${fillTemplate(t("commoditiesV8Dossier.technicals.basis"), { bars: r.bars, warmup: r.warmupBars })}${r.warming ? ` · ${fillTemplate(t("commoditiesV8Dossier.technicals.warmup"), { warmup: r.warmupBars })}` : ""}`;
            return (
              <tr key={r.id} data-metric={r.id}>
                <td>
                  {t(`commoditiesV8Dossier.technicals.${LABEL_KEY[r.id]}`)}
                  {r.id === "macd" ? <span className="mono v8d-sub"> · {t("commoditiesV8Dossier.technicals.macd")}</span> : null}
                </td>
                <td className={`num v8d-val ${v ? v.tone : "mute"}`} data-v8-value={v ? v.text : EM_DASH}>{v ? v.text : EM_DASH}</td>
                <td className="v8d-basis">
                  {basis}
                  {r.reason ? <span className="v8d-reason">{r.reason}</span> : null}
                </td>
                <td>
                  <button type="button" className="cu-btn btn-xs" data-ev9={metric} onClick={() => onInspect(metric)} disabled={!hasRecord(metric)}>
                    {t("commoditiesV8Dossier.technicals.inspect")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
