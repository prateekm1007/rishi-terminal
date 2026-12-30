"use client";

// v8.8 §05/§09 — scroll-aware anchor navigation for the stock detail's
// single-scroll sections. It replaces the shell's eight look-alike section
// tabs. The links render in the first byte (they work before any script
// runs) and stay out of the lazy chunk; only the scroll-spy that marks the
// active section is loaded together with the chart workspace, so the page's
// first-load bundle carries the links and nothing else from this feature.
import { useState } from "react";
import dynamic from "next/dynamic";

import { STOCK_DETAIL_SECTIONS } from "./stockDetailSections";

const AnchorSpy = dynamic(() => import("./AnchorSpy").then((m) => m.AnchorSpy), { ssr: false, loading: () => null });

export function AnchorNav() {
  const [active, setActive] = useState<string>(STOCK_DETAIL_SECTIONS[0].id);
  return (
    <>
      <AnchorSpy onActive={setActive} />
      <nav className="sd-anchor-wrap" aria-label="Stock detail sections" data-sd-anchor-nav>
        {STOCK_DETAIL_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={`sd-anchor${active === s.id ? " active" : ""}`} aria-current={active === s.id ? "true" : undefined} data-sd-anchor={s.id}>
            {s.n}. {s.title}
          </a>
        ))}
      </nav>
    </>
  );
}
