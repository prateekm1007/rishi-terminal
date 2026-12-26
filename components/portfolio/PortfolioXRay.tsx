"use client";

import { useMemo } from "react";
import { stressImpactLabel, summarizePositions, valuePosition } from "@/lib/portfolio/valuation";

interface Holding {
  symbol: string;
  shares: number;
  avgPrice: number;
}

interface Props {
  holdings: Holding[];
  /** PR-O: a price may be null (provider did not report it) — such a
   *  holding is UNPRICED (null), never valued at its cost basis. X-Ray
   *  totals render only when every holding is priced (C36). */
  prices: Record<string, { price: number | null }>;
}

const SECTOR_MAP: Record<string, string> = {
  TCS:"IT", INFY:"IT", WIPRO:"IT", HCLTECH:"IT", TECHM:"IT", LTIM:"IT", PERSISTENT:"IT",
  RELIANCE:"Energy", ONGC:"Energy", NTPC:"Energy", POWERGRID:"Energy", COALINDIA:"Energy",
  HDFCBANK:"Banking", ICICIBANK:"Banking", SBIN:"Banking", KOTAKBANK:"Banking", AXISBANK:"Banking",
  INDUSINDBK:"Banking", BANDHANBNK:"Banking", FEDERALBNK:"Banking",
  TITAN:"Consumer", HINDUNILVR:"FMCG", ITC:"FMCG", NESTLEIND:"FMCG", BRITANNIA:"FMCG", DABUR:"FMCG",
  MARUTI:"Auto", TATAMOTORS:"Auto", BAJAJ_AUTO:"Auto", EICHERMOT:"Auto", HEROMOTOCO:"Auto",
  SUNPHARMA:"Pharma", DRREDDY:"Pharma", CIPLA:"Pharma", DIVISLAB:"Pharma", AUROPHARMA:"Pharma",
  LT:"Infra", ADANIPORTS:"Infra", ULTRACEMCO:"Cement", GRASIM:"Cement", AMBUJACEM:"Cement",
  TATASTEEL:"Metals", JSWSTEEL:"Metals", HINDALCO:"Metals", SAIL:"Metals",
  ASIANPAINT:"Consumer", PIDILITIND:"Consumer", HAVELLS:"Consumer",
  BHARTIARTL:"Telecom", BAJFINANCE:"NBFC", BAJAJFINSV:"NBFC", HDFCLIFE:"Insurance", SBILIFE:"Insurance",
};

const SCENARIOS = [
  { label: "2008 Global Crisis", mode: "portfolio", pct: -52, color: "#EF4444" },
  { label: "2020 COVID Crash", mode: "portfolio", pct: -38, color: "#F59E0B" },
  { label: "2022 Rate Hike Cycle", mode: "portfolio", pct: -18, color: "#F59E0B" },
  { label: "IT Sector -30%", mode: "sector", sector: "IT", pct: -30, color: "#EF4444" },

  { label: "Oil +30%", mode: "impact", color: "#F97316", impacts: { Energy: 5, Auto: -4, Infra: -2, FMCG: -1, Banking: -1 } },
  { label: "USDINR +10%", mode: "impact", color: "#F59E0B", impacts: { IT: 4, Pharma: 2, Auto: -2, Consumer: -1, Energy: -1 } },
  { label: "Fed Cuts 100bps", mode: "impact", color: "#22C55E", impacts: { Banking: 2, NBFC: 3, Infra: 2, Consumer: 2, IT: 1 } },
  { label: "China Stimulus", mode: "impact", color: "#3B82F6", impacts: { Metals: 5, Energy: 2, Infra: 2, Auto: 1 } },
  { label: "India Slowdown", mode: "impact", color: "#EF4444", impacts: { Banking: -6, NBFC: -6, Auto: -5, Consumer: -4, Infra: -5, IT: -2 } },
];

const SECTOR_COLORS: Record<string, string> = {
  IT: "#6366F1", Banking: "#22C55E", Energy: "#F59E0B", FMCG: "#EC4899",
  Auto: "#14B8A6", Pharma: "#8B5CF6", Infra: "#F97316", Metals: "var(--text-muted)",
  Consumer: "#06B6D4", Telecom: "#84CC16", NBFC: "#10B981", Insurance: "#A78BFA",
  Cement: "#FB923C", Other: "#475569",
};

