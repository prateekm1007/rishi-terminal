/**
 * PULSE V7 DESK CHROME — source pins, persistence parsers and the SSR
 * face of every desk component (token: pulse-v7-desk-chrome).
 *
 * Pins the shared DOM contract the two sibling v7 PRs compose through
 * (data-depth on the pulse root, the .deep-only rule, the .pin-btn and
 * .skim-banner classes, the persistence keys), the accessibility shape of
 * each dialog, and the live-data rule: no exemplar figure from the v7
 * designer file is ever typed into the desk's source.
 */
import { readFileSync } from "node:fs";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseDepth, parseNote, parsePins, DESK_KEYS } from "@/lib/pulse/desk/storage";
import { buildSignalIndex, type SignalIndex } from "@/lib/pulse/desk/signalIndex";
import { buildBrief } from "@/lib/pulse/desk/brief";
import { buildPaletteItems } from "@/lib/pulse/desk/palette";
import { DeskMastheadUtilities } from "@/components/pulse/desk/DeskMastheadUtilities";
import { DeskDrawer } from "@/components/pulse/desk/DeskDrawer";
import { BriefModal } from "@/components/pulse/desk/BriefModal";
import { CommandPalette } from "@/components/pulse/desk/CommandPalette";
import { SignalInspector } from "@/components/pulse/desk/SignalInspector";
import { DeskToast } from "@/components/pulse/desk/DeskToast";
import {
  FIXTURE_BREADTH,
  FIXTURE_BLOCKS,
  FIXTURE_PRICES,
} from "./pulseV7DeskChrome.fixture";

const read = (rel: string) => readFileSync(rel, "utf8");
const PAGE = read("app/pulse/page.tsx");
const CSS = read("app/pulse/pulse-v7-desk.css");
const DESK_LIB = [
  "lib/pulse/desk/depth.ts",
  "lib/pulse/desk/storage.ts",
  "lib/pulse/desk/signalIndex.ts",
  "lib/pulse/desk/brief.ts",
  "lib/pulse/desk/memo.ts",
  "lib/pulse/desk/palette.ts",
].map(read);
const DESK_COMPONENTS = [
  "components/pulse/desk/DeskBar.tsx",
  "components/pulse/desk/DeskMastheadUtilities.tsx",
  "components/pulse/desk/DeskDrawer.tsx",
  "components/pulse/desk/BriefModal.tsx",
  "components/pulse/desk/CommandPalette.tsx",
  "components/pulse/desk/SignalInspector.tsx",
  "components/pulse/desk/DeskToast.tsx",
  "components/pulse/desk/NextTabRow.tsx",
].map(read);

const index: SignalIndex = buildSignalIndex({
  prices: FIXTURE_PRICES,
  breadth: FIXTURE_BREADTH,
  breadthStatus: "CACHED",
  blocks: FIXTURE_BLOCKS,
});
const brief = buildBrief({
  index,
  blocks: FIXTURE_BLOCKS,
  breadthStatus: "CACHED",
  us10yPct: 4.1,
  withdrawnLabels: ["CPI"],
  staleNote: null,
});
const noop = () => {};
const ssr = <P extends object,>(component: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(component, props));

/** The v7 designer file's exemplar figures — zero hits allowed in the desk's source. */
const EXEMPLARS = [
  "25,309.90", "+0.92", "7,265.61", "−0.90", "5.06%", "80.63", "5.59",
  "49,381.79", "93.5800", "133.75", "DIVISLAB", "11298.20", "19/100", "72/100",
];
/** The mockup's exemplar SENTENCES — computed copy must never be pasted in. */
const EXEMPLAR_SENTENCES = [
  "India ends the year ahead on metals and realty",
  "Domestic cyclicals led India",
  "Morning Edition · WSJ meets Storybook",
  "Metal +2.15% leading; watch US 10Y",
];

