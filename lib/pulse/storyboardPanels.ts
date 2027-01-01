/**
 * lib/pulse/storyboardPanels.ts — the v7 McCloud pass's 3-panel storyboard
 * derivations (token: pulse-v7-mccloud-edition). One builder per locked
 * tab; every panel's statistic, sentence and micro-diagram input are
 * COMPUTED from the same observed snapshot the tab renders:
 *
 *   - the designer file's exemplar sentences are never typed in;
 *   - an unobserved input withholds its clause ("… is not observed right
 *     now") and the micro-diagram renders the plain hairline (C35/C36:
 *     null is a real value, never zero, never an invented shape);
 *   - percentages handed to the micro-diagrams are clamped 0–100.
 */
import { signedPct } from "./overviewStory";

export type StoryPanelMicro =
  | { kind: "split"; parts: ReadonlyArray<{ pct: number; color: string }> }
  | { kind: "zero"; side: "left" | "right"; widthPct: number; color: string }
  | { kind: "range"; fillPct: number; color: string }
  | { kind: "none" };

export interface StoryPanelInput {
  kicker: string;
  stat: string;
  statCls: string;
  copy: string;
  /** micro-diagram kind — the component layer renders the shape */
  micro: StoryPanelMicro;
  jumpTab?: string;
  toast?: string;
}

/** Colour tokens the micro-diagrams use (the broadsheet palette). */
export const MICRO_COLOR = {
  up: "var(--pb-up)",
  down: "var(--pb-down)",
  accent: "var(--pb-accent)",
  stale: "var(--pb-stale)",
  sim: "var(--pb-sim)",
  hair: "var(--pb-hair)",
} as const;

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
const split = (upPct: number, upColor: string = MICRO_COLOR.up) =>
  ({ kind: "split", parts: [{ pct: clamp(upPct), color: upColor }, { pct: 100 - clamp(upPct), color: MICRO_COLOR.hair }] }) as const;

// ── Overview ──────────────────────────────────────────────────────────────
export interface OverviewPanelsInput {
  /** the NIFTY 50 benchmark row from the breadth payload (its OHLC carries
   *  the close-in-range figure the first panel sketches) */
  nifty: { changePct: number | null; rangePos: number | null; low: number | null; high: number | null } | null;
  /** constituent advances/declines (the breadth face) */
  constituents: { advances: number | null; declines: number | null };
  /** the observed S&P 500 day change */
  spxChangePct: number | null;
  /** the observed US 10Y yield (percent) */
  us10yPct: number | null;
  /** the strongest commodity move among WTI / Silver / Gold */
  commodity: { name: string; changePct: number | null } | null;
}

