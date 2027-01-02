'use client';

// components/commodities/CompareModal.tsx — Commodities unified v8 (sprint 2).
// The side-by-side comparison of the 2–3 instruments in the compare tray.
// A modal dialog (role="dialog", aria-modal="true") with a cycling focus
// trap and Esc to close; it is rendered ABOVE the snippet drawer (a drawer
// may be open behind it) and BELOW the command palette (commoditiesV8Screener.css).
//
// Honesty rules (C34/C35):
//   - every compared value is printed with its unit AND currency;
//   - when the instruments' units or currencies differ, the dialog states
//     explicitly that the raw values are not comparable, and the MCX rows
//     show their disclosed landed-parity lineage to the benchmark instead
//     of a numeric ratio — no cross-unit conversion is ever computed here;
//   - a withheld figure renders "—" with its unit, never a placeholder.
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useLanguage } from "@/lib/language";
import {
  EM_DASH,
  formatAxisPrice,
  formatPct,
  formatPrice,
  pctClass,
  priceDecimals,
  statusLabel,
  type CommodityUniverseRow,
} from "@/lib/commodities/universeCore";
import { comparability } from "@/lib/commodities/screenerV8";

type ValueClass = "up" | "down" | "mute" | "";

/** A compared value with its unit (and currency where the unit has one). */
function Val({ value, unit, currency = null, tone = "" }: { value: string; unit: string; currency?: string | null; tone?: ValueClass }) {
  return (
    <span className="cmp-val-unit">
      <span className={`cmp-val ${tone}`}>{value}</span>
      <span className="cmp-unit">
        {unit}
        {currency ? ` · ${currency}` : ""}
      </span>
    </span>
  );
}