describe("v7 desk chrome — the page mounts the desk on the pulse root", () => {
  it("the root carries data-depth, the stylesheet is imported, and every desk surface is mounted", () => {
    expect(PAGE).toContain("data-depth=");
    expect(PAGE).toContain("pulse-v7-desk.css");
    expect(PAGE).toContain("useDeskChrome(");
    for (const mount of ["<DeskMastheadUtilities", "<DeskDrawer", "<DeskBar", "<NextTabRow", "<DeskOverlays"]) {
      expect(PAGE, `desk surface not mounted: ${mount}`).toContain(mount);
    }
    // the existing masthead pins still hold (test/pulseBroadsheetMasthead.test.ts)
    expect(PAGE).toContain('className="pb-masthead"');
    expect(PAGE).toContain('className="pb-wordmark"');
    expect(PAGE).not.toMatch(/<h1[\s>]/);
  });

  it("the shell owns the depth rule and the contract classes verbatim", () => {
    expect(CSS).toContain("[data-depth=\"skim\"] .deep-only { display: none !important; }");
    expect(CSS).toContain(".skim-banner");
    expect(CSS).toContain(".pin-btn");
    // the v7 tokens the brief names, mapped onto the broadsheet palette
    expect(CSS).toContain("--pb-paper-elev");
    expect(CSS).toContain("--pb-accent-ink");
  });

  it("the persistence keys mirror the mockup", () => {
    expect(DESK_KEYS).toEqual({
      pins: "rishi_pulse_pins_v3",
      depth: "rishi_pulse_depth_v3",
      note: "rishi_pulse_note_v3",
    });
  });

  it("no sibling-owned file is touched by the desk's imports of tabs", () => {
    // the desk reads the tabs' DATA LAYERS, never a tab component (no cross-imports)
    for (const src of DESK_COMPONENTS) {
      expect(src).not.toMatch(/from\s+["']@\/components\/pulse\/(OverviewTab|GlobalTab|SectorsTab|DealsTab|EvidenceTab|MacroBriefTab|RRGChart|OverviewSectorChart|Storyboard3)/);
    }
  });
});

describe("v7 desk chrome — live data only (C1/C35/C36)", () => {
  it("no exemplar figure or sentence from the designer file is typed into the source", () => {
    const source = [PAGE, CSS, ...DESK_LIB, ...DESK_COMPONENTS].join("\n");
    for (const ex of [...EXEMPLARS, ...EXEMPLAR_SENTENCES]) {
      expect(source.includes(ex), `designer-file exemplar typed into source: ${ex}`).toBe(false);
    }
    // positive control (B-18): the scanned source really is the desk's
    expect(source).toContain("pulse-v7-desk-chrome");
    expect(source.length).toBeGreaterThan(10_000);
  });

  it("the pure builders carry no clock, no randomness and no window", () => {
    for (const src of DESK_LIB) {
      expect(src).not.toMatch(/Math\.random/);
      expect(src).not.toMatch(/Date\.now\(/);
      expect(src).not.toMatch(/new Date\(\)/);
      expect(src).not.toMatch(/\bwindow\b/);
      expect(src).not.toMatch(/\blocalStorage\b/);
      expect(src).not.toMatch(/\bdocument\./);
    }
  });

  it("no component injects raw HTML", () => {
    for (const src of DESK_COMPONENTS) {
      expect(src).not.toContain("dangerouslySetInnerHTML");
    }
  });
});

describe("v7 desk chrome — the persisted-state parsers fail closed on corrupt data", () => {
  it("pins: a JSON array of strings, trimmed, de-duplicated, capped; anything else is empty", () => {
    expect(parsePins('["A","B","A",3,""," C "]')).toEqual(["A", "B", "C"]);
    expect(parsePins("not json")).toEqual([]);
    expect(parsePins(null)).toEqual([]);
    expect(parsePins('{"a":1}')).toEqual([]);
    expect(parsePins(JSON.stringify(Array.from({ length: 80 }, (_, i) => `S${i}`)))).toHaveLength(50);
  });

  it("depth: only the two vocabulary values; plain or JSON-encoded; corrupt is the default", () => {
    expect(parseDepth('"skim"')).toBe("skim");
    expect(parseDepth("skim")).toBe("skim");
    expect(parseDepth('"deep"')).toBe("deep");
    expect(parseDepth('"x"')).toBe("deep");
    expect(parseDepth("null")).toBe("deep");
    expect(parseDepth(null)).toBe("deep");
  });

  it("the desk note is a bounded string", () => {
    expect(parseNote('"hi"')).toBe("hi");
    expect(parseNote(null)).toBe("");
    expect(parseNote("plain")).toBe("plain");
    expect(parseNote(JSON.stringify("x".repeat(6_000)))).toHaveLength(4_000);
  });
});

describe("v7 desk chrome — masthead utilities (SSR)", () => {
  it("Jump, 60-Sec Brief and My Brief with the live pin count", () => {
    const html = ssr(DeskMastheadUtilities, {
      pinCount: 2,
      drawerOpen: false,
      onOpenPalette: noop,
      onOpenBrief: noop,
      onToggleDrawer: noop,
    });
    expect(html).toContain("Jump");
    expect(html).toContain("⌘K");
    expect(html).toContain("60-Sec Brief");
    expect(html).toContain("My Brief (2)");
    expect(html).toMatch(/aria-controls="deskDrawer"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*aria-controls="deskDrawer"/);
    expect(html).toMatch(/aria-haspopup="dialog"/);
    expect(html).not.toContain("Dark mode");
    const open = ssr(DeskMastheadUtilities, {
      pinCount: 0,
      drawerOpen: true,
      onOpenPalette: noop,
      onOpenBrief: noop,
      onToggleDrawer: noop,
    });
    expect(open).toContain("My Brief (0)");
    expect(open).toContain('aria-expanded="true"');
  });
});

describe("v7 desk chrome — the My Brief drawer (SSR)", () => {
  it("closed, the drawer renders nothing openable", () => {
    const html = ssr(DeskDrawer, { open: false, pins: ["Metal"], note: "", onNote: noop, onClear: noop, onCopyBrief: noop, onCopyMemo: noop });
    expect(html).not.toContain('id="pinChipList"');
  });

  it("open with pins: chips inspect and unpin; the note, Clear and both copy actions are present", () => {
    const html = ssr(DeskDrawer, {
      open: true,
      pins: ["Metal", "ACME"],
      note: "Watch IT.",
      onNote: noop,
      onClear: noop,
      onCopyBrief: noop,
      onCopyMemo: noop,
    });
    expect(html).toContain('id="deskDrawer"');
    expect(html).toContain('id="pinChipList"');
    expect(html).toContain('data-inspect="Metal"');
    expect(html).toContain('data-unpin="Metal"');
    expect(html).toContain('aria-label="Unpin Metal"');
    expect(html).toContain('id="clearPinsBtn"');
    expect(html).toContain('id="deskNoteInput"');
    expect(html).toContain("Watch IT.");
    expect(html).toContain("Copy Brief");
    expect(html).toContain("Copy Markdown Memo");
    expect(html).not.toContain("No signals pinned yet");
  });

  it("open with no pins: the empty-state copy", () => {
    const html = ssr(DeskDrawer, { open: true, pins: [], note: "", onNote: noop, onClear: noop, onCopyBrief: noop, onCopyMemo: noop });
    expect(html).toContain("No signals pinned yet");
  });
});

describe("v7 desk chrome — the 60-Sec Brief modal (SSR)", () => {
  it("is a labelled modal dialog with the three beats and both actions", () => {
    const html = ssr(BriefModal, { brief, onClose: noop, onJumpGlobal: noop, onCopy: noop });
    expect(html).toContain('id="briefModal"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="briefModalTitle"');
    expect(html).toContain("1 · The Big Move");
    expect(html).toContain("2 · The Biggest Divergence");
    expect(html).toContain("3 · What");
    expect(html).toContain("Withheld &amp; Watch Next");
    expect(html).toContain("Inspect Global Divergence →");
    expect(html).toContain("Copy Brief Summary");
    expect(html).not.toMatch(/<h1[\s>]/);
  });
});

describe("v7 desk chrome — the command palette (SSR)", () => {
  it("is a combobox dialog whose listbox owns the items", () => {
    const html = ssr(CommandPalette, { items: buildPaletteItems(index), onClose: noop, onRun: noop });
    expect(html).toContain('id="cmdModal"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-controls="cmdList"');
    expect(html).toMatch(/aria-activedescendant="cmd-opt-\d+"/);
    expect(html).toContain('role="listbox"');
    expect(html).toContain('role="option"');
    expect(html).toContain("Esc to close");
    expect(html).not.toMatch(/<h1[\s>]/);
  });
});

describe("v7 desk chrome — the signal inspector (SSR)", () => {
  const base = { index, onClose: noop, onOpenDesk: noop };

  it("is a labelled modal dialog with the kv grid, the pin toggle and the compare dock", () => {
    const html = ssr(SignalInspector, { ...base, signal: index.byKey("ACME"), pinned: false, onPin: noop });
    expect(html).toContain('id="inspectDrawer"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    for (const label of ["Snapshot Print", "Session Change", "Observed", "Owning Desk", "Snapshot Context", "Compare side-by-side"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("+ Pin to My Brief");
    expect(html).toContain("Open in Block Deals →");
    expect(html).toContain('id="compareSel"');
    expect(html).toContain("Multi-day sparklines");
    expect(html).not.toContain("Session Close in Range");
  });

  it("a pinned signal reads ✓ Pinned in My Brief", () => {
    const html = ssr(SignalInspector, { ...base, signal: index.byKey("Metal"), pinned: true, onPin: noop });
    expect(html).toContain("✓ Pinned in My Brief");
    expect(html).toContain("Open in Sectors →");
  });

  it("a sector row renders the Close in Range block with L / O / H; a degenerate range withholds the percentage", () => {
    const metal = ssr(SignalInspector, { ...base, signal: index.byKey("Metal"), pinned: false, onPin: noop });
    expect(metal).toContain("Session Close in Range");
    expect(metal).toContain("88.1%");
    expect(metal).toContain("L 9,650.30");
    expect(metal).toContain("O 9,700.10");
    expect(metal).toContain("H 9,820.60");
    const flat = ssr(SignalInspector, { ...base, signal: index.byKey("Flat"), pinned: false, onPin: noop });
    expect(flat).toContain("Session Close in Range");
    // the degenerate range withholds ITS percentage: an em dash in the head, no fill bar
    expect(flat).toMatch(/pvd-range-pct">—<\/span>/);
    expect(flat).not.toContain("pvd-range-fill");
  });

  it("a signal the snapshot no longer carries states it instead of crashing", () => {
    const html = ssr(SignalInspector, { ...base, signal: null, pinned: false, onPin: noop });
    expect(html).toContain("no longer in the current snapshot");
    expect(html).toContain('role="dialog"');
  });
});

describe("v7 desk chrome — the toast is a polite live region (SSR)", () => {
  it("role=status, aria-live=polite, and the message when visible", () => {
    const html = ssr(DeskToast, { message: "Pinned Metal to My Brief", visible: true });
    expect(html).toContain('id="toast"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Pinned Metal to My Brief");
    expect(html).toContain("show");
    const hidden = ssr(DeskToast, { message: null, visible: false });
    expect(hidden).toContain('role="status"');
    expect(hidden).not.toContain("show");
  });
});
