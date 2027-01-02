"use client";

// components/commodities/dossier/AssetDriverStoryboard.tsx — Commodities
// unified v8, sprint 3. A four-step, previous / next narrative for the row's
// asset group (precious: monetary debasement → real yields → central-bank
// buying → India landed price; energy: chokepoints → OPEC+ supply → SPR
// buffer → India CAD/CPI; base metals: electrification demand → ore grades →
// smelting energy → inventory; agriculture: acreage cycle → weather →
// storage/carry → global calorie demand). Every step pairs its narrative
// sentence — an i18n string, never data — with the live numbers that exist
// for THIS instrument (returns, technicals, spread anchor, range position) or
// an explicit —. The figures are the instrument's own served values; they do
// not measure the driver the step names, and the card says so.
import { useState } from "react";
import { useLanguage } from "@/lib/language";
import { EM_DASH, type CommodityGroup, type CommodityUniverseRow } from "@/lib/commodities/universeCore";
import { fillTemplate, storyboardSteps } from "@/lib/commodities/dossierModules";

const GROUP_KEY: Record<CommodityGroup, string> = { "Precious Metals": "precious", Energy: "energy", "Base Metals": "baseMetals", Agriculture: "agriculture" };

export function AssetDriverStoryboard({ row }: { row: CommodityUniverseRow }) {
  const { t } = useLanguage();
  const steps = storyboardSteps(row);
  const [index, setIndex] = useState(0);
  const step = steps[index] ?? steps[0]!;
  const last = index >= steps.length - 1;
  return (
    <div className="chart-shell" data-v8-storyboard="true" data-v8-step={step.n}>
      <div className="cs-kicker">{t("commoditiesV8Dossier.storyboard.kicker")}</div>
      <h3>{fillTemplate(t("commoditiesV8Dossier.storyboard.title"), { group: row.group })}</h3>
      <div className="v8d-story">
        <div className="v8d-story-nav">
          <span className="mono v8d-step" data-v8-step-label>{fillTemplate(t("commoditiesV8Dossier.storyboard.step"), { n: step.n, total: steps.length })}</span>
          <span className="seg-toggle" role="group" aria-label={t("commoditiesV8Dossier.storyboard.kicker")}>
            <button type="button" className="cu-btn btn-xs" data-v8-step-prev onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
              {t("commoditiesV8Dossier.storyboard.prev")}
            </button>
            <button type="button" className="cu-btn btn-xs" data-v8-step-next onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))} disabled={last}>
              {t("commoditiesV8Dossier.storyboard.next")}
            </button>
          </span>
        </div>
        <p className="v8d-story-line" data-v8-narrative={step.narrativeKey}>
          {t(`commoditiesV8Dossier.storyboard.narrative.${GROUP_KEY[row.group]}.${step.narrativeKey}`)}
        </p>
        <div className="v8d-story-metrics">
          <div className="cs-kicker">{t("commoditiesV8Dossier.storyboard.live")}</div>
          <ul className="v8d-metric-list">
            {step.metrics.map((m) => (
              <li key={m.slot} data-v8-metric={m.slot} data-v8-metric-value={m.value ?? EM_DASH}>
                <span className="v8d-lab-k">{t(`commoditiesV8Dossier.storyboard.metric.${m.slot}`)}</span>
                <span className={`mono v8d-metric-v ${m.value === null ? "mute" : ""}`}>{m.value ?? EM_DASH}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="chart-note">{t("commoditiesV8Dossier.storyboard.note")}</div>
    </div>
  );
}
