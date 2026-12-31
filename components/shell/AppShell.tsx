"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { consumeAsk, readAskRequest, subscribeAsk } from "@/components/v81/askStore";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useLanguage } from "@/lib/language";
import { ACCESS_ROUTES, isInMarketsSection, MARKETS_HREF, MARKET_ROUTES, PRIMARY_ROUTES } from "@/lib/shell/nav";
import { ThemeToggle } from "./ThemeToggle";
import { SubTabStrip } from "./SubTabStrip";
import { TickerStrip } from "./TickerStrip";
import LazyGlobalSearchBar from "@/components/ui/LazyGlobalSearchBar";
import dynamic from "next/dynamic";
import { useMetricRegistry } from "@/components/v81/RegistryProvider";

// The two remaining drawers ship on every route through the shell, so they
// are loaded on demand (first open) rather than in every page's first-load
// JS — the bundle ratchet (E6-02) is the paired guard on this shell (C9).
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

/** The Markets item is the active destination for every Markets-section
 *  page (Economy Plus, Crypto, Forex) — v8.7 §01: nine destinations. */
function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/pulse") return isInMarketsSection(pathname);
  if (isInMarketsSection(pathname)) return false;
  return isActive(pathname, href);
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
  const [accountOpen, setAccountOpen] = useState(false);
  // v8.7 §01/§07: the raw 9-Field Metric Registry viewer and the Full Audit
  // list are INTERNAL tooling — never buttons in the customer shell. The
  // registry stays reachable for QA on any page through the URL fragment
  // #metric-registry (the page's own published entries, nothing else); the
  // Full Audit list lives at /methodology/audit. Users get the Evidence
  // Drawer from every [data-evidence] badge instead.
  const [registryOpen, setRegistryOpen] = useState(false);
  // v8.7 §01: a page's Ask bar (Today hero) hands its question to this ONE
  // sheet through the ask store. Open state and question are DERIVED from
  // the store during render (no setState-in-effect); the sheet is keyed on
  // the question so a second chip click remounts it with the new text. The
  // shell's own "Ask Rishi" button opens it empty, as before.
  const [manualAskOpen, setManualAskOpen] = useState(false);
  const askRequest = useSyncExternalStore(subscribeAsk, readAskRequest, () => null);
  const askOpen = manualAskOpen || askRequest !== null;
  const askQuestion = askRequest?.question ?? "";
  const closeAsk = () => {
    setManualAskOpen(false);
    if (askRequest) consumeAsk(askRequest);
  };
  const registryEntries = useMetricRegistry();
  useEffect(() => {
    const sync = () => setRegistryOpen(window.location.hash === "#metric-registry");
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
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
  const activeRoute = isInMarketsSection(pathname)
    ? PRIMARY_ROUTES.find((r) => r.href === "/pulse")
    : PRIMARY_ROUTES.find((r) => isActive(pathname, r.href));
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
                aria-current={isNavItemActive(pathname, route.href) ? "page" : undefined}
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
            <button type="button" className="ctrl-btn" onClick={() => setManualAskOpen(true)} aria-haspopup="dialog" data-shell-ask>
              Ask Rishi
            </button>
            <div className="shell-account" data-shell-account>
              <button
                type="button"
                className="ctrl-btn"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label="Account and access"
                onClick={() => setAccountOpen((v) => !v)}
                data-shell-account-toggle
              >
                Account ▾
              </button>
              {accountOpen ? (
                <div role="menu" aria-label="Account and access" className="shell-account-menu">
                  <Link role="menuitem" href="/auth/signin" className="shell-cta" onClick={() => setAccountOpen(false)}>
                    Sign in
                  </Link>
                  {ACCESS_ROUTES.map((route) => (
                    <Link key={route.href} role="menuitem" href={route.href} onClick={() => setAccountOpen(false)}>
                      {routeLabel(route)}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Row 3 — page crumb (the raw registry and Full Audit are internal tooling, v8.7 §07). */}
        <div className="shell-crumb" data-shell-crumb>
          <div>
            <Link href="/">Rishi Terminal</Link>
            <span aria-hidden="true"> / </span>
            <strong>{crumbTitle}</strong>
          </div>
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
              <div key={route.href}>
                <Link
                  href={route.href}
                  onClick={() => setDrawerOpen(false)}
                  style={{ display: "block", padding: "10px 8px", color: "var(--text-primary)" }}
                >
                  {routeLabel(route)}
                </Link>
                {route.href === MARKETS_HREF
                  ? MARKET_ROUTES.map((sub) => (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        onClick={() => setDrawerOpen(false)}
                        style={{ display: "block", padding: "6px 8px 6px 20px", color: "var(--text-secondary)", fontSize: 13 }}
                      >
                        {routeLabel(sub)}
                      </Link>
                    ))
                  : null}
              </div>
            ))}
            <div role="group" aria-label="Account and access" style={{ marginTop: 12, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
              {ACCESS_ROUTES.map((route) => (
                <Link
                  key={route.href}
                  href={route.href}
                  onClick={() => setDrawerOpen(false)}
                  style={{ display: "block", padding: "10px 8px", color: "var(--text-primary)" }}
                >
                  {routeLabel(route)}
                </Link>
              ))}
            </div>
            <div style={{ marginTop: 12 }}>
              <ThemeToggle />
            </div>
          </nav>
        </>
      ) : null}

      <main className="shell-main">{children}</main>

      {/* Site footer (task site-footer, 2026-12-31 — founder Pass-2 audit:
          "no semantic <footer> element and zero footer links"). One shared,
          semantic footer on every shell-rendered page: the free-access
          statement, the four standing destinations, and the standing
          disclaimer line the product already carries elsewhere. */}
      <footer className="shell-footer">
        <div className="shell-footer-links">
          <Link href="/pricing">Pricing</Link>
          <Link href="/methodology">Methodology</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
        <p className="shell-footer-note">
          Free — no tiers, no checkout. Educational research tool; not investment advice. Rishis are AI simulations, not the real investors.
        </p>
      </footer>

      {registryOpen ? <MetricRegistryDrawer open onClose={() => setRegistryOpen(false)} entries={registryEntries} /> : null}
      {askOpen ? <AskRishiSheet key={askQuestion} open onClose={closeAsk} defaultQuestion={askQuestion} /> : null}
    </div>
  );
}
