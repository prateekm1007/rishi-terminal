'use client';

// components/commodities/SnippetDrawer.tsx — Commodities unified v4.
// The right-side snippet drawer (role="dialog", aria-modal="false" — the
// table stays usable behind it). Every field reads the ONE canonical row;
// nothing is fetched or formatted here beyond the shared helpers. Opened by
// a Screener row/card or a ribbon chip while on the Screener; only
// "Open Full Dossier →" (or Enter) navigates to /commodities/<id>.
import { useId } from "react";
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

export function SnippetDrawer({ row, onClose }: { row: CommodityUniverseRow | null; onClose: () => void }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { pins, togglePin } = useCommodityUniverse();
  const titleId = useId();
  if (!row) return null;

  const openFull = () => {
    onClose();
    router.push(`/commodities/${row.id}`);
  };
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

  return (
    <>
      <div className="cu-drawer-backdrop open" onClick={onClose} aria-hidden="true" />
      <aside className="cu-drawer open" role="dialog" aria-modal="false" aria-labelledby={titleId} data-drawer-for={row.id}>
        <div className="dr-head">
          <div>
            <div className="mono mute" style={{ fontSize: 10.5 }}>{row.instrument_id}</div>
            <h2 className="dr-title" id={titleId}>{row.emoji} {row.name}</h2>
            <div className="dr-meta">
              <span className={`tag ${statusClass}`}>{statusLabel(row.status, row.source)}</span>
              <span className="tag">{row.group}</span>
              <span>{row.scope === "global" ? "Global" : "MCX India"}</span>
            </div>
          </div>
          <button type="button" className="dr-close" onClick={onClose} aria-label={t("commoditiesUnified.drawer.close")} autoFocus>
            ×
          </button>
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
          <div>
            <button type="button" className="cu-btn" onClick={onClose}>{t("commoditiesUnified.drawer.keepScreening")}</button>
            <button type="button" className="cu-btn btn-xs" onClick={() => togglePin(row.id)} aria-pressed={pinned} style={{ marginLeft: 6 }}>
              {pinned ? t("commoditiesUnified.drawer.pinned") : t("commoditiesUnified.drawer.pin")}
            </button>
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
