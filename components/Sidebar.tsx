"use client";

/**
 * Compatibility export for tests that still read this module for nav hrefs.
 * The V3 shell (AppShell) is the live navigation; this file keeps the same
 * destination list so News, Stocks, Rishis, Pricing, Commodities and Bonds
 * remain present (zero deletions).
 */
import { PRIMARY_ROUTES } from "@/lib/shell/nav";

export default function Sidebar() {
  return (
    <aside className="shell-sidebar" hidden>
      <nav>
        {PRIMARY_ROUTES.map((item) => (
          <a key={item.href} href={item.href}>
            {item.label}
          </a>
        ))}
      </nav>
    </aside>
  );
}

export const SIDEBAR_HREFS = PRIMARY_ROUTES.map((r) => r.href);