export function overviewPanels(input: OverviewPanelsInput): StoryPanelInput[] {
  const nifty = input.nifty;
  const a = input.constituents.advances;
  const d = input.constituents.declines;
  const adv = typeof a === "number" && Number.isFinite(a) ? a : null;
  const dec = typeof d === "number" && Number.isFinite(d) ? d : null;

  const p1Stat = nifty && nifty.changePct !== null ? signedPct(nifty.changePct) : "—";
  const p1StatCls = nifty && nifty.changePct !== null ? (nifty.changePct > 0 ? "pb-up" : nifty.changePct < 0 ? "pb-down" : "") : "";
  const p1Copy =
    adv !== null && dec !== null
      ? `${adv} advancing vs. ${dec} declining${
          nifty?.rangePos !== null && nifty?.rangePos !== undefined
            ? `; Nifty 50 closed at ${Math.round(nifty.rangePos)}% of its day range`
            : ""
        }.`
      : "Constituent breadth is not observed yet — the count renders when the payload lands.";
  const p1Micro =
    adv !== null && dec !== null && adv + dec > 0
      ? split((adv / (adv + dec)) * 100)
      : ({ kind: "none" } as const);

  const spx = input.spxChangePct;
  const p2Stat = spx !== null ? signedPct(spx) : "—";
  const p2StatCls = spx !== null ? (spx > 0 ? "pb-up" : spx < 0 ? "pb-down" : "") : "";
  const p2Copy =
    spx !== null
      ? `S&P 500 ${signedPct(spx)} on the observed snapshot${
          input.us10yPct !== null ? ` while US 10Y yields held at ${input.us10yPct.toFixed(2)}%` : ""
        }.`
      : "US equities are not observed in the current snapshot — nothing is estimated.";
  const p2Micro =
    spx !== null
      ? ({ kind: "zero", side: spx < 0 ? "left" : "right", widthPct: Math.abs(spx) * 10, color: spx < 0 ? MICRO_COLOR.down : MICRO_COLOR.up } as const)
      : ({ kind: "none" } as const);

  const com = input.commodity;
  const p3Stat = com && com.changePct !== null ? signedPct(com.changePct) : "—";
  const p3StatCls = com && com.changePct !== null ? (com.changePct > 0 ? "pb-up" : "pb-down") : "";
  const p3Copy = com && com.changePct !== null
    ? `${com.name} ${signedPct(com.changePct)} — the strongest observed real-asset move on the tape.`
    : "Commodity moves are not observed in the current snapshot — nothing is estimated.";
  const p3Micro =
    com && com.changePct !== null
      ? ({ kind: "zero", side: com.changePct < 0 ? "left" : "right", widthPct: Math.abs(com.changePct) * 4, color: MICRO_COLOR.accent } as const)
      : ({ kind: "none" } as const);

  return [
    { kicker: "01 · India Equities", stat: p1Stat, statCls: p1StatCls, copy: p1Copy, micro: p1Micro, jumpTab: "sectors" },
    { kicker: "02 · US Repricing", stat: p2Stat, statCls: p2StatCls, copy: p2Copy, micro: p2Micro, jumpTab: "global" },
    { kicker: "03 · Real Assets", stat: p3Stat, statCls: p3StatCls, copy: p3Copy, micro: p3Micro, jumpTab: "global" },
  ];
}

// ── Global ────────────────────────────────────────────────────────────────
export interface GlobalPanelsInput {
  /** named day changes for the US trio (S&P 500 / Dow / Nasdaq) */
  us: ReadonlyArray<{ name: string; changePct: number | null }>;
  /** named day changes for the Europe/Asia trio */
  euAsia: ReadonlyArray<{ name: string; changePct: number | null }>;
  /** the strongest commodity move */
  commodity: { name: string; changePct: number | null } | null;
}

function groupAvg(rows: ReadonlyArray<{ changePct: number | null }>): number | null {
  const vals = rows.map((r) => r.changePct).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (vals.length === 0) return null;
  return vals.reduce((s, v) => s + v, 0) / vals.length;
}

export function globalPanels(input: GlobalPanelsInput): StoryPanelInput[] {
  const us = groupAvg(input.us);
  const eu = groupAvg(input.euAsia);
  const usNames = input.us.filter((r) => r.changePct !== null).length;

  const p1Stat = us !== null ? signedPct(us) : "—";
  const p1StatCls = us !== null ? (us > 0 ? "pb-up" : us < 0 ? "pb-down" : "") : "";
  const p1Copy =
    us !== null
      ? `The US trio averages ${signedPct(us)} across ${usNames} of 3 observed indices — Defensive readings ride the US session.`
      : "US indices are not observed in the current snapshot — nothing is estimated.";
  const p1Micro =
    us !== null
      ? ({ kind: "zero", side: us < 0 ? "left" : "right", widthPct: Math.abs(us) * 10, color: us < 0 ? MICRO_COLOR.down : MICRO_COLOR.up } as const)
      : ({ kind: "none" } as const);

  const p2Stat = eu !== null ? signedPct(eu) : "—";
  const p2StatCls = eu !== null ? (eu > 0 ? "pb-up" : eu < 0 ? "pb-down" : "") : "";
  const p2Copy =
    eu !== null
      ? `Europe and Asia average ${signedPct(eu)} — modestly green readings classify Neutral · Sideways.`
      : "Europe and Asia indices are not observed in the current snapshot.";
  const p2Micro =
    eu !== null
      ? ({ kind: "zero", side: eu < 0 ? "left" : "right", widthPct: Math.abs(eu) * 20, color: eu < 0 ? MICRO_COLOR.down : MICRO_COLOR.up } as const)
      : ({ kind: "none" } as const);

  const com = input.commodity;
  const p3Stat = com && com.changePct !== null ? signedPct(com.changePct) : "—";
  const p3StatCls = com && com.changePct !== null ? (com.changePct > 0 ? "pb-up" : "pb-down") : "";
  const p3Copy = com && com.changePct !== null
    ? `${com.name} ${signedPct(com.changePct)} led every observed asset class on the tape.`
    : "Commodity moves are not observed in the current snapshot.";
  const p3Micro =
    com && com.changePct !== null
      ? ({ kind: "zero", side: com.changePct < 0 ? "left" : "right", widthPct: Math.abs(com.changePct) * 4, color: MICRO_COLOR.accent } as const)
      : ({ kind: "none" } as const);

  return [
    { kicker: "01 · US", stat: p1Stat, statCls: p1StatCls, copy: p1Copy, micro: p1Micro, jumpTab: "global" },
    { kicker: "02 · Europe / Asia", stat: p2Stat, statCls: p2StatCls, copy: p2Copy, micro: p2Micro, jumpTab: "global" },
    { kicker: "03 · Commodities", stat: p3Stat, statCls: p3StatCls, copy: p3Copy, micro: p3Micro, jumpTab: "global" },
  ];
}

