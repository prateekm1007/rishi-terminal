"use client";

/**
 * The quiet next-tab row (token: pulse-v7-desk-chrome) — the v7 mockup's
 * footer-adjacent tab advance: `Next: <tab> →`, wrapping back to Overview
 * after the last tab. It sits ABOVE the page's existing semantic footer
 * (never a second footer) and links through the strip's own URL convention.
 */

import Link from "next/link";
import type { PulseTab } from "@/lib/pulse/pulseTabs";
import { nextTabHref } from "@/lib/pulse/desk/depth";

export function NextTabRow({ tab }: { tab: PulseTab }) {
  const next = nextTabHref(tab);
  return (
    <div className="next-tab-row">
      <Link href={next.href} className="pvd-jump-link" data-go-next={next.href}>
        {next.label}
      </Link>
    </div>
  );
}
