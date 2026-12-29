// lib/today/lensRead.ts — P1-GLOBAL-COMMAND.
//
// The Economist Lens Switch's two-sentence macro read, built PURE from the
// live macro payload: sentence 1 reads the US 2Y / 10Y yield pair, sentence 2
// reads USD/INR. Every sentence NAMES the live values it uses; when an input is
// missing the sentence SAYS it is not observed — never a number that was not
// observed.
//
// Persona honesty (C1 / rule 3): the reads are SIMULATED, illustrative
// descriptions of live data in the style of a school of thought — never a real
// person's quote and never advice vocabulary (no buy/sell/should/recommend).
// Pure: no clock, no I/O.

export type LensKey = "hayek" | "friedman" | "keynes";

export const LENSES: ReadonlyArray<{ key: LensKey; name: string }> = [
  { key: "hayek", name: "Hayek" },
  { key: "friedman", name: "Friedman" },
  { key: "keynes", name: "Keynes" },
];

export interface LensInput {
  /** US 2Y Treasury yield, percent (FRED stored observation) or null. */
  us2y: number | null;
  /** US 10Y Treasury yield, percent, or null. */
  us10y: number | null;
  /** USD/INR rate (INR per USD) or null. */
  usdInr: number | null;
}

export interface LensRead {
  sentences: [string, string];
}

function pct(v: number): string {
  return `${v.toFixed(2)}%`;
}

/** +0.37 / -0.12 — signed points so the direction is readable. */
function signedPoints(v: number): string {
  return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
}

function shape(spread: number): string {
  if (spread > 0.25) return "positively sloped";
  if (spread < -0.25) return "inverted";
  return "nearly flat";
}

function finite(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** P1: the 2-sentence read for one lens. Pure. */
export function lensRead(lens: LensKey, input: LensInput): LensRead {
  const a = finite(input.us2y) ? input.us2y : null;
  const b = finite(input.us10y) ? input.us10y : null;
  const fx = finite(input.usdInr) ? input.usdInr : null;

  let curve: string;
  if (a !== null && b !== null) {
    const spread = b - a;
    const pair = `US 2Y at ${pct(a)} and the 10Y at ${pct(b)}`;
    curve =
      lens === "hayek"
        ? `${pair} put the 10Y–2Y spread at ${signedPoints(spread)} points — the curve is ${shape(spread)}, a relative price the rate structure is coordinating around.`
        : lens === "friedman"
          ? `With the ${pair} (spread ${signedPoints(spread)} points, ${shape(spread)}), near-term money is priced at ${pct(a)} while long-term money is priced at ${pct(b)}.`
          : `A ${pair} (spread ${signedPoints(spread)} points, ${shape(spread)}) is the observed term structure that expectations are being expressed through.`;
  } else if (a !== null) {
    curve = `Only the US 2Y (${pct(a)}) is observed; the 10Y is not observed, so the curve's shape is not read.`;
  } else if (b !== null) {
    curve = `Only the US 10Y (${pct(b)}) is observed; the 2Y is not observed, so the curve's shape is not read.`;
  } else {
    curve = "The US 2Y and 10Y yields are not observed right now — no curve, money-price or expectation read is made.";
  }

  const rupee =
    fx !== null
      ? lens === "hayek"
        ? `USD/INR at ₹${fx.toFixed(2)} is the rupee's observed exchange price in this read.`
        : lens === "friedman"
          ? `USD/INR at ₹${fx.toFixed(2)} shows the rupee's observed price against the dollar — the exchange-rate leg of this money read.`
          : `USD/INR at ₹${fx.toFixed(2)} is the observed rupee rate this expectation read refers to.`
      : "USD/INR is not observed right now — no rupee read is made.";

  return { sentences: [curve, rupee] };
}
