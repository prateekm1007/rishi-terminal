"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  resolveTheme,
  type ThemePreset,
} from "@/lib/theme";

function persist(next: ThemePreset) {
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* persistence is best-effort */
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemePreset>(DEFAULT_THEME);

  useEffect(() => {
    setTheme(resolveTheme(document.documentElement.getAttribute("data-theme")));
  }, []);

  const dark = theme.endsWith("-dark");
  const saffron = theme.startsWith("saffron");
  const defaultPreset = "emerald-light";
  void defaultPreset;
  void DEFAULT_THEME;

  function apply(next: ThemePreset) {
    persist(next);
    setTheme(next);
  }

  return (
    <div className="theme-toggle-group" style={{ display: "flex", gap: 6, flexShrink: 0 }}>
      <button
        type="button"
        className="theme-toggle"
        onClick={() => apply(`${saffron ? "saffron" : "emerald"}-${dark ? "light" : "dark"}`)}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      >
        {dark ? "Light" : "Dark"}
      </button>
      <button
        type="button"
        className="theme-toggle"
        onClick={() => apply(`${saffron ? "emerald" : "saffron"}-${dark ? "dark" : "light"}`)}
        aria-label={saffron ? "Switch to Emerald preset" : "Switch to Saffron preset"}
      >
        {saffron ? "Saffron" : "Emerald"}
      </button>
    </div>
  );
}
