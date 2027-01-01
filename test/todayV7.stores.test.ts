/**
 * today-v7-unified-intelligence — the browser stores.
 *
 * My Brief shares its storage keys and JSON shapes with Market Pulse
 * (rishi_pulse_pins_v3 / rishi_pulse_note_v3 / rishi_pulse_depth_v3) so a pin
 * made on Today is waiting on the Pulse desk. The decision journal, the
 * followed stories and the decision journal are browser-local only and live
 * under the page's own keys (rishi_today_v6_decision_views / rishi_follow);
 * the legacy daily note migrates once into the shared desk note.
 *
 * Fail-first at origin/main 4fa4bc54: lib/today/briefStore.ts and
 * lib/today/localStore.ts do not exist.
 */
import { describe, expect, it } from "vitest";
import {
  DEPTH_STORAGE_NAME,
  NOTE_STORAGE_NAME,
  PINS_STORAGE_NAME,
  clearPins,
  pinDeskHref,
  readDepth,
  readNote,
  readPins,
  togglePin,
  writeDepth,
  writeNote,
  writePins,
} from "@/lib/today/briefStore";
import {
  FOLLOW_STORAGE_NAME,
  LEGACY_NOTE_STORAGE_NAME,
  LEGACY_VIEWS_STORAGE_NAME,
  VIEWS_STORAGE_NAME,
  readFollows,
  readViews,
  storyKey,
  writeFollows,
  writeViews,
} from "@/lib/today/localStore";

describe("briefStore — the Market Pulse shared contract", () => {
  it("uses the three shared keys verbatim", () => {
    expect(PINS_STORAGE_NAME).toBe("rishi_pulse_pins_v3");
    expect(NOTE_STORAGE_NAME).toBe("rishi_pulse_note_v3");
    expect(DEPTH_STORAGE_NAME).toBe("rishi_pulse_depth_v3");
  });

  it("pins are a JSON array of instrument ids — the Pulse mockup's shape", () => {
    expect(readPins(null)).toEqual([]);
    expect(readPins('["NIFTY 50","WTI"]')).toEqual(["NIFTY 50", "WTI"]);
    expect(readPins("not json")).toEqual([]);
    expect(readPins('{"a":1}')).toEqual([]);
    expect(writePins(["SENSEX"])).toBe('["SENSEX"]');
  });

  it("the note is a JSON-encoded string; the depth is 'skim' | 'deep'", () => {
    expect(readNote(null)).toBe("");
    expect(readNote('"watch oil"')).toBe("watch oil");
    expect(readNote("42")).toBe("");
    expect(writeNote("watch oil")).toBe('"watch oil"');
    expect(readDepth(null, "deep")).toBe("deep");
    expect(readDepth('"skim"', "deep")).toBe("skim");
    expect(readDepth('"brief"', "deep")).toBe("deep");
    expect(writeDepth("skim")).toBe('"skim"');
  });

  it("togglePin adds once and removes; clearPins empties", () => {
    const once = togglePin([], "WTI");
    expect(once).toEqual(["WTI"]);
    expect(togglePin(once, "WTI")).toEqual([]);
    expect(togglePin([], "A")).toEqual(["A"]);
    expect(togglePin(["A", "B"], "A")).toEqual(["B"]);
    // the writer dedupes — an id can never be pinned twice on disk
    expect(writePins(["A", "A"])).toBe('["A"]');
    expect(clearPins()).toEqual([]);
  });

  it("every pin links to its Market Pulse desk; an unknown id lands on Overview", () => {
    expect(pinDeskHref("BANK NIFTY")).toBe("/pulse?tab=sectors");
    expect(pinDeskHref("USD/INR")).toBe("/pulse?tab=global&sub=forex");
    expect(pinDeskHref("BTC")).toBe("/pulse?tab=global&sub=crypto");
    expect(pinDeskHref("SOMETHING ELSE")).toBe("/pulse?tab=overview");
  });
});

describe("localStore — browser-local only, under the page's own keys", () => {
  it("the keys are the prototype's", () => {
    expect(FOLLOW_STORAGE_NAME).toBe("rishi_follow");
    // today-v8-integrated-today (directive §5): the journal's canonical key is
    // the prototype's v6 key; the interim v7 key and the legacy daily note are
    // read once for migration and never written again.
    expect(VIEWS_STORAGE_NAME).toBe("rishi_today_v6_decision_views");
    expect(LEGACY_VIEWS_STORAGE_NAME).toBe("rishi_today_decision_views");
    expect(LEGACY_NOTE_STORAGE_NAME).toBe("rishi_today_note");
  });

  it("follows are a JSON array of story keys; views a JSON array of records", () => {
    expect(readFollows(null)).toEqual([]);
    expect(readFollows('["s-abc"]')).toEqual(["s-abc"]);
    expect(readFollows("[]oops")).toEqual([]);
    expect(writeFollows(["s-abc"])).toBe('["s-abc"]');
    expect(readViews(null)).toEqual([]);
    // a record without a finite probability is corrupt and is refused, not guessed
    expect(readViews('[{"thesis":"t"}]')).toEqual([]);
    expect(readViews('[{"thesis":"t","probability":50,"falsifier":"f","review":"2027-01-05","saved":"x"}]')).toEqual([{ thesis: "t", probability: 50, falsifier: "f", review: "2027-01-05", saved: "x" }]);
    expect(writeViews([{ thesis: "t", falsifier: "", probability: 50, review: "", saved: "x" }])).toContain('"thesis":"t"');
  });

  it("storyKey is deterministic, short and url-safe", () => {
    expect(storyKey("Nifty slips as banks drag")).toBe(storyKey("Nifty slips as banks drag"));
    expect(storyKey("a")).not.toBe(storyKey("b"));
    expect(storyKey("Nifty slips as banks drag")).toMatch(/^s-[0-9a-z]{1,8}$/);
  });
});
