"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { subTabsForPath } from "@/lib/shell/subtabs";
import { canonicalPulseTab } from "@/lib/pulse/pulseTabs";

/**
 * The section tab strip. The active pill + aria-current sync from the LIVE
 * router search state (useSearchParams) — the pulse-shell-6tab fix for the
 * sticky-Evidence bug: the strip used to snapshot window.location.search
 * once per pathname change, so a same-path query navigation (e.g. leaving
 * /pulse?tab=evidence for /pulse) left the stale pill lit while the page
 * rendered Overview. useSearchParams updates on every navigation
 * (including popstate), and /pulse's ?tab= is canonicalized through
 * canonicalPulseTab so legacy aliases and unknowns light the pane that
 * actually renders — never a dead or stale pill.
 *
 * useSearchParams needs a Suspense boundary on prerendered routes; the
 * fallback renders the same strip with no query awareness, so nothing
 * shifts when it swaps in.
 */
function SubTabStripRow({ pathname }: { pathname: string }) {
  const tabs = subTabsForPath(pathname);
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const current = `${pathname}${searchParams.toString() ? `?${searchParams}` : ""}`;
  const isPulse = pathname === "/pulse" || pathname === "/pulse/markets";
  // /pulse: ?tab= is the single source of tab state; canonicalPulseTab maps
  // legacy aliases and unknowns onto the six real panes (no dead pills).
  const canonical = isPulse ? canonicalPulseTab(rawTab) : null;

  return (
    <div className="shell-row2">
      <nav className="subtab-strip" aria-label="Section tabs">
        {tabs.map((tab) => {
          const hrefTab = tab.href.includes("?tab=")
            ? new URLSearchParams(tab.href.split("?")[1] ?? "").get("tab")
            : null;
          const active = isPulse
            ? hrefTab !== null && canonical === hrefTab
            : tab.href === pathname ||
              current === tab.href ||
              (hrefTab !== null && rawTab === hrefTab) ||
              // Default tab (no ?tab= in the URL): only a tab of the CURRENT path can
              // be the default — so /forex never lights another section's "Overview".
              (!rawTab && hrefTab === "overview" && tab.href.startsWith(`${pathname}?tab=overview`));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={active ? "is-active" : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function SubTabStrip() {
  const pathname = usePathname() ?? "/";
  const tabs = subTabsForPath(pathname);
  if (tabs.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <SubTabStripRow pathname={pathname} />
    </Suspense>
  );
}
