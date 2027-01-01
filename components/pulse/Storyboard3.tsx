"use client";

/**
 * components/pulse/Storyboard3.tsx — the v7 Scott McCloud opening strip
 * (token: pulse-v7-storyboard): each Market Pulse tab opens with a
 * three-panel micro-storyboard — one hairline panel per act of the
 * session, each carrying a single observed stat, one line of copy and a
 * pure-CSS micro-diagram (a two-tone split bar, a zero-line tick bar or
 * an OHLC range bullet). No multi-line axes, no invented trend lines.
 *
 * Every panel is derived by its owning tab from the SAME observed
 * payload that tab already renders — never from the design mockup's
 * exemplar figures (those are 1 Jan 2027 snapshot examples, not data).
 * A missing observation renders the honest "—" stat with a withheld
 * copy line and NO diagram: nothing is estimated to fill a shape
 * (C36 — null is a real value, never zero).
 *
 * Deterministic: pure render, no hooks, no clock, no randomness.
 */
import Link from "next/link";

export type SbTone = "up" | "down" | "stale" | "sim" | "accent" | "hair";

/** The three pure-CSS hairline micro-diagrams (v7's geometric vocabulary). */
export type SbDiagram =
  | { kind: "split"; parts: ReadonlyArray<{ widthPct: number; tone: SbTone }> }
  | { kind: "zero"; side: "left" | "right"; widthPct: number; tone: "up" | "down" | "accent" }
  | { kind: "range"; fillPct: number; tone: "up" | "down" | "accent" };

export interface StoryboardPanel {
  /** The panel's act label, e.g. "India Equities". */
  kicker: string;
  /** The panel's one observed stat ("▲ 0.92%", "9 / 10", "—"). */
  stat: string;
  /** Text tone class for the stat: pb-up / pb-down / pb-mute / pb-stale / pb-sim. */
  statClass: string;
  /** One editorial line, derived from observed values only. */
  copy: string;
  /** null = withheld state: the panel renders no decorative shape at all. */
  diagram: SbDiagram | null;
  /** When set, the whole panel deep-links (the mockup's click-through). */
  href?: string;
}

const clampPct = (v: number) => Math.max(0, Math.min(100, v));

function toneVar(t: SbTone): string {
  switch (t) {
    case "up":
      return "var(--pb-up)";
    case "down":
      return "var(--pb-down)";
    case "stale":
      return "var(--pb-stale)";
    case "sim":
      return "var(--pb-sim)";
    case "accent":
      return "var(--pb-accent)";
    default:
      return "var(--pb-hair)";
  }
}

function MicroDiagram({ d }: { d: SbDiagram }) {
  if (d.kind === "split") {
    return (
      <span className="pb-micro-split" aria-hidden="true">
        {d.parts.map((p, i) => (
          <span key={i} style={{ width: `${clampPct(p.widthPct)}%`, background: toneVar(p.tone) }} />
        ))}
      </span>
    );
  }
  if (d.kind === "zero") {
    const pos = d.side === "left" ? { right: "50%" } : { left: "50%" };
    return (
      <span className="pb-micro-zero" aria-hidden="true">
        <span
          className="pb-micro-zero-bar"
          style={{ ...pos, width: `${clampPct(d.widthPct)}%`, background: toneVar(d.tone) }}
        />
        <span className="pb-micro-zero-tick" />
      </span>
    );
  }
  return (
    <span className="pb-micro-range" aria-hidden="true">
      <span
        className="pb-micro-range-fill"
        style={{ width: `${clampPct(d.fillPct)}%`, background: toneVar(d.tone) }}
      />
      <span className="pb-micro-range-mid" />
      <span className="pb-micro-range-dot" style={{ left: `${clampPct(d.fillPct)}%` }} />
    </span>
  );
}

export function Storyboard3({
  label,
  panels,
}: {
  label: string;
  panels: readonly StoryboardPanel[];
}) {
  return (
    <section className="pb-storyboard-3" aria-label={label}>
      {panels.map((p, i) => {
        const body = (
          <>
            <span className="pb-sb-kicker">
              <span>
                {String(i + 1).padStart(2, "0")} · {p.kicker}
              </span>
              {p.href ? <span>Open →</span> : null}
            </span>
            <span className={`pb-sb-stat ${p.statClass}`}>{p.stat}</span>
            <p className="pb-sb-copy">{p.copy}</p>
            {p.diagram ? <MicroDiagram d={p.diagram} /> : null}
          </>
        );
        return p.href ? (
          <Link key={`${p.kicker}-${i}`} className="pb-sb-panel" href={p.href}>
            {body}
          </Link>
        ) : (
          <div key={`${p.kicker}-${i}`} className="pb-sb-panel">
            {body}
          </div>
        );
      })}
    </section>
  );
}

/** A two-part split whose remainder is the hairline track. */
export function splitDiagram(sharePct: number, tone: SbTone): SbDiagram {
  const w = clampPct(sharePct);
  return { kind: "split", parts: [{ widthPct: w, tone }, { widthPct: 100 - w, tone: "hair" }] };
}

/** A zero-line bar: direction by sign, width by magnitude (indicative shape,
 *  clamped so a tiny move still reads; aria-hidden decoration either way). */
export function zeroDiagram(pct: number | null): SbDiagram | null {
  if (pct === null || !Number.isFinite(pct)) return null;
  return {
    kind: "zero",
    side: pct < 0 ? "left" : "right",
    widthPct: Math.max(4, Math.min(48, Math.abs(pct) * 8)),
    tone: pct < 0 ? "down" : pct > 0 ? "up" : "accent",
  };
}

/** An OHLC range bullet: fill + dot at the close's position in the day band. */
export function rangeDiagram(posPct: number | null, down: boolean): SbDiagram | null {
  if (posPct === null || !Number.isFinite(posPct)) return null;
  return { kind: "range", fillPct: clampPct(posPct), tone: down ? "down" : "up" };
}
