"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import { StatusBadge } from "@/components/StatusBadge";
import type { LiveMacro } from "@/lib/macro/liveMacro";

const INDEX_ROWS = [
  { label: "NIFTY 50", sym: "NIFTY50", usd: false },
  { label: "SENSEX", sym: "SENSEX", usd: false },
  { label: "BANK NIFTY", sym: "BANK_NIFTY", usd: false },
] as const;

function YieldSpark({ yields }: { yields: Array<{ tenor: string; value: number }> }) {
  if (yields.length < 2) return null;
  const w = 280;
  const h = 88;
  const min = Math.min(...yields.map((y) => y.value));
  const max = Math.max(...yields.map((y) => y.value));
  const span = max - min || 1;
  const pts = yields.map((y, i) => {
    const x = 16 + (i * (w - 32)) / (yields.length - 1);
    const yv = h - 16 - ((y.value - min) / span) * (h - 32);
    return `${x},${yv}`;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="88" role="img" aria-label="US Treasury yield curve">
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={pts.join(" ")} />
      {yields.map((y, i) => {
        const x = 16 + (i * (w - 32)) / (yields.length - 1);
        const yv = h - 16 - ((y.value - min) / span) * (h - 32);
        return (
          <g key={y.tenor}>
            <circle cx={x} cy={yv} r="3.5" fill="var(--accent)" />
            <text x={x} y={h - 2} textAnchor="middle" fontSize="9" fill="var(--text-muted)">{y.tenor}</text>
            <text x={x} y={yv - 8} textAnchor="middle" fontSize="9" fill="var(--text-secondary)">{y.value.toFixed(2)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function HomeMarketCards({ initialPrices }: { initialPrices?: Record<string, PriceData> | null }) {
  const symbols = useMemo(() => INDEX_ROWS.map((r) => r.sym), []);
  const { prices } = useLivePrices(symbols, 60000, initialPrices);
  const [macro, setMacro] = useState<LiveMacro | null>(null);
  const [breadthPct, setBreadthPct] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/macro/live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setMacro(d as LiveMacro);
      })
      .catch(() => {
        if (!cancelled) setMacro(null);
      });
    fetch("/api/pulse/breadth", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        const bucket = d?.breadth ?? d;
        const adv = typeof bucket?.advances === "number" ? bucket.advances : null;
        const dec = typeof bucket?.declines === "number" ? bucket.declines : null;
        if (adv !== null && dec !== null && adv + dec > 0) {
          setBreadthPct(Math.round((adv / (adv + dec)) * 100));
        } else {
          setBreadthPct(null);
        }
      })
      .catch(() => {
        if (!cancelled) setBreadthPct(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const yields = (["US2Y", "US5Y", "US10Y", "US30Y"] as const)
    .map((tenor) => {
      const row = macro?.usYields?.[tenor];
      return row && typeof row.value === "number" ? { tenor: tenor.replace("US", ""), value: row.value } : null;
    })
    .filter((y): y is { tenor: string; value: number } => y !== null);

  const moodLabel =
    breadthPct === null ? null : breadthPct >= 60 ? "Bullish" : breadthPct <= 40 ? "Bearish" : "Neutral";

  return (
    <div className="home-bento-row" data-home-top-row>
      <section className="bento-card" data-home-indices>
        <div className="kpi-label">Session &amp; Indices</div>
        <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
          {INDEX_ROWS.map((row) => {
            const face = tickerRowFace(prices[row.sym], { usd: row.usd });
            const observed = face.value !== "—";
            return (
              <div key={row.sym} data-index-card={row.sym} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 700 }}>{row.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{face.value}</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{face.attribution}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 700 }}>{face.change}</div>
                  {!observed ? <StatusBadge axis="observation" status="UNAVAILABLE" /> : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="bento-card" data-home-mood>
        <div className="kpi-label">Market Mood</div>
        {breadthPct === null ? (
          <>
            <div className="kpi-value" style={{ marginTop: 12 }}>—</div>
            <StatusBadge axis="observation" status="UNAVAILABLE" />
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              Breadth is unavailable until NSE advances/declines are observed.
            </p>
          </>
        ) : (
          <>
            <div className="kpi-value" style={{ marginTop: 12 }}>{breadthPct} / 100 · {moodLabel}</div>
            <StatusBadge axis="observation" status="DELAYED" />
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              Derived from observed NSE advances vs declines. Separate from Council Consensus.
            </p>
          </>
        )}
      </section>

      <section className="bento-card" data-home-yield-curve>
        <div className="kpi-label">Cross-Asset Snapshot (US Yield Curve)</div>
        {yields.length >= 2 ? (
          <>
            <YieldSpark yields={yields} />
            <StatusBadge axis="observation" status="CACHED" />
            <p style={{ fontSize: 11, color: "var(--text-muted)" }}>FRED stored yields · percent per annum</p>
          </>
        ) : (
          <div className="bento-card bento-card--dashed" style={{ marginTop: 12 }}>
            <div className="kpi-value">—</div>
            <StatusBadge axis="observation" status="UNAVAILABLE" />
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              Yield curve withheld until live or stored FRED observations exist.
            </p>
          </div>
        )}
        <Link href="/bonds" style={{ fontSize: 12, color: "var(--accent)", fontWeight: 600 }}>Bonds →</Link>
      </section>
    </div>
  );
}
