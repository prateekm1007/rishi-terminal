import type { CSSProperties, HTMLAttributes, ReactNode } from "react";

/**
 * <Bento> composition primitives for the Master Storybook layer (`.v81`).
 *
 * Thin and presentational: nothing here holds or fabricates data. Callers
 * pass observed values or `null`, and a `null` KPI value renders as an em
 * dash (rule 3/16). The shell-level primitives (ProvenanceBadge,
 * EconomistLens, StoryProToggle, Drawer, StressCard) live in their own
 * files; this module holds the tile / KPI / badge / segmented control /
 * hint / bar helpers every route slice composes with.
 *
 * Tile is the `.v81 .card` rule. The legacy global `[class*='card']` rule
 * pins a card's background colour, so a tinted tile carries its tint on a
 * left border (`accent`) instead of a background — and colour is never the
 * only carrier of meaning (the badge/label is).
 */

export type BadgeTone = "em" | "sky" | "am" | "pu" | "rd" | "nt";

const BADGE_CLASS: Record<BadgeTone, string> = {
  em: "b-em",
  sky: "b-sky",
  am: "b-am",
  pu: "b-pu",
  rd: "b-rd",
  nt: "b-nt",
};

export function Badge({
  tone = "nt",
  children,
  title,
  className = "",
}: {
  tone?: BadgeTone;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span className={`badge ${BADGE_CLASS[tone]} ${className}`.trim()} title={title}>
      {children}
    </span>
  );
}

/** Accent border colours for a tinted tile — same palette as the badges. */
const TILE_ACCENT: Record<Exclude<BadgeTone, "nt">, string> = {
  em: "var(--accent-strong)",
  sky: "var(--info-cyan)",
  am: "var(--warn-fg)",
  pu: "var(--violet)",
  rd: "var(--neg-fg)",
};

export function Tile({
  children,
  variant,
  tone,
  className = "",
  style,
  as: Tag = "section",
  ...rest
}: {
  children: ReactNode;
  variant?: "alt" | "hero";
  /** Left-border accent; the badge in the tile still names the state. */
  tone?: Exclude<BadgeTone, "nt">;
  className?: string;
  style?: CSSProperties;
  as?: "section" | "article" | "div";
} & Omit<HTMLAttributes<HTMLElement>, "style" | "className" | "children">) {
  const cls = ["card", variant ?? "", className].filter(Boolean).join(" ");
  const tinted: CSSProperties | undefined = tone ? { borderLeft: `3px solid ${TILE_ACCENT[tone]}`, ...style } : style;
  return (
    <Tag className={cls} style={tinted} {...rest}>
      {children}
    </Tag>
  );
}

export function Kpi({
  label,
  value,
  hint,
  badge,
  tone,
  small,
  valueClass = "",
  monospace = true,
}: {
  label: ReactNode;
  /** A number/string or `null` — null renders "—". */
  value: ReactNode | null | undefined;
  hint?: ReactNode;
  badge?: ReactNode;
  tone?: "primary" | "quiet";
  small?: boolean;
  valueClass?: string;
  monospace?: boolean;
}) {
  return (
    <div className={`kpi ${tone ?? ""}`.trim()}>
      <div className="kpi-top">
        <span className="lbl">{label}</span>
        {badge}
      </div>
      <div className={`kv ${small ? "sm" : ""} ${monospace ? "mono" : ""} ${valueClass}`.trim()}>
        {value === null || value === undefined || value === "" ? "—" : value}
      </div>
      {hint ? <div className="ks">{hint}</div> : null}
    </div>
  );
}

/** Segmented control (`.v81 .seg`); the active option is aria-pressed. */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} disabled={disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionHead({ title, sub, right, serif }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; serif?: boolean }) {
  return (
    <div className="row card-head" style={{ alignItems: "flex-start" }}>
      <div style={{ minWidth: 0 }}>
        {/* `.v81 .card h2` styles headings inside a card only; a section head may sit outside one. */}
        <h2 className={serif ? "serif" : undefined} style={{ fontSize: serif ? 17 : 15, fontWeight: serif ? 700 : 800, margin: "0 0 8px", letterSpacing: "-.01em" }}>
          {title}
        </h2>
        {sub ? <div className="lbl" style={{ marginTop: 2 }}>{sub}</div> : null}
      </div>
      {right}
    </div>
  );
}

/** Dashed honest-state box (`.v81 .hint-box`); optional title names the state. */
export function Hint({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="hint-box">
      {title ? <div className="lbl warn" style={{ marginBottom: 4 }}>{title}</div> : null}
      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{children}</div>
    </div>
  );
}

const BAR_COLOR: Record<Exclude<BadgeTone, "nt">, string> = {
  em: "var(--accent)",
  sky: "var(--info-cyan)",
  am: "var(--warn-fg)",
  pu: "var(--violet)",
  rd: "var(--neg-fg)",
};

export function Bar({ pct, tone = "em", label }: { pct: number | null; tone?: Exclude<BadgeTone, "nt">; label?: string }) {
  const width = pct === null || !Number.isFinite(pct) ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <div className="bar-bg" role="img" aria-label={label ?? `${width.toFixed(0)}%`} title={label}>
      <div className="bar-fg" style={{ width: `${width}%`, background: BAR_COLOR[tone] }} />
    </div>
  );
}
