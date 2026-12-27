export interface ShellRoute {
  href: string;
  label: string;
  /** Shown in the tablet top-4 strip. */
  tabletPrimary?: boolean;
}

/** Row 1 primary routes (Slide 03). Methodology stays reachable by URL, not this bar. */
export const PRIMARY_ROUTES: ShellRoute[] = [
  { href: "/", label: "Today", tabletPrimary: true },
  { href: "/stocks", label: "Stocks", tabletPrimary: true },
  { href: "/lab", label: "Lab", tabletPrimary: true },
  { href: "/alerts", label: "Alerts", tabletPrimary: true },
  { href: "/crypto", label: "Crypto" },
  { href: "/forex", label: "Forex" },
  { href: "/commodities", label: "Commodities" },
  { href: "/bonds", label: "Bonds" },
  { href: "/pulse", label: "Economy+" },
  { href: "/rishis", label: "Rishis" },
  { href: "/news", label: "News" },
  { href: "/pricing", label: "Pricing" },
];

export const DATA_BASELINE = "PROD-FAITHFUL-2026-12-27";
