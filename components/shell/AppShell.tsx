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
import dynamic from "next/dynamic";
import { useMetricRegistry } from "@/components/v81/RegistryProvider";
import { AUDIT_ITEM_COUNT } from "@/components/v81/auditCount";

// The three drawers ship on every route through the shell, so they are
// loaded on demand (first open) rather than in every page's first-load JS —
// the bundle ratchet (E6-02) is the paired guard on this shell (C9).
const FullAuditDrawer = dynamic(
  () => import("@/components/v81/FullAuditDrawer").then((m) => m.FullAuditDrawer),
  { ssr: false },
);
const MetricRegistryDrawer = dynamic(
  () => import("@/components/v81/MetricRegistryDrawer").then((m) => m.MetricRegistryDrawer),
  { ssr: false },
);
const AskRishiSheet = dynamic(
  () => import("@/components/v81/AskRishiSheet").then((m) => m.AskRishiSheet),
  { ssr: false },
);
import type { PriceData } from "@/hooks/useLivePrices";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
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
  const [auditOpen, setAuditOpen] = useState(false);
  const [registryOpen, setRegistryOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const registryEntries = useMetricRegistry();
  const routeLabel = (route: (typeof PRIMARY_ROUTES)[number]) => {
    const translated = t(route.labelKey);
    if (!translated || translated === route.labelKey) return route.label;
    if (translated === translated.toUpperCase() && /[A-Z]/.test(translated) && translated.length > 2) {
      return route.label;
    }
    return translated;
  };
  // The crumb's page title: the active primary route's label, else the
  // first path segment (e.g. /methodology/x → "Methodology"), else "Today".
  const activeRoute = PRIMARY_ROUTES.find((r) => isActive(pathname, r.href));
  const crumbTitle = activeRoute
    ? routeLabel(activeRoute)
    : titleCase(decodeURIComponent(pathname.split("/").filter(Boolean)[0] ?? "") || "Today");

  return (
    <div className="v3-shell v81" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="shell-header" data-shell-chrome>
        {/* Row 1 — market ticker (the Master Storybook's top bar). */}
        <TickerStrip initialPrices={tickerInitialPrices} />

        {/* Row 2 — brand + primary navigation + global controls. */}
        <div className="shell-row1 v81-topbar">
          <button
            type="button"
            className="hamburger-btn"
            aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            ☰
          </button>
          <Link href="/" className="shell-brand" aria-label="Rishi Terminal home">
            <span className="shell-brand-mark" aria-hidden="true">R</span>
            <span>Rishi Terminal</span>
          </Link>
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
          <div className="shell-actions">
            <div className="shell-search">
              <LazyGlobalSearchBar />
            </div>
            <LanguageSelector />
            <ThemeToggle />
            <button type="button" className="ctrl-btn" onClick={() => setAuditOpen(true)} aria-haspopup="dialog" data-shell-audit>
              Full Audit ({AUDIT_ITEM_COUNT})
            </button>
            <button type="button" className="ctrl-btn" onClick={() => setAskOpen(true)} aria-haspopup="dialog" data-shell-ask>
              Ask Rishi
            </button>
            <Link href="/auth/signin" className="shell-cta">
              Sign in
            </Link>
          </div>
        </div>

        {/* Row 3 — page crumb + the 9-Field Metric Registry entry. */}
        <div className="shell-crumb" data-shell-crumb>
          <div>
            <Link href="/">Rishi Terminal</Link>
            <span aria-hidden="true"> / </span>
            <strong>{crumbTitle}</strong>
          </div>
          <button type="button" className="badge btn b-sky" onClick={() => setRegistryOpen(true)} aria-haspopup="dialog" data-shell-registry>
            9-Field Metric Registry
          </button>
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
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div style={{ marginBottom: 12 }}><LazyGlobalSearchBar /></div>
            <Link
              href="/auth/signin"
              onClick={() => setDrawerOpen(false)}
              className="shell-cta"
              style={{ display: "inline-flex", marginBottom: 12 }}
            >
              Sign in
            </Link>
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
            <button
              type="button"
              className="btn-ghost"
              style={{ marginTop: 12, width: "100%", justifyContent: "center" }}
              onClick={() => { setDrawerOpen(false); setAuditOpen(true); }}
            >
              Full Audit ({AUDIT_ITEM_COUNT})
            </button>
            <div style={{ marginTop: 12 }}>
              <ThemeToggle />
            </div>
          </nav>
        </>
      ) : null}

      <main className="shell-main">{children}</main>

      {auditOpen ? <FullAuditDrawer open onClose={() => setAuditOpen(false)} /> : null}
      {registryOpen ? <MetricRegistryDrawer open onClose={() => setRegistryOpen(false)} entries={registryEntries} /> : null}
      {askOpen ? <AskRishiSheet open onClose={() => setAskOpen(false)} /> : null}
    </div>
  );
}
