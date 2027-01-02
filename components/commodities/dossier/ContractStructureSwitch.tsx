"use client";

// components/commodities/dossier/ContractStructureSwitch.tsx — Commodities
// unified v8, sprint 3. The Spot · Front Month · Futures Curve switch.
// `Front Month` is the series the transport actually serves (a continuous
// front-month future) and is labelled exactly so. `Spot` and `Futures Curve`
// stay visible for every row but are gated on the row's own flags: selecting
// one selects into "Unavailable — <the row's reason>". A value that needs
// observations the repo does not hold is Unavailable with that reason; it is
// never derived from a proxy and presented as the thing itself. Should a flag
// ever read true while no series is rendered here, the box says so too — the
// front-month chart is never relabelled as spot or curve.
import { useLanguage } from "@/lib/language";
import type { CommodityUniverseRow } from "@/lib/commodities/universeCore";
import { contractUnavailableReason, fillTemplate, type ContractMode } from "@/lib/commodities/dossierModules";

export const CONTRACT_MODES: readonly ContractMode[] = ["spot", "front", "curve"];

const MODE_LABEL_KEY: Record<ContractMode, string> = { spot: "spot", front: "front", curve: "curve" };

export function ContractStructureSwitch({ mode, onChange }: { mode: ContractMode; onChange: (mode: ContractMode) => void }) {
  const { t } = useLanguage();
  return (
    <div className="seg-toggle" role="group" aria-label={t("commoditiesV8Dossier.contract.label")} data-v8-contract-switch>
      {CONTRACT_MODES.map((m) => (
        <button key={m} type="button" className={mode === m ? "active" : ""} aria-pressed={mode === m} data-cmode={m} onClick={() => onChange(m)}>
          {t(`commoditiesV8Dossier.contract.${MODE_LABEL_KEY[m]}`)}
        </button>
      ))}
    </div>
  );
}

/** The honest box for a contract view this row cannot serve (or does not render yet). */
export function ContractUnavailable({ row, mode }: { row: CommodityUniverseRow; mode: ContractMode }) {
  const { t } = useLanguage();
  const reason = contractUnavailableReason(row, mode);
  const label = t(`commoditiesV8Dossier.contract.${MODE_LABEL_KEY[mode]}`);
  if (reason === null) {
    return (
      <div className="unavail-box" data-v8-contract-declared={mode}>
        {fillTemplate(t("commoditiesV8Dossier.contract.notRendered"), { mode: label })}
      </div>
    );
  }
  return (
    <div className="unavail-box" data-v8-contract-unavailable={mode}>
      <strong>{t("commoditiesV8Dossier.contract.unavailable")}</strong> — {reason}
    </div>
  );
}

export function ContractFrontNote() {
  const { t } = useLanguage();
  return <div className="chart-note">{t("commoditiesV8Dossier.contract.frontNote")}</div>;
}
