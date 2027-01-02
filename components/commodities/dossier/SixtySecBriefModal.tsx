"use client";

// components/commodities/dossier/SixtySecBriefModal.tsx — Commodities unified
// v8, sprint 3. The 60-Sec Brief: deterministic text assembled from the
// canonical row and the current bundle (lib/commodities/dossierModules —
// price, 1D %, stamp + status, 52-week position, 1M / 1Y returns, one
// technicals line and one line listing what is unavailable). Nothing here is
// estimated.
//
// Dialog contract: role="dialog", aria-modal, focus enters with the dialog,
// Tab never leaves it (the close button is its one tab stop), Esc closes and
// the owner restores focus to the opener. The dialog OWNS Escape while open
// (stopPropagation) so an evidence drawer open behind it is not closed by
// the same key press.
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { useLanguage } from "@/lib/language";
import { EM_DASH, formatAxisPrice, type CommodityUniverseRow } from "@/lib/commodities/universeCore";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import { buildSixtySecBrief, fillTemplate } from "@/lib/commodities/dossierModules";

const BRIEF = "commoditiesV8Dossier.brief";
const TECH = "commoditiesV8Dossier.technicals";

function Line({ k, v, hook }: { k: string; v: string; hook?: string }) {
  return (
    <div className="v8d-brief-line" data-v8-brief-line={hook}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

export function SixtySecBriefModal({ row, bundle, onClose }: { row: CommodityUniverseRow; bundle: CommodityDetailBundle | null | undefined; onClose: () => void }) {
  const { t } = useLanguage();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const brief = buildSixtySecBrief(row, bundle);

  // Focus enters with the dialog in the same commit it mounts.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "Tab") {
      // The close button is the dialog's single tab stop — focus never reaches the page behind.
      e.preventDefault();
      closeRef.current?.focus();
    }
  };

  const sma = brief.technicals.sma20 === null ? EM_DASH : formatAxisPrice(row, brief.technicals.sma20);
  const rsi = brief.technicals.rsi14 === null ? EM_DASH : brief.technicals.rsi14.toFixed(2);
  const hist = brief.technicals.macdHistogram === null ? EM_DASH : `${brief.technicals.macdHistogram > 0 ? "+" : brief.technicals.macdHistogram < 0 ? "\u2212" : ""}${Math.abs(brief.technicals.macdHistogram).toFixed(2)}`;
  const tfNote = brief.technicals.timeframe === null ? "" : ` (${brief.technicals.timeframe})`;
  const unavailable = brief.unavailable.length === 0 ? EM_DASH : brief.unavailable.map((id) => t(`${BRIEF}.item.${id}`)).join(" · ");

  return (
    <div className="v8d-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="v8d-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} data-v8-brief="true" onKeyDown={onKeyDown}>
        <div className="v8d-modal-head">
          <h2 id={titleId} className="v8d-modal-title">{fillTemplate(t(`${BRIEF}.title`), { name: row.name })}</h2>
          <button ref={closeRef} type="button" className="dr-close" onClick={onClose} aria-label={t(`${BRIEF}.close`)} data-v8-brief-close>×</button>
        </div>
        <dl className="v8d-brief-lines">
          <Line hook="price" k={t(`${BRIEF}.price`)} v={`${brief.price} · ${brief.change1d}`} />
          <Line hook="stamp" k={t(`${BRIEF}.stamp`)} v={`${brief.stamp ?? EM_DASH} · ${t(`${BRIEF}.status`)}: ${brief.status}`} />
          <Line hook="range" k={t(`${BRIEF}.range`)} v={brief.rangePosition === null ? EM_DASH : `${brief.rangePosition} (${brief.rangeBand ?? EM_DASH})`} />
          <Line hook="returns" k={t(`${BRIEF}.returns`)} v={`1M ${brief.return1m ?? EM_DASH} · 1Y ${brief.return1y ?? EM_DASH}`} />
          <Line hook="technicals" k={`${t(`${BRIEF}.technicals`)}${tfNote}`} v={`${t(`${TECH}.sma20`)} ${sma} · ${t(`${TECH}.rsi14`)} ${rsi} · ${t(`${TECH}.macdHist`)} ${hist}`} />
          <Line hook="unavailable" k={t(`${BRIEF}.unavailable`)} v={unavailable} />
        </dl>
        {brief.reason ? <p className="v8d-brief-reason" data-v8-brief-reason>{brief.reason}</p> : null}
        <p className="chart-note">{t(`${BRIEF}.note`)}</p>
      </div>
    </div>
  );
}
