/** V3 Emerald theme presets (Slide 04). Default is emerald-light. */

export const THEME_STORAGE_KEY = "rishi.theme";

export const THEME_PRESETS = [
  "emerald-light",
  "emerald-dark",
  "saffron-light",
  "saffron-dark",
] as const;

export type ThemePreset = (typeof THEME_PRESETS)[number];

export const DEFAULT_THEME: ThemePreset = "emerald-light";

export function isThemePreset(value: string | null | undefined): value is ThemePreset {
  return !!value && (THEME_PRESETS as readonly string[]).includes(value);
}

export function resolveTheme(value: string | null | undefined): ThemePreset {
  return isThemePreset(value) ? value : DEFAULT_THEME;
}

/** Inline bootstrap: apply the persisted theme before first paint (zero FOUC). */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var allowed=${JSON.stringify(THEME_PRESETS)};var t=localStorage.getItem(k);if(allowed.indexOf(t)<0)t=${JSON.stringify(DEFAULT_THEME)};document.documentElement.setAttribute("data-theme",t);}catch(e){document.documentElement.setAttribute("data-theme",${JSON.stringify(DEFAULT_THEME)});}})();`;
