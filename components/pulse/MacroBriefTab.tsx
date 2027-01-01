"use client";

/**
 * The Macro & Brief tab (token: pulse-macro-deals-evidence, PR 3 of 3)
 * — the locked mockup's TAB 4, rebuilt on the broadsheet theme.
 *
 * The split the design locks: (a) the ANNUAL structural baseline table
 * (World Bank, each row tagged ANNUAL OK from its own stored
 * observation); (b) the HIGH-FREQUENCY indicators table in its honest
 * withdrawn state — monthly rows await a datable release, the India
 * 10Y G-Sec row reuses the ONE yield-curve verdict (lib/pulse/
 * yieldCurve — the bond lane's presentation states, no second state
 * machine) so a months-old print renders STALE with its last-held
 * value; (c) the US 3M–30Y vs India 10Y SVG — theme-aware, the India
 * point as the STALE diamond with its label, US points carrying their
 * observation dates; (d) the USD/INR shock slider whose base spot is
 * READ from the observed snapshot (never a hardcoded level — the
 * honest unavailable state when unobserved); (e) the 4-column archival
 * morning brief tagged STATIC REFERENCE, the Friedman sentence rendered
 * exactly once.
 *
 * v7 (token: pulse-v7-tables-explorers): the FX shock slider gains its
 * scenario preset pills (`#fxScenarioPills` — Base / Stronger INR / Mild
 * Drift / Stress / Tail Risk) that move the slider, while the active pill
 * follows the slider's own value; the yield-curve points carry a computed
 * `data-toast` (tenor, yield, state and observation date from the point
 * itself) on keyboard-reachable targets; the personal trigger checklist and
 * the archival brief are the panel's skim-hidden blocks, where the mockup
 * marks them. The mockup places no marginalia in this panel.
 *
 * Deterministic: no clock in render (nowMs arrives as a prop), no
 * randomness, pure derivations over the observed payloads.
 */
import { useEffect, useMemo, useState } from "react";
import { ScrollRegion } from "./ScrollRegion";
import { getDailyBrief } from "@/data/economyPlus/macroData";
import { activeScenario, fxShock, FX_SCENARIO_PRESETS, FX_SHOCK_RANGE } from "@/lib/pulse/fxShock";
import {
  annualBaselineRows,
  archivalBriefColumns,
  formatObsDate,
  highFrequencyRows,
  macroBriefStory,
  type MacroIndicatorLike,
  type WbPanelLike,
} from "@/lib/pulse/macroBrief";
import { buildYieldCurve, type QuoteLike, US_TENOR_SYMBOLS } from "@/lib/pulse/yieldCurve";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { macroPanels } from "@/lib/pulse/storyboardPanels";
import "../../app/pulse/pulse-v7-tables.css";

/** The structural slice of the published sensitivity matrix the panel reads. */
interface FxMatrixEntry {
  sector: string;
  revenueExposure: string;
  costExposure: string;
  inrDepreciation1pct: number;
  inrAppreciation1pct: number;
  netBias: string;
}

export interface MacroBriefTabProps {
  /** The freshness-filtered monthly indicators (the page's MACRO_INDICATORS_LIVE). */
  indicators: readonly MacroIndicatorLike[];
  /** The World Bank annual payload; null until resolved. */
  wbMacro: WbPanelLike | null;
  /** True once the World Bank fetch settled (observed or failed). */
  wbDone: boolean;
  /** The yield-tenor quotes (the page's single /api/prices fetch for tenors). */
  yieldQuotes: Record<string, QuoteLike | undefined> | null;
  /** One clock read per mount (never read during render). */
  nowMs: number;
  /** The published Currency Sensitivity Matrix (heuristic, labelled). */
  fxMatrix: readonly FxMatrixEntry[];
  /** The observed USD/INR level — the slider's base; null when unobserved. */
  fxBase: number | null;
  /** The base observation's own stamp, when disclosed. */
  fxBaseObservedAt?: string | null;
  /** False while the macro regime is not established (monthly prints unsourced). */
  regimeEstablished: boolean;
  /** The breadth payload — the steelman's sector-leadership read (v7 pass). */
  breadth: { sectors?: ReadonlyArray<{ sector: string; changePct?: number | null; last?: number | null; low?: number | null; high?: number | null }> | null } | null;
  /** The block-deals payload — the cautious case's flow-skew read (v7 pass). */
  blocks: { deals?: ReadonlyArray<{ changePct?: number | null }> | null; count?: number | null } | null;
  /** The page's quote snapshot — the cautious case's oil read (v7 pass). */
  prices: Record<string, { changePercent24h?: number | null } | undefined> | null;
}

