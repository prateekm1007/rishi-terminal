"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { peakTrough } from "@/lib/stocksUnified/insights";

/** Peak/Trough highlight (spec §4, tab 3): a text mark, so it is read aloud and never colour-only. */
function FinMark({ kind }: { kind: "peak" | "trough" }) {
  return kind === "peak" ? (
    <span className="su-fin-mark su-fin-peak" title="Highest reported net profit of these quarters">▲ Peak</span>
  ) : (
    <span className="su-fin-mark su-fin-trough" title="Lowest reported net profit of these quarters">▼ Trough</span>
  );
}

type QuarterRow = {
  period: string;
  revenue: number;
  netProfit: number;
  opm: number;
};

interface Props {
  symbol: string;
  refreshMs?: number;
}

const COLORS = {
  revenue: "var(--accent)",
  revenueGlow: "rgba(212,175,55,0.25)",
  profit: "var(--accent)",
  profitGlow: "rgba(34,197,94,0.25)",
  opmLine: "var(--warn-fg)",
  cardBg: "var(--bg-surface)",
  border: "var(--border-subtle)",
  textPrimary: "var(--text-primary)",
  textMuted: "var(--text-secondary)",
  textAccent: "var(--accent)",
};

function parsePeriodTs(p: string): number {
  const s = (p ?? "").trim();
  const m = s.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return 0;
  const map: Record<string, number> = {
    jan:0,feb:1,mar:2,apr:3,may:4,jun:5,
    jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,
  };
  const mon = map[m[1].toLowerCase()];
  const yr = Number(m[2]);
  if (mon == null || !Number.isFinite(yr)) return 0;
  return new Date(yr, mon, 1).getTime();
}

function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 100000) return (n / 100000).toFixed(1) + "L";
  if (abs >= 1000)  return (n / 1000).toFixed(1) + "K";
  return String(Math.round(n));
}

function fmtPeriod(p: string): string {
  const s = (p ?? "").trim();
  const m = s.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return s;
  return `${m[1]} '${m[2].slice(2)}`;
}

