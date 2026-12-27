"use client";

/**
 * Legacy hamburger retained for smoke selectors. The V3 AppShell owns
 * the mobile drawer; this component stays mounted only if a caller still
 * imports it.
 */
export function HamburgerMenu() {
  return (
    <button type="button" className="hamburger-btn" aria-label="Open navigation" hidden>
      ☰
    </button>
  );
}
