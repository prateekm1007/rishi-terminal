/**
 * PR-W4.4 (master brief, search/footer/layout polish) — fail-first pins
 * for the surfaces no open queue PR owns:
 *  - Global search: a query with zero matches (live audit: INVALIDXYZ)
 *    rendered NOTHING — the dropdown only existed when results > 0.
 *    The settled empty state must say "No results found".
 *  - /auth/signin: the trailing "Privacy Policy." wrapped awkwardly
 *    (period orphaned on its own line) and the page carried no equity
 *    disclaimer. Period binds to the link text; disclaimer present.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("W4.4 — global search empty state", () => {
  const bar = readFileSync("components/ui/GlobalSearchBar.tsx", "utf8");

  it("renders a 'No results found' row for a settled zero-match query", () => {
    expect(bar).toContain("No results found");
  });

  it("the empty state only shows after a fetch settles (not while typing)", () => {
    expect(bar).toContain("settled");
    expect(bar).toMatch(/showEmpty/);
  });
});

describe("W4.4 — signin copy polish", () => {
  const page = readFileSync("app/auth/signin/page.tsx", "utf8");

  it("the sentence-ending period binds to 'Privacy Policy' (no orphan wrap)", () => {
    expect(page).toContain("Privacy Policy</a>{'\\u00A0'}.");
  });

  it("carries the equity education disclaimer", () => {
    expect(page).toContain("not investment advice");
    expect(page).toContain("SEBI-registered advisor");
  });
});
