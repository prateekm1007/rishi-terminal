"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  resolveTheme,
  type ThemePreset,
} from "@/lib/theme";

const LABELS: Record<ThemePreset, string> = {
  "emerald-light": "Emerald",
  "emerald-dark": "Emerald Dark",
  "saffron-light": "Saffron",
  "saffron-dark": "Saffron Dark",
};

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemePreset>(DEFAULT_THEME);

  useEffect(() => {
    const current = resolveTheme(document.documentElement.getAttribute("data-theme"));
    setTheme(current);
  }, []);

  function apply(next: ThemePreset) {
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* persistence is best-effort */
    }
    setTheme(next);
  }

  function cycle() {
    const idx = THEME_PRESETS.indexOf(theme);
    apply(THEME_PRESETS[(idx + 1) % THEME_PRESETS.length]);
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={cycle}
      aria-label={`Theme: ${LABELS[theme]}. Activate to switch theme.`}
      title={LABELS[theme]}
      style={{
        background: "var(--bg-elevated)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-primary)",
        borderRadius: 8,
        padding: "6px 10px",
        cursor: "pointer",
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      {LABELS[theme]}
    </button>
  );
}
