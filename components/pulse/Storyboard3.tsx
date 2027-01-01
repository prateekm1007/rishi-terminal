/**
 * components/pulse/Storyboard3.tsx — the v7 McCloud pass's 3-panel visual
 * storyboard (token: pulse-v7-mccloud-edition): the signature hairline
 * opening rhythm on every Market Pulse tab. Three sb-panels, each with a
 * mono kicker, one observed statistic, one derived sentence, and a pure
 * hairline micro-diagram — Scott McCloud's closure: three beats the reader
 * completes into the morning's story.
 *
 * Every panel's copy and statistic are COMPUTED by lib/pulse/
 * storyboardPanels.ts from the same observed snapshot the tab renders —
 * never hand-typed exemplar figures; a panel whose inputs are unobserved
 * states the withholding instead of a default read.
 */
'use client';
import { MicroSplit, MicroZero, MicroRange } from "./micro/MicroDiagrams";
import type { StoryPanelInput, StoryPanelMicro } from "@/lib/pulse/storyboardPanels";

export type { StoryPanelInput };

function renderMicro(m: StoryPanelMicro) {
  switch (m.kind) {
    case "split":
      return <MicroSplit parts={m.parts} />;
    case "zero":
      return <MicroZero side={m.side} widthPct={m.widthPct} color={m.color} />;
    case "range":
      return <MicroRange fillPct={m.fillPct} color={m.color} />;
    default:
      return <span className="pb-micro-none" aria-hidden="true" />;
  }
}

export interface StoryboardPanel {
  /** "01 · India Equities" — the mono kicker line. */
  kicker: string;
  /** The panel's ONE observed statistic, pre-rendered ("▲ 0.92%"). */
  stat: string;
  /** Tone class for the stat: pb-up / pb-down / "" (neutral). */
  statCls: string;
  /** One derived sentence — withheld text when inputs are unobserved. */
  copy: string;
  /** The hairline micro-diagram descriptor — rendered via the micro components. */
  micro: StoryPanelMicro;
  /** Optional action target — rendered as data-tab jump handled by the page. */
  jumpTab?: string;
  /** Optional toast text (data-toast) for panels that only inform. */
  toast?: string;
}

export function Storyboard3({ label, panels }: { label: string; panels: readonly StoryPanelInput[] }) {
  return (
    <section className="storyboard-3" aria-label={label}>
      {panels.map((p, i) => (
        <button
          key={i}
          type="button"
          className="sb-panel"
          data-sb-jump={p.jumpTab ?? undefined}
          data-toast={p.toast ?? undefined}
        >
          <span className="sb-kicker">
            <span>{p.kicker}</span>
            <span>{p.toast ? "Details →" : "Open →"}</span>
          </span>
          <span className={`sb-stat ${p.statCls}`}>{p.stat}</span>
          <p className="sb-copy">{p.copy}</p>
          {renderMicro(p.micro)}
        </button>
      ))}
    </section>
  );
}