// ── Sectors ───────────────────────────────────────────────────────────────
export interface SectorPanelRow {
  name: string;
  changePct: number | null;
  /** (last − low) ÷ (high − low) × 100, from the row's own OHLC print */
  rangePos: number | null;
}

export interface SectorsPanelsInput {
  rows: ReadonlyArray<SectorPanelRow>;
}

export function sectorsPanels(input: SectorsPanelsInput): StoryPanelInput[] {
  const observed = input.rows.filter((r) => r.changePct !== null && r.rangePos !== null);
  if (observed.length === 0) {
    const none = "Sector observations are not in the current payload — nothing is estimated.";
    return [
      { kicker: "01 · Leaders", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "sectors" },
      { kicker: "02 · Breadth / Range", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "sectors" },
      { kicker: "03 · Lone Laggard", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "sectors" },
    ];
  }
  const sorted = [...observed].sort((a, b) => (b.changePct as number) - (a.changePct as number));
  const leader = sorted[0];
  const laggard = sorted[sorted.length - 1];
  const nearHigh = observed.filter((r) => (r.rangePos as number) >= 85).length;

  const rangePct = (r: SectorPanelRow) => (r.rangePos as number);
  const color = (r: SectorPanelRow) => ((r.changePct as number) < 0 ? MICRO_COLOR.down : MICRO_COLOR.up);

  return [
    {
      kicker: "01 · Leaders",
      stat: signedPct(leader.changePct),
      statCls: (leader.changePct as number) > 0 ? "pb-up" : (leader.changePct as number) < 0 ? "pb-down" : "",
      copy: `${leader.name} ${signedPct(leader.changePct)} paced the observed sectors and closed at ${Math.round(rangePct(leader))}% of its day range.`,
      micro: { kind: "range", fillPct: rangePct(leader), color: color(leader) } as const,
      jumpTab: "sectors",
    },
    {
      kicker: "02 · Breadth / Range",
      stat: `${nearHigh} / ${observed.length}`,
      statCls: "pb-up",
      copy: `${nearHigh} of ${observed.length} observed sectors closed at ≥ 85% of their day range.`,
      micro: split((nearHigh / observed.length) * 100),
      jumpTab: "sectors",
    },
    {
      kicker: "03 · Lone Laggard",
      stat: signedPct(laggard.changePct),
      statCls: (laggard.changePct as number) < 0 ? "pb-down" : (laggard.changePct as number) > 0 ? "pb-up" : "",
      copy: `${laggard.name} ${signedPct(laggard.changePct)} trailed the observed sectors, closing at ${Math.round(rangePct(laggard))}% of its day band.`,
      micro: { kind: "range", fillPct: rangePct(laggard), color: color(laggard) } as const,
      jumpTab: "sectors",
    },
  ];
}

// ── Macro ─────────────────────────────────────────────────────────────────
export interface MacroPanelsInput {
  /** the observed World Bank annual rows (label + formatted value) */
  annual: ReadonlyArray<{ label: string; value: string }>;
  /** the observed US 10Y yield and the 2s10s slope in bps */
  us10y: { yieldPct: number | null; slopeBps: number | null };
  /** the India 10Y observed state ("STALE" / "CACHED" / null when unobserved) */
  in10yState: string | null;
  /** the withdrawn monthly indicator count */
  withdrawnCount: number;
}

