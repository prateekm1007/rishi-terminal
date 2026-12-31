"use client";

import { requestAsk } from "@/components/v81/askStore";

/** v8.8 §05 D — the Research Chat section's only interactive control: opens the
 * shell's Ask Rishi sheet with a symbol-scoped first question (the existing
 * /api/chat path). Everything else in the section is server-rendered.
 *
 * v8.8.4 (ask-rishi-contract): the stock page's server-resolved observed-inputs
 * state travels with the ask — the sheet's composer disables with the reason
 * stated inline when the instrument's history/fundamentals are seed-only
 * (observedInputs false). The button itself stays clickable so the sheet (and
 * its reason) is reachable — never a silent no-op. observedInputs is
 * optional: sections that do not resolve it (commodity pages) pass no
 * research context, exactly as before. */
export function StockAskButton({
  symbol,
  name,
  observedInputs,
}: {
  symbol: string;
  name: string;
  observedInputs?: boolean;
}) {
  return (
    <button
      type="button"
      className="btn-primary"
      data-sd-ask
      onClick={() =>
        requestAsk(
          `What should I look at first when researching ${symbol} (${name})?`,
          observedInputs === undefined ? undefined : { symbol, observedInputs },
        )
      }
    >
      Ask Rishi about {symbol}
    </button>
  );
}