export function CompareModal({ rows, onClose }: { rows: CommodityUniverseRow[]; onClose: () => void }) {
  const { t } = useLanguage();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cmp = comparability(rows);
  const anyParity = rows.some((r) => r.parity !== null);
  const k = (key: string) => t(`commoditiesV8Screener.compare.${key}`);

  // Focus enters with the dialog (the component mounts only while open).
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Esc closes the dialog wherever focus sits. The dialog's own handler marks
  // the key handled when focus is inside it, so this fallback stays quiet then.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (rows.length < 2) return null;

  const focusables = () =>
    Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])') ?? []);

  // Esc closes the modal alone (the drawer behind it stays open): the key is
  // marked handled so the screener's document-scoped shortcuts skip it. Tab
  // and Shift+Tab cycle inside the dialog — focus never reaches the page behind.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "Tab") {
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      const outside = !dialogRef.current?.contains(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onBackdropMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  const fmt = (v: number | null, f: (n: number) => string) => (v === null ? EM_DASH : f(v));
  const scopeLabel = (r: CommodityUniverseRow) => (r.scope === "global" ? t("commoditiesUnified.ribbon.scopeGlobal") : t("commoditiesUnified.ribbon.scopeMcx"));

  const attributes: { key: string; cell: (r: CommodityUniverseRow) => ReactNode }[] = [
    { key: "instrumentId", cell: (r) => <span className="mono">{r.instrument_id}</span> },
    { key: "marketGroup", cell: (r) => `${scopeLabel(r)} · ${r.group}` },
    { key: "price", cell: (r) => <Val value={formatPrice(r)} unit={r.unit} currency={r.currency} tone={r.price === null ? "mute" : ""} /> },
    { key: "change1d", cell: (r) => <Val value={formatPct(r.change_pct_1d)} unit="%" currency={r.currency} tone={pctClass(r.change_pct_1d)} /> },
    {
      key: "status",
      cell: (r) => (
        <span className="cmp-lineage">
          {statusLabel(r.status, r.source)}
          <small>{r.as_of_label ?? EM_DASH}</small>
        </span>
      ),
    },
    { key: "spread", cell: (r) => <span className="cmp-lineage">{r.spread_anchor.display}</span> },
    { key: "rangePosition", cell: (r) => <Val value={r.range_position_pct === null ? EM_DASH : `${r.range_position_pct}%`} unit="%" tone={r.range_position_pct === null ? "mute" : ""} /> },
    {
      key: "returns",
      cell: (r) => (
        <span className="cmp-val-unit">
          <span className="cmp-val">
            {["1M", "3M", "1Y"].map((h) => fmt(r.returns[h as "1M" | "3M" | "1Y"], (n) => formatPct(n))).join(" · ")}
          </span>
          <span className="cmp-unit">% · {r.currency}</span>
        </span>
      ),
    },
    {
      key: "technicals",
      cell: (r) => (
        <span className="cmp-val-unit">
          <Val value={fmt(r.technicals.sma20, (n) => formatAxisPrice(r, n))} unit={r.unit} currency={r.currency} tone={r.technicals.sma20 === null ? "mute" : ""} />
          <Val value={fmt(r.technicals.rsi14, (n) => n.toFixed(2))} unit={k("unitIndex")} tone={r.technicals.rsi14 === null ? "mute" : ""} />
          <Val value={fmt(r.technicals.macd_hist, (n) => `${n > 0 ? "+" : "\u2212"}${Math.abs(n).toFixed(2)}`)} unit={r.unit} currency={r.currency} tone={pctClass(r.technicals.macd_hist)} />
        </span>
      ),
    },
    {
      key: "volume",
      cell: (r) => (
        <span className="cmp-val-unit">
          <Val value={fmt(r.technicals.volume, (n) => n.toLocaleString("en-US"))} unit={k("unitContracts")} tone={r.technicals.volume === null ? "mute" : ""} />
          {r.technicals.avg_vol_20d !== null ? <span className="cmp-unit">20d avg {r.technicals.avg_vol_20d.toLocaleString("en-US")}</span> : null}
        </span>
      ),
    },
    {
      key: "parity",
      cell: (r) => {
        const p = r.parity;
        if (!p) return <span className="cmp-lineage mute">{k("noParity")}</span>;
        // The benchmark is the benchmark row's own USD price, printed the way
        // every other price is (grouped, at the quoting precision) — never raw.
        const digits = p.benchmark_usd === null ? 0 : priceDecimals(p.benchmark_usd);
        const benchmarkPrice = p.benchmark_usd === null ? "UNAVAILABLE" : `$${p.benchmark_usd.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
        const benchmark = k("benchmark").replace("{id}", p.benchmark_instrument_id).replace("{price}", benchmarkPrice);
        const implied = k("impliedRate").replace("{value}", p.usd_inr_implied === null ? EM_DASH : p.usd_inr_implied.toFixed(2));
        return (
          <span className="cmp-lineage">
            {p.formula}
            <small>{benchmark}</small>
            <small>{implied}</small>
          </span>
        );
      },
    },
  ];

  const unitsText = cmp.units.join(", ");

  return (
    <div className="cmp-backdrop" onMouseDown={onBackdropMouseDown}>
      <div className="cmp-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef} onKeyDown={onKeyDown} data-cu-compare-modal="true">
        <div className="cmp-m-head">
          <h2 id={titleId}>{k("title")}</h2>
          <button type="button" className="cmp-m-close" onClick={onClose} aria-label={k("close")} ref={closeRef} data-compare-close="true">
            ×
          </button>
        </div>
        <div className="cmp-m-body">
          {cmp.comparable ? (
            <p className="cmp-note ok" data-compare-note="comparable">
              {k("comparable").replace("{units}", unitsText)}
            </p>
          ) : (
            <p className="cmp-note" data-compare-note="not-comparable">
              {k("notComparable").replace("{units}", unitsText)}
            </p>
          )}
          {anyParity && !cmp.comparable ? <p className="cmp-note">{k("parityNote")}</p> : null}
          <table className="cmp-tbl" data-compare-table="true">
            <thead>
              <tr>
                {/* the corner cell names no attribute — the row headers below do */}
                <th scope="col">{k("attrLabel")}</th>
                {rows.map((r) => (
                  <th key={r.id} data-compare-col={r.id}>
                    {r.emoji} {r.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {attributes.map((a) => (
                <tr key={a.key} data-compare-row={a.key}>
                  <td>{k(`attr.${a.key}`)}</td>
                  {rows.map((r) => (
                    <td key={r.id}>{a.cell(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
