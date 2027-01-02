"use client";

// components/commodities/dossier/charts.tsx — Commodities unified v4.
// The chart shell's SVG primitives, drawn ONLY from served bars and rows:
//   PriceChart   — closes line + SMA(20) layer + volume/20d-avg layer, with
//                  a padded right price axis (labels never clip) and a
//                  Y-domain clamped at zero (no impossible negative prices).
//   MiniCard     — one 2×2 grid panel (a horizon's closes + SMA20 dashed).
//   TufteBullets — Low → Open → Close → High bullets for the latest bars.
//   Comparative  — labelled cross-commodity bars (moves, spreads, ratios).
//   HorizonBars  — the 8-horizon return bars with a zero axis.
// Nothing here invents a point: an empty series renders the caller's
// explicit UNAVAILABLE box instead.
import { EM_DASH, formatAxisPrice, formatPct, type CommodityUniverseRow } from "@/lib/commodities/universeCore";

export interface ChartSeries {
  timestamps: number[];
  close: number[];
  volume: number[];
  sma20: (number | null)[];
  warmUp: number;
}

const W = 760;
const H = 220;
const PAD_L = 44;
/** Axis hygiene: 86 units reserved on the right so labels never clip (the
 *  live ECS chart clipped 31px). */
const PAD_R = 86;
const TOP = 30;
const BOT = 176;
const VOL_TOP = 186;
const VOL_BOT = 214;

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function domain(values: readonly number[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!finite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min === max) {
    min -= Math.abs(min) * 0.01 || 1;
    max += Math.abs(max) * 0.01 || 1;
  }
  return { min, max };
}