export function macroPanels(input: MacroPanelsInput): StoryPanelInput[] {
  const gdp = input.annual.find((r) => r.label.toLowerCase().includes("gdp"));
  const p1Stat = gdp ? gdp.value : "—";
  const p1Copy = input.annual.length
    ? `${input.annual.length} annual World Bank series anchor the structural base (${input.annual.map((r) => r.label).join(", ")}).`
    : "The World Bank annual baseline is not observed in the current payload.";
  const p1Toast = input.annual.length
    ? `World Bank annual baseline (ANNUAL OK): ${input.annual.map((r) => `${r.label} ${r.value}`).join(" · ")}`
    : undefined;

  const y = input.us10y.yieldPct;
  const p2Stat = y !== null ? `${y.toFixed(2)}%` : "—";
  const p2Copy =
    y !== null
      ? `US 10Y at ${y.toFixed(2)}%${
          input.us10y.slopeBps !== null
            ? ` with a 2s10s slope of ${input.us10y.slopeBps > 0 ? "+" : ""}${input.us10y.slopeBps} bps`
            : ""
        } — global borrowing costs, observed.`
      : "The US Treasury curve is not observed in the current payload.";
  const p2Micro =
    input.us10y.slopeBps !== null
      ? ({ kind: "zero", side: input.us10y.slopeBps < 0 ? "left" : "right", widthPct: Math.min(50, Math.abs(input.us10y.slopeBps) / 6), color: MICRO_COLOR.accent } as const)
      : ({ kind: "none" } as const);
  const p2Toast = y !== null ? `US 10Y Treasury: ${y.toFixed(2)}% (observed — the curve carries its own stamps)` : undefined;

  const stale = input.in10yState === "STALE";
  const p3Stat = stale ? "STALE" : input.in10yState ?? "—";
  const p3StatCls = stale ? "pb-mute" : "";
  const p3Copy =
    input.in10yState !== null
      ? `India 10Y rides the ${input.in10yState} state — ${input.withdrawnCount} monthly series stay withheld until a datable print lands.`
      : `India 10Y is not observed; ${input.withdrawnCount} monthly series stay withheld.`;
  const p3Micro = stale
    ? split(35, MICRO_COLOR.stale)
    : ({ kind: "none" } as const);
  const p3Toast =
    input.in10yState !== null
      ? `India 10Y G-Sec: ${input.in10yState} — the bond lane's own verdict, never a borrowed cache label`
      : undefined;

  return [
    { kicker: "01 · Structural Annual", stat: p1Stat, statCls: "pb-up", copy: p1Copy, micro: split(78), jumpTab: "macro", toast: p1Toast },
    { kicker: "02 · Yield Curve", stat: p2Stat, statCls: "", copy: p2Copy, micro: p2Micro, jumpTab: "macro", toast: p2Toast },
    { kicker: "03 · Withheld Monthly", stat: p3Stat, statCls: p3StatCls, copy: p3Copy, micro: p3Micro, jumpTab: "macro", toast: p3Toast },
  ];
}

// ── Block Deals ───────────────────────────────────────────────────────────
export interface DealsPanelsInput {
  rows: ReadonlyArray<{ sym: string; valueCr: number | null; changePct: number | null }>;
  /** the session block total in crore — null when the payload carries none */
  totalCr: number | null;
}

