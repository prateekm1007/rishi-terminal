"use client";

// v8.8 §05/§09 — scroll-aware anchor navigation for the stock detail's
// single-scroll sections. It replaces the shell's eight look-alike section
// tabs. The links render in the first byte (they work before any script
// runs) and stay out of the lazy chunk; only the scroll-spy that marks the
// active section is loaded together with the chart workspace, so the page's
// first-load bundle carries the links and nothing else from this feature.
//
// v8.8.4 (commodity workspace): the strip is shared, not forked — `sections`,
// `ariaLabel` and `legacyTabs` are OPTIONAL and a caller that passes none
// renders exactly the stock detail's own strip (its tests pin the source).
import { useState } from "react";
import dynamic from "next/dynamic";

import { STOCK_DETAIL_SECTIONS, type StockDetailSection } from "./stockDetailSections";

const AnchorSpy = dynamic(() => import("./AnchorSpy").then((m) => m.AnchorSpy), { ssr: false, loading: () => null });

/** What a section needs to be anchorable — the stock list's shape, structural so other classes can pass their own. */
export interface AnchorSection {
  id: string;
  n: number;
  title: string;
  heading: string | null;
}

export interface AnchorNavProps {
  /** Defaults to the stock detail's sections. */
  sections?: readonly AnchorSection[];
  /** Defaults to "Stock detail sections". */
  ariaLabel?: string;
  /** Legacy `?tab=` spellings → section id; defaults to the stock detail's map. */
  legacyTabs?: Readonly<Record<string, string>>;
}

export function AnchorNav({ sections, ariaLabel = "Stock detail sections", legacyTabs }: AnchorNavProps = {}) {
  const [active, setActive] = useState<string>((sections ?? STOCK_DETAIL_SECTIONS)[0].id);
  const link = (s: StockDetailSection | AnchorSection) => (
    <a key={s.id} href={`#${s.id}`} className={`sd-anchor${active === s.id ? " active" : ""}`} aria-current={active === s.id ? "true" : undefined} data-sd-anchor={s.id}>
      {s.n}. {s.title}
    </a>
  );
  return (
    <>
      <AnchorSpy onActive={setActive} sections={sections} legacyTabs={legacyTabs} />
      <nav className="sd-anchor-wrap" aria-label={ariaLabel} data-sd-anchor-nav>
        {sections ? sections.map((s) => link(s)) : STOCK_DETAIL_SECTIONS.map((s) => link(s))}
      </nav>
    </>
  );
}
