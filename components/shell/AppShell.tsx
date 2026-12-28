"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useLanguage } from "@/lib/language";
import { PRIMARY_ROUTES } from "@/lib/shell/nav";
import { ThemeToggle } from "./ThemeToggle";
import { SubTabStrip } from "./SubTabStrip";
import { TickerStrip } from "./TickerStrip";
import LazyGlobalSearchBar from "@/components/ui/LazyGlobalSearchBar";
import type { PriceData } from "@/hooks/useLivePrices";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  tickerInitialPrices,
}: {
  children: React.ReactNode;
  researchFeedsEnabled?: boolean;
  /** P0 (live audit 2026-12-28): the layout's SSR snapshot for the shell
   *  ticker — the ticker's first byte carries sourced values on EVERY
   *  route, not only / (whose dashboard passed its own snapshot). The
   *  client hook still revalidates on mount. */
  tickerInitialPrices?: Record<string, PriceData> | null;
}) {
  const pathname = usePathname() ?? "/";
  const { t } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const routeLabel = (route: (typeof PRIMARY_ROUTES)[number]) => {
    const translated = t(route.labelKey);
    if (!translated || translated === route.labelKey) return route.label;
    if (translated === translated.toUpperCase() && /[A-Z]/.test(translated) && translated.length > 2) {
      return route.label;
    }
    return translated;
  };

  return (
    <div className="v3-shell" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="shell-header" data-shell-chrome>
        <div className="shell-row1">
          <button
            type="button"
            className="hamburger-btn"
            aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            ☰
          </button>
          <Link href="/" className="shell-brand">
            <span className="shell-brand-mark">R</span>
            <span>Rishi Terminal</span>
          </Link>
          <div className="shell-search">
            <LazyGlobalSearchBar />
          </div>
          <LanguageSelector />
          <ThemeToggle />
          <Link href="/auth/signin" className="shell-cta">
            Sign in
          </Link>
        </div>
        <TickerStrip initialPrices={tickerInitialPrices} />
        <div className="shell-row3">
          <nav className="shell-nav" aria-label="Primary">
            {PRIMARY_ROUTES.map((route) => (
              <Link
                key={route.href}
                href={route.href}
                aria-current={isActive(pathname, route.href) ? "page" : undefined}
              >
                {routeLabel(route)}
              </Link>
            ))}
          </nav>
        </div>
        <SubTabStrip />
      </header>

      {drawerOpen ? (
        <>
          <div
            className="mobile-sidebar-overlay"
            onClick={() => setDrawerOpen(false)}
            style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", zIndex: 150 }}
          />
          <nav
            className="mobile-sidebar"
            aria-label="Mobile"
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              bottom: 0,
              width: 280,
              background: "var(--bg-surface)",
              zIndex: 151,
              padding: 16,
              overflowY: "auto",
            }}
          >
            {PRIMARY_ROUTES.map((route) => (
              <Link
                key={route.href}
                href={route.href}
                onClick={() => setDrawerOpen(false)}
                style={{ display: "block", padding: "10px 8px", color: "var(--text-primary)" }}
              >
                {routeLabel(route)}
              </Link>
            ))}
          </nav>
        </>
      ) : null}

      <main className="shell-main">{children}</main>
    </div>
  );
}
