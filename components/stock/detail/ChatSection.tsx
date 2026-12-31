import Link from "next/link";

import { sectionHeadingId, stockDetailSection } from "./stockDetailSections";
import { SectionHead } from "./SectionHead";
import { StockAskButton } from "./StockAskButton";

/** v8.8 §05 D — Research Chat (section 7). Static content rendered on the server
 *  and passed to the client component as a slot; the page's first-load bundle
 *  carries only the one button. */
export function ChatSection({ symbol, name }: { symbol: string; name: string }) {
  const s = stockDetailSection("sd-sec-chat");
  return (
    <section id={s.id} className="sd-section" aria-labelledby={sectionHeadingId(s)}>
      <SectionHead s={s} heading={`Ask Rishi about ${symbol}`} />
      <p style={{ fontSize: 13 }}>Chat uses the existing /api/chat path through the shell&apos;s Ask Rishi sheet, prefilled with this symbol.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <StockAskButton symbol={symbol} name={name} />
        <Link href="/rishis" className="btn-ghost">Open Rishi Chat</Link>
      </div>
    </section>
  );
}
