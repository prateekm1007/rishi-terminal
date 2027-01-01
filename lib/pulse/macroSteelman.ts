/**
 * lib/pulse/macroSteelman.ts — Act III of the Macro & Brief tab's v7
 * pacing (token: pulse-v7-storyboard): both sides of the read and the
 * personal trigger checklist, each line derived from the OBSERVED
 * snapshot payloads only (breadth rows, annual baseline, yield curve,
 * USD/INR base, WTI quote, block-deal window). A leg with no observed
 * support renders a withheld line instead of an invented claim — the
 * mockup's exemplar figures are never typed here. Informational and
 * derived: the UI labels the block as such; this is never advice.
 *
 * Pure: no clock, no randomness, no I/O.
 */
import { sectorBreadthCounts, signedPct, type StorySector } from "./overviewStory";

export interface MacroSteelmanInput {
  /** The observed NSE sector rows (the benchmark already excluded). */
  sectors: ReadonlyArray<StorySector>;
  /** How many annual baseline rows carry an observed World Bank print. */
  annualObserved: number;
  annualTotal: number;
  annualYear: number | null;
  /** The observed GDP-growth row's display text, when observed. */
  gdpText: string | null;
  /** The US 10Y point's percent level and its own presentation state. */
  us10yPct: number | null;
  us10yState: string | null;
  /** WTI's observed day change (percent), when the snapshot carries it. */
  wtiPct: number | null;
  /** The observed USD/INR base spot (the FX simulator's own base). */
  usdInr: number | null;
  /** The US 2s10s slope in basis points, when computable. */
  slopeBps: number | null;
  /** The block-deal window's total deal count and distribution count. */
  dealTotal: number | null;
  distributionCount: number | null;
}

export interface MacroSteelmanTrigger {
  id: string;
  text: string;
}

export interface MacroSteelman {
  constructive: string[];
  cautious: string[];
  triggers: MacroSteelmanTrigger[];
}

const WITHHELD_CONSTRUCTIVE =
  "No constructive leg is observed in the current payload — the case stays empty rather than manufactured.";
const WITHHELD_CAUTIOUS =
  "No risk leg is observed in the current payload — the case stays empty rather than manufactured.";

export function macroSteelman(input: MacroSteelmanInput): MacroSteelman {
  const counts = sectorBreadthCounts(input.sectors);
  // Numeric-string changes count as observations (the wire's own coercible form);
  // everything else stays unobserved and never enters a leg.
  const observed = input.sectors
    .map((s) => ({
      name: s.sector,
      changePct: typeof s.changePct === "number" ? s.changePct : typeof s.changePct === "string" && s.changePct.trim() !== "" && Number.isFinite(Number(s.changePct)) ? Number(s.changePct) : null,
    }))
    .filter((s): s is { name: string; changePct: number } => s.changePct !== null)
    .sort((a, b) => b.changePct - a.changePct);
  const top = observed[0] ?? null;

  const constructive: string[] = [];
  if (counts.total > 0 && counts.advancing > counts.declining) {
    constructive.push(
      `Domestic breadth is broad on the observed session: ${counts.advancing} of ${counts.total} NSE sector indices advanced (${counts.advancing}:${counts.declining}, benchmark excluded).`,
    );
  }
  if (input.annualObserved > 0) {
    constructive.push(
      `The annual structural base stands: ${input.annualObserved} of ${input.annualTotal} World Bank rows observed${
        input.annualYear !== null ? ` (${input.annualYear})` : ""
      }${input.gdpText ? `, GDP growth ${input.gdpText}` : ""}.`,
    );
  }
  if (top && top.changePct > 0) {
    constructive.push(`${top.name} leads the observed sectors at ${signedPct(top.changePct)}.`);
  }
  if (constructive.length === 0) constructive.push(WITHHELD_CONSTRUCTIVE);

  const cautious: string[] = [];
  if (input.us10yPct !== null && input.wtiPct !== null) {
    cautious.push(
      `Firm US yields meet commodity strength: US 10Y at ${input.us10yPct.toFixed(2)}%${
        input.us10yState ? ` (${input.us10yState})` : ""
      } alongside WTI ${signedPct(input.wtiPct)} keeps input-cost pressure on the watchlist.`,
    );
  } else if (input.us10yPct !== null) {
    cautious.push(
      `US 10Y sits at ${input.us10yPct.toFixed(2)}%${
        input.us10yState ? ` (${input.us10yState})` : ""
      } on the observed curve.`,
    );
  } else if (input.wtiPct !== null) {
    cautious.push(`WTI moves ${signedPct(input.wtiPct)} on the observed snapshot.`);
  }
  if (input.slopeBps !== null) {
    cautious.push(
      `The US 2s10s slope reads ${input.slopeBps >= 0 ? "+" : "−"}${Math.abs(input.slopeBps)} bps — ${
        input.slopeBps >= 0 ? "upward" : "inverted"
      } — on the tenor points' own stamps.`,
    );
  }
  if (input.dealTotal !== null && input.dealTotal > 0 && input.distributionCount === input.dealTotal) {
    cautious.push(
      `All ${input.dealTotal} block prints in the latest window closed lower — the provider tags the flow Distribution.`,
    );
  }
  if (cautious.length === 0) cautious.push(WITHHELD_CAUTIOUS);

  return {
    constructive,
    cautious,
    triggers: [
      {
        id: "f_fx",
        text:
          input.usdInr !== null
            ? `USD/INR closes above its observed base ${input.usdInr.toFixed(4)}`
            : "USD/INR closes above its observed base level (no level observed yet)",
      },
      {
        id: "f_oil",
        text:
          input.wtiPct !== null
            ? "WTI holds or extends its observed move across the next session"
            : "WTI prints a sustained commodity-led inflation impulse",
      },
      {
        id: "f_in10y",
        text: "India 10Y G-Sec feeds a fresh observation past its current last-held print",
      },
      {
        id: "f_macro",
        text: "A datable monthly CPI / RBI Repo observation lands in-cycle",
      },
    ],
  };
}
