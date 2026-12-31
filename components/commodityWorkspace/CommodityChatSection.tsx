// components/commodityWorkspace/CommodityChatSection.tsx — v8.8.4 §Research
// Chat (section 5). The shell's Ask Rishi sheet through the existing /api/chat
// path, prefilled with this instrument — the stock detail's own
// StockAskButton is reused (one button implementation), not forked.
import Link from "next/link";
import { StockAskButton } from "@/components/stock/detail/StockAskButton";
import { commoditySection, sectionHeadingId } from "./sections";

export function CommodityChatSection({ symbol, name, note }: { symbol: string; name: string; note: string }) {
  const s = commoditySection("cw-sec-chat");
  return (
    <section id={s.id} className="sd-section" aria-labelledby={sectionHeadingId(s.id)}>
      <div className="sd-sec-head">
        <div><span className="lbl">{s.n}. {s.title}</span><h2 id={sectionHeadingId(s.id)}>{name}</h2></div>
      </div>
      <p style={{ fontSize: 13 }}>{note}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <StockAskButton symbol={symbol} name={name} />
        <Link href="/rishis" className="btn-ghost">Open Rishi Chat</Link>
      </div>
    </section>
  );
}
