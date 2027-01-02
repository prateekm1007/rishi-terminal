'use client';

// components/commodities/SnippetDrawer.tsx — Commodities unified v4.
// The right-side snippet drawer (role="dialog", aria-modal="false" — the
// table stays usable behind it). Every field reads the ONE canonical row;
// nothing is fetched or formatted here beyond the shared helpers. Opened by
// a Screener row/card or a ribbon chip while on the Screener; only
// "Open Full Dossier →" (or Enter) navigates to /commodities/<id>.
// Commodities unified v8 (sprint 2): the header gains a ‹ / › stepper that
// follows the host's visible-row order (disabled at either end, never
// wrapping), the footer gains Copy ID (an honest "copy failed — select the
// text" state on any clipboard failure — never a false success) and
// Add to Compare / Remove for the compare tray.
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/language";
import {
  EM_DASH,
  HORIZONS,
  formatAxisPrice,
  formatPct,
  formatPrice,
  formatRatio,
  pctClass,
  statusLabel,
  type CommodityUniverseRow,
} from "@/lib/commodities/universeCore";
import { useCommodityUniverse } from "./UniverseProvider";

export interface SnippetDrawerProps {
  row: CommodityUniverseRow | null;
  onClose: () => void;
  /** v8: the row's zero-based index among the host's visible rows (−1 when
   *  it is filtered out of them) and the count of those rows. */
  position: { index: number; total: number };
  /** v8: moves the drawer to the previous / next visible row; null when the
   *  host offers no row order (then no stepper is rendered). */
  onStep: ((delta: 1 | -1) => void) | null;
  /** v8: whether this row sits in the compare tray. */
  inCompare: boolean;
  /** v8: the tray is at its cap and this row is not in it. */
  compareFull: boolean;
  /** v8: adds / removes this row from the tray; null when the host has no tray. */
  onToggleCompare: (() => void) | null;
}

type CopyState = "idle" | "copied" | "failed";

