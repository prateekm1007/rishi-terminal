import Link from "next/link";

import { sectionHeadingId, stockDetailSection } from "./stockDetailSections";
import { SectionHead } from "./SectionHead";
import { StockAskButton } from "./StockAskButton";

/** v8.8 §05 D — Research Chat (section 7). Static content rendered on the server
 *  and passed to the client component as a slot; the page's first-load bundle
 *  carries only the one button.
 *
 *  v8.8.4 (ask-rishi-contract): `observedInputs` is the stock page's own
 *  observed-inputs gate (verdictsAllowed over the overlay-derived report —
 *  the same closed data-quality vocabulary the verdict area uses). A
 *  seed-only record still opens the sheet, whose composer then disables
 *  with the reason stated inline — the honest disable, never a silent
 *  no-op, and never an enabled-but-erroring composer. */
export function ChatSection({
  symbol,
  name,
  observedInputs,
}: {
  symbol: string;
  name: string;
  observedInputs: boolean;
}) {
  const s = stockDetailSection("sd-sec-chat");
  return (
    <section id={s.id} className="sd-section" aria-labelledby={sectionHeadingId(s)}>
      <SectionHead s={s} heading={`Ask Rishi about ${symbol}`} />
      <p style={{ fontSize: 13 }}>Chat uses the existing /api/chat path through the shell&apos;s Ask Rishi sheet, prefilled with this symbol.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <StockAskButton symbol={symbol} name={name} observedInputs={observedInputs} />
        <Link href="/rishis" className="btn-ghost">Open Rishi Chat</Link>
      </div>
    </section>
  );
}