export default function PortfolioXRay({ holdings, prices }: Props) {
  const analysis = useMemo(() => {
    if (holdings.length === 0) return null;

    const positions = holdings.map(h => ({
      symbol: h.symbol,
      shares: h.shares,
      avgPrice: h.avgPrice,
      quotePrice: prices[h.symbol]?.price ?? null,
    }));
    const totals = summarizePositions(positions);
    const totalValue = totals.totalMarketValue;
    const totalCost = totals.totalCost;
    const sectorMap = new Map<string, { value: number; count: number; symbols: string[] }>();

    positions.forEach(p => {
      const v = valuePosition(p);
      if (!v.priced || v.marketValue == null) return; // unpriced: no value
      const sector = SECTOR_MAP[p.symbol] ?? "Other";
      const existing = sectorMap.get(sector) ?? { value: 0, count: 0, symbols: [] };
      sectorMap.set(sector, {
        value: existing.value + v.marketValue,
        count: existing.count + 1,
        symbols: [...existing.symbols, p.symbol],
      });
    });

    const sectorAllocation = Array.from(sectorMap.entries())
      .map(([sector, data]) => ({
        sector,
        value: data.value,
        count: data.count,
        symbols: data.symbols,
        pct: (totalValue ?? 0) > 0 ? (data.value / (totalValue as number)) * 100 : 0,
        color: SECTOR_COLORS[sector] ?? SECTOR_COLORS.Other,
      }))
      .sort((a, b) => b.value - a.value);

        const stressTests = SCENARIOS.map((sc: any) => {
      let loss = 0;

      if (sc.mode === "portfolio") {
        loss = (totalValue ?? 0) * (sc.pct / 100);
      } else if (sc.mode === "sector") {
        const hit = sectorAllocation.find(s => s.sector === sc.sector);
        loss = hit ? (hit.value * (sc.pct / 100)) : 0;
      } else if (sc.mode === "impact") {
        loss = Object.entries(sc.impacts || {}).reduce((sum, [sector, pct]) => {
          const hit = sectorAllocation.find(s => s.sector === sector);
          return hit ? sum + (hit.value * (Number(pct) / 100)) : sum;
        }, 0);
      }

      const projected = (totalValue ?? 0) + loss;
      const movePct = (totalValue ?? 0) > 0 ? (loss / (totalValue as number)) * 100 : 0;

      return {
        ...sc,
        projectedValue: projected,
        loss,
        movePct,
        affectedSectors: sc.mode === "impact" ? Object.keys(sc.impacts || {}) : (sc.mode === "sector" ? [sc.sector] : ["All"]),
      };
    });

    // W3.2: this is the unrealized RETURN vs cost basis — it is not a
    // margin of safety (that needs a fair-value estimate this component
    // does not have). Named and labelled accordingly below.
    const unrealizedReturnPct = totalValue == null || totalCost <= 0 ? null : ((totalValue - totalCost) / totalCost) * 100;
    const unrealizedPnL = totalValue == null ? null : totalValue - totalCost;
    const top3Pct = sectorAllocation.slice(0, 3).reduce((s, a) => s + a.pct, 0);
    const hhi = sectorAllocation.reduce((s, a) => s + Math.pow(a.pct / 100, 2), 0);
    const diversificationScore = Math.round((1 - hhi) * 100);

    return { totalValue, totalCost, unrealizedReturnPct, unrealizedPnL, sectorAllocation, stressTests, top3Pct, diversificationScore, pricedCount: totals.pricedCount, unpricedCount: totals.unpricedCount, unpricedSymbols: totals.unpricedSymbols, holdingCount: positions.length };
  }, [holdings, prices]);

  if (!analysis) {
    return (
      <div style={{
        textAlign: "center", padding: "60px 20px",
        color: "var(--text-muted)", fontSize: "14px",
      }}>
        <div style={{ fontSize: "48px", marginBottom: "16px" }}>📊</div>
        <div>Add holdings to see your Portfolio X-Ray</div>
      </div>
    );
  }

  if (analysis.totalValue == null) {
    return (
      <div style={{
        textAlign: "center", padding: "60px 20px",
        color: "var(--text-muted)", fontSize: "14px",
      }}>
        <div style={{ fontSize: "48px", marginBottom: "16px" }}>📊</div>
        <div>Unavailable — no usable quote for {analysis.unpricedSymbols.join(", ")} ({analysis.unpricedCount} of {analysis.holdingCount} holdings).</div>
        <div style={{ marginTop: "8px" }}>Cost basis (invested): {'₹' + analysis.totalCost.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</div>
        <div style={{ marginTop: "8px" }}>X-Ray totals appear once every holding has a genuine quote.</div>
      </div>
    );
  }

  const ret = analysis.unrealizedReturnPct;
  const retColor = ret === null ? "var(--text-muted)" : ret >= 0 ? "#22C55E" : "#EF4444";

  const concColor = analysis.top3Pct > 70 ? "#EF4444"
    : analysis.top3Pct > 50 ? "#F59E0B" : "#22C55E";

  const card = (children: React.ReactNode) => (
    <div style={{
      background: "rgba(17,24,39,0.85)",
      border: "1px solid rgba(30,41,59,0.8)",
      borderRadius: "16px", padding: "24px",
    }}>
      {children}
    </div>
  );

  const sectionLabel = (text: string) => (
    <div style={{
      fontSize: "11px", fontWeight: 700, color: "var(--text-muted)",
      letterSpacing: "0.1em", marginBottom: "16px",
    }}>
      {text}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

      {/* Summary Row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px" }}>
        {/* Unrealized return vs cost basis (W3.2: NOT a margin of safety —
            no fair-value estimate exists on this surface, so no
            intrinsic-value verdict is claimed) */}
        {card(
          <>
            {sectionLabel("📈 UNREALIZED RETURN")}
            <div style={{ fontSize: "36px", fontWeight: 900, color: retColor, fontFamily: "JetBrains Mono, monospace", marginBottom: "8px" }}>
              {ret == null ? "—" : `${ret >= 0 ? "+" : ""}${ret.toFixed(1)}%`}
            </div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              {ret == null || analysis.unrealizedPnL == null
                ? "Unavailable — not fully priced"
                : `vs cost basis · ${analysis.unrealizedPnL >= 0 ? "+" : "−"}₹${Math.abs(analysis.unrealizedPnL).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}
            </div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "4px" }}>
              Paper return on what you paid — not a valuation cushion.
            </div>
            <div style={{ marginTop: "12px", height: "8px", background: "rgba(51,65,85,0.5)", borderRadius: "4px", overflow: "hidden" }}>
              <div style={{
                height: "100%",
                width: Math.min(100, Math.abs(ret ?? 0)) + "%",
                background: retColor, borderRadius: "4px",
                transition: "width 0.8s ease",
              }} />
            </div>
          </>
        )}

        {/* Concentration Risk */}
        {card(
          <>
            {sectionLabel("🎯 CONCENTRATION RISK")}
            <div style={{ fontSize: "36px", fontWeight: 900, color: concColor, fontFamily: "JetBrains Mono, monospace", marginBottom: "8px" }}>
              {analysis.top3Pct.toFixed(1)}%
            </div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              Top 3 sectors · {analysis.top3Pct > 70 ? "⚠ High concentration risk"
                : analysis.top3Pct > 50 ? "⚠ Moderate concentration"
                : "✅ Well diversified"}
            </div>
            <div style={{ marginTop: "12px", height: "8px", background: "rgba(51,65,85,0.5)", borderRadius: "4px", overflow: "hidden" }}>
              <div style={{
                height: "100%", width: analysis.top3Pct + "%",
                background: concColor, borderRadius: "4px",
              }} />
            </div>
          </>
        )}

        {/* Diversification Score */}
        {card(
          <>
            {sectionLabel("🌐 DIVERSIFICATION SCORE")}
            <div style={{ fontSize: "36px", fontWeight: 900, color: analysis.diversificationScore > 60 ? "#22C55E" : analysis.diversificationScore > 40 ? "#F59E0B" : "#EF4444", fontFamily: "JetBrains Mono, monospace", marginBottom: "8px" }}>
              {analysis.diversificationScore}/100
            </div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              {analysis.diversificationScore > 70 ? "Excellent diversification"
                : analysis.diversificationScore > 50 ? "Moderate diversification"
                : "Concentrated portfolio"}
            </div>
            <div style={{ marginTop: "12px", height: "8px", background: "rgba(51,65,85,0.5)", borderRadius: "4px", overflow: "hidden" }}>
              <div style={{
                height: "100%", width: analysis.diversificationScore + "%",
                background: analysis.diversificationScore > 60 ? "#22C55E" : "#F59E0B",
                borderRadius: "4px",
              }} />
            </div>
          </>
        )}
      </div>

      {/* Sector Breakdown */}
      {card(
        <>
          {sectionLabel("📊 SECTOR ALLOCATION")}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {analysis.sectorAllocation.map(sa => (
              <div key={sa.sector} style={{
                display: "flex", alignItems: "center", gap: "14px",
                padding: "12px 16px", borderRadius: "10px",
                background: "rgba(31,41,59,0.5)",
                border: "1px solid rgba(51,65,85,0.3)",
              }}>
                <div style={{
                  width: "10px", height: "10px", borderRadius: "50%",
                  background: sa.color, flexShrink: 0,
                }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: "13px", fontWeight: 700, color: "#F8FAFC" }}>
                    {sa.sector}
                  </div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "2px" }}>
                    {sa.count} stock{sa.count > 1 ? "s" : ""} · {sa.symbols.join(", ")}
                  </div>
                </div>
                <div style={{ width: "140px" }}>
                  <div style={{ height: "6px", background: "rgba(51,65,85,0.5)", borderRadius: "3px", overflow: "hidden" }}>
                    <div style={{
                      height: "100%", width: sa.pct + "%",
                      background: sa.color, borderRadius: "3px",
                      transition: "width 0.8s ease",
                    }} />
                  </div>
                </div>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#F8FAFC", fontFamily: "JetBrains Mono, monospace", minWidth: "52px", textAlign: "right" }}>
                  {sa.pct.toFixed(1)}%
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-muted)", fontFamily: "JetBrains Mono, monospace", minWidth: "100px", textAlign: "right" }}>
                  {sa.value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Stress Testing */}
      {card(
        <>
          {sectionLabel("🔬 STRESS TEST SCENARIOS")}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
            {analysis.stressTests.map(st => {
              // W3.3: the signed impact decides Gain vs Loss (and the tint);
              // a positive shock on this book must never read "Loss".
              const impactLabel = stressImpactLabel(st.loss);
              const impactColor = impactLabel === "Gain" ? "#22C55E" : impactLabel === "Loss" ? "#EF4444" : "var(--text-muted)";
              // W3.3: a zero impact is neither a gain nor a loss — the card
              // keeps a neutral tint (the pre-fix markup tinted it red).
              return (
              <div key={st.label} style={{
                padding: "16px 18px", borderRadius: "12px",
                background: impactLabel === "Gain" ? "rgba(34,197,94,0.05)" : impactLabel === "Loss" ? "rgba(239,68,68,0.05)" : "rgba(148,163,184,0.05)",
                border: impactLabel === "Gain" ? "1px solid rgba(34,197,94,0.2)" : impactLabel === "Loss" ? "1px solid rgba(239,68,68,0.2)" : "1px solid rgba(148,163,184,0.2)",
              }}>
                <div style={{ fontSize: "12px", fontWeight: 700, color: st.color, marginBottom: "8px" }}>
                  {st.label}
                </div>
                <div style={{ fontSize: "13px", color: "#94A3B8", marginBottom: "10px" }}>
                  Move: <span style={{ fontWeight: 700 }}>{(st as any).movePct >= 0 ? "+" : ""}{(st as any).movePct.toFixed(1)}%</span>
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: "4px" }}>
                  Portfolio value:
                </div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#F8FAFC", fontFamily: "JetBrains Mono, monospace" }}>
                  ₹{st.projectedValue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: impactColor, fontFamily: "JetBrains Mono, monospace", marginTop: "4px" }}>
                  {/* W3.3: a zero move is "Impact: ₹0" — the pre-fix line
                      labelled every scenario, zero included, "Loss:". */}
                  {impactLabel === "No change" ? "Impact" : impactLabel}: ₹{Math.abs(st.loss).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </div>
                <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "6px" }}>
                  Sectors: {(st as any).affectedSectors?.join(", ")}
                </div>
              </div>
              );
            })}
          </div>
          <div style={{
            marginTop: "16px", padding: "14px 16px", borderRadius: "10px",
            background: "rgba(212,175,55,0.06)", border: "1px solid rgba(212,175,55,0.2)",
            fontSize: "12px", color: "#94A3B8", lineHeight: 1.6,
          }}>
            💡 <strong style={{ color: "#D4AF37" }}>Rishi Insight:</strong> Based on historical Indian market drawdowns. Actual impact depends on your sector mix and individual stock quality. Stress tests assume correlated sell-offs.
          </div>
        </>
      )}

    </div>
  );
}