/** Y domain with headroom, clamped at zero: a price chart never shows −1000. */
export function priceDomain(values: readonly number[]): { min: number; max: number } {
  const d = domain(values) ?? { min: 0, max: 1 };
  const lo = Math.max(0, d.min - (d.max - d.min) * 0.06);
  const hi = d.max + (d.max - d.min) * 0.06;
  return { min: lo, max: hi };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayLabel(ms: number): string {
  const ist = new Date(ms + 5.5 * 3_600_000);
  return `${ist.getUTCDate()} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`;
}

export function PriceChart({
  row,
  series,
  layers,
  avgVolume,
  ariaLabel,
}: {
  row: Pick<CommodityUniverseRow, "currency">;
  series: ChartSeries | null;
  layers: { sma: boolean; volume: boolean };
  avgVolume: number | null;
  ariaLabel: string;
}) {
  if (!series || series.close.length - series.warmUp < 2) {
    return <div className="unavail-box">Chart unavailable — no bars were served for this horizon.</div>;
  }
  const start = Math.max(0, series.warmUp);
  const n = series.close.length;
  const xs: number[] = [];
  const closes: number[] = [];
  for (let i = start; i < n; i++) {
    xs.push(PAD_L + ((i - start) / Math.max(1, n - 1 - start)) * (W - PAD_L - PAD_R));
    closes.push(series.close[i]);
  }
  const smaVals = series.sma20.slice(start);
  const dom = priceDomain([...closes, ...(layers.sma ? smaVals.filter(finite) : [])]);
  const y = (v: number) => TOP + (1 - (v - dom.min) / (dom.max - dom.min || 1)) * (BOT - TOP);
  const line = (vals: readonly (number | null)[]) =>
    vals
      .map((v, i) => (finite(v) ? `${i === 0 ? "M" : "L"}${xs[i].toFixed(1)},${y(v).toFixed(1)}` : ""))
      .join("");
  const area = `${line(closes)}L${xs[xs.length - 1].toFixed(1)},${BOT}L${xs[0].toFixed(1)},${BOT}Z`;
  const vols = series.volume.slice(start);
  const volDom = domain(vols) ?? { min: 0, max: 1 };
  const vy = (v: number) => VOL_BOT - (v / (volDom.max || 1)) * (VOL_BOT - VOL_TOP);
  const barW = Math.max(1, (W - PAD_L - PAD_R) / xs.length - 1);
  const ticks = [dom.max, (dom.max + dom.min) / 2, dom.min];
  const firstTs = series.timestamps[start];
  const lastTs = series.timestamps[n - 1];
  const midTs = series.timestamps[Math.floor((start + n - 1) / 2)];
  const last = closes[closes.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H + 10}`} role="img" aria-label={ariaLabel} style={{ width: "100%", height: "auto", display: "block" }}>
      {ticks.map((tk, i) => (
        <g key={i}>
          <line className="axis" x1={PAD_L} x2={W - PAD_R} y1={y(tk)} y2={y(tk)} />
          <text x={W - PAD_R + 8} y={y(tk) + 3}>{formatAxisPrice(row, tk)}</text>
        </g>
      ))}
      {layers.volume ? (
        <g>
          {vols.map((v, i) => (finite(v) ? <rect key={i} className="vol-bar" x={xs[i] - barW / 2} y={vy(v)} width={barW} height={VOL_BOT - vy(v)} /> : null))}
          {avgVolume !== null ? (
            <>
              <line className="vol-avg" x1={PAD_L} x2={W - PAD_R} y1={vy(avgVolume)} y2={vy(avgVolume)} />
              <text x={W - PAD_R + 8} y={vy(avgVolume) + 3}>20d avg</text>
            </>
          ) : null}
        </g>
      ) : null}
      <path className="price-area" d={area} />
      <path className="price-line" d={line(closes)} />
      {layers.sma ? <path className="sma" d={line(smaVals)} /> : null}
      {layers.sma && finite(smaVals[smaVals.length - 1]) ? (
        <text x={W - PAD_R + 8} y={y(smaVals[smaVals.length - 1]!) - 8} className="lbl-ink">SMA20 {formatAxisPrice(row, smaVals[smaVals.length - 1]!)}</text>
      ) : null}
      <circle className="dot" cx={xs[xs.length - 1]} cy={y(last)} r={4} />
      <circle className="dot-hollow" cx={xs[0]} cy={y(closes[0])} r={4} />
      <text x={PAD_L} y={H + 6}>{dayLabel(firstTs)}</text>
      <text x={(PAD_L + W - PAD_R) / 2 - 30} y={H + 6}>{dayLabel(midTs)}</text>
      <text x={W - PAD_R - 70} y={H + 6}>{dayLabel(lastTs)}</text>
      <text x={PAD_L} y={14}>{formatAxisPrice(row, closes[0])} → {formatAxisPrice(row, last)}</text>
    </svg>
  );
}

export function MiniCard({ row, tf, series, ret, label }: { row: Pick<CommodityUniverseRow, "currency">; tf: string; series: ChartSeries | null; ret: number | null; label: string }) {
  const closes = series ? series.close.slice(Math.max(0, series.warmUp)) : [];
  const smaLast = series ? [...series.sma20].reverse().find(finite) ?? null : null;
  const hasBars = closes.length >= 2;
  const dom = hasBars ? priceDomain([...closes, ...(smaLast !== null ? [smaLast] : [])]) : null;
  const x = (i: number) => 8 + (i / Math.max(1, closes.length - 1)) * 244;
  const y = (v: number) => (dom ? 66 - ((v - dom.min) / (dom.max - dom.min || 1)) * 52 : 66);
  const path = closes.map((c, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(c).toFixed(1)}`).join("");
  return (
    <div className="mini-tf-card" data-mini-tf={tf}>
      <div className="mini-head">
        <span>{tf}{label ? ` · ${label}` : ""}</span>
        <span className={ret !== null && ret < 0 ? "down" : "up"}>{formatPct(ret)}</span>
      </div>
      {hasBars && dom ? (
        <svg viewBox="0 0 260 80" role="img" aria-label={`${tf} closes`}>
          {smaLast !== null ? <line className="sma" x1={8} x2={252} y1={y(smaLast)} y2={y(smaLast)} /> : null}
          <path className="price-line" d={path} />
          <circle className="dot-hollow" cx={x(0)} cy={y(closes[0])} r={3} />
          <circle className="dot" cx={x(closes.length - 1)} cy={y(closes[closes.length - 1])} r={3.5} />
          <text x={8} y={77}>{formatAxisPrice(row, closes[0])}</text>
          <text x={200} y={77}>{formatAxisPrice(row, closes[closes.length - 1])}</text>
        </svg>
      ) : (
        <div className="unavail-box" style={{ padding: 8, fontSize: 11 }}>No bars served</div>
      )}
      <div className="mini-foot">{smaLast !== null ? `SMA20 ${formatAxisPrice(row, smaLast)}` : `SMA20 ${EM_DASH}`}</div>
    </div>
  );
}

export interface OhlcBar {
  label: string;
  dateLabel: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
}

/** Tufte range bullets: one row per bar, proportional to ITS own low–high. */
export function TufteBullets({ row, bars }: { row: Pick<CommodityUniverseRow, "currency" | "unit">; bars: OhlcBar[] }) {
  const usable = bars.filter((b) => finite(b.open) && finite(b.high) && finite(b.low) && finite(b.close) && (b.high as number) > (b.low as number));
  if (usable.length === 0) return <div className="unavail-box">OHLC range bullets unavailable — no verified bar bounds were served.</div>;
  const X0 = 140;
  const X1 = 660;
  return (
    <svg viewBox={`0 0 720 ${usable.length * 56 + 10}`} role="img" aria-label="OHLC range bullets" style={{ width: "100%", height: "auto", display: "block" }}>
      {usable.map((b, i) => {
        const lo = b.low as number;
        const hi = b.high as number;
        const y0 = 36 + i * 56;
        const x = (v: number) => X0 + ((v - lo) / (hi - lo || 1)) * (X1 - X0);
        const o = b.open as number;
        const c = b.close as number;
        const left = Math.min(x(o), x(c));
        const width = Math.max(4, Math.abs(x(c) - x(o)));
        const down = c < o;
        return (
          <g key={b.label}>
            <text x={0} y={y0 - 14} className="lbl-ink">{b.label}</text>
            <text x={0} y={y0 + 2}>{b.dateLabel}</text>
            <line className="bullet" x1={x(lo)} x2={x(hi)} y1={y0} y2={y0} />
            <rect className={`bullet-body ${down ? "down" : ""}`} x={left} y={y0 - 7} width={width} height={14} />
            <text x={x(lo) - 4} y={y0 + 20} textAnchor="end">L {formatAxisPrice(row, lo)}</text>
            <text x={x(hi) + 4} y={y0 + 20}>H {formatAxisPrice(row, hi)}</text>
            <text x={x(c)} y={y0 - 14} textAnchor="middle" className="lbl-ink">C {formatAxisPrice(row, c)}</text>
          </g>
        );
      })}
      <text x={0} y={usable.length * 56 + 6}>Unit: {row.unit} · body spans open → close</text>
    </svg>
  );
}

