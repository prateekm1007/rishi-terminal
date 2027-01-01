/**
 * lib/pulse/desk/memo.ts — the two clipboard texts (token: pulse-v7-desk-chrome).
 *
 * Copy Brief (a plain line per beat) and Copy Markdown Memo (a desk memo in
 * Markdown). Both consume the SAME brief beats the 60-Sec Brief modal
 * renders (lib/pulse/desk/brief.ts — one builder, no second wording), and
 * both list the pins through the signal index so a pinned line carries that
 * signal's observed print, change and state — `[state]` is an em dash when
 * the wire claimed none. A pin the snapshot no longer knows is listed by
 * name, never dropped silently.
 *
 * Pure: no clock, no randomness, no I/O.
 */

import type { DeskBrief } from "./brief";
import { signedPct } from "@/lib/pulse/overviewStory";
import type { SignalIndex } from "./signalIndex";

/** "  - Metal: 9,800.40 (+1.90%) [CACHED]" — or "  - GHOST" when unresolvable. */
export function pinnedLines(pins: readonly string[], index: SignalIndex): string[] {
  return pins.map((pin) => {
    const s = index.byKey(pin);
    if (!s) return `  - ${pin}`;
    return `  - ${s.id}: ${s.priceText} (${signedPct(s.changePct)}) [${s.stateLabel ?? "—"}]`;
  });
}

/** The plain brief: a header line, one bullet per beat, the pins, the desk note. */
export function buildBriefText(
  brief: DeskBrief,
  pins: readonly string[],
  index: SignalIndex,
  note: string,
): string {
  const lines = [`Rishi Market Pulse — ${brief.snapshotLine.replace(/^Snapshot: /, "")}`];
  for (const beat of brief.beats) lines.push(`• ${beat.text}`);
  lines.push(`• Pinned: ${pins.length > 0 ? pins.join(", ") : "None"}`);
  const trimmed = note.trim();
  if (trimmed) lines.push(`• Desk Note: ${trimmed}`);
  return lines.join("\n");
}

/** The Markdown desk memo: heading, key reads, pinned lines, desk note. */
export function buildMarkdownMemo(
  brief: DeskBrief,
  pins: readonly string[],
  index: SignalIndex,
  note: string,
): string {
  const lines: string[] = ["### Rishi Market Pulse — Desk Memo", brief.snapshotLine, "", "**Key Reads**"];
  for (const beat of brief.beats) lines.push(`- **${beat.label}:** ${beat.text}`);
  lines.push("", "**Pinned Signals**");
  const pinned = pinnedLines(pins, index);
  lines.push(...(pinned.length > 0 ? pinned : ["  - None pinned yet"]));
  lines.push("", `**Desk Note:** ${note.trim() || "(none)"}`);
  return lines.join("\n");
}
