// components/stocksUnified/DossierChrome.tsx — server-rendered dossier
// chrome with zero client JS (stocks-unified-v9 §4): the hero's canonical
// identity line and the previous/next stepper. Static registry data only, so
// both are deterministic for ISR (rule 18).
import { STOCKS } from "@/data/stocks";

/** The registry's symbol order — one list, computed once, so Prev/Next are stable between renders. */
const SYMBOL_ORDER: readonly string[] = Object.keys(STOCKS).sort((a, b) => a.localeCompare(b));

/** `NSE:LUPIN:INE326A01037` → ISIN, or null for an id the identity table left unresolved. */
export function isinOf(instrumentId: string): string | null {
  const isin = instrumentId.split(":")[2];
  return isin && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin) ? isin : null;
}

export function DossierIdentity({ instrumentId }: { instrumentId: string }) {
  const isin = isinOf(instrumentId);
  return (
    <>
      {isin ? <span data-su-isin>ISIN {isin}</span> : null}
      {isin ? <span aria-hidden="true">|</span> : null}
      <span data-su-instrument-id><code>{instrumentId}</code></span>
    </>
  );
}

export function DossierStepper({ symbol }: { symbol: string }) {
  const index = SYMBOL_ORDER.indexOf(symbol);
  if (index < 0) return null;
  const prev = SYMBOL_ORDER[(index - 1 + SYMBOL_ORDER.length) % SYMBOL_ORDER.length];
  const next = SYMBOL_ORDER[(index + 1) % SYMBOL_ORDER.length];
  const href = (s: string) => `/stock/${encodeURIComponent(s)}`;
  return (
    <nav className="su-stepper" aria-label="Previous and next stock" data-su-stepper>
      <a className="su-btn" href={href(prev)} rel="prev" data-su-step="prev">← {prev}</a>
      <span className="su-rail-note">{index + 1} of {SYMBOL_ORDER.length} in symbol order</span>
      <a className="su-btn" href={href(next)} rel="next" data-su-step="next">{next} →</a>
    </nav>
  );
}
