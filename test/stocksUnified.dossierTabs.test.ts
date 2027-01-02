// stocks-unified-v2 — the dossier tab store and the four client persistence
// keys (spec §1.4, §4). Pure functions; the store is exercised without React.
import { describe, it, expect } from "vitest";
import {
  DOSSIER_TABS,
  tabFromSearch,
  searchForTab,
  dossierTabs,
} from "@/lib/stocksUnified/dossierTabStore";
import { beforeEach } from "vitest";
import { parseClickPref, journalKey, parseJournal, previewSymbolFromSearch, CLICK_PREF_STORAGE_NAME } from "@/lib/stocksUnified/suPrefs";

describe("nine tabs in spec order", () => {
  it("is exactly the prototype's nine, numbered 1–9, with the v8.8 section ids", () => {
    expect(DOSSIER_TABS.map((t) => `${t.n}. ${t.title}`)).toEqual([
      "1. Chart", "2. Fundamentals", "3. Financials", "4. Shareholding", "5. Peers",
      "6. Rishi Wisdom", "7. Evidence", "8. Research Chat", "9. Story & Journal",
    ]);
    expect(DOSSIER_TABS.map((t) => t.id)).toEqual([
      "sd-sec-chart", "sd-sec-fundamentals", "sd-sec-financials", "sd-sec-shareholding", "sd-sec-peers",
      "sd-sec-wisdom", "sd-sec-evidence", "sd-sec-chat", "sd-sec-story",
    ]);
  });
});

describe("?tab= deep links (§4)", () => {
  it("reads a canonical tab, case-insensitively", () => {
    expect(tabFromSearch("?tab=peers")).toBe("peers");
    expect(tabFromSearch("?tab=WISDOM")).toBe("wisdom");
  });
  it("maps the v8.8 single-scroll spellings so old links keep working", () => {
    expect(tabFromSearch("?tab=overview")).toBe("fundamentals");
    expect(tabFromSearch("?tab=technical")).toBe("chart");
    expect(tabFromSearch("?tab=price-action")).toBe("financials");
  });
  it("falls back to the Chart tab for anything else", () => {
    expect(tabFromSearch("")).toBe("chart");
    expect(tabFromSearch("?tab=nonsense")).toBe("chart");
    expect(tabFromSearch("?tf=1Y")).toBe("chart");
  });
  it("writes the canonical key back", () => {
    expect(searchForTab("financials")).toBe("?tab=financials");
  });
});

describe("tab store (§5.4: a tab body mounts on first visit and stays mounted)", () => {
  beforeEach(() => dossierTabs.reset());
  it("starts on Chart with only Chart visited", () => {
    expect(dossierTabs.getState().active).toBe("chart");
    expect([...dossierTabs.getState().visited]).toEqual(["chart"]);
  });
  it("switching marks the tab visited and notifies subscribers exactly once", () => {
    let calls = 0;
    const off = dossierTabs.subscribe(() => { calls += 1; });
    dossierTabs.activate("financials", { push: false });
    expect(dossierTabs.getState()).toEqual({ active: "financials", visited: new Set(["chart", "financials"]) });
    expect(calls).toBe(1);
    dossierTabs.activate("financials", { push: false });
    expect(calls).toBe(2); // re-activating still notifies (the DOM sync reads the store)
    off();
    dossierTabs.activate("peers", { push: false });
    expect(calls).toBe(2); // unsubscribed
  });
  it("re-visiting a tab keeps every previously visited tab mounted", () => {
    dossierTabs.activate("peers", { push: false });
    dossierTabs.activate("chart", { push: false });
    expect([...dossierTabs.getState().visited]).toEqual(["chart", "peers"]);
    expect(dossierTabs.getState().active).toBe("chart");
  });
  it("reset() drops a previous instrument's tabs (island state never bleeds across instruments)", () => {
    dossierTabs.activate("peers", { push: false });
    dossierTabs.reset();
    expect([...dossierTabs.getState().visited]).toEqual(["chart"]);
  });
});

describe("persistence keys (§1.4 — exact keys, fail-closed parsers)", () => {
  it("click preference defaults to snippet and only accepts the two values", () => {
    expect(CLICK_PREF_STORAGE_NAME).toBe("rishi_click_pref_v2");
    expect(parseClickPref(null)).toBe("snippet");
    expect(parseClickPref("detail")).toBe("detail");
    expect(parseClickPref("whatever")).toBe("snippet");
  });
  it("journal key is isolated by canonical instrument_id, never a bare symbol", () => {
    expect(journalKey("NSE:LUPIN:INE326A01037")).toBe("rishi_j_NSE:LUPIN:INE326A01037");
    expect(journalKey("NSE:LUPIN:INE326A01037")).not.toBe("rishi_j_LUPIN");
  });
  it("journal parser rejects anything that is not {hyp: string, savedAt: string}", () => {
    expect(parseJournal(null)).toBeNull();
    expect(parseJournal("nope")).toBeNull();
    expect(parseJournal('{"hyp":5,"savedAt":"x"}')).toBeNull();
    expect(parseJournal('{"hyp":"buy","savedAt":"2027-01-02"}')).toEqual({ hyp: "buy", savedAt: "2027-01-02" });
  });
  it("preview deep link accepts a well-formed symbol only", () => {
    expect(previewSymbolFromSearch("?preview=lupin")).toBe("LUPIN");
    expect(previewSymbolFromSearch("?preview=M%26M")).toBe("M&M");
    expect(previewSymbolFromSearch("?preview=<script>")).toBeNull();
    expect(previewSymbolFromSearch("")).toBeNull();
  });
});
