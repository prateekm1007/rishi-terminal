"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import { StatusBadge } from "@/components/StatusBadge";
import type { LiveMacro } from "@/lib/macro/liveMacro";
import { selectMarketMood, type MarketMoodScore } from "@/lib/pulse/marketMood";
import { EconomistLens } from "@/components/dashboard/p1/EconomistLens";
import { TodayHeading } from "@/components/dashboard/p1/TodayHeading";
import "./p1-today.css"; // P1-GLOBAL-COMMAND: equal-height top row + lens styles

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

export function HomeMarketCards({
  initialPrices,
  children,
}: {
  initialPrices?: Record<string, PriceData> | null;
  /**
   * v88 Today hierarchy: the panel's sections between the three KPI cards
   * and the Economist Lens. The lens reads THIS component's macro state (no
   * third fetcher), so it renders last here — anchored lowest — with the
   * intermediate sections passed through this slot. Layout only: the fetch,
   * the retry ladder, the selector and the yield derivation are untouched.
   */
  children?: ReactNode;
}) {
  const symbols = useMemo(() => INDEX_ROWS.map((r) => r.sym), []);
  const { prices } = useLivePrices(symbols, 60000, initialPrices);
  const [macro, setMacro] = useState<LiveMacro | null>(null);
  const [mood, setMood] = useState<MarketMoodScore | null>(null);

  useEffect(() => {
    let cancelled = false;
    // P0 (live audit 2026-12-28, 13:02 IST): the mood and yield cards used
    // to fire ONE fetch on mount — a single failure (a slow NSE upstream,
    // a cold route, a rate-limited window) left "— UNAVAILABLE" on the
    // page forever while the quote cache held 827 live symbols. Bounded
    // retry with backoff, then a slow 5-minute re-poll: the panel
    // recovers on its own and the wording stays honest in between.
    const RETRIES = 3;
    const RETRY_DELAY_MS = 3000;
    const POLL_MS = 300_000;
    const pollTimer = setInterval(() => { void run(); }, POLL_MS);
    let attempt = 0;

    const loadOnce = async (): Promise<boolean> => {
      try {
        const [macroRes, breadthRes] = await Promise.all([
          fetch("/api/macro/live", { cache: "no-store" }),
          fetch("/api/pulse/breadth", { cache: "no-store" }),
        ]);
        const macroData = macroRes.ok ? await macroRes.json() : null;
        const breadthData = breadthRes.ok ? await breadthRes.json() : null;
        if (cancelled) return true;
        if (macroData) setMacro(macroData as LiveMacro);
        // Market Mood uses NSE constituent A/D only — enforced by the ONE
        // shared selector (lib/pulse/marketMood.ts), which /pulse reads too:
        // one breadth payload prints the same score and label on both pages
        // (P0-PARITY). Sector-index percentChange counts (breadth.advances)
        // are not stock A/D and never yield a score.
        const equity = breadthData?.equityBreadth;
        setMood(selectMarketMood(breadthData));
        // A payload that answers the card's question is success even when
        // the breadth upstream was unreachable (mood stays honestly null).
        return macroData != null || equity != null;
      } catch {
        return false;
      }
    };

    const run = async () => {
      attempt = 0;
      for (;;) {
        const ok = await loadOnce();
        if (cancelled || ok) return;
        attempt += 1;
        if (attempt >= RETRIES) return;
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        if (cancelled) return;
      }
    };

    void run();
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
    };
  }, []);

  const yields = (["US2Y", "US5Y", "US10Y", "US30Y"] as const)
    .map((tenor) => {
      const row = macro?.usYields?.[tenor];
      return row && typeof row.value === "number" ? { tenor: tenor.replace("US", ""), value: row.value } : null;
    })
    .filter((y): y is { tenor: string; value: number } => y !== null);

  // P1-GLOBAL-COMMAND: the Economist Lens reuses THIS component's macro state
  // (no third fetcher). USD/INR comes from the same server snapshot when it
  // carries a sourced row; otherwise the lens read says it is not observed.
  const fx = tickerRowFace(initialPrices?.["USD/INR"], { usd: false });
  const lensInput = {
    us2y: typeof macro?.usYields?.US2Y?.value === "number" ? macro.usYields.US2Y.value : null,
    us10y: typeof macro?.usYields?.US10Y?.value === "number" ? macro.usYields.US10Y.value : null,
    usdInr: fx.value !== "—" && typeof initialPrices?.["USD/INR"]?.price === "number" ? initialPrices["USD/INR"].price : null,
  };

  return (
    <>
    <div className="home-bento-row p1-top-row" data-home-top-row>
      <section className="bento-card" data-home-indices aria-labelledby="today-heading-india-benchmarks">
        <TodayHeading id="today-heading-india-benchmarks" title="today.indiaBenchmarks" purpose="today.indiaBenchmarksPurpose" />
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

      <section className="bento-card" data-home-mood aria-labelledby="today-heading-market-mood">
        {/* v88: the card's derivation sentence (advances vs declines,
            separate from Council Consensus — both labels kept) is the
            section's purpose line, worded for both the scored and the
            unavailable state; the state line stays with the value. */}
        <TodayHeading id="today-heading-market-mood" title="today.marketMood" purpose="today.marketMoodPurpose" />
        {mood === null ? (
          <>
            <div className="kpi-value" style={{ marginTop: 12 }}>—</div>
            <StatusBadge axis="observation" status="UNAVAILABLE" />
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              Breadth is unavailable until NSE advances/declines are observed.
            </p>
          </>
        ) : (
          <>
            <div className="kpi-value" style={{ marginTop: 12 }}>{mood.score} / 100 · {mood.label}</div>
            <StatusBadge axis="observation" status="DELAYED" />
          </>
        )}
      </section>

      <section className="bento-card" data-home-yield-curve aria-labelledby="today-heading-yield-curve">
        <TodayHeading id="today-heading-yield-curve" title="today.yieldCurve" purpose="today.yieldCurvePurpose" />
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

    {children}

    <EconomistLens input={lensInput} />
    </>
  );
}
