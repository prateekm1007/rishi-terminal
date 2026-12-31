/**
 * lib/pulse/macroBrief.ts — the Macro & Brief tab's pure face (token:
 * pulse-macro-deals-evidence, 2027-01-01; locked mockup TAB 4).
 *
 * The locked design's split, as pure derivations over the payloads the
 * page already observes:
 *   - the ANNUAL structural baseline table reads the page's World Bank
 *     payload (/api/macro/worldbank, #527's canonical fetcher) — the
 *     four series the design names, each tagged ANNUAL OK from its own
 *     stored observation, never a hardcoded figure;
 *   - the HIGH-FREQUENCY (withdrawn) table reads the freshness-filtered
 *     monthly indicators (their honest awaiting-release state) and the
 *     ONE yield curve (lib/pulse/yieldCurve — the bond lane's own
 *     state) for the India 10Y row, so a five-month-old G-Sec print
 *     renders STALE with its last-held value instead of being quietly
 *     relabelled CACHED (#747 vocabulary, no second state machine);
 *   - the archival morning brief columns reuse getDailyBrief's own
 *     sections, with the Friedman sentence rendered exactly once (the
 *     duplicate "Economist Note" tile this replaces).
 *
 * Pure: no clock, no randomness, no I/O.
 */

// ── the annual structural baseline ────────────────────────────────────────

/** The structural slice of the World Bank payload the tab reads. */
export interface WbPanelLike {
  attribution?: string | null;
  indicators?: Array<{
    code: string;
    label: string;
    unit: string;
    value: number | null;
    year: number;
  }> | null;
}

/** The four World Bank series the locked design's table carries. */
export const ANNUAL_SERIES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "NY.GDP.MKTP.KD.ZG", label: "GDP Growth" },
  { code: "FP.CPI.TOTL.ZG", label: "CPI Inflation" },
  { code: "FI.RES.TOTL.CD", label: "Total Reserves" },
  { code: "BN.CAB.XOKA.GD.ZS", label: "Current Account" },
];

export interface AnnualBaselineRow {
  code: string;
  label: string;
  /** The observation formatted for the table; "—" when the series is absent (never a guess). */
  valueText: string;
  /** The observation's statistical year; null when absent. */
  year: number | null;
  /** True only when the payload carried this series with a finite value. */
  observed: boolean;
}

