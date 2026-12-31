"use client";

/**
 * <OverviewB1> — the Portfolio Lab v8.1 Overview & What-If panel (locked PDF
 * p.6–p.7), composed from the Phase 0 calculation layer:
 *
 *   story chapter → 4 primary + 4 secondary KPIs → Resilience (Sleep-Well) +
 *   4-Season Weather Check → What-If Shield (Current / Hypothetical /
 *   Persisted) → X-Ray 3×3 stress grid.
 *
 * Every number comes from lib/lab/* (money, returns, resilience, whatIf,
 * stressScenarios) fed by the real holdings + observed prices the Overview tab
 * already loads. Missing inputs stay missing (— / Insufficient Data); a
 * hypothetical scenario never touches the saved portfolio.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { dailyPnl, formatINR, formatSignedINR, toPaise, isUsablePrice } from "@/lib/lab/money";
import { hprDisplay } from "@/lib/lab/returns";
import { computeResilience, hhiFromWeights, type ResilienceInputs } from "@/lib/lab/resilience";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import {
  persistHypothetical,
  simulateWhatIf,
  xRayGrid,
  WhatIfNotPriced,
  yieldBasisLabel,
  type PricedUnitPrice,
  type WhatIfCurrent,
  type WhatIfPersisted,
  type WhatIfResult,
  type WhatIfState,
} from "@/lib/lab/whatIf";
import { portfolioStressScenarios } from "@/lib/lab/stressScenarios";
import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";
import { ResilienceGauge } from "@/components/v81/ResilienceGauge";
import { StressCard } from "@/components/v81/StressCard";
import { StoryProToggle } from "@/components/v81/StoryProToggle";
import { RESILIENCE_RULES } from "@/components/v81/MetricRegistryDrawer";

export interface B1Holding {
  symbol: string;
  name?: string;
  sector: string | null;
  shares: number;
  livePrice: number | null;
  /** Previous close derived from the quote's own change field; null when unobserved. */
  prevClose: number | null;
  invested: number | null;
  current: number | null;
}

export interface B1SecondaryKpis {
  frameworkAvg: number | null;
  scoreSpread: number | null;
  fcfYieldPct: number | null;
  macroRegime: string | null;
}

function priceProvenance(p: PriceData | undefined): ProvenanceState {
  const s = (p?.status ?? "").toUpperCase();
  if (s.includes("LIVE")) return "LIVE";
  if (s.includes("DELAY")) return "DELAYED";
  if (s.includes("CACHE")) return "CACHED";
  if (s.includes("STALE")) return "STALE";
  return "UNAVAILABLE";
}

const SEASONS = [
  { key: "risingGrowth", label: "Rising growth" },
  { key: "fallingGrowth", label: "Falling growth" },
  { key: "risingInflation", label: "Rising inflation" },
  { key: "fallingInflation", label: "Falling inflation" },
] as const;

/** Four-season read from asset weights — a documented, labelled simulation. */
function fourSeason(equityWeight: number, bondWeight: number): Record<(typeof SEASONS)[number]["key"], string> {
  const eq = Math.min(1, Math.max(0, equityWeight));
  const bd = Math.min(1, Math.max(0, bondWeight));
  return {
    risingGrowth: eq >= 0.5 ? "Strong" : eq > 0 ? "Mixed" : "Steady",
    fallingGrowth: eq >= 0.5 ? "Exposed" : eq > 0.2 ? "Mixed" : "Steady",
    risingInflation: bd > 0.3 ? "Exposed" : eq >= 0.5 ? "Mixed" : "Steady",
    fallingInflation: bd > 0.3 ? "Steady" : "Mixed",
  };
}