export function QuarterlyChart({ symbol, refreshMs = 3_600_000 }: Props) {
  const [rows, setRows] = useState<QuarterRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "unavailable" | "live">("loading");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  // stocks-unified-v9 (spec §3, Financials): the same eight quarters as a
  // chart or as a table. The switch only exists when there are rows to show.
  const [view, setView] = useState<"chart" | "table">("chart");

  const fetchData = useCallback(async () => {
    if (!symbol) return;
    try {
      setStatus("loading");
      const res = await fetch(
        `/api/fundamentals?symbol=${encodeURIComponent(symbol)}&type=quarterly`,
        { cache: "no-store" }
      );
      if (res.status === 503) {
        // F001: unavailable upstream — empty state, no LIVE badge, no
        // numbers. The old code badged any 200 as LIVE, including the
        // source:"generated" fabrication it then rendered as numbers.
        setRows([]);
        setStatus("unavailable");
        setError(null);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const q: QuarterRow[] = Array.isArray(json?.quarters) ? json.quarters.slice(-8) : [];
      setRows(q);
      setError(null);
      setStatus(q.length > 0 && json?.source === "screener" ? "live" : "unavailable");
    } catch (e) {
      // ENG-6: unknown-typed catch — the message renders only when the
      // thrown value actually carries one (a bare string throw included).
      setError(e instanceof Error ? e.message : typeof e === "string" && e ? e : "Failed");
      setStatus("unavailable");
    }
  }, [symbol]);

  useEffect(() => {
    // ENG-6: the initial fetch is deferred one tick off the effect body —
    // a synchronous setLoading(true) in the effect cascaded renders (the
    // refetch interval is unchanged; the first paint keeps its state).
    const first = setTimeout(fetchData, 0);
    const id = setInterval(fetchData, refreshMs);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [fetchData, refreshMs]);

  // Process data: sort, take latest 8
  const data = useMemo(() => {
    const clean = rows.filter(
      (r): r is QuarterRow =>
        !!r && typeof r.period === "string" && Number.isFinite(r.revenue) && Number.isFinite(r.netProfit)
    );
    const sorted = [...clean].sort((a, b) => parsePeriodTs(a.period) - parsePeriodTs(b.period));
    return sorted.slice(-8);
  }, [rows]);

  const maxRev = useMemo(() => Math.max(1, ...data.map((d) => Math.abs(d.revenue))), [data]);
  const maxNp  = useMemo(() => Math.max(1, ...data.map((d) => Math.abs(d.netProfit))), [data]);
  // Peak/Trough highlights over the REPORTED net profit of these quarters
  const extremes = useMemo(() => peakTrough(data), [data]);

  if (!symbol) return null;

  const badge =
    status === "loading" ? { text: "LOADING…", bg: "rgba(245,158,11,0.15)", fg: "var(--warn-fg)", border: "rgba(245,158,11,0.3)" } :
    status === "unavailable" ? { text: "UNAVAILABLE", bg: "rgba(148,163,184,0.12)", fg: "var(--text-secondary)", border: "rgba(148,163,184,0.3)" } :
    error ? { text: "OFFLINE", bg: "rgba(239,68,68,0.15)", fg: "var(--neg-fg)", border: "rgba(239,68,68,0.3)" } :
    { text: "LIVE", bg: "rgba(34,197,94,0.12)", fg: "var(--accent)", border: "rgba(34,197,94,0.25)" };

  return (
    <div className="card-sacred p-6" style={{ borderRadius: 16, background: COLORS.cardBg, border: `1px solid ${COLORS.border}`, position: "relative", overflow: "hidden" }}>
      {/* Ambient glow */}
      <div style={{ position: "absolute", top: -60, right: -60, width: 200, height: 200, background: "radial-gradient(circle, rgba(212,175,55,0.08) 0%, transparent 70%)", pointerEvents: "none" }} />

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 20, position: "relative" }}>
        <div>
          <div style={{ fontFamily: "Cinzel, serif", fontSize: 18, fontWeight: 700, color: COLORS.textPrimary, letterSpacing: 1 }}>
            Quarterly Results
          </div>
          <div style={{ fontSize: 10, color: COLORS.textMuted, marginTop: 2, letterSpacing: 0.5 }}>
            {symbol} · Last 8 Quarters
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Chart ↔ Table (spec §3) — only offered when there are rows to show */}
          {data.length > 0 && (
            <div
              role="group"
              aria-label="Quarterly results view"
              data-su-fin-view={view}
              style={{ display: "flex", border: `1px solid ${COLORS.border}`, borderRadius: 8, overflow: "hidden" }}
            >
              {(["chart", "table"] as const).map((v) => {
                const on = view === v;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setView(v)}
                    style={{
                      minHeight: 24,
                      padding: "4px 12px",
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: 1,
                      textTransform: "uppercase",
                      fontFamily: "monospace",
                      cursor: "pointer",
                      border: "none",
                      background: on ? "var(--accent-bg)" : "transparent",
                      color: on ? "var(--accent)" : COLORS.textMuted,
                    }}
                  >
                    {v}
                  </button>
                );
              })}
            </div>
          )}
          <div style={{
            fontSize: 9, fontWeight: 700, letterSpacing: 1,
            padding: "3px 10px", borderRadius: 20,
            background: badge.bg, color: badge.fg,
            border: `1px solid ${badge.border}`,
          }}>
            {badge.text}
          </div>
        </div>
      </div>

      {/* Empty / error fallback */}
      {status === "unavailable" && !error && (
        <div style={{ color: COLORS.textMuted, fontSize: 12, padding: "40px 0", textAlign: "center" }}>
          Quarterly results unavailable — live source not reachable; no data is shown rather than estimated numbers.
        </div>
      )}

      {/* Bar Graph */}
      {data.length > 0 && (
        <>
          {/* Legend — chart view only */}
          {view === "chart" && (
            <div style={{ display: "flex", gap: 24, marginBottom: 14, fontSize: 10, color: COLORS.textMuted, letterSpacing: 0.5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.revenue }} />
                Revenue
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.profit }} />
                Net Profit
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 2, borderRadius: 1, background: COLORS.opmLine }} />
                OPM %
              </div>
            </div>
          )}

          {/* Chart area — the Table view shows the same rows as a table instead */}
          {view === "chart" && (
            <div style={{
              display: "grid",
              gridTemplateColumns: `repeat(${data.length}, minmax(50px, 1fr))`,
              gap: 8,
              alignItems: "end",
              height: 220,
              padding: "16px 4px 4px 4px",
              border: `1px solid ${COLORS.border}`,
              borderRadius: 12,
              background: "rgba(0,0,0,0.15)",
              position: "relative",
            }}>
              {/* OPM reference line at 50% */}
              <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 1, background: "rgba(245,158,11,0.2)", pointerEvents: "none" }} />

              {data.map((q, idx) => {
                const isHovered = hoveredIdx === idx;
                const revH = Math.max(8, (Math.abs(q.revenue) / maxRev) * 160);
                const npH  = Math.max(4, (Math.abs(q.netProfit) / maxNp) * 120);

                return (
                  <div
                    key={q.period}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", cursor: "default", position: "relative" }}
                  >
                    {/* Tooltip */}
                    {isHovered && (
                      <div style={{
                        position: "absolute", bottom: "100%", left: "50%", transform: "translateX(-50%)",
                        background: "rgba(15,23,42,0.95)", border: "1px solid rgba(212,175,55,0.3)", borderRadius: 8,
                        padding: "8px 12px", fontSize: 10, whiteSpace: "nowrap", zIndex: 10,
                        boxShadow: "0 8px 24px rgba(0,0,0,0.5)", marginBottom: 8,
                      }}>
                        <div style={{ fontWeight: 700, color: COLORS.textAccent, marginBottom: 4 }}>{q.period}</div>
                        <div style={{ color: COLORS.revenue }}>Rev: {q.revenue.toLocaleString("en-IN")}</div>
                        <div style={{ color: COLORS.profit }}>NP: {q.netProfit.toLocaleString("en-IN")}</div>
                        <div style={{ color: COLORS.opmLine, marginTop: 2 }}>OPM: {Number(q.opm ?? 0).toFixed(1)}%</div>
                      </div>
                    )}

                    {/* Bars */}
                    <div style={{ display: "flex", gap: 4, justifyContent: "center", alignItems: "flex-end" }}>
                      {/* Revenue bar */}
                      <div title={`Revenue: ${q.revenue}`} style={{
                        width: 16, height: revH,
                        background: isHovered
                          ? `linear-gradient(180deg, ${COLORS.revenue} 0%, rgba(212,175,55,0.5) 100%)`
                          : `linear-gradient(180deg, ${COLORS.revenue} 0%, rgba(212,175,55,0.35) 100%)`,
                        borderRadius: "4px 4px 0 0",
                        transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)",
                        boxShadow: isHovered ? `0 0 12px ${COLORS.revenueGlow}` : "none",
                      }} />
                      {/* Profit bar */}
                      <div title={`Net Profit: ${q.netProfit}`} style={{
                        width: 16, height: npH,
                        background: isHovered
                          ? `linear-gradient(180deg, ${COLORS.profit} 0%, rgba(34,197,94,0.4) 100%)`
                          : `linear-gradient(180deg, ${COLORS.profit} 0%, rgba(34,197,94,0.25) 100%)`,
                        borderRadius: "4px 4px 0 0",
                        transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)",
                        boxShadow: isHovered ? `0 0 12px ${COLORS.profitGlow}` : "none",
                      }} />
                    </div>

                    {/* OPM dot */}
                    <div style={{
                      width: 6, height: 6, borderRadius: "50%",
                      background: COLORS.opmLine,
                      margin: "6px auto 0",
                      opacity: isHovered ? 1 : 0.6,
                      transition: "opacity 0.3s",
                    }} />

                    {/* Label */}
                    <div style={{ textAlign: "center", marginTop: 6, fontSize: 9, color: COLORS.textMuted, lineHeight: 1.3, letterSpacing: 0.3 }}>
                      <div style={{ fontFamily: "monospace", fontWeight: isHovered ? 700 : 500, color: isHovered ? COLORS.textPrimary : COLORS.textMuted, fontSize: 10, transition: "color 0.3s" }}>
                        {fmtCompact(q.netProfit)}
                      </div>
                      <div>{fmtPeriod(q.period)}</div>
                      {/* Peak/Trough highlight (spec §4, tab 3) — text, so it is read aloud */}
                      {extremes?.peaks.includes(idx) && <FinMark kind="peak" />}
                      {extremes?.troughs.includes(idx) && <FinMark kind="trough" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Table view — the same rows, newest quarter first, numbers as reported */}
          {view === "table" && (
            <table data-su-fin-table="ready" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "monospace" }}>
              <caption className="su-sr-only">
                Quarterly results for {symbol}: revenue, net profit and operating margin for the last {data.length} quarters
              </caption>
              <thead>
                <tr>
                  {["Quarter", "Revenue", "Net Profit", "OPM %"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      style={{ padding: "8px 10px", textAlign: "right", fontSize: 10, fontWeight: 700, letterSpacing: 1, color: COLORS.textMuted, borderBottom: `1px solid ${COLORS.border}` }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((q, i) => ({ q, i })).reverse().map(({ q, i }) => (
                  <tr key={q.period} data-su-fin-row={q.period}>
                    <th scope="row" style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, color: COLORS.textPrimary, whiteSpace: "nowrap" }}>
                      {q.period}
                      {extremes?.peaks.includes(i) && <FinMark kind="peak" />}
                      {extremes?.troughs.includes(i) && <FinMark kind="trough" />}
                    </th>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: COLORS.textPrimary }}>{q.revenue.toLocaleString("en-IN")}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: COLORS.textPrimary }}>{q.netProfit.toLocaleString("en-IN")}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: COLORS.textPrimary }}>{Number.isFinite(q.opm) ? Number(q.opm).toFixed(1) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Summary footer */}
          {data.length >= 2 && (() => {
            const latest = data[data.length - 1];
            const prev = data[data.length - 2];
            const revGrowth = prev.revenue ? ((latest.revenue - prev.revenue) / Math.abs(prev.revenue)) * 100 : 0;
            const profitGrowth = prev.netProfit ? ((latest.netProfit - prev.netProfit) / Math.abs(prev.netProfit)) * 100 : 0;
            return (
              <div style={{
                display: "flex", gap: 24, marginTop: 14, padding: "12px 16px",
                background: "rgba(255,255,255,0.02)", borderRadius: 10, border: `1px solid ${COLORS.border}`,
                fontSize: 11, color: COLORS.textMuted,
              }}>
                <div>
                  <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>QoQ Revenue</span>
                  <span style={{ marginLeft: 8, color: revGrowth >= 0 ? "var(--accent)" : "var(--neg-fg)", fontWeight: 700 }}>
                    {revGrowth >= 0 ? "+" : ""}{revGrowth.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>QoQ Profit</span>
                  <span style={{ marginLeft: 8, color: profitGrowth >= 0 ? "var(--accent)" : "var(--neg-fg)", fontWeight: 700 }}>
                    {profitGrowth >= 0 ? "+" : ""}{profitGrowth.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>OPM</span>
                  <span style={{ marginLeft: 8, color: COLORS.opmLine, fontWeight: 700 }}>
                    {Number(latest.opm ?? 0).toFixed(1)}%
                  </span>
                </div>
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
}

export default QuarterlyChart;