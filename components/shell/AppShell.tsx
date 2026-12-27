"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useLanguage } from "@/lib/language";
import { PRIMARY_ROUTES } from "@/lib/shell/nav";
import { ThemeToggle } from "./ThemeToggle";
import { SubTabStrip } from "./SubTabStrip";
import { ProvenanceStrip } from "./ProvenanceStrip";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  researchFeedsEnabled = false,
}: {
  children: React.ReactNode;
  researchFeedsEnabled?: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const { t } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const routeLabel = (route: (typeof PRIMARY_ROUTES)[number]) => t(route.labelKey) || route.label;

  const tabletPrimary = PRIMARY_ROUTES.filter((r) => r.tabletPrimary);
  const tabletMore = PRIMARY_ROUTES.filter((r) => !r.tabletPrimary);

  return (
    <div className="v3-shell" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="shell-header">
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
          <nav className="shell-nav" aria-label="Primary">
            {PRIMARY_ROUTES.map((route) => (
              <Link
                key={route.href}
                href={route.href}
                aria-current={isActive(pathname, route.href) ? "page" : undefined}
                className={route.tabletPrimary ? undefined : "nav-desktop-only"}
              >
                {routeLabel(route)}
              </Link>
            ))}
          </nav>
          <div className="shell-tablet-nav" style={{ display: "none" }} />
          <button
            type="button"
            className="shell-more-btn"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            More
          </button>
          <div style={{ width: 140, flexShrink: 0 }} className="shell-lang">
            <LanguageSelector />
          </div>
          <ThemeToggle />
          <Link href="/auth/signin" className="shell-cta">
            Sign in
          </Link>
        </div>
        {moreOpen ? (
          <nav className="subtab-strip" aria-label="More routes" style={{ padding: "0 16px 8px" }}>
            {tabletMore.map((route) => (
              <Link key={route.href} href={route.href} onClick={() => setMoreOpen(false)}>
                {routeLabel(route)}
              </Link>
            ))}
          </nav>
        ) : null}
        <SubTabStrip />
        <ProvenanceStrip researchFeedsEnabled={researchFeedsEnabled} />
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
