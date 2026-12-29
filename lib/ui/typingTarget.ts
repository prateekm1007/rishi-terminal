/**
 * lib/ui/typingTarget - the global "/" shortcut's target guard.
 *
 * #619 P0-2: typing "P/E of TCS?" in a chat moved focus to the global
 * search bar mid-sentence. The chat surfaces type into <textarea> elements
 * (components/stock/AskRishi, app/rishis/RishisClient) and any rich editor
 * is contentEditable, but the guard in components/ui/GlobalSearchBar
 * excluded only HTMLInputElement - so every other typing surface was fair
 * game for the focus steal.
 *
 * One derivation (Rule 14): the guard lives here, the keydown handler
 * imports it, and the regression test pins it.
 */

/** True when `el` is an element the user may be typing into - the global
 *  "/" shortcut must NOT hijack focus from it. False for null (nothing
 *  focused), body/plain divs - "/" focuses the search bar there. */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" ||
    (el as HTMLElement).isContentEditable
  );
}
