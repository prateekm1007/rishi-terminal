import { sectionHeadingId, type StockDetailSection } from "./stockDetailSections";

/**
 * v8.8 §05 D — one heading shape for every research section: number · title,
 * the question the section answers and — where a record exists — a direct
 * entry point into the shared Evidence Drawer (§08: a hidden record is not an
 * evidence interaction). No hooks, no directives: server and client
 * components both render it.
 */
export function SectionHead({ s, heading, evidence }: { s: StockDetailSection; heading?: string; evidence?: string }) {
  return (
    <div className="sd-sec-head">
      <div><span className="lbl">{s.n} · {s.title}</span><h2 id={sectionHeadingId(s)}>{heading ?? s.heading}</h2></div>
      {evidence ? <button type="button" className="ctrl-btn" data-evidence={evidence}>Evidence</button> : null}
    </div>
  );
}
