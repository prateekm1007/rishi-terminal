// lib/replay/askContext.ts — P3-BARS-REPLAY: the VERBATIM "Ask what changed"
// hand-off. PURE — one string, built from the sliced-bars Delta Card only.
//
// The same text goes to the panel's `onAskWhatChanged` prop, to the
// `rishi:ask` window event (the dock of the parallel phase receives it at
// integration time) and to `data-ask-context` (measurable). Descriptive
// wording only — what changed, never a stance (no buy/sell vocabulary).
import type { BarsTimeframe } from "@/lib/bars/types";
import { formatInstrumentPrice, type PriceKind } from "@/lib/priceChartContract";

export interface AskContextInput {
  symbol: string;
  tf: BarsTimeframe;
  /** The instrument class's display contract (lib/priceChartContract). */
  kind: PriceKind;
  prevLabel: string;
  selectedLabel: string;
  prevClose: number | null;
  selectedClose: number | null;
  dPrice: number | null;
  dPct: number | null;
  volumeRatio: number | null;
  vwap: number | null;
  vwapPct: number | null;
  /** The registry unit ("INR", "USD", "$/oz", "USD per EUR"). */
  unitText: string;
  sourceLabel: string;
}

const DASH = "—";
const signed = (v: number | null, suffix: string, decimals: number): string =>
  v === null || !Number.isFinite(v) ? DASH : `${v < 0 ? "-" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(decimals)}${suffix}`;

/** The hand-off text — VERBATIM, both timestamps, both closes with the unit,
 *  the volume ratio, the VWAP position and the source label. */
export function buildAskContext(input: AskContextInput): string {
  const price = (v: number | null) =>
    v === null || !Number.isFinite(v) || v < 0 ? DASH : (formatInstrumentPrice(v, input.kind)?.text ?? DASH);
  const dPrice = input.dPrice === null || !Number.isFinite(input.dPrice)
    ? DASH
    : `${input.dPrice < 0 ? "-" : input.dPrice > 0 ? "+" : ""}${price(Math.abs(input.dPrice))}`;
  const volume = input.volumeRatio === null || !Number.isFinite(input.volumeRatio) || input.volumeRatio < 0
    ? "not observed"
    : `×${input.volumeRatio.toFixed(2)}`;
  const vwapPart =
    input.vwapPct === null || !Number.isFinite(input.vwapPct) || input.vwap === null || !Number.isFinite(input.vwap) || input.vwap <= 0
      ? "Price position vs session VWAP: not observed. "
      : `Price is ${signed(input.vwapPct, "%", 2)} ${input.vwapPct < 0 ? "below" : "above"} the session VWAP so far (${price(input.vwap)}). `;
  return (
    `What changed for ${input.symbol} between ${input.prevLabel} and ${input.selectedLabel} (${input.tf} bars)? ` +
    `Close moved from ${price(input.prevClose)} to ${price(input.selectedClose)} (${dPrice}, ${signed(input.dPct, "%", 2)}). ` +
    `Volume ratio vs the previous bar: ${volume}. ` +
    vwapPart +
    `Prices in ${input.unitText}. Source: ${input.sourceLabel}.`
  );
}
