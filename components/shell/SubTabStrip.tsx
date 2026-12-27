"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { subTabsForPath } from "@/lib/shell/subtabs";

export function SubTabStrip() {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams();
  const tabs = subTabsForPath(pathname);
  if (tabs.length === 0) return null;

  const current = `${pathname}${search?.toString() ? `?${search.toString()}` : ""}`;

  return (
    <div className="shell-row2">
      <nav className="subtab-strip" aria-label="Section tabs">
        {tabs.map((tab) => {
          const active =
            tab.href === pathname ||
            current === tab.href ||
            (tab.href.includes("?tab=") && current.startsWith(tab.href));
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
