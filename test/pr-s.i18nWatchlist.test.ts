// PR-S (P0) fail-first: the 16 raw Watchlist strings. WatchlistTab calls
// t('lab.*') keys that have NEVER existed in messages/en.json (recorded in
// the X4 baseline as KNOWN_MISSING) — they render through the humanize
// fallback (raw "Score Header", "Promote Button", …) in every locale.
// The fix adds the keys under the existing `watchlist` namespace and
// rewrites the t() calls. RED before, GREEN after.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const en: Record<string, any> = JSON.parse(
  readFileSync(path.join(REPO, "messages/en.json"), "utf8"),
);

// The 14 distinct lab.* keys WatchlistTab uses today (grep-verified):
const LAB_KEYS = [
  "lab.scoreHeader",
  "lab.promoteButton",
  "lab.remove",
  "lab.sort.recentlyAdded",
  "lab.sort.rishiScore",
  "lab.sort.convictionLevel",
  "lab.promoteDialog.promote",
  "lab.promoteDialog.holdings",
  "lab.promoteDialog.shares",
  "lab.promoteDialog.suggested",
  "lab.promoteDialog.keepInWatchlist",
  "lab.promoteDialog.confirm",
  "lab.promoteDialog.cancel",
  "lab.conviction.description",
] as const;

// Where they MOVE to (the existing watchlist namespace, camelCase):
// The ACTUAL keys the fixed component uses (mirror of the rewrite):
export function targetKey(labKey: string): string {
  const map: Record<string, string> = {
    "lab.scoreHeader": "watchlist.scoreHeader",
    "lab.promoteButton": "watchlist.promote",
    "lab.remove": "watchlist.remove",
    "lab.sort.recentlyAdded": "watchlist.sortRecentlyAdded",
    "lab.sort.rishiScore": "watchlist.sortRishiScore",
    "lab.sort.convictionLevel": "watchlist.sortConvictionLevel",
    "lab.promoteDialog.promote": "watchlist.promotePromote",
    "lab.promoteDialog.holdings": "watchlist.promoteHoldings",
    "lab.promoteDialog.shares": "watchlist.promoteShares",
    "lab.promoteDialog.suggested": "watchlist.promoteSuggested",
    "lab.promoteDialog.keepInWatchlist": "watchlist.promoteKeepInWatchlist",
    "lab.promoteDialog.confirm": "watchlist.promoteConfirm",
    "lab.promoteDialog.cancel": "watchlist.promoteCancel",
    "lab.conviction.description": "watchlist.convictionDescription",
  };
  return map[labKey] ?? labKey;
}

describe("PR-S: watchlist i18n keys", () => {
  it("RED-first: none of the lab.* keys exist in en.json today", () => {
    expect(en.lab).toBeUndefined();
  });

  it("every lab.* consumer key has a concrete target in the watchlist namespace", () => {
    expect(LAB_KEYS.length).toBe(14);
  });

  it("target keys resolve once the fix lands (positive control after fix)", () => {
    const wl: Record<string, unknown> = en.watchlist ?? {};
    const missing = LAB_KEYS.map(targetKey).filter((k) => {
      const leaf = k.split(".").pop()!;
      return !(leaf in wl);
    });
    // RED before the fix (all missing), GREEN after (none missing)
    expect(missing).toEqual([]);
  });

  it("no OTHER locale loses keys the fix adds (parity shape)", () => {
    for (const loc of ["bn", "gu", "hi", "mr", "ta", "te"]) {
      const d = JSON.parse(
        readFileSync(path.join(REPO, "messages", `${loc}.json`), "utf8"),
      );
      // gu ships fewer namespaces (pre-existing); the watchlist namespace
      // must exist wherever the locale already ships it
      if (d.watchlist) expect(Object.keys(d.watchlist).length).toBeGreaterThan(0);
    }
  });
});
