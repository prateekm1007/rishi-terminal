export interface ShellRoute {
  href: string;
  label: string;
  /** Catalog key so the shell nav follows the active locale. */
  labelKey: string;
  /** Shown in the tablet top-4 strip. */
  tabletPrimary?: boolean;
}

/**
 * Row 1 primary destinations — the v8.7 Master Implementation Spec (§01):
 * NINE first-class screens on one shared shell (Today, Markets, Stocks,
 * Commodities, Bonds, Portfolio Lab, News, Alerts, Rishis). Crypto and
 * Forex keep their routes and APIs and are reached as Markets
 * sub-destinations (MARKET_ROUTES + the section tab strip); Pricing lives
 * in the account/access group (ACCESS_ROUTES). No route was removed.
 */
export const PRIMARY_ROUTES: ShellRoute[] = [
  { href: "/", label: "Today", labelKey: "nav.today", tabletPrimary: true },
  { href: "/pulse", label: "Markets", labelKey: "nav.marketsSection", tabletPrimary: true },
  { href: "/stocks", label: "Stocks", labelKey: "nav.screener", tabletPrimary: true },
  { href: "/commodities", label: "Commodities", labelKey: "nav.commodities" },
  { href: "/bonds", label: "Bonds", labelKey: "nav.bonds" },
  { href: "/lab", label: "Portfolio Lab", labelKey: "nav.portfolioLab", tabletPrimary: true },
  { href: "/news", label: "News", labelKey: "nav.news" },
  { href: "/alerts", label: "Alerts", labelKey: "nav.alerts" },
  { href: "/rishis", label: "Rishis", labelKey: "nav.rishis" },
];

/** The Markets section's own destinations (the /pulse tab strip carries them too). */
export const MARKETS_HREF = "/pulse";

export const MARKET_ROUTES: ShellRoute[] = [
  { href: "/crypto", label: "Crypto", labelKey: "nav.crypto" },
  { href: "/forex", label: "Forex", labelKey: "nav.forex" },
];

/** Account / access group (topbar account menu + mobile drawer). */
export const ACCESS_ROUTES: ShellRoute[] = [
  { href: "/pricing", label: "Pricing", labelKey: "nav.pricing" },
  { href: "/privacy", label: "Privacy", labelKey: "nav.privacy" },
  { href: "/terms", label: "Terms", labelKey: "nav.terms" },
];

/** Every customer-facing destination the shell exposes (nav + markets + access). */
export const SHELL_ROUTES: ShellRoute[] = [...PRIMARY_ROUTES, ...MARKET_ROUTES, ...ACCESS_ROUTES];

export const PRIMARY_ROUTE_COUNT = PRIMARY_ROUTES.length;

/** Prefixes whose pages belong to the Markets section (the Markets nav item is active on them). */
export const MARKETS_SECTION_PREFIXES: readonly string[] = ["/pulse", "/crypto", "/forex"];

export function isInMarketsSection(pathname: string): boolean {
  return MARKETS_SECTION_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(`${p}?`));
}

export const DATA_BASELINE = "PROD-FAITHFUL-2026-12-27";