const TENOR_SLOT: Record<string, number> = Object.fromEntries(
  US_TENOR_SYMBOLS.map((t, i) => [t.tenor, 128 + i * 132]),
);

export function MacroBriefTab({
  indicators,
  wbMacro,
  wbDone,
  yieldQuotes,
  nowMs,
  fxMatrix,
  fxBase,
  fxBaseObservedAt,
  regimeEstablished,
  breadth,
  blocks,
  prices,
}: MacroBriefTabProps) {
  const annualRows = useMemo(() => annualBaselineRows(wbMacro), [wbMacro]);
  const curve = useMemo(() => buildYieldCurve(yieldQuotes, nowMs), [yieldQuotes, nowMs]);
  const hfRows = useMemo(() => highFrequencyRows(indicators, curve.in10y), [indicators, curve.in10y]);
  const annualObserved = annualRows.filter((r) => r.observed).length;
  const annualYear = annualRows.reduce<number | null>(
    (best, r) => (r.observed && r.year !== null && (best === null || r.year > best) ? r.year : best),
    null,
  );
  const story = macroBriefStory({ annualObserved, annualYear, regimeEstablished });
  const briefColumns = useMemo(() => archivalBriefColumns(getDailyBrief()), []);

  const [shock, setShock] = useState(0);
  // the ONE shock computation (lib/pulse/fxShock) — impacts and the shocked
  // level derive from the same call, never a second formula.
  const fx = useMemo(() => fxShock(fxMatrix, shock, fxBase), [fxMatrix, shock, fxBase]);
  const fxRows = useMemo(
    () => fxMatrix.map((m, i) => ({ ...m, impact: fx.impacts[i] })),
    [fxMatrix, fx],
  );
  const shockedUsdInr = fx.shockedUsdInr;

  // ── the yield figure's computed caption text (every date from the points) ──
  const usDates = Array.from(
    new Set(curve.us.map((p) => formatObsDate(p.observedAt)).filter((d): d is string => d !== null)),
  );
  const indiaDate = formatObsDate(curve.in10y?.observedAt ?? null);
  const usDateNote =
    usDates.length === 1
      ? `cached ${usDates[0]}`
      : usDates.length > 1
        ? `observed ${usDates[0]}–${usDates[usDates.length - 1]}`
        : "no observation stamp";
  const slopeBps = curve.slope2s10s !== null ? Math.round(curve.slope2s10s * 100) : null;

  // v7 McCloud pass: the Macro 3-panel storyboard (Structural Annual →
  // Yield Curve → Withheld Monthly), every input from the observed payloads.
  const observedAnnual = annualRows.filter((r) => r.observed);
  const storyboardPanels = macroPanels({
    annual: observedAnnual.map((r) => ({ label: r.label, value: r.valueText })),
    us10y: {
      yieldPct: curve.us.find((p) => p.tenor === "10Y")?.yieldPct ?? null,
      slopeBps,
    },
    in10yState: curve.in10y?.state ?? null,
    withdrawnCount: hfRows.length,
  });

  // ── v7 Act III: the steelman cases and the personal trigger checklist —
  // every level quoted is an OBSERVED value from this snapshot; the
  // checkbox state is local to the browser (a personal read, never a
  // sourced fact). No prescriptive language — a description of what the
  // observed tape shows (the PULSE-ADVICE contract).
  const sectorLeadership = (() => {
    const rows = (breadth?.sectors ?? []).filter((r) => r.sector !== "NIFTY 50");
    const observed = rows.filter((r) => typeof r.changePct === "number");
    if (observed.length === 0) return null;
    const advancing = observed.filter((r) => (r.changePct as number) > 0);
    const top = observed.reduce(
      (best, r) => ((r.changePct as number) > (best.changePct as number) ? r : best),
      observed[0],
    );
    return { advancing: advancing.length, total: observed.length, topName: top.sector, topPct: top.changePct as number };
  })();
  const wtiChange = (() => {
    const e = prices?.["WTI"];
    return typeof e?.changePercent24h === "number" && Number.isFinite(e.changePercent24h) ? e.changePercent24h : null;
  })();
  const spxChange = (() => {
    const e = prices?.["SPX"];
    return typeof e?.changePercent24h === "number" && Number.isFinite(e.changePercent24h) ? e.changePercent24h : null;
  })();
  const niftyChange = (() => {
    const row = (breadth?.sectors ?? []).find((r) => r.sector === "NIFTY 50");
    return typeof row?.changePct === "number" ? row.changePct : null;
  })();
  const distCount = (blocks?.deals ?? []).filter((d) => (d.changePct ?? 0) < 0).length;
  const dealCount = blocks?.deals?.length ?? 0;
  const us10yPct = curve.us.find((p) => p.tenor === "10Y")?.yieldPct ?? null;

  const steelmanBull: Array<{ head: string; body: string }> = [];
  if (sectorLeadership) {
    steelmanBull.push({
      head: "Observed sector leadership:",
      body: `${sectorLeadership.advancing} of ${sectorLeadership.total} NSE sectors carry an observed gain (${sectorLeadership.topName} ${(sectorLeadership.topPct > 0 ? "+" : "−")}${Math.abs(sectorLeadership.topPct).toFixed(2)}% leads).`,
    });
  }
  if (annualObserved > 0) {
    steelmanBull.push({
      head: "Structural base observed:",
      body: `${annualObserved} annual World Bank series${annualYear !== null ? ` (statistical year ${annualYear})` : ""} carry values — the long-horizon baseline, labelled ANNUAL OK.`,
    });
  }
  if (spxChange !== null && niftyChange !== null && spxChange < 0 && niftyChange > spxChange) {
    steelmanBull.push({
      head: "Low-correlation session:",
      body: `Nifty 50 ${niftyChange > 0 ? "+" : "−"}${Math.abs(niftyChange).toFixed(2)}% against S&P 500 ${(spxChange > 0 ? "+" : "−")}${Math.abs(spxChange).toFixed(2)}% — India held its own tape while US equities repriced.`,
    });
  }
  if (steelmanBull.length === 0) {
    steelmanBull.push({ head: "Withheld:", body: "No observed reading supports a constructive clause in this snapshot — nothing is estimated." });
  }

  const steelmanBear: Array<{ head: string; body: string }> = [];
  if (us10yPct !== null) {
    steelmanBear.push({ head: "Firm US yields observed:", body: `US 10Y at ${us10yPct.toFixed(2)}% keeps discount rates elevated${wtiChange !== null && wtiChange > 0 ? ` alongside WTI ${(wtiChange > 0 ? "+" : "−")}${Math.abs(wtiChange).toFixed(2)}%` : ""}.` });
  } else if (wtiChange !== null) {
    steelmanBear.push({ head: "Oil move observed:", body: `WTI ${(wtiChange > 0 ? "+" : "−")}${Math.abs(wtiChange).toFixed(2)}% — sustained moves raise India margin watchpoints.` });
  }
  if (dealCount > 0 && distCount === dealCount) {
    steelmanBear.push({ head: "Institutional distribution observed:", body: `${distCount} of ${dealCount} block prints closed lower — the flow tag reads Distribution on both.` });
  }
  steelmanBear.push({
    head: "Withheld inputs:",
    body: `${hfRows.length} monthly series (CPI/WPI/RBI Repo) stay withheld until a datable print lands — no regime call is made from them.`,
  });

  // the personal trigger checklist — four observed-level watch items
  const falsifyItems: Array<{ id: string; text: string }> = [
    { id: "fx", text: `USD/INR breaks above its observed base${fxBase !== null ? ` (${fxBase.toFixed(4)})` : ""} — the FX shock simulator's flip level.` },
    { id: "cpi", text: "A datable monthly CPI / WPI / RBI Repo print lands — the withheld regime inputs resolve." },
    { id: "flow", text: dealCount > 0 ? `The block-deal flow skew flips from ${distCount} of ${dealCount} distribution prints toward accumulation.` : "A block-deal print lands and its flow direction becomes observable." },
    { id: "in10y", text: curve.in10y?.state === "STALE" ? "India 10Y G-Sec gets a fresh observation — the STALE verdict re-evaluates against the US curve." : "India 10Y G-Sec's freshness state changes — the spread read re-evaluates." },
  ];
  const [falsifyChecked, setFalsifyChecked] = useState<ReadonlySet<string>>(new Set());
  const toggleFalsify = (id: string) => {
    setFalsifyChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { window.localStorage.setItem("rishi_pulse_falsify_v1", JSON.stringify([...next])); } catch {}
      return next;
    });
  };
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("rishi_pulse_falsify_v1");
      if (raw) setFalsifyChecked(new Set(JSON.parse(raw) as string[]));
    } catch {}
  }, []);
  const spreadBps = curve.indiaUsSpread !== null ? Math.round(curve.indiaUsSpread * 100) : null;

  return (
    <section className="pb-macro" aria-label="Macro and morning brief">
      <div className="pb-dateline">
        <span className="pb-mono">Macro &amp; Morning Brief</span>
        <span className={`pb-tag ${regimeEstablished ? "pb-tag-cached" : "pb-tag-stale"}`}>
          {regimeEstablished ? "Monthly Regime Established" : "Monthly Regime Unsourced"}
        </span>
        {annualYear !== null && (
          <span className="pb-tag pb-tag-cached">World Bank {annualYear} OK</span>
        )}
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* v7 McCloud pass: the 3-panel Macro rhythm (Structural Annual →
          Yield Curve → Withheld Monthly), each input observed. */}
      <Storyboard3 label="Macro framework in three visual panels" panels={storyboardPanels} />

      {/* ── ACT I (v7 McCloud pacing): What's Firm — the structural base
          versus the withdrawn monthly prints. ── */}
      <div className="pb-act-gutter" style={{ marginTop: 20 }}>
        <div>
          <span className="pb-act-label">Act I</span>
          <h2 className="pb-act-title">What&rsquo;s Firm — Structural Base vs. Withdrawn Prints</h2>
        </div>
        <span className="pb-act-note">Annual data stands; monthly regime calls stay withheld</span>
      </div>

      <div className="pb-split-2 pb-rule-top" style={{ borderTop: "none", paddingTop: 0 }}>
        <div>
          <h3 className="pb-h3">Annual structural baseline (India)</h3>
          <p className="pb-mute" style={{ fontSize: 13.5 }}>
            Source: World Bank annual series · latest statistical year shown
          </p>
          {annualRows.length > 0 ? (
            <ScrollRegion label="Annual structural baseline table">
              <table className="pb-table">
                <thead>
                  <tr>
                    <th>Indicator</th>
                    <th className="r">Value</th>
                    <th>Year</th>
                    <th>Cycle Status</th>
                  </tr>
                </thead>
                <tbody>
                  {annualRows.map((r) => (
                    <tr key={r.code}>
                      <td>
                        <strong>{r.label}</strong>
                      </td>
                      <td className="r pb-mono">{r.valueText}</td>
                      <td className="pb-mono">{r.year ?? "—"}</td>
                      <td>
                        {r.observed ? (
                          <span className="pb-tag pb-tag-cached">Annual OK</span>
                        ) : (
                          <span className="pb-tag pb-tag-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          ) : wbDone ? (
            <p className="pb-p">
              Annual World Bank indicators unavailable right now — nothing is shown rather than
              made-up numbers.
            </p>
          ) : null}
        </div>

        <div className="pb-side">
          <h3 className="pb-h3">High-frequency indicators (withdrawn)</h3>
          <p className="pb-mute" style={{ fontSize: 13.5 }}>
            Withheld until a datable in-cycle observation lands — never estimated.
          </p>
          <ScrollRegion label="High-frequency indicators table">
            <table className="pb-table">
              <thead>
                <tr>
                  <th>Indicator</th>
                  <th>Last Held</th>
                  <th>Disposition</th>
                </tr>
              </thead>
              <tbody>
                {hfRows.map((r) => (
                  <tr key={r.label}>
                    <td>
                      <strong>{r.label}</strong>
                    </td>
                    <td className="pb-mono">{r.lastHeld}</td>
                    <td>
                      <span
                        className={`pb-tag ${
                          r.dispositionState === "stale"
                            ? "pb-tag-stale"
                            : r.dispositionState === "cached"
                              ? "pb-tag-cached"
                              : "pb-tag-muted"
                        }`}
                      >
                        {r.dispositionText}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </div>
      </div>

      {/* ── (c) the yield curve: US 3M–30Y vs the India 10Y diamond ── */}
      {/* ── ACT II (v7 McCloud pacing): What's Tense — the rate curve and
          the USD/INR stress test. ── */}
      <div className="pb-act-gutter">
        <div>
          <span className="pb-act-label">Act II</span>
          <h2 className="pb-act-title">What&rsquo;s Tense — Rate Curve &amp; USD/INR Stress Test</h2>
        </div>
        <span className="pb-act-note">The curve carries its own stamps · FX shocks simulated</span>
      </div>
      <div className="pb-sec-rule-hair">
        <p className="pb-fig-title">
          {curve.us.length === 0 && !curve.in10y
            ? "Sovereign yield curve — no observation in the current payload"
            : `US Treasury curve${
                slopeBps !== null
                  ? ` ${slopeBps >= 0 ? "slopes upward" : "inverts"} (${slopeBps >= 0 ? "+" : "−"}${Math.abs(slopeBps)} bps)`
                  : ""
              }; India 10Y ${
                curve.in10y === null
                  ? "not observed"
                  : curve.in10y.state === "STALE"
                    ? "flagged stale"
                    : "observed"
              }`}
        </p>
        {curve.us.length === 0 && !curve.in10y ? (
          <p className="pb-p">
            No sovereign yield observation in the current payload — nothing is estimated. The curve
            renders when the tenor quotes land.
          </p>
        ) : (
          <svg
            viewBox="0 0 760 310"
            width="100%"
            role="group"
            aria-label="US Treasury yield curve versus India 10Y G-Sec"
            style={{ display: "block" }}
          >
            {(() => {
              // The y band: the locked 4–7% grid, expanded to cover any
              // observed yield (a value outside the band is never clamped).
              const values = [
                ...curve.us.map((p) => p.yieldPct),
                ...(curve.in10y ? [curve.in10y.yieldPct] : []),
              ];
              const lo = Math.min(4, Math.floor(Math.min(...values)));
              const hi = Math.max(7, Math.ceil(Math.max(...values)));
              const yFor = (v: number) => 252 - ((v - lo) / (hi - lo)) * 216;
              const gridlines: number[] = [];
              for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) gridlines.push(k);
              return (
                <>
                  {gridlines.map((k) => (
                    <g key={`gl${k}`}>
                      <line x1={76} y1={yFor(k)} x2={700} y2={yFor(k)} stroke="var(--pb-hair)" strokeDasharray="3 3" />
                      <text x={64} y={yFor(k) + 4} textAnchor="end" fontSize="12.5" fill="var(--pb-mute)" fontFamily="var(--pb-mono)">
                        {k.toFixed(1)}%
                      </text>
                    </g>
                  ))}
                  {US_TENOR_SYMBOLS.map((t) => (
                    <text
                      key={`xl${t.tenor}`}
                      x={TENOR_SLOT[t.tenor]}
                      y={278}
                      textAnchor="middle"
                      fontSize="12.5"
                      fill={t.tenor === "10Y" ? "var(--pb-ink)" : "var(--pb-mute)"}
                      fontWeight={t.tenor === "10Y" ? 500 : 400}
                      fontFamily="var(--pb-mono)"
                    >
                      {t.tenor}
                    </text>
                  ))}
                  {/* the US curve line + points, each with its observation date */}
                  {curve.us.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="var(--pb-accent)"
                      strokeWidth="3"
                      points={curve.us.map((p) => `${TENOR_SLOT[p.tenor]},${yFor(p.yieldPct)}`).join(" ")}
                    />
                  )}
                  {curve.us.map((p, i) => {
                    const cx = TENOR_SLOT[p.tenor];
                    const cy = yFor(p.yieldPct);
                    // the toast names the point's own print, state and stamp (computed, never typed)
                    const toast = `US ${p.tenor} Treasury: ${p.yieldPct.toFixed(2)}% (${p.state} · ${formatObsDate(p.observedAt) ?? "no observation stamp"})`;
                    return (
                      <g key={p.symbol} className="pb-svg-hover" tabIndex={0} role="button" data-toast={toast} aria-label={toast}>
                        <title>{`US ${p.tenor}: ${p.yieldPct.toFixed(2)}% · observed ${formatObsDate(p.observedAt) ?? "—"}`}</title>
                        <circle cx={cx} cy={cy} r={5} fill="var(--pb-accent)" />
                        <text
                          x={cx}
                          y={i % 2 === 0 ? cy - 14 : cy + 28}
                          textAnchor="middle"
                          fontSize="12.5"
                          fill="var(--pb-accent-text)"
                          fontFamily="var(--pb-mono)"
                        >
                          {p.yieldPct.toFixed(2)}%
                        </text>
                      </g>
                    );
                  })}
                  {/* the India 10Y point: the diamond marker carrying its own state */}
                  {curve.in10y && (
                    (() => {
                      const cx = TENOR_SLOT["10Y"];
                      const cy = yFor(curve.in10y!.yieldPct);
                      const us10 = curve.us.find((p) => p.tenor === "10Y");
                      const toast = `India 10Y G-Sec: ${curve.in10y!.yieldPct.toFixed(2)}% (${curve.in10y!.state} · ${formatObsDate(curve.in10y!.observedAt) ?? "no observation stamp"}${curve.in10y!.source ? ` · ${curve.in10y!.source}` : ""})`;
                      return (
                        <>
                          <title>{`India 10Y: ${curve.in10y!.yieldPct.toFixed(2)}% · ${curve.in10y!.state} · observed ${formatObsDate(curve.in10y!.observedAt) ?? "—"}${curve.in10y!.source ? ` · ${curve.in10y!.source}` : ""}`}</title>
                          {us10 && spreadBps !== null && (
                            <>
                              <line
                                x1={cx}
                                y1={Math.min(cy, yFor(us10.yieldPct))}
                                x2={cx}
                                y2={Math.max(cy, yFor(us10.yieldPct))}
                                stroke="var(--pb-stale)"
                                strokeWidth="1.5"
                                strokeDasharray="4 3"
                              />
                              <text
                                x={cx + 12}
                                y={(cy + yFor(us10.yieldPct)) / 2 + 4}
                                fontSize="12.5"
                                fontWeight="500"
                                fill="var(--pb-stale)"
                                fontFamily="var(--pb-mono)"
                              >
                                Spread {spreadBps >= 0 ? "+" : "−"}{Math.abs(spreadBps)} bps
                              </text>
                            </>
                          )}
                          <g className="pb-svg-hover" tabIndex={0} role="button" data-toast={toast} aria-label={toast}>
                          <polygon
                            points={`${cx},${cy - 8} ${cx + 8},${cy} ${cx},${cy + 8} ${cx - 8},${cy}`}
                            fill="var(--pb-stale)"
                          />
                          </g>
                          <text
                            x={cx - 16}
                            y={cy + 4}
                            textAnchor="end"
                            fontSize="12.5"
                            fontWeight="500"
                            fill="var(--pb-stale)"
                            fontFamily="var(--pb-mono)"
                          >
                            IN 10Y: {curve.in10y!.yieldPct.toFixed(2)}% ({curve.in10y!.state})
                          </text>
                        </>
                      );
                    })()
                  )}
                  <text x={76} y={302} fontSize="12" fill="var(--pb-mute)" fontFamily="var(--pb-sans)">
                    {curve.us.length > 0 || curve.in10y
                      ? `US 3M–30Y ${usDateNote}${
                          slopeBps !== null ? ` · 2s10s ${slopeBps >= 0 ? "+" : "−"}${Math.abs(slopeBps)} bps (${slopeBps >= 0 ? "upward" : "inverted"})` : ""
                        }${
                          curve.in10y
                            ? ` · India 10Y observed ${indiaDate ?? "—"} (${curve.in10y.state}${curve.in10y.source ? `, ${curve.in10y.source}` : ""}) — not mislabelled cached`
                            : ""
                        }`
                      : ""}
                  </text>
                </>
              );
            })()}
          </svg>
        )}
        <p className="pb-figcaption">
          US tenors carry their own observation stamps; the India 10Y G-Sec is marked with the bond
          lane&apos;s verdict (STALE when the observation is past its freshness budget) rather than
          mislabelled CACHED. Yields are percent per annum.
        </p>
      </div>

      {/* ── (d) the USD/INR shock simulator — HEURISTIC, base from the snapshot ── */}
      <div className="pb-sim-panel">
        <div className="pb-sim-header">
          <div>
            <h3 className="pb-h3" style={{ margin: 0 }}>
              Interactive FX Impact — USD/INR Shock{" "}
              <span className="pb-tag pb-tag-sim">HEURISTIC</span>
            </h3>
            <p className="pb-mute" style={{ fontSize: 13, margin: "2px 0 0" }}>
              {fxBase === null
                ? "The simulator needs an observed USD/INR base spot."
                : `Slide to test a rupee move against base spot ${fxBase.toFixed(4)}${fxBaseObservedAt ? ` (observed ${formatObsDate(fxBaseObservedAt) ?? "—"})` : ""} (positive % = weaker INR). SIMULATED heuristic — not a forecast.`}
            </p>
          </div>
          {fxBase !== null && (
            <div className="pb-mono" style={{ fontSize: 18, fontWeight: 500 }}>
              Shock: <span id="fxShockPct">{shock > 0 ? "+" : ""}
              {shock.toFixed(1)}%</span> → <strong id="fxShockSpot">{shockedUsdInr !== null ? shockedUsdInr.toFixed(4) : "—"}</strong>
            </div>
          )}
        </div>
        {fxBase === null ? (
          <p className="pb-p" style={{ margin: 0 }}>
            USD/INR spot not observed right now — the shock simulator stays unavailable rather than
            estimating a base spot. Nothing here is simulated until a level is observed.
          </p>
        ) : (
          <>
            {/* v7: the scenario presets drive the slider; the active pill follows the slider's value */}
            <div className="pb-pill-row pb-fx-pills" id="fxScenarioPills" role="group" aria-label="FX shock scenarios">
              {FX_SCENARIO_PRESETS.map((p) => (
                <button
                  key={p.shockPct}
                  type="button"
                  className={`pb-pill ${activeScenario(shock) === p.shockPct ? "active" : ""}`}
                  data-shock={p.shockPct}
                  aria-pressed={activeScenario(shock) === p.shockPct}
                  onClick={() => setShock(p.shockPct)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              type="range"
              className="pb-shock-slider"
              min={FX_SHOCK_RANGE.min}
              max={FX_SHOCK_RANGE.max}
              step={FX_SHOCK_RANGE.step}
              value={shock}
              onChange={(e) => setShock(Number(e.target.value))}
              aria-label="USD/INR percentage shock"
            />
            <ScrollRegion label="FX shock sector impacts">
              <table className="pb-table">
                <thead>
                  <tr>
                    <th>Sector</th>
                    <th>USD Revenue</th>
                    <th>USD Cost</th>
                    <th className="r">Est. EPS Impact</th>
                    <th>Sensitivity</th>
                  </tr>
                </thead>
                <tbody>
                  {fxRows.map((r) => {
                    const imp = r.impact.impactPct;
                    const cls = imp > 0.05 ? "pb-up" : imp < -0.05 ? "pb-down" : "pb-mute";
                    return (
                      <tr key={r.sector}>
                        <td>
                          <strong>{r.sector}</strong>
                        </td>
                        <td>{r.revenueExposure}</td>
                        <td>{r.costExposure}</td>
                        <td className={`r pb-mono ${cls}`}>
                          {imp > 0 ? "+" : imp < 0 ? "−" : ""}
                          {Math.abs(imp).toFixed(2)}%
                        </td>
                        <td className="pb-mute">{r.netBias}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollRegion>
            <p className="pb-mute" style={{ fontSize: 12, margin: "10px 0 0" }}>
              HEURISTIC / SIMULATED — impacts scale each sector&apos;s published ±1% INR sensitivity
              (an editorial estimate) linearly with the slider. They are not measured elasticities
              and not a forecast.
            </p>
          </>
        )}
      </div>

      {/* ── ACT III (v7 McCloud pacing): What Flips the Read — both sides
          of the observed tape and a personal trigger checklist. DERIVED
          SNAPSHOT: generated from observed readings only — informational,
          not advice. ── */}
      <div className="pb-act-gutter">
        <div>
          <span className="pb-act-label">Act III</span>
          <h2 className="pb-act-title">What Flips the Read — Both Sides &amp; Trigger Checklist</h2>
        </div>
        <span className="pb-act-note">Derived snapshot · informational, not advice</span>
      </div>

      <div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <span className="pb-tag pb-tag-sim">DERIVED SNAPSHOT</span>
          <span className="pb-mute" style={{ fontSize: 12 }}>
            Generated from observed snapshot readings only — informational, not investment advice.
          </span>
        </div>
        <div className="pb-split-2">
          <div className="pb-steelman">
            <h3 className="pb-h3" style={{ color: "var(--pb-up)", margin: 0 }}>
              Constructive Case (Observed Evidence)
            </h3>
            <ul className="pb-steelman-list">
              {steelmanBull.map((li, i) => (
                <li key={i}>
                  <strong>{li.head}</strong> {li.body}
                </li>
              ))}
            </ul>
          </div>
          <div className="pb-steelman pb-steelman-bear">
            <h3 className="pb-h3" style={{ color: "var(--pb-down)", margin: 0 }}>
              Cautious Case &amp; Flip Triggers
            </h3>
            <ul className="pb-steelman-list">
              {steelmanBear.map((li, i) => (
                <li key={i}>
                  <strong>{li.head}</strong> {li.body}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* the personal trigger checklist — the CHECK state is local to this
            browser (a personal read, never a sourced fact); the trigger
            LEVELS are the observed values stated beside them. */}
        <div className="pb-falsify-box deep-only">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <span className="pb-mono" style={{ fontSize: 11, fontWeight: 500, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--pb-stale)" }}>
              What Would Change This Read? · Personal Trigger Checklist
            </span>
            <span className="pb-mono pb-mute" style={{ fontSize: 11.5 }}>
              {falsifyChecked.size} / {falsifyItems.length} checked
            </span>
          </div>
          <div className="pb-falsify-list">
            {falsifyItems.map((f) => (
              <label key={f.id} className={`pb-falsify-item${falsifyChecked.has(f.id) ? " checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={falsifyChecked.has(f.id)}
                  onChange={() => toggleFalsify(f.id)}
                />
                <span>
                  {f.text}
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* ── (e) the archival morning brief — STATIC REFERENCE (skim-hidden) ── */}
      <div className="pb-sec-rule-hair deep-only">
        <h3 className="pb-h3">
          Archival morning brief{" "}
          <span className="pb-tag pb-tag-muted">STATIC REFERENCE</span>
        </h3>
        <div className="pb-cols-4">
          {briefColumns.map((c) => (
            <div key={c.title}>
              <h4 className="pb-col-h">{c.title}</h4>
              <p className="pb-p">{c.content}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
