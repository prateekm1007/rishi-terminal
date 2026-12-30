/**
 * <ScrollRegion> — the one horizontally scrollable container the Pulse
 * tabs use for wide tables and charts (v8.7 §01: "Contained horizontal
 * scrolling on wide tables").
 *
 * Accessibility (WCAG 2.2 AA, axe `scrollable-region-focusable`): a region
 * that scrolls must be reachable by keyboard, or keyboard and switch users
 * can never see the columns that overflow at 390 px. The 36-combo Pulse
 * probe found four such regions on overview / currency / breadth / blocks
 * at 390 px (clean at 1440) — the desktop-only CI axe smoke could not see
 * them. Every scroll container on these tabs goes through this component.
 */
export function ScrollRegion({
  label,
  children,
  style,
  className,
}: {
  /** Names the content for assistive tech, e.g. "Currency sensitivity matrix". */
  label: string;
  /** Optional only for the createElement form used in *.test.ts (vitest collects no .tsx); JSX always passes it. */
  children?: React.ReactNode;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <div
      className={className ? `tbl-wrap ${className}` : "tbl-wrap"}
      role="region"
      aria-label={`${label} — scrolls horizontally`}
      tabIndex={0}
      style={style}
      data-scroll-region
    >
      {children}
    </div>
  );
}
