export interface ShellRoute {
  href: string;
  label: string;
  /** Catalog key so the shell nav follows the active locale. */
  labelKey: string;
  /** Shown in the tablet top-4 strip. */
  tabletPrimary?: boolean;
}

/** Row 1 primary routes (Slide 03). Methodology stays reachable by URL, not this bar. */
export const PRIMARY_ROUTES: ShellRoute[] = [
  { href: "/", label: "Today", labelKey: "nav.today", tabletPrimary: true },
  { href: "/stocks", label: "Stocks", labelKey: "nav.screener", tabletPrimary: true },
  { href: "/lab", label: "Lab", labelKey: "nav.portfolioLab", tabletPrimary: true },
  { href: "/alerts", label: "Alerts", labelKey: "nav.alerts", tabletPrimary: true },
  { href: "/crypto", label: "Crypto", labelKey: "nav.crypto" },
  { href: "/forex", label: "Forex", labelKey: "nav.forex" },
  { href: "/commodities", label: "Commodities", labelKey: "nav.commodities" },
  { href: "/bonds", label: "Bonds", labelKey: "nav.bonds" },
  { href: "/pulse", label: "Economy+", labelKey: "nav.economyPlus" },
  { href: "/rishis", label: "Rishis", labelKey: "nav.rishis" },
  { href: "/news", label: "News", labelKey: "nav.news" },
  { href: "/pricing", label: "Pricing", labelKey: "nav.pricing" },
];

export const DATA_BASELINE = "PROD-FAITHFUL-2026-12-27";
