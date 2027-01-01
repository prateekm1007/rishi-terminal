"use client";

/**
 * components/pulse/desk/clipboard.ts — the desk's one copy path (token:
 * pulse-v7-desk-chrome).
 *
 * navigator.clipboard.writeText first; when the API is absent or refuses
 * (an insecure origin, a permission denial), a hidden textarea plus the
 * legacy execCommand("copy"). The caller is told whether the copy landed so
 * the toast never claims a success that did not happen.
 */

async function clipboardCopy(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  return false;
}

function legacyCopy(text: string): boolean {
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/** Copy text to the clipboard; resolves true only when a copy actually happened. */
export async function copyText(text: string): Promise<boolean> {
  if (await clipboardCopy(text)) return true;
  return legacyCopy(text);
}
