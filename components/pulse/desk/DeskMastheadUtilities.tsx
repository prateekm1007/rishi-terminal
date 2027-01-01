"use client";

/**
 * The masthead utilities (token: pulse-v7-desk-chrome) — the v7 mockup's
 * right-hand utility cluster: Jump ⌘K (the command palette), 60-Sec Brief
 * and My Brief with the live pin count. The theme toggle is NOT repeated
 * here: the shell already owns one (components/shell/ThemeToggle.tsx).
 */

export interface DeskMastheadUtilitiesProps {
  /** The live number of pinned signals. */
  pinCount: number;
  drawerOpen: boolean;
  onOpenPalette: () => void;
  onOpenBrief: () => void;
  onToggleDrawer: () => void;
}

export function DeskMastheadUtilities({
  pinCount,
  drawerOpen,
  onOpenPalette,
  onOpenBrief,
  onToggleDrawer,
}: DeskMastheadUtilitiesProps) {
  return (
    <span className="pvd-masthead-utils">
      <button
        type="button"
        className="pvd-util-btn"
        id="openCmdPalette"
        aria-haspopup="dialog"
        aria-label="Quick jump to any tab, ticker, sector, or evidence state"
        title="Quick jump to any tab, ticker, sector, or evidence state (⌘K or /)"
        data-desk-focus-fallback
        onClick={onOpenPalette}
      >
        Jump<span className="pvd-kbd-hint" aria-hidden="true">⌘K</span>
      </button>
      <button
        type="button"
        className="pvd-util-btn pvd-accent-btn"
        id="openBriefModal"
        aria-haspopup="dialog"
        onClick={onOpenBrief}
      >
        60-Sec Brief
      </button>
      <button
        type="button"
        className="pvd-util-btn"
        id="toggleDeskDrawer"
        aria-controls="deskDrawer"
        aria-expanded={drawerOpen}
        data-desk-drawer-toggle
        onClick={onToggleDrawer}
      >
        My Brief ({pinCount})
      </button>
    </span>
  );
}
