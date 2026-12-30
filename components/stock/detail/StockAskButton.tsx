"use client";

import { requestAsk } from "@/components/v81/askStore";

/** v8.8 §05 D — the Research Chat section's only interactive control: opens the
 *  shell's Ask Rishi sheet with a symbol-scoped first question (the existing
 *  /api/chat path). Everything else in the section is server-rendered. */
export function StockAskButton({ symbol, name }: { symbol: string; name: string }) {
  return (
    <button type="button" className="btn-primary" data-sd-ask onClick={() => requestAsk(`What should I look at first when researching ${symbol} (${name})?`)}>
      Ask Rishi about {symbol}
    </button>
  );
}
