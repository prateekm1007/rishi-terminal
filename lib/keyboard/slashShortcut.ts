// lib/keyboard/slashShortcut — the "/" search-shortcut target guard.
//
// THE DEFECT (issue #619 item 2 — "Chat cannot take '/'"): the global
// keydown listener focused the search bar for a "/" typed into ANY
// element, excluding only HTMLInputElement. Typing "P/E of TCS?" in the
// chat moved focus to search mid-sentence and the chat received
// "...price and P". A text-entry context must own its keystrokes: INPUT,
// TEXTAREA, SELECT and contentEditable elements never trigger the
// shortcut.
//
// PURE and DOM-shape-based (tagName + isContentEditable), so the guard is
// unit-testable without a DOM. The listener passes document.activeElement;
// a null (nothing focused) is never an entry context.

export interface SlashShortcutTarget {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

/** PURE: should the "/" shortcut ignore a keydown whose target is `el`? */
export function slashShortcutIgnored(el: SlashShortcutTarget | null | undefined): boolean {
  if (!el) return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  // contentEditable hosts (rich editors, chat composers) report true; the
  // check is the property itself, never a class-name guess.
  return el.isContentEditable === true;
}