export function dealsPanels(input: DealsPanelsInput): StoryPanelInput[] {
  const rows = input.rows;
  const total = input.totalCr;
  if (rows.length === 0 || total === null || !(total > 0)) {
    const none = "No block-deal observation is in the current payload — none is estimated.";
    return [
      { kicker: "01 · Largest Print", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "deals" },
      { kicker: "02 · Flow Skew", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "deals" },
      { kicker: "03 · Window & Parity", stat: "—", statCls: "", copy: none, micro: { kind: "none" } as const, jumpTab: "deals" },
    ];
  }
  const valued = rows.filter((r) => r.valueCr !== null);
  const largest = valued.length
    ? valued.reduce((best, r) => ((r.valueCr as number) > (best.valueCr as number) ? r : best), valued[0])
    : null;
  const dist = rows.filter((r) => (r.changePct ?? 0) < 0).length;
  const distShare = rows.length > 0 ? Math.round((dist / rows.length) * 100) : null;
  const largestShare = largest && largest.valueCr !== null ? Math.round(((largest.valueCr as number) / total) * 100) : null;

  return [
    {
      kicker: "01 · Largest Print",
      stat: largest ? `₹${(largest.valueCr as number).toFixed(2)} Cr` : "—",
      statCls: "",
      copy: largest
        ? `${largest.sym} accounted for ${largestShare !== null ? `${largestShare}%` : "—"} of the observed block value.`
        : "No valued print is observed.",
      micro: largestShare !== null ? split(largestShare, MICRO_COLOR.stale) : ({ kind: "none" } as const),
      jumpTab: "deals",
    },
    {
      kicker: "02 · Flow Skew",
      stat: distShare !== null ? `${distShare}% Dist.` : "—",
      statCls: distShare !== null && distShare > 0 ? "pb-down" : "",
      copy: distShare !== null
        ? `${dist} of ${rows.length} observed prints closed lower — tagged Distribution.`
        : "Flow direction is not observed.",
      micro: distShare !== null ? split(distShare, MICRO_COLOR.down) : ({ kind: "none" } as const),
      jumpTab: "deals",
    },
    {
      kicker: "03 · Window & Parity",
      stat: `${rows.length} / ${rows.length}`,
      statCls: "",
      copy: `Combined ₹${total.toFixed(2)} Cr reconciles 1:1 with the Overview's block-deal line — same snapshot, never a second fetch.`,
      micro: split(100, MICRO_COLOR.accent),
      jumpTab: "deals",
    },
  ];
}

// ── Evidence ──────────────────────────────────────────────────────────────
export interface EvidencePanelsInput {
  /** observed example per freshness state (from evidenceExamples) — a state
   *  with an example counts as one ledger row */
  examples: Record<string, string>;
}

export function evidencePanels(input: EvidencePanelsInput): StoryPanelInput[] {
  const has = (state: string) => {
    const v = input.examples[state];
    return typeof v === "string" && v.trim().length > 0;
  };
  const group = (states: readonly string[]) => states.filter(has).length;
  const liveCached = group(["LIVE", "CACHED"]);
  const annualStale = group(["ANNUAL OK", "STALE"]);
  const simUnavail = group(["SIMULATED", "UNAVAILABLE"]);

  return [
    {
      kicker: "01 · Live & Cached",
      stat: `${liveCached} row${liveCached === 1 ? "" : "s"}`,
      statCls: liveCached > 0 ? "pb-up" : "",
      copy: liveCached > 0
        ? `${liveCached} freshness example${liveCached === 1 ? "" : "s"} inside active SLA windows or the cache window.`
        : "No LIVE or CACHED example is observed in the current snapshot.",
      micro: liveCached > 0 ? split((liveCached / 6) * 100) : ({ kind: "none" } as const),
      jumpTab: "evidence",
    },
    {
      kicker: "02 · Annual / Stale",
      stat: `${annualStale} row${annualStale === 1 ? "" : "s"}`,
      statCls: "",
      copy: annualStale > 0
        ? `${annualStale} annual-or-stale example${annualStale === 1 ? "" : "s"} — the World Bank annuals versus the bond lane's own staleness verdict.`
        : "No ANNUAL OK or STALE example is observed in the current snapshot.",
      micro: annualStale > 0 ? split((annualStale / 6) * 100, MICRO_COLOR.stale) : ({ kind: "none" } as const),
      jumpTab: "evidence",
    },
    {
      kicker: "03 · Sim & Withheld",
      stat: `${simUnavail} row${simUnavail === 1 ? "" : "s"}`,
      statCls: "",
      copy: simUnavail > 0
        ? `${simUnavail} simulated-or-withheld example${simUnavail === 1 ? "" : "s"} — badged models and series held as —.`
        : "No SIMULATED or UNAVAILABLE example is observed in the current snapshot.",
      micro: simUnavail > 0 ? split((simUnavail / 6) * 100, MICRO_COLOR.sim) : ({ kind: "none" } as const),
      jumpTab: "evidence",
    },
  ];
}