export function SnippetDrawer({ row, onClose, position, onStep, inCompare, compareFull, onToggleCompare }: SnippetDrawerProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const { pins, togglePin } = useCommodityUniverse();
  const titleId = useId();
  // Reset per row: the host keys the drawer by row id.
  const [copyState, setCopyState] = useState<CopyState>("idle");
  if (!row) return null;

  const openFull = () => {
    onClose();
    router.push(`/commodities/${row.id}`);
  };
  // Copies the canonical instrument_id. Any failure — no Clipboard API, a
  // rejected write, a permissions denial — is reported as a failure; the id
  // text itself is selectable in one click (user-select: all).
  const copyId = async () => {
    try {
      const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (!clipboard || typeof clipboard.writeText !== "function") throw new Error("clipboard unavailable");
      await clipboard.writeText(row.instrument_id);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };
  const v8 = (key: string) => t(`commoditiesV8Screener.drawer.${key}`);
  const pinned = pins.includes(row.id);
  const quoted = row.status !== "UNAVAILABLE";
  const statusClass = row.status === "UNAVAILABLE" ? "tag-unavail" : row.status === "DERIVED" ? "tag-derived" : "tag-quoted";
  const horizons = HORIZONS.map((h) => ({ h, v: row.returns[h] }));
  const hasReturns = horizons.some((x) => x.v !== null);
  const rangeLabel = row.range_52w_low !== null && row.range_52w_high !== null
    ? `${formatAxisPrice(row, row.range_52w_low)} – ${formatAxisPrice(row, row.range_52w_high)}`
    : EM_DASH;
  const tech = row.technicals;
  const hasTech = tech.sma20 !== null || tech.rsi14 !== null || tech.macd_hist !== null;
  const inRows = position.index >= 0;
  const atStart = !inRows || position.index === 0;
  const atEnd = !inRows || position.index >= position.total - 1;

  return (
    <>
      <div className="cu-drawer-backdrop open" onClick={onClose} aria-hidden="true" />
      <aside className="cu-drawer open" role="dialog" aria-modal="false" aria-labelledby={titleId} data-drawer-for={row.id}>
        <div className="dr-head">
          <div>
            <div className="mono mute dr-id" style={{ fontSize: 10.5 }}>{row.instrument_id}</div>
            <h2 className="dr-title" id={titleId}>{row.emoji} {row.name}</h2>
            <div className="dr-meta">
              <span className={`tag ${statusClass}`}>{statusLabel(row.status, row.source)}</span>
              <span className="tag">{row.group}</span>
              <span>{row.scope === "global" ? "Global" : "MCX India"}</span>
            </div>
          </div>
          <div className="dr-actions">
            {onStep ? (
              <>
                <span className="dr-pos" data-drawer-position="true">
                  {inRows
                    ? v8("position").replace("{index}", String(position.index + 1)).replace("{total}", String(position.total))
                    : v8("notInRows")}
                </span>
                <button type="button" className="dr-tool" onClick={() => onStep(-1)} disabled={atStart} aria-label={v8("previous")} title={v8("previous")} data-drawer-step="prev">
                  ‹
                </button>
                <button type="button" className="dr-tool" onClick={() => onStep(1)} disabled={atEnd} aria-label={v8("next")} title={v8("next")} data-drawer-step="next">
                  ›
                </button>
              </>
            ) : null}
            <button type="button" className="dr-close" onClick={onClose} aria-label={t("commoditiesUnified.drawer.close")} autoFocus>
              ×
            </button>
          </div>
        </div>
        <div className="dr-body">
          <div className="dr-price-row">
            <div>
              <div className="dr-price">{formatPrice(row)}</div>
              <div className="mono mute" style={{ fontSize: 11, marginTop: 2 }}>{row.unit} · {row.venue}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className={`dr-chg ${pctClass(row.change_pct_1d)}`}>{formatPct(row.change_pct_1d)}</div>
              <div className="mono mute" style={{ fontSize: 10.5, marginTop: 2 }}>{row.as_of_label ?? EM_DASH}</div>
            </div>
          </div>
          <div className="dr-kv">
            <div className="dr-box">
              <div className="dr-box-k">{t("commoditiesUnified.drawer.spread")}</div>
              <div className="dr-box-v" style={{ fontSize: 11.5 }}>{row.spread_anchor.display}</div>
            </div>
            <div className="dr-box">
              <div className="dr-box-k">{t("commoditiesUnified.drawer.depth")}</div>
              <div className="dr-box-v" style={{ fontSize: 11.5 }}>
                {row.has_full_pro_charts ? t("commoditiesUnified.drawer.dossierFull") : t("commoditiesUnified.drawer.dossierCanonical")}
              </div>
            </div>
          </div>
          {quoted ? null : (
            <div>
              <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.unavailableReason")}</div>
              <div className="dr-unavail">{row.unavailable_reason ?? EM_DASH}</div>
            </div>
          )}
          {row.parity ? (
            <div>
              <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.parity")}</div>
              <div className="dr-box">
                <div className="dr-box-v mono" style={{ fontSize: 12 }}>{row.parity.formula}</div>
                <div className="dr-box-k" style={{ marginTop: 4 }}>
                  {row.parity.benchmark_usd !== null ? `${row.parity.benchmark_id} ${formatRatio(row.parity.benchmark_usd, "USD")}` : `${row.parity.benchmark_id} — UNAVAILABLE`}
                  {" · "}
                  {row.parity.usd_inr_implied !== null ? `USD/INR ≈ ${row.parity.usd_inr_implied.toFixed(2)} (implied)` : "USD/INR —"}
                </div>
                <div className="dr-note" style={{ marginTop: 4, fontSize: 11.5 }}>{t("commoditiesUnified.drawer.parityNote")}</div>
              </div>
            </div>
          ) : null}
          {row.range_position_pct !== null ? (
            <div>
              <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.range")}</div>
              <div className="dr-box">
                <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 6 }}>
                  <span>{rangeLabel}</span>
                  <strong>{row.range_position_pct}%</strong>
                </div>
                <div className="dr-bar" role="presentation">
                  <span className={row.range_position_pct < 25 ? "warn" : ""} style={{ width: `${Math.min(100, Math.max(2, row.range_position_pct))}%` }} />
                </div>
              </div>
            </div>
          ) : null}
          {hasTech ? (
            <div>
              <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.technicals")}</div>
              <div className="dr-kv">
                <div className="dr-box"><div className="dr-box-k">SMA20</div><div className="dr-box-v mono">{tech.sma20 !== null ? formatAxisPrice(row, tech.sma20) : EM_DASH}</div></div>
                <div className="dr-box"><div className="dr-box-k">RSI14</div><div className="dr-box-v mono">{tech.rsi14 !== null ? tech.rsi14.toFixed(2) : EM_DASH}</div></div>
                <div className="dr-box"><div className="dr-box-k">MACD Hist</div><div className={`dr-box-v mono ${pctClass(tech.macd_hist)}`}>{tech.macd_hist !== null ? (tech.macd_hist > 0 ? "+" : "\u2212") + Math.abs(tech.macd_hist).toFixed(2) : EM_DASH}</div></div>
                <div className="dr-box"><div className="dr-box-k">{t("commoditiesUnified.drawer.volume")}</div><div className="dr-box-v mono" style={{ fontSize: 11 }}>{tech.volume !== null ? tech.volume.toLocaleString("en-US") : EM_DASH}</div></div>
              </div>
            </div>
          ) : null}
          {hasReturns ? (
            <div>
              <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.horizons")}</div>
              <div className="dr-hz">
                {horizons.map(({ h, v }) => (
                  <div key={h}>
                    <div className="mute" style={{ fontSize: 9.5 }}>{h}</div>
                    <div className={pctClass(v)} style={{ fontWeight: 600 }}>{formatPct(v)}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <div className="dr-sec-lbl">{t("commoditiesUnified.drawer.context")}</div>
            <p className="dr-note">
              {row.status === "DERIVED"
                ? t("commoditiesUnified.drawer.parityNote")
                : quoted
                  ? t("commoditiesUnified.drawer.contextQuoted")
                  : row.unavailable_reason ?? EM_DASH}
            </p>
          </div>
        </div>
        <div className="dr-foot">
          <div className="dr-foot-left">
            <div className="dr-foot-btns">
              <button type="button" className="cu-btn" onClick={onClose}>{t("commoditiesUnified.drawer.keepScreening")}</button>
              <button type="button" className="cu-btn btn-xs" onClick={() => togglePin(row.id)} aria-pressed={pinned}>
                {pinned ? t("commoditiesUnified.drawer.pinned") : t("commoditiesUnified.drawer.pin")}
              </button>
              {onToggleCompare ? (
                <button
                  type="button"
                  className={`cu-btn btn-xs ${inCompare ? "is-on" : ""}`}
                  onClick={onToggleCompare}
                  aria-pressed={inCompare}
                  disabled={!inCompare && compareFull}
                  data-drawer-compare="true"
                  data-compare-state={inCompare ? "in" : compareFull ? "full" : "out"}
                >
                  {inCompare ? v8("removeCompare") : compareFull ? v8("compareFull") : v8("addToCompare")}
                </button>
              ) : null}
              <button type="button" className="cu-btn btn-xs" onClick={copyId} data-drawer-copy="true">
                {v8("copyId")}
              </button>
            </div>
            <div className={`dr-copy-state ${copyState}`} aria-live="polite" data-copy-state={copyState}>
              {copyState === "copied" ? v8("copied").replace("{id}", row.instrument_id) : copyState === "failed" ? v8("copyFailed") : ""}
            </div>
            <div className="dr-hint">{t("commoditiesUnified.drawer.hint")}</div>
          </div>
          <button type="button" className="cu-btn btn-primary" onClick={openFull} data-open-full={row.id}>
            {t("commoditiesUnified.drawer.openFull")}
          </button>
        </div>
      </aside>
    </>
  );
}