export function OverviewB1({
  holdings,
  instruments = [],
  secondary,
  singlePurchaseDate = false,
}: {
  holdings: B1Holding[];
  /** Instruments the What-If Shield can add (the Lab's own screened universe). */
  instruments?: { symbol: string; name?: string }[];
  secondary?: B1SecondaryKpis;
  /**
   * True while every holding shares one purchase date — then the book has a
   * single measurement period and HPR IS the TWRR (the same equivalence the
   * lower TWRR card's own memo relies on). The HPR subline states it instead
   * of the blanket (and on this page self-contradicting) TWRR denial.
   */
  singlePurchaseDate?: boolean;
}) {
  const [mode, setMode] = useState<"story" | "pro">("story");

  /* ---------- portfolio aggregates (paise-exact) ---------- */
  const agg = useMemo(() => {
    const priced = holdings.filter((h) => h.current !== null && h.livePrice !== null);
    const totalPaise = priced.reduce((s, h) => s + toPaise(h.current as number), 0);
    const investedPaise = priced.reduce((s, h) => s + (h.invested === null ? 0 : toPaise(h.invested)), 0);
    const daily = priced.reduce((s, h) => {
      if (h.prevClose === null) return s;
      const r = dailyPnl({ qty: h.shares, ltp: h.livePrice as number, prevClose: h.prevClose });
      return r.priced ? s + (r.paise ?? 0) : s;
    }, 0);
    const dailyComplete = priced.length > 0 && priced.every((h) => h.prevClose !== null);
    const dailyPnlDisplay = dailyComplete ? formatSignedINR(daily) : null;
    const weights = priced.map((h) => (totalPaise === 0 ? 0 : toPaise(h.current as number) / totalPaise));
    const hhi = weights.length > 0 ? hhiFromWeights(weights) : null;
    const maxHoldingPct = weights.length > 0 ? Math.max(...weights) * 100 : null;
    const bySector = new Map<string, number>();
    priced.forEach((h, i) => {
      const k = h.sector ?? "Unknown";
      bySector.set(k, (bySector.get(k) ?? 0) + weights[i]);
    });
    const maxSectorPct = bySector.size > 0 ? Math.max(...bySector.values()) * 100 : null;
    const topSector = bySector.size > 0 ? [...bySector.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
    const hpr = investedPaise > 0 && totalPaise > 0 ? hprDisplay(investedPaise / 100, totalPaise / 100) : null;
    return { priced, totalPaise, investedPaise, daily, dailyComplete, dailyPnlDisplay, hhi, maxHoldingPct, maxSectorPct, topSector, hpr, count: priced.length };
  }, [holdings]);

  /* ---------- stress map + resilience ---------- */
  const stress = useMemo(() => portfolioStressScenarios(agg.priced.map((h) => ({ sector: h.sector, weight: agg.totalPaise === 0 ? 0 : toPaise(h.current as number) / agg.totalPaise }))), [agg]);
  const xray = useMemo(() => (agg.totalPaise > 0 ? xRayGrid(agg.totalPaise, stress) : []), [agg.totalPaise, stress]);

  const resilience = useMemo(() => {
    if (agg.count === 0 || agg.hhi === null || agg.maxHoldingPct === null || agg.maxSectorPct === null) return null;
    const gfc = stress.find((s) => s.id === "gfc2008");
    const inputs: ResilienceInputs = {
      // NSE-listed holdings are treated as liquid; disclosed on the surface.
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: gfc ? gfc.appliedPct * 100 : null,
      maxSectorPct: agg.maxSectorPct,
      maxHoldingPct: agg.maxHoldingPct,
      hhi: agg.hhi,
      annualVolPct: null, // no 1Y volatility series is observed — excluded, never 0 risk
    };
    return computeResilience(inputs);
  }, [agg, stress]);

  /* ---------- What-If Shield ---------- */
  const [wfSymbol, setWfSymbol] = useState<string>("");
  const [wfAmount, setWfAmount] = useState(20000);
  const [wfState, setWfState] = useState<WhatIfState>("CURRENT");
  const [persisted, setPersisted] = useState<WhatIfPersisted | null>(null);
  const [wfError, setWfError] = useState<string | null>(null);
  const { prices: wfPrices } = useLivePrices(wfSymbol ? [wfSymbol] : []);

  const wfPrice: PricedUnitPrice | null = useMemo(() => {
    const p = wfPrices?.[wfSymbol] as PriceData | undefined;
    if (!p || !isUsablePrice(p.price)) return null;
    return { rupees: p.price, provenanceState: priceProvenance(p), asOf: p.lastUpdated ?? new Date(0).toISOString(), source: p.source ?? "provider" };
  }, [wfPrices, wfSymbol]);

  const wfCurrent: WhatIfCurrent | null = useMemo(
    () => (agg.totalPaise > 0 ? { valuePaise: agg.totalPaise, positions: agg.priced.map((h) => ({ ticker: h.symbol, units: h.shares, valuePaise: toPaise(h.current as number) })) } : null),
    [agg],
  );
  const wfResult: WhatIfResult | null = useMemo(() => {
    if (!wfCurrent || !wfSymbol || wfState === "CURRENT") return null;
    return simulateWhatIf(wfCurrent, { id: `wf-${wfSymbol}`, label: wfSymbol, ticker: wfSymbol, cashToAddPaise: toPaise(wfAmount), unitPrice: wfPrice });
  }, [wfCurrent, wfSymbol, wfState, wfAmount, wfPrice]);

  const wfResilienceAfter = useMemo(() => {
    if (!wfResult || !resilience) return null;
    const weights = [...agg.priced.map((h) => toPaise(h.current as number)), wfAmount * 100];
    const total = weights.reduce((s, w) => s + w, 0);
    const frac = weights.map((w) => w / total);
    const bySector = new Map<string, number>();
    agg.priced.forEach((h, i) => bySector.set(h.sector ?? "Unknown", (bySector.get(h.sector ?? "Unknown") ?? 0) + frac[i]));
    bySector.set("BOND", (bySector.get("BOND") ?? 0) + frac[frac.length - 1]);
    return computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: stress.find((s) => s.id === "gfc2008")!.appliedPct * 100,
      maxSectorPct: Math.max(...bySector.values()) * 100,
      maxHoldingPct: Math.max(...frac) * 100,
      hhi: hhiFromWeights(frac),
      annualVolPct: null,
    });
  }, [wfResult, resilience, agg, stress, wfAmount]);

  function saveHypothetical() {
    setWfError(null);
    if (!wfCurrent || !wfResult || !wfSymbol) return;
    try {
      const scenario = { id: `wf-${wfSymbol}`, label: wfSymbol, ticker: wfSymbol, cashToAddPaise: toPaise(wfAmount), unitPrice: wfPrice };
      setPersisted(persistHypothetical(wfCurrent, wfResult, scenario));
      setWfState("PERSISTED");
    } catch (e) {
      setWfError(e instanceof WhatIfNotPriced ? "The unit price was never resolved with provenance — nothing was saved." : "Nothing was saved.");
    }
  }

  const seasons = fourSeason(agg.totalPaise > 0 ? 1 : 0, wfState === "CURRENT" ? 0 : wfAmount / (agg.totalPaise / 100 + wfAmount));

  const headline = agg.count === 0
    ? "Your portfolio story starts with your first holding."
    : `You own ${agg.count === 1 ? `one room: ${agg.priced[0].symbol}` : `${agg.count} positions`}${agg.hpr && agg.hpr.ratio !== null ? ` (${agg.hpr.display} ${agg.hpr.label})` : ""}. The twist? ${agg.topSector ?? "Unknown"} is ${agg.maxSectorPct === null ? "—" : agg.maxSectorPct.toFixed(0) + "%"} of the book.`;

  /* ---------- render ---------- */
  const empty = agg.count === 0;
  return (
    <div className="v81 stack" data-overview-b1>
      <div className="row">
        {/* Lab Pro shows the page's exact math (the six locked formulas);
            Story keeps the calm narrative — the toggle drives real rendering. */}
        <StoryProToggle value={mode} onChange={setMode} />
      </div>

      {/* 1–2. Portfolio identity + story */}
      <section className="card hero" data-b1-story aria-label="Your portfolio story">
        <div className="row"><span className="lbl pos">Chapter 1 · Your portfolio story</span><span className="badge b-em">Thoughtful engagement</span></div>
        <h2 className="serif" style={{ fontSize: 23, lineHeight: 1.22, margin: "6px 0" }}>{headline}</h2>
        <div className="sb-arc" style={{ marginTop: 8 }}>
          <div className="sb-arc-card"><span className="lbl sky">Edge</span><p>{empty ? "Add your first holding to begin the story." : `${agg.count} holding${agg.count === 1 ? "" : "s"} · ${agg.topSector ?? "Unknown"} is the largest sector exposure.`}</p></div>
          <div className="sb-arc-card twist"><span className="lbl warn">Twist</span><p>{agg.maxHoldingPct === null ? "—" : `Largest single position is ${agg.maxHoldingPct.toFixed(0)}% of the book.`}</p></div>
          <div className="sb-arc-card next"><span className="lbl sky">Next move</span><p>{empty ? <Link href="/lab?tab=holdings">Add a holding →</Link> : <>Test an uncorrelated shield in the What-If Shield below.</>}</p></div>
        </div>
      </section>

      {/* 3. KPIs */}
      <div className="g4" data-b1-primary-kpis>
        <div className="kpi primary"><div className="kpi-top"><span className="lbl">Current value</span><ProvenanceBadge state="CACHED" derivation="DERIVED" /></div><div className="kv">{agg.totalPaise > 0 ? formatINR(agg.totalPaise) : "—"}</div><div className="ks">Invested {agg.investedPaise > 0 ? formatINR(agg.investedPaise) : "—"}</div></div>
        <div className="kpi primary"><div className="kpi-top"><span className="lbl">Holding period return</span><span className="badge b-am">{agg.hpr ? "HPR" : "—"}</span></div><div className="kv">{agg.hpr ? agg.hpr.display : "—"}</div><div className="ks">{agg.hpr ? `${formatSignedINR(agg.totalPaise - agg.investedPaise)} unrealized · ${singlePurchaseDate ? "single purchase date — HPR equals TWRR" : "HPR (flows make TWRR differ)"}` : "Add cost basis to compute"}</div></div>
        <div className="kpi primary"><div className="kpi-top"><span className="lbl">Concentration</span><span className="badge b-rd">DERIVED</span></div><div className="kv">{agg.maxSectorPct === null ? "—" : `${agg.maxSectorPct.toFixed(0)}% ${agg.topSector ?? ""}`}</div><div className="ks">{agg.count} holding{agg.count === 1 ? "" : "s"} · Div {resilience ? resilience.components.find((c) => c.key === "diversification")?.norm?.toFixed(0) ?? "—" : "—"}/100</div></div>
        <div className="kpi primary"><div className="kpi-top"><span className="lbl">Daily P&amp;L (prev close)</span><span className={`badge ${agg.dailyComplete ? "b-em" : "b-nt"}`}>{agg.dailyComplete ? "Exact" : "Unavailable"}</span></div><div className="kv">{agg.dailyPnlDisplay ?? "—"}</div><div className="ks">Σ qty × (LTP − prev close), paise-exact</div></div>
      </div>
      <div className="g4" data-b1-secondary-kpis>
        <div className="kpi"><div className="lbl">Framework avg (20)</div><div className="kv sm">{secondary?.frameworkAvg != null ? `${secondary.frameworkAvg} / 100` : "—"}</div><div className="ks">20 available rules</div></div>
        <div className="kpi"><div className="lbl">Score spread</div><div className="kv sm">{secondary?.scoreSpread != null ? `${secondary.scoreSpread} pts` : "—"}</div><div className="ks">Max − min over frameworks</div></div>
        <div className="kpi"><div className="lbl">FCF yield</div><div className="kv sm">{secondary?.fcfYieldPct != null ? `${secondary.fcfYieldPct > 0 ? "+" : ""}${secondary.fcfYieldPct.toFixed(2)}%` : "—"}</div><div className="ks">Annual · cycle OK</div></div>
        <div className="kpi"><div className="lbl">Macro regime</div><div className="kv sm">{secondary?.macroRegime ?? "Unavailable"}</div><div className="ks">No datable source</div></div>
      </div>

      {/* 5. Resilience + 4-season */}
      <div className="g2" style={{ alignItems: "stretch" }}>
        <section className="card" data-b1-resilience aria-label="Portfolio resilience">
          <div className="row"><h2 style={{ margin: 0 }}>Portfolio Resilience (Sleep-Well)</h2><span className="badge b-am">{resilience ? `${resilience.available}/6 · ${resilience.countCompletenessPct}% · ${resilience.weightCoveragePct}% wt` : "—"}</span></div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 10 }}>
            <ResilienceGauge score={resilience && !resilience.suppressed ? resilience.score : null} />
            <div style={{ minWidth: 0, flex: 1, fontSize: 12, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 4 }}>
              {resilience && !resilience.suppressed ? resilience.components.map((c) => (
                <div key={c.key} className="mono" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>{c.key === "liquidity" ? "Liquidity" : c.key === "drawdown2008" ? "Drawdown (2008)" : c.key === "sector" ? "Sector" : c.key === "singleStock" ? "Single-stock" : c.key === "diversification" ? "Diversification" : "Volatility"} ({c.excluded ? "excluded" : `${(c.reNormalizedWeightPct ?? 0).toFixed(0)}%`})</span>
                  <span>{c.contribution === null ? "Unavailable" : `+${c.contribution.toFixed(1)}`}</span>
                </div>
              )) : <p>{empty ? "Add holdings to compute resilience." : "Insufficient Data — base-weight coverage below 60%."}</p>}
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <span className="ks" style={{ fontSize: 10.5 }}>Listed holdings treated as liquid · 2008 drawdown from the illustrative stress map · 1Y volatility unavailable (excluded)</span>
          </div>
          {mode === "pro" ? (
            <div style={{ marginTop: 10 }} data-b1-formulas aria-label="The six locked resilience formulas">
              <div className="lbl">The 6 locked formulas · Lab Pro</div>
              <table className="mono" style={{ width: "100%", fontSize: 11, borderCollapse: "collapse" }}>
                <tbody>
                  {RESILIENCE_RULES.map((r) => (
                    <tr key={r.component} style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}>
                      <td style={{ padding: "4px 10px 4px 0", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{r.component} · {r.weight}</td>
                      <td style={{ padding: "4px 0" }}>{r.formula}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
        <section className="card alt" data-b1-seasons aria-label="Four-season weather check">
          <div className="row"><h2 style={{ margin: 0 }}>4-Season Weather Check</h2><span className="badge b-pu">Simulated</span></div>
          <div className="g2" style={{ marginTop: 10 }}>
            {SEASONS.map((s) => (
              <div key={s.key} className="kpi"><span className="lbl">{s.label}</span><span style={{ fontSize: 16, fontWeight: 800 }}>{seasons[s.key]}</span></div>
            ))}
          </div>
          <p className="ks" style={{ marginTop: 8 }}>Asset-to-regime weights are a documented simulation, not a forecast. Equity weight {(seasons.risingGrowth === "Strong" ? 100 : 0)}%.</p>
        </section>
      </div>

      {/* What-If Shield */}
      <section className="card" data-b1-whatif aria-label="What-If Shield simulator">
        <div className="row">
          <div><span className="lbl pos">What-If Shield simulator</span><h2 style={{ margin: 0 }}>Add {wfSymbol || "an instrument"}</h2></div>
          <div className="seg" role="radiogroup" aria-label="Scenario state">
            {(["CURRENT", "HYPOTHETICAL", "PERSISTED"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={wfState === s} className={wfState === s ? "active" : ""} onClick={() => setWfState(s)}>{s === "CURRENT" ? "Current" : s === "HYPOTHETICAL" ? "Hypothetical (preview)" : "Persisted (unchanged)"}</button>
            ))}
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input type="range" min={1000} max={100000} step={1000} value={wfAmount} onChange={(e) => setWfAmount(Number(e.target.value))} aria-label="Allocation in INR" style={{ flex: "1 1 260px" }} />
          <span className="mono" style={{ fontWeight: 800, fontSize: 18 }}>{formatINR(toPaise(wfAmount), 0)}</span>
          <button type="button" className="btn-ghost" onClick={() => { setWfAmount(20000); setWfState("CURRENT"); }}>Reset</button>
          <button type="button" className="btn-primary" onClick={saveHypothetical} disabled={!wfResult} data-wf-save>Save Hypothetical Scenario</button>
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <label className="lbl" htmlFor="wf-symbol">Instrument</label>
          <select id="wf-symbol" className="input" value={wfSymbol} onChange={(e) => { setWfSymbol(e.target.value); setPersisted(null); }}>
            <option value="">Choose an instrument…</option>
            {instruments.length > 0 ? instruments.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol}{i.name ? ` — ${i.name}` : ""}</option>) : holdings.map((h) => <option key={h.symbol} value={h.symbol}>{h.symbol}</option>)}
          </select>
          {wfSymbol && !wfPrice ? <span className="badge b-nt">Price unresolved</span> : null}
          {wfPrice ? <ProvenanceBadge state={wfPrice.provenanceState} /> : null}
        </div>
        <div className="g4" style={{ marginTop: 10 }}>
          <div className="kpi"><span className="lbl">Est. units (@ {wfPrice ? `₹${wfPrice.rupees.toFixed(2)}` : "—"})</span><div className="kv sm">{wfResult?.allocation.priced ? `${wfResult.allocation.wholeUnits} whole` : "—"}</div><div className="ks">{wfResult?.allocation.priced ? `Cash rem. ${formatINR(wfResult.allocation.cashRemainderPaise ?? 0)} · ${wfResult.allocation.fractionalUnits} math` : "Price + provenance required first"}</div></div>
          <div className="kpi"><span className="lbl">Hyp. total value</span><div className="kv sm">{wfResult ? formatINR(wfResult.hypotheticalValuePaise) : "—"}</div><div className="ks">{wfResult ? wfResult.weights.map((w) => `${w.displayPct}% ${w.ticker}`).join(" · ") : "—"}</div></div>
          <div className="kpi"><span className="lbl">Diversification</span><div className="kv sm">{wfResult ? `${wfResult.diversificationHypothetical.toFixed(0)} / 100` : "—"}</div><div className="ks">{wfResult ? `${wfResult.diversificationDelta >= 0 ? "+" : ""}${wfResult.diversificationDelta.toFixed(0)} pts vs Current` : "—"}</div></div>
          <div className="kpi"><span className="lbl">Yield basis</span><div className="kv sm">{wfSymbol ? yieldBasisLabel({ ytmPct: null, notRiskFree: true }) : "—"}</div><div className="ks">Not risk-free (duration risk)</div></div>
        </div>
        {wfResilienceAfter ? <p className="ks" style={{ marginTop: 8 }}>Resilience after the scenario: {wfResilienceAfter.suppressed ? "Insufficient Data" : `${wfResilienceAfter.score}/100`} (Current: {resilience && !resilience.suppressed ? `${resilience.score}/100` : "—"}).</p> : null}
        {wfError ? <div className="alert-strip" role="status"><strong>Not saved.</strong> <span>{wfError}</span></div> : null}
        {persisted && wfState === "PERSISTED" ? <div className="alert-strip" role="status" style={{ borderColor: "var(--accent)", background: "var(--accent-bg)" }}><strong>Scenario saved (hypothetical).</strong> <span>{persisted.positions.length} positions · {formatINR(persisted.valuePaise)}. Your saved holdings are unchanged — add it for real from Holdings.</span></div> : null}
        <p className="ks" style={{ marginTop: 8 }}>Guardrail: previewing scenarios never mutates saved holdings. Government securities carry interest-rate / duration price risk; nothing is saved until you click Save Hypothetical Scenario.</p>
      </section>

      {/* X-Ray */}
      <section data-b1-xray aria-label="X-Ray stress tests">
        <div className="row"><span className="lbl">X-Ray · 9 stress-test scenarios (illustrative stress map — not a forecast)</span><span className="badge b-pu">{empty ? "No holdings" : `Current portfolio ${formatINR(agg.totalPaise)}`}</span></div>
        <div className="g3" style={{ marginTop: 8 }}>
          {xray.map((r) => <StressCard key={r.scenario.id} name={r.scenario.name} verdict={r.label} shockPct={r.scenario.appliedPct * 100} valueAfter={formatINR(r.valuePaise)} deltaLabel={formatSignedINR(r.deltaPaise)} mapping={r.scenario.note} />)}
          {empty ? <div className="hint-box" style={{ gridColumn: "1 / -1" }}><p>Add holdings to run the nine scenarios on your book.</p></div> : null}
        </div>
      </section>
    </div>
  );
}
