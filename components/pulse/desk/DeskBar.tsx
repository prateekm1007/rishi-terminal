"use client";

/**
 * The desk bar (token: pulse-v7-desk-chrome) — the row under the masthead
 * that carries the mockup's tab-bar note: the route hint (`/pulse?tab=<id>`,
 * plus `&sub=` for a non-default Global sub-view) and the Skim | Deep
 * segmented control (`[data-depth-btn]`, aria-pressed, persisted by the
 * shell). Below it, only in Skim, the banner that says what is hidden and
 * offers the way back to Deep.
 */

import type { PulseTab } from "@/lib/pulse/pulseTabs";
import { type Depth, routeHintPath } from "@/lib/pulse/desk/depth";

export interface DeskBarProps {
  depth: Depth;
  tab: PulseTab;
  /** The raw `?sub=` value; anything that is not a Global sub-view is ignored. */
  sub: string | null;
  onDepth: (depth: Depth) => void;
}

const TITLES: Record<Depth, string> = {
  skim: "Show concise headlines, charts, and core numbers only",
  deep: "Show full editorial context, lenses, and tables",
};

export function DeskBar({ depth, tab, sub, onDepth }: DeskBarProps) {
  return (
    <>
      <div className="pvd-desk-bar">
        <span className="pvd-route-hint pb-mono" id="routeHint">
          {routeHintPath(tab, sub)}
        </span>
        <span className="pvd-seg-toggle" role="group" aria-label="Reading depth">
          {(["skim", "deep"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              data-depth-btn={mode}
              aria-pressed={depth === mode}
              className={depth === mode ? "active" : undefined}
              title={TITLES[mode]}
              onClick={() => onDepth(mode)}
            >
              {mode === "skim" ? "Skim" : "Deep"}
            </button>
          ))}
        </span>
      </div>
      {depth === "skim" && (
        <div className="skim-banner" id="skimBanner">
          <span>
            <strong>Skim mode active</strong> — secondary context, archival briefs, and optional lenses are
            tucked away so you can read the tape in 30 seconds.
          </span>
          <button type="button" className="pvd-jump-link" data-depth-btn="deep" onClick={() => onDepth("deep")}>
            Switch to Deep view
          </button>
        </div>
      )}
    </>
  );
}