export interface ComparativeRow {
  label: string;
  value: number;
  display: string;
  tone?: "accent" | "warn";
}

/** Labelled comparative bars with a zero axis and unit label. */
export function ComparativeChart({ rows, title, unit }: { rows: ComparativeRow[]; title: string; unit: string }) {
  const maxAbs = Math.max(0, ...rows.map((r) => Math.abs(r.value)));
  if (rows.length === 0 || maxAbs === 0) return <div className="unavail-box">{title} — unavailable at this snapshot.</div>;
  const zeroX = 160;
  const scale = 440 / maxAbs;
  return (
    <svg viewBox={`0 0 720 ${rows.length * 34 + 50}`} role="img" aria-label={title} style={{ width: "100%", height: "auto", display: "block" }}>
      <text x={0} y={14} className="lbl-ink" style={{ fontSize: 12 }}>{title}</text>
      <text x={0} y={30}>{unit}</text>
      <line className="axis" x1={zeroX} x2={zeroX} y1={38} y2={38 + rows.length * 34} />
      {rows.map((r, i) => {
        const y0 = 54 + i * 34;
        const w = Math.abs(r.value) * scale;
        return (
          <g key={r.label}>
            <text x={0} y={y0 + 4}>{r.label}</text>
            <rect className={r.value < 0 ? "bar-down" : r.tone === "warn" ? "bar-warn" : "bar-up"} x={r.value < 0 ? zeroX - w : zeroX} y={y0 - 9} width={Math.max(2, w)} height={14} />
            <text x={r.value < 0 ? zeroX - w - 4 : zeroX + w + 4} y={y0 + 4} textAnchor={r.value < 0 ? "end" : "start"} className="lbl-ink">{r.display}</text>
          </g>
        );
      })}
      <text x={zeroX} y={38 + rows.length * 34 + 14} textAnchor="middle">0</text>
      <text x={zeroX + 440} y={38 + rows.length * 34 + 14} textAnchor="end">+{maxAbs.toFixed(2)}</text>
      <text x={zeroX - 440} y={38 + rows.length * 34 + 14}>−{maxAbs.toFixed(2)}</text>
    </svg>
  );
}

/** 8-horizon return bars; a MAX bar is capped for scale and starred. */
export function HorizonBars({ row }: { row: CommodityUniverseRow }) {
  const items = (["1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"] as const)
    .map((h) => ({ h, v: row.returns[h] }))
    .filter((x) => x.v !== null) as { h: string; v: number }[];
  if (items.length === 0) return <div className="unavail-box">Horizon returns unavailable — no bars were served.</div>;
  const CAP = 120;
  const capped = items.map((x) => ({ ...x, shown: Math.max(-CAP, Math.min(CAP, x.v)), star: Math.abs(x.v) > CAP }));
  const zeroX = 150;
  const px = 2.4;
  return (
    <svg viewBox={`0 0 720 ${capped.length * 27 + 46}`} role="img" aria-label="Cross-horizon returns" style={{ width: "100%", height: "auto", display: "block" }}>
      <text x={0} y={14} className="lbl-ink" style={{ fontSize: 12 }}>Cross-Horizon Cycle View</text>
      <text x={0} y={30}>{row.name} · return over each horizon · bars capped at ±{CAP}%</text>
      <line className="axis" x1={zeroX} x2={zeroX} y1={36} y2={36 + capped.length * 27} />
      {capped.map((x, i) => {
        const y0 = 50 + i * 27;
        const w = Math.abs(x.shown) * px;
        return (
          <g key={x.h}>
            <text x={0} y={y0 + 4}>{x.h}</text>
            <rect className={x.v < 0 ? "bar-down" : "bar-up"} x={x.v < 0 ? zeroX - w : zeroX} y={y0 - 8} width={Math.max(2, w)} height={14} />
            <text x={x.v < 0 ? zeroX - w - 4 : zeroX + w + 4} y={y0 + 4} textAnchor={x.v < 0 ? "end" : "start"} className="lbl-ink">{formatPct(x.v)}{x.star ? "*" : ""}</text>
          </g>
        );
      })}
      {capped.some((x) => x.star) ? <text x={0} y={36 + capped.length * 27 + 12}>* capped for scale</text> : null}
    </svg>
  );
}
