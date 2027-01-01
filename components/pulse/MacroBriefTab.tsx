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
 * Deterministic: no clock in render (nowMs arrives as a prop), no
 * randomness, pure derivations over the observed payloads.
 */
import { useEffect, useMemo, useState } from "react";
import { ScrollRegion } from "./ScrollRegion";
import { Storyboard3, splitDiagram, zeroDiagram } from "./Storyboard3";
import { getDailyBrief } from "@/data/economyPlus/macroData";
import { fxShock, FX_SHOCK_RANGE } from "@/lib/pulse/fxShock";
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
import { macroSteelman } from "@/lib/pulse/macroSteelman";
import { dealsFace, type BlocksPayload } from "@/lib/pulse/dealsFace";
import { quoteChangePct, type StoryQuote } from "@/lib/pulse/overviewStory";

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
  /** The breadth payload slice — Act III's steelman breadth leg (v7). */
  breadth?: { sectors?: Array<{ sector: string; changePct?: number | string | null }> | null } | null;
  /** The block-deal window payload — Act III's flow leg (v7). */
  blocks?: BlocksPayload | null;
  /** The quote snapshot — WTI's observed day change for the cautious case (v7). */
  prices?: Record<string, StoryQuote> | null;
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
  const spreadBps = curve.indiaUsSpread !== null ? Math.round(curve.indiaUsSpread * 100) : null;

  // ── v7 storyboard + Act III derivations (token: pulse-v7-storyboard) ──
  // The strip and the steelman read the SAME observed payloads this tab
  // already renders; every leg withholds when its input is unobserved.
  const gdpRowSb = annualRows.find((r) => /GDP Growth/i.test(r.label)) ?? null;
  const wtiPctSb = quoteChangePct(prices?.["WTI"] ?? null);
  const dealsFaceSb = dealsFace(blocks);
  const steel = macroSteelman({
    sectors: Array.isArray(breadth?.sectors) ? breadth.sectors : [],
    annualObserved,
    annualTotal: annualRows.length,
    annualYear,
    gdpText: gdpRowSb?.observed ? gdpRowSb.valueText : null,
    us10yPct: curve.us.find((p) => p.tenor === "10Y")?.yieldPct ?? null,
    us10yState: curve.us.find((p) => p.tenor === "10Y")?.state ?? null,
    wtiPct: wtiPctSb,
    usdInr: fxBase,
    slopeBps,
    dealTotal: dealsFaceSb.totalDeals,
    distributionCount: dealsFaceSb.distributionCount,
  });
  // The checklist persists locally (the Overview lens's storage pattern);
  // the first render is all-unchecked so SSR and hydration agree.
  const [falsifyDone, setFalsifyDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("pulse.macroFalsify.v1");
      if (raw) {
        const arr: unknown = JSON.parse(raw);
        if (Array.isArray(arr)) setFalsifyDone(arr.filter((x): x is string => typeof x === "string"));
      }
    } catch {}
  }, []);
  const toggleFalsify = (id: string) => {
    setFalsifyDone((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem("pulse.macroFalsify.v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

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

      {/* v7 Scott McCloud opening strip — the macro session in three panels:
          the structural base, the rate curve, the withdrawn monthly prints. */}
      <Storyboard3
        label="Macro framework in three visual panels"
        panels={[
          {
            kicker: "Structural Base",
            stat: gdpRowSb?.observed ? gdpRowSb.valueText : "—",
            statClass: gdpRowSb?.observed ? "pb-up" : "pb-mute",
            copy:
              annualObserved > 0
                ? `${annualObserved} of ${annualRows.length} annual rows observed${
                    annualYear !== null ? ` (World Bank ${annualYear})` : ""
                  }.`
                : "No annual World Bank observation in the current payload — nothing is estimated.",
            diagram:
              annualRows.length > 0 && annualObserved > 0
                ? splitDiagram((annualObserved / annualRows.length) * 100, "up")
                : null,
          },
          {
            kicker: "Yield Curve",
            stat: slopeBps !== null ? `${slopeBps >= 0 ? "+" : "−"}${Math.abs(slopeBps)} bps` : "—",
            statClass: slopeBps === null ? "pb-mute" : slopeBps >= 0 ? "pb-up" : "pb-down",
            copy:
              slopeBps !== null
                ? `US 2s10s slope on the observed tenor stamps${curve.in10y ? `; India 10Y ${curve.in10y.state}` : ""}.`
                : "The US 2s10s slope needs the observed 2Y and 10Y points.",
            diagram: zeroDiagram(slopeBps === null ? null : slopeBps / 100),
          },
          {
            kicker: "Withheld Monthly",
            stat: curve.in10y ? curve.in10y.state : "—",
            statClass: curve.in10y?.state === "STALE" ? "pb-stale" : "pb-mute",
            copy: "Monthly CPI, WPI and RBI Repo stay withheld until a datable in-cycle print lands.",
            diagram: curve.in10y?.state === "STALE" ? splitDiagram(35, "stale") : null,
          },
        ]}
      />

      {/* ── Act I (v7 pacing): what is firm — the annual base vs withdrawn prints ── */}
      <div className="pb-act-gutter" style={{ marginTop: 18 }}>
        <div>
          <span className="pb-act-label">Act I</span>
          <h2 className="pb-act-title">What&apos;s Firm — Structural Base vs. Withdrawn Prints</h2>
        </div>
        <span className="pb-act-note">Annual data stands; monthly regime calls stay withheld</span>
      </div>

      <div className="pb-split-2">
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

      {/* ── Act II (v7 pacing): what is tense — the rate curve and the FX stress test ── */}
      <div className="pb-act-gutter">
        <div>
          <span className="pb-act-label">Act II</span>
          <h2 className="pb-act-title">What&apos;s Tense — Rate Curve &amp; USD/INR Stress Test</h2>
        </div>
        <span className="pb-act-note">US tenor stamps · FX shocks simulated</span>
      </div>

      {/* ── (c) the yield curve: US 3M–30Y vs the India 10Y diamond ── */}
      <div className="pb-sec-rule-hair" style={{ borderTop: "none", paddingTop: 0 }}>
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
            role="img"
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
                    return (
                      <g key={p.symbol}>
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
                          <polygon
                            points={`${cx},${cy - 8} ${cx + 8},${cy} ${cx},${cy + 8} ${cx - 8},${cy}`}
                            fill="var(--pb-stale)"
                          />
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
              Shock: {shock > 0 ? "+" : ""}
              {shock.toFixed(1)}% → <strong>{shockedUsdInr !== null ? shockedUsdInr.toFixed(4) : "—"}</strong>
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

      {/* ── Act III (v7 pacing): what flips the read — both sides + trigger checklist ── */}
      <div className="pb-act-gutter">
        <div>
          <span className="pb-act-label">Act III</span>
          <h2 className="pb-act-title">What Flips the Read — Both Sides &amp; Trigger Checklist</h2>
        </div>
        <span className="pb-act-note">Derived snapshot · informational, not advice</span>
      </div>

      <div style={{ marginTop: 6 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <span className="pb-tag pb-tag-sim">DERIVED SNAPSHOT</span>
          <span className="pb-mute" style={{ fontSize: 12 }}>
            Generated from observed snapshot readings only — informational, not investment advice.
          </span>
        </div>
        <div className="pb-split-2" style={{ marginTop: 0 }}>
          <div className="pb-steelman">
            <h3 className="pb-h3 pb-up" style={{ margin: 0 }}>
              Constructive case (observed evidence)
            </h3>
            <ul>
              {steel.constructive.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
          <div className="pb-steelman pb-steelman-bear">
            <h3 className="pb-h3 pb-down" style={{ margin: 0 }}>
              Cautious case &amp; flip triggers
            </h3>
            <ul>
              {steel.cautious.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="pb-falsify">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: 8,
            }}
          >
            <span
              className="pb-mono"
              style={{ fontSize: 11, fontWeight: 500, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--pb-stale)" }}
            >
              What would change this read? · Personal trigger checklist
            </span>
            <span className="pb-mono pb-mute" style={{ fontSize: 11.5 }}>
              {falsifyDone.length} / {steel.triggers.length} checked
            </span>
          </div>
          <div className="pb-falsify-list">
            {steel.triggers.map((t) => (
              <label key={t.id} className="pb-falsify-item">
                <input
                  type="checkbox"
                  checked={falsifyDone.includes(t.id)}
                  onChange={() => toggleFalsify(t.id)}
                  aria-label={t.text}
                />
                <span className={falsifyDone.includes(t.id) ? "checked" : ""}>{t.text}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* ── (e) the archival morning brief — STATIC REFERENCE ── */}
      <div className="pb-sec-rule-hair">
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