function finite(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** True-minus signed percent, e.g. "−0.52% GDP" (never a hyphen, C36 display discipline). */
function signedPctText(v: number, suffix: string): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(2)}%${suffix ? ` ${suffix}` : ""}`;
}

/**
 * The annual table's rows. `null` (the fetch has not resolved) answers
 * NO rows — the caller renders the honest unavailable line instead of a
 * table of dashes. A series the payload did not carry keeps its row with
 * an honest "—" and no ANNUAL OK claim.
 */
export function annualBaselineRows(wb: WbPanelLike | null | undefined): AnnualBaselineRow[] {
  if (!wb || !Array.isArray(wb.indicators) || wb.indicators.length === 0) return [];
  const byCode = new Map(wb.indicators.map((ind) => [ind.code, ind]));
  return ANNUAL_SERIES.map(({ code, label }) => {
    const ind = byCode.get(code);
    const value = ind ? finite(ind.value) : null;
    const year = ind && typeof ind.year === "number" && Number.isFinite(ind.year) ? ind.year : null;
    if (value === null || year === null) {
      return { code, label, valueText: "—", year: null, observed: false };
    }
    let valueText: string;
    if (ind!.unit === "USD Bn") {
      valueText = `$${value.toFixed(1)}B`;
    } else if (ind!.unit === "% of GDP") {
      valueText = signedPctText(value, "GDP");
    } else if (ind!.unit === "% YoY") {
      valueText = `${value.toFixed(2)}% YoY`;
    } else {
      valueText = `${value.toFixed(2)} ${ind!.unit}`;
    }
    return { code, label, valueText, year, observed: true };
  });
}

// ── the high-frequency (withdrawn) indicators ──────────────────────────────

/** The structural slice of a freshness-filtered macro indicator. */
export interface MacroIndicatorLike {
  label: string;
  value: string;
  unit: string;
  asOf: string;
}

/** The yield-lane point the 10Y row reads (lib/pulse/yieldCurve YieldPoint). */
export interface YieldPointLike {
  yieldPct: number;
  state: string;
  observedAt: string | null;
  source: string | null;
}

export interface HighFrequencyRow {
  label: string;
  /** "—" or the last-held observation (value/as-of for monthly, date for the 10Y). */
  lastHeld: string;
  dispositionText: string;
  dispositionState: "awaiting" | "stale" | "cached";
}

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * "2026-08-01T00:00:00Z" / "2026-12-29" → "1 Aug 2026" — pure UTC
 * calendar formatting (SSR and hydration agree byte-for-byte, rule 18).
 * Unparsable or missing input answers null.
 */
export function formatObsDate(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const mon = MONTHS_SHORT[d.getUTCMonth()];
  if (!mon) return null;
  return `${d.getUTCDate()} ${mon} ${d.getUTCFullYear()}`;
}

/** The first indicator among `labels` carrying a real value, or null. */
function firstObserved(indicators: readonly MacroIndicatorLike[], labels: readonly string[]) {
  for (const label of labels) {
    const ind = indicators.find((i) => i.label === label);
    if (!ind) continue;
    if (typeof ind.value === "string" && ind.value.trim() !== "" && ind.value.trim() !== "—") {
      return ind;
    }
  }
  return null;
}

/**
 * The withdrawn-table's four rows. Monthly rows that hold an in-cycle
 * observation (the freshness layer only passes current ones through)
 * show their value and as-of with a CACHED tag; otherwise the honest
 * awaiting-release state. The India 10Y row reuses the yield lane's own
 * verdict: a STALE point keeps its last-held value and its date.
 */
export function highFrequencyRows(
  indicators: readonly MacroIndicatorLike[],
  in10y: YieldPointLike | null,
): HighFrequencyRow[] {
  const monthlyRow = (label: string, labels: readonly string[]): HighFrequencyRow => {
    const observed = firstObserved(indicators, labels);
    if (!observed) {
      return { label, lastHeld: "—", dispositionText: "Awaiting release", dispositionState: "awaiting" };
    }
    // "%"-leading units join without a space ("6.25%", "6.25% YoY").
    const unit = (observed.unit ?? "").trim();
    const valueWithUnit = unit
      ? unit.startsWith("%")
        ? `${observed.value}${unit}`
        : `${observed.value} ${unit}`
      : observed.value;
    return {
      label,
      // P1-7 (2026-12-28): no trailing middot when the as-of is empty — the
      // separator only renders between two present values.
      lastHeld: observed.asOf ? `${valueWithUnit} · ${observed.asOf}` : valueWithUnit,
      dispositionText: `CACHED (${valueWithUnit})`,
      dispositionState: "cached",
    };
  };

  let tenY: HighFrequencyRow;
  if (in10y && Number.isFinite(in10y.yieldPct)) {
    const date = formatObsDate(in10y.observedAt);
    tenY = {
      label: "India 10Y G-Sec",
      lastHeld: date ?? (in10y.observedAt || "—"),
      dispositionText: `${in10y.state} (${in10y.yieldPct.toFixed(2)}%)`,
      dispositionState: in10y.state === "STALE" ? "stale" : "cached",
    };
  } else {
    tenY = { label: "India 10Y G-Sec", lastHeld: "—", dispositionText: "Awaiting release", dispositionState: "awaiting" };
  }

  return [
    monthlyRow("CPI / Core CPI / WPI", ["CPI Inflation", "Core CPI", "WPI Inflation"]),
    monthlyRow("RBI Repo Rate", ["RBI Repo Rate"]),
    tenY,
    monthlyRow("M3 / Govt Debt/GDP", ["M3 Money Supply", "Govt Debt / GDP"]),
  ];
}

// ── the editorial story ────────────────────────────────────────────────────

export interface MacroBriefStory {
  headline: string;
  deck: string;
}

/**
 * The tab's computed headline/deck. No observation → the honest
 * no-claim headline; observations → the sourced count and year, never a
 * hardcoded "stays firm" market call.
 */
export function macroBriefStory(input: {
  annualObserved: number;
  annualYear: number | null;
  regimeEstablished: boolean;
}): MacroBriefStory {
  if (input.annualObserved <= 0) {
    return {
      headline: `No annual macro observation is in the current payload; monthly policy regime ${input.regimeEstablished ? "is established from sourced prints" : "awaits fresh prints"}.`,
      deck: "Splits annual structural data from withdrawn monthly indicators so annual series and monthly prints never contradict themselves on the same screen. Figures render as observations land — nothing is estimated.",
    };
  }
  const yearText = input.annualYear !== null ? ` (${input.annualYear})` : "";
  return {
    headline: `Structural macro carries ${input.annualObserved} sourced annual World Bank series${yearText}; monthly policy regime ${input.regimeEstablished ? "is established from sourced prints" : "awaits fresh prints"}.`,
    deck: `Splits annual structural data (World Bank${yearText}) from withdrawn monthly indicators so the ${input.annualYear ?? "annual"} Current Account and Reserves never contradict themselves on the same screen.`,
  };
}

// ── the archival morning brief (4 columns, STATIC REFERENCE) ──────────────

export interface BriefColumn {
  title: string;
  content: string;
}

/** The brief sections' titles the columns are sourced from (getDailyBrief). */
const BRIEF_COLUMN_SOURCES: ReadonlyArray<{ title: string; match: RegExp }> = [
  { title: "Macro pulse", match: /^Macro Pulse$/i },
  { title: "Monetary lens", match: /Friedman/i },
  { title: "Sector spotlight", match: /^Sector Spotlight$/i },
  { title: "Risk radar", match: /^Risk Radar$/i },
];

/**
 * The 4-column archival brief from the existing content source
 * (getDailyBrief's sections). The Friedman section becomes the single
 * "Monetary lens" column — the sentence renders once, so the duplicate
 * "Economist Note" tile this tab replaces is gone. A missing section
 * answers an honest withheld line, never invented copy.
 */
export function archivalBriefColumns(brief: {
  sections: Array<{ title: string; content: string }>;
}): BriefColumn[] {
  return BRIEF_COLUMN_SOURCES.map(({ title, match }) => {
    const section = brief.sections.find((s) => match.test(s.title));
    return {
      title,
      content:
        section && section.content.trim()
          ? section.content
          : "Withheld — no sourced brief copy for this column; nothing is invented.",
    };
  });
}